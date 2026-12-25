// npm run test:react-fail -> a failed React step ends "done with a warning", keeps the other results, and Retry
// makes the site. Own server (3101), web (5273) and throw-away jobs folder. SKIP_FIX=1: no AI calls.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('tests/.out-pick');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-fail-'));
const FLAG = path.join(TMP, 'fail-react');
const env = { ...process.env, PORT: '3101', SKIP_FIX: '1', JOBS_DIR: path.join(TMP, 'jobs'), API_PORT: '3101', ARCWISE_TEST_REACT_FAIL: FLAG };
const APP = 'http://localhost:5273';
const API = 'http://localhost:3101';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 300000) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(500); }
};
const start = (args, cwd) => spawn(process.execPath, args, { cwd, env, stdio: 'ignore' });
const stop = (p) => (process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']) : p.kill()); // only what this test started
const get = async (url) => (await fetch(url)).json();

let api, web, browser;
try {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(FLAG, '');
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  api = start(['server/index.mjs']);
  web = start(['node_modules/vite/bin/vite.js', '--port', '5273'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);

  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync('tests/sites/sunrise-bakery-wp.zip')]), 'sunrise-bakery-wp.zip');
  const { id } = await (await fetch(`${API}/api/jobs`, { method: 'POST', body: form })).json();
  const job = () => get(`${API}/api/jobs/${id}`);
  await waitFor('job end', async () => ['done', 'error'].includes((await job()).status.state));
  let j = await job();
  ok('job is done, not error', j.status.state === 'done', j.status.error || '');
  ok('warning and reason', j.status.warnings.some((w) => w.startsWith('React site: Something went wrong')), j.result?.react?.failReason);
  for (const url of ['download/report', 'download/fixed-site', 'preview/before.png']) {
    const res = await fetch(`${API}/api/jobs/${id}/${url}`);
    ok(`${url} is delivered`, res.status === 200, String(res.status));
  }

  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(`${APP}/app/${id}`);
  await page.getByText('Done with a warning').waitFor();
  const card = page.locator('section[aria-labelledby="rc-h"]');
  ok('checks card: reason and Retry', /React site was not made/.test(await card.innerText()) && (await card.getByRole('button', { name: 'Retry React site' }).count()) === 1);
  ok('no other Retry or rebuild button', (await page.getByRole('button', { name: /retry|rebuild/i }).count()) === 1);
  await page.getByRole('tab', { name: 'React site' }).click();
  const panel = page.getByRole('tabpanel');
  ok('React tab: reason and Retry', /forced failure/.test(await panel.innerText()) && (await panel.getByRole('button', { name: 'Retry React site' }).count()) === 1);
  await page.screenshot({ path: path.join(OUT, '4-react-failed.png'), fullPage: true });

  fs.rmSync(FLAG); // the cause is gone
  await card.getByRole('button', { name: 'Retry React site' }).click();
  await card.getByRole('button', { name: 'Rebuild with the other theme' }).waitFor({ timeout: 300000 });
  j = await job();
  ok('Retry makes the site', j.result.react.checks.build === 'pass' && !j.result.react.failReason && !!j.result.reactZip, JSON.stringify(j.result.react.checks));
  ok('the React warning is gone', !j.status.warnings.some((w) => w.startsWith('React site:')), j.status.warnings.join(' | '));
  ok('improvement recorded', j.result.react.improvements.join() === 'table 1: first row made the header row');
  await page.getByRole('tab', { name: 'React site' }).click();
  await sleep(1000);
  await page.screenshot({ path: path.join(OUT, '5-react-retried.png'), fullPage: true });
} catch (e) {
  ok('test run', false, e.message.slice(0, 300));
} finally {
  await browser?.close();
  for (const p of [api, web]) if (p) stop(p);
  await sleep(1000);
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
