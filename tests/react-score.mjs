// npm run test:react-score -> the "React site" score, on its own server (3103) and web (5275) with a throw-away jobs
// folder. SKIP_FIX=1: no AI calls. Saved in the job, third score and problem list on the page, row in the PDF, a failed
// or too slow check, a rebuild, and a job from before the score existed.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { chromium } from 'playwright';
import { scoreSite } from '../lib/agent5/site-score.mjs';
import { evaluate } from '../evaluate.mjs';
import { buildHtml } from '../server/report.mjs';

const OUT = path.resolve('tests/.out-pick/react-score');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-score-test-'));
const JOBS = path.join(TMP, 'jobs');
const FLAG = path.join(TMP, 'fail-score');
const env = { ...process.env, PORT: '3103', SKIP_FIX: '1', JOBS_DIR: JOBS, API_PORT: '3103', ARCWISE_TEST_SCORE_FAIL: FLAG };
const APP = 'http://localhost:5275';
const API = 'http://localhost:3103';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 400000, every = 500) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};
const start = (args, cwd) => spawn(process.execPath, args, { cwd, env, stdio: 'ignore' });
const stop = (p) => (process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']) : p.kill()); // only what this test started
const get = async (url) => (await fetch(url)).json();

let api, web, browser;
try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // ---- the check itself: every page, one row per rule, the Evaluator's score
  const site = path.join(TMP, 'site');
  fs.mkdirSync(path.join(site, 'sub'), { recursive: true });
  const page1 = '<!doctype html><title>One</title><main><h1>One</h1><img src="a.png"><img src="b.png"></main>';
  const page2 = '<!doctype html><html lang="en"><title>Two</title><main><h1>Two</h1><button></button><img src="c.png"></main></html>';
  fs.writeFileSync(path.join(site, 'index.html'), page1);
  fs.writeFileSync(path.join(site, 'sub', 'two.html'), page2);
  const two = await scoreSite(site);
  const rule = (id) => two.reactIssues.find((i) => i.id === id);
  ok('all pages are checked', two.reactPages.join() === 'index.html,sub/two.html', JSON.stringify(two.reactPages));
  ok('one row per rule, over all pages', rule('image-alt')?.nodes === 3 && rule('image-alt').pages.join() === 'index.html,sub/two.html' && !!rule('html-has-lang') && !!rule('button-name') && two.reactProblems === two.reactIssues.length,
    JSON.stringify(two.reactIssues.map((i) => [i.id, i.nodes, i.pages.length])));
  ok('score is the Evaluator\'s for the rules that failed', two.reactScore === evaluate(two.reactIssues).score && two.reactScore < 100, String(two.reactScore));
  const slow = await scoreSite(site, { timeoutMs: 50 });
  ok('too slow: no number', slow.reactScore === null && slow.reactProblems === null && /too long/.test(slow.reactScoreError), JSON.stringify(slow));
  const gone = await scoreSite(path.join(TMP, 'nothing-here'));
  ok('no site: no number', gone.reactScore === null && !!gone.reactScoreError);

  // ---- a job
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  api = start(['server/index.mjs']);
  web = start(['node_modules/vite/bin/vite.js', '--port', '5275'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  const zip = new AdmZip();
  zip.addLocalFolder('tests/fixtures/v3/bakery');
  const upload = async () => {
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'bakery.zip');
    return (await (await fetch(`${API}/api/jobs`, { method: 'POST', body: form })).json()).id;
  };
  const done = (id) => waitFor('job end', async () => { const j = await get(`${API}/api/jobs/${id}`); return ['done', 'error'].includes(j.status.state) && j; });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const id = await upload();
  await page.goto(`${APP}/app/${id}`);
  await page.locator('.steps').waitFor();
  const steps = await page.locator('.steps li .t').allInnerTexts();
  ok('task list has the new step after the build step', steps.length === 8 && steps.findIndex((t) => t.startsWith('Check the new site')) > steps.findIndex((t) => t.startsWith('Build React site')), steps.join(' | '));
  const seen = await waitFor('the new step', async () => { const s = (await get(`${API}/api/jobs/${id}`)).status; return (s.stepName === 'Check the new site' || s.state === 'error') && s; }, 400000, 100);
  ok('the status reports the step', seen.step === 8);
  let job = await done(id);
  const r = job.result;
  ok('score, count, list and pages are saved', Number.isInteger(r.reactScore) && r.reactProblems === r.reactIssues.length && r.reactPages.join() === 'index.html', `${r.reactScore} ${r.reactProblems} ${JSON.stringify(r.reactPages)}`);
  ok('the check log has the time it took', /React site score: \d+, \d+ problem\(s\), 1 page\(s\), [\d.]+ s/.test(fs.readFileSync(path.join(JOBS, id, 'server.log'), 'utf8')));

  const scores = page.locator('.scores');
  await scores.waitFor();
  const shown = async () => (await scores.innerText()).replace(/\s+/g, ' ');
  ok('third score with its problem count', new RegExp(`React site ${r.reactScore} ${r.reactProblems} problems?`, 'i').test(await shown()), await shown());
  const list = page.locator('section[aria-labelledby="sp-h"]');
  ok('no problem list when there are none', (await list.count()) === (r.reactProblems ? 1 : 0));

  const file = path.join(JOBS, id, 'result.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const write = (v) => { fs.writeFileSync(file, JSON.stringify(v)); fs.rmSync(path.join(JOBS, id, 'report.pdf'), { force: true }); };
  const html = (result) => buildHtml({ id, meta: job.meta, status: job.status, result, jobDir: path.join(JOBS, id) }).html;
  ok('PDF: a React site row in the score table', html(r).includes(`<tr><td>React site: accessibility score (0 to 100)</td><td class="r">n/a</td><td class="r">${r.reactScore}</td></tr>`));
  const pdf = await fetch(`${API}/api/jobs/${id}/download/report`);
  ok('PDF is made', pdf.status === 200 && Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString() === '%PDF');

  // ---- problems remain: listed (the list the check made of the two pages above)
  const { reactScore, reactProblems, reactIssues, reactPages } = two;
  write({ ...r, reactScore, reactProblems, reactIssues, reactPages });
  await page.reload();
  await list.waitFor();
  const rows = await list.locator('tbody tr').allInnerTexts();
  ok('problem list shown', rows.length === Math.min(6, reactIssues.length) && rows.some((t) => /image-alt[\s\S]*3[\s\S]*index\.html, sub\/two\.html/.test(t)), rows.join(' / ').replace(/\s+/g, ' '));
  ok('its count is under the score', (await shown()).includes(`${reactProblems} problems`), await shown());

  // ---- a rebuild checks the new site again
  write({ ...r, reactScore: 1 });
  const again = await (await fetch(`${API}/api/jobs/${id}/rebuild`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"template":"sidebar"}' })).json();
  ok('rebuild: the score is of the new site', again.result.react.template === 'sidebar' && again.result.reactScore === r.reactScore && again.result.reactPages.join() === 'index.html', `${again.result.reactScore}`);

  // ---- a job from before the score existed
  const old = read();
  for (const k of ['reactScore', 'reactProblems', 'reactIssues', 'reactPages']) delete old[k];
  write(old);
  await page.reload();
  await scores.waitFor();
  ok('old job opens, with no third score', !/React site/i.test(await shown()) && (await list.count()) === 0 && errors.length === 0, errors.join(' | '));
  ok('old job: PDF has no new row', !html(old).includes('React site: accessibility score'));

  // ---- the check fails: the job still finishes
  fs.writeFileSync(FLAG, '');
  await waitFor('queue idle', async () => !(await get(`${API}/api/settings`)).queue.running, 60000);
  const bad = await upload();
  job = await done(bad);
  ok('failed check: job is done, no number', job.status.state === 'done' && job.result.reactScore === null && job.result.reactProblems === null && !!job.result.reactZip, `${job.status.state} ${job.result?.reactScoreError}`);
  await page.goto(`${APP}/app/${bad}`);
  await scores.waitFor();
  ok('the page says it is not available', (await shown()).includes('React site score not available') && !/React site \d/i.test(await shown()), await shown());
  ok('PDF says not available', html(job.result).includes('<td class="r">Not available</td>'));
  await page.screenshot({ path: path.join(OUT, 'not-available.png') });
  ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  ok('test run', false, e.message.slice(0, 400));
} finally {
  await browser?.close();
  for (const p of [api, web]) if (p) stop(p);
  await sleep(1000);
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
