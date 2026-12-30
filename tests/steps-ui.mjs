// npm run test:steps-ui -> the job page of a step-by-step job, by clicking: Start Agent N, Run again, Finish, Retry.
// Own server (3107) and web (5279), a throw-away jobs folder, fake fixes (no Claude API calls).
// Screenshots: tests/.out-pick/steps-ui/
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-steps-ui-'));
const OUT = path.resolve('tests/.out-pick/steps-ui');
const API = 'http://localhost:3107';
const APP = 'http://localhost:5279';
const JOBS = path.join(TMP, 'jobs');
const EDITS = path.join(TMP, 'edits.json');
const HTML = '<!doctype html><html><head><title>Shop</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Shop</h1><p>Fresh bread every day.</p><img src="a.png"><button></button></main></body></html>';
const GOOD = JSON.stringify({ edits: [
  { file: 'index.html', find: '<html>', replace: '<html lang="en">' },
  { file: 'index.html', find: '<img src="a.png">', replace: '<img src="a.png" alt="Shop front">' },
  { file: 'index.html', find: '<button></button>', replace: '<button type="button">Order</button>' },
] });
fs.writeFileSync(EDITS, GOOD);
const env = { ...process.env, PORT: '3107', API_PORT: '3107', JOBS_DIR: JOBS, SKIP_FIX: '', ANTHROPIC_API_KEY: '', ARCWISE_TEST_EDITS: EDITS, DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ARCWISE_TEST_LOGIN: '' };

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (what, fn, ms = 300000, every = 500) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};
const children = [];
const start = (args, cwd) => { const c = spawn(process.execPath, args, { cwd, env, stdio: 'ignore' }); children.push(c); return c; };
const stopAll = () => { // only what this test started
  for (const c of children) if (c.exitCode === null) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/t', '/f']); else c.kill(); }
};

let browser;
try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  start(['server/index.mjs']);
  start(['node_modules/vite/bin/vite.js', '--port', '5279', '--strictPort'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);

  const newJob = async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from(HTML));
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'shop.zip');
    form.append('mode', 'steps');
    return (await (await fetch(`${API}/api/jobs`, { method: 'POST', body: form })).json()).id;
  };
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ timeout: 300000 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const section = (name) => page.getByRole('button', { name: new RegExp(`^${name}`) }).and(page.locator('.sh'));
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  const axe = async (name) => {
    await page.waitForTimeout(700); // entrance animations
    const found = (await new AxeBuilder({ page }).analyze()).violations;
    ok(`axe, ${name}`, found.length === 0, found.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '));
  };
  const tabs = () => page.getByRole('tab').allInnerTexts().then((t) => t.join());

  // ---- the upload screen starts Agent 1
  const site = path.join(TMP, 'upload.zip');
  const zipped = new AdmZip();
  zipped.addFile('index.html', Buffer.from(HTML));
  zipped.writeZip(site);
  await page.goto(`${APP}/app`);
  await axe('upload screen');
  await page.locator('input[type=file]').setInputFiles(site);
  await button('Upload and start Agent 1').click();
  await page.waitForURL(/\/app\/[a-z0-9]{10}$/);
  await heading('Analysis result');
  const fromUi = page.url().split('/').pop();
  ok('upload opens the job, which waits after Agent 1', JSON.parse(fs.readFileSync(path.join(JOBS, fromUi, 'meta.json'), 'utf8')).mode === 'steps' && await button('Start Agent 2').count() === 1);
  ok('no preview build at upload', !fs.existsSync(path.join(JOBS, fromUi, 'preview')));

  // ---- one job, agent by agent
  const id = await newJob();
  await page.goto(`${APP}/app/${id}`);
  await heading('Analysis result');
  await shot('agent1-done');
  ok('after Agent 1: Start Agent 2, one result section', await button('Start Agent 2').count() === 1 && await page.locator('.sect').count() === 1);
  ok('the original is shown, without tabs', await page.locator('.fe-view img').count() === 1 && await page.getByRole('tab').count() === 0);
  await axe('after Agent 1');

  await button('Start Agent 2').click();
  await heading('Your score');
  ok('after Agent 2: the score', await page.locator('.sect').count() === 2 && /Score, 0 to 100\s*\d+/.test(await page.locator('#sect-2').innerText()));

  await button('Start Agent 3').click();
  await heading('What was fixed');
  ok('after Agent 3: Original and After fix, After fix shown', await tabs() === 'Original,After fix' && await page.getByRole('tab', { name: 'After fix' }).getAttribute('aria-selected') === 'true', await tabs());
  await shot('agent3-done');

  await button('Start Agent 4').click();
  await heading('Validation result');
  const checks = await page.locator('.checkl li').allInnerTexts();
  ok('after Agent 4: the three checks pass', checks.length === 3 && checks.every((t) => /Pass\s*$/.test(t)), checks.join(' | '));
  ok('Agent 4 offers the two choices', await button('Run again from Agent 2').count() === 1 && await button('Finish without new design').count() === 1);
  await shot('agent4-done');
  await axe('after Agent 4');
  await section('2 Score').click();
  ok('an earlier result can be opened', await page.locator('#sect-2').isVisible() && !(await page.locator('#sect-4').isVisible()));

  await button('Run again from Agent 2').click();
  await heading('Your score');
  ok('run again: back at Agent 2', await button('Start Agent 3').count() === 1 && await page.locator('.sect').count() === 2);
  for (const [n, title] of [[3, 'What was fixed'], [4, 'Validation result']]) { await button(`Start Agent ${n}`).click(); await heading(title); }
  await button('Finish without new design').click();
  await heading('Your fixed site is ready');
  await shot('finished-plain');
  ok('finished: Original and After fix, no React site', await tabs() === 'Original,After fix' && await page.getByText('React site', { exact: true }).count() === 0, await tabs());
  ok('finished: fixed site and report to download', await page.locator('a[href*="/download/fixed-site"]').count() > 0 && await page.locator('a[href*="/download/report"]').count() > 0 && await page.locator('a[href*="/download/react-site"]').count() === 0);
  await axe('finished without design');

  // ---- the template page after Agent 4, then Agent 5
  const built = await newJob();
  await page.goto(`${APP}/app/${built}/template`);
  await heading('Analysis result');
  ok('the template page only opens after Agent 4', page.url() === `${APP}/app/${built}`, page.url());
  for (const [n, title] of [[2, 'Your score'], [3, 'What was fixed'], [4, 'Validation result']]) { await button(`Start Agent ${n}`).click(); await heading(title); }
  await page.getByRole('link', { name: 'Pick a template', exact: true }).click();
  await heading('Pick a template for your new site');
  await waitFor('previews', async () => (await page.locator('.gallery iframe').count()) === 3 && (await page.locator('.gallery .pv-wait').count()) === 0);
  ok('template page: no step bar, no Back, "Build React site"', await page.locator('.stepbar').count() === 0 && await button('Back').count() === 0 && await button('Build React site').count() === 1);
  ok('the file row names the zip and its pages', /shop\.zip\s*·\s*1 page(?! found)/.test(await page.locator('.filerow').innerText()));
  await page.getByRole('button', { name: /^Sidebar: / }).click();
  await button('Close preview').click();
  await page.getByRole('radio', { name: /^Garden/ }).check({ force: true });
  await shot('template');
  await axe('template page');
  await button('Build React site').click();
  await heading('Building the React site');
  ok('Agent 5 runs, with its three lines', await page.locator('.run-lines li').count() === 3 || await page.getByRole('heading', { level: 1, name: 'Your site is ready' }).count() === 1);
  await heading('Your site is ready');
  const meta = JSON.parse(fs.readFileSync(path.join(JOBS, built, 'meta.json'), 'utf8'));
  ok('the server holds the choice', meta.template === 'sidebar' && meta.colours === 'garden', `${meta.template} ${meta.colours}`);
  await waitFor('tabs', async () => (await page.getByRole('tab').count()) === 3, 20000).catch(() => {});
  ok('done: Original, After fix and React site', await tabs() === 'Original,After fix,React site' && await page.locator('a[href*="/download/react-site"]').count() === 1, await tabs());
  await shot('finished-design');

  // ---- an agent fails, then is retried
  const fragile = await newJob();
  await page.goto(`${APP}/app/${fragile}`);
  await heading('Analysis result');
  await button('Start Agent 2').click();
  await heading('Your score');
  fs.writeFileSync(EDITS, 'not JSON: the stand-in for the model fails');
  await button('Start Agent 3').click();
  await heading('Agent 3 could not finish');
  await shot('agent3-failed');
  ok('a failure says why and keeps the results', (await page.getByRole('alert').first().innerText()).length > 0 && await page.locator('.sect').count() === 2 && await button('Retry this agent').count() === 1);
  await axe('Agent 3 failed');
  fs.writeFileSync(EDITS, GOOD);
  await button('Retry this agent').click();
  await heading('What was fixed');
  ok('retry: Agent 3 finishes, the job goes on', await button('Start Agent 4').count() === 1);

  // ---- closed sidebar and phone width
  await button('Toggle step sidebar').click();
  await page.mouse.move(700, 500);
  await page.evaluate(() => document.activeElement.blur()); // focus inside keeps it open, as hover does
  await page.waitForTimeout(500);
  const mini = await button('Start Agent 4').boundingBox();
  ok('closed sidebar: the step button is a small circle', mini && mini.width <= 40 && mini.x < 56, JSON.stringify(mini));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(500);
  ok('360px: no sideways scroll, the button is there', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && (await button('Start Agent 4').boundingBox()).width > 100);
  await shot('phone');
  await page.screenshot({ path: path.join(OUT, 'phone-full.png'), fullPage: true });
  await axe('360px');

  // ---- retry limit on the page
  await page.setViewportSize({ width: 1280, height: 900 });
  const spent = await newJob();
  await page.goto(`${APP}/app/${spent}`);
  await heading('Analysis result');
  await button('Start Agent 2').click();
  await heading('Your score');
  const spentMeta = path.join(JOBS, spent, 'meta.json');
  fs.writeFileSync(spentMeta, JSON.stringify({ ...JSON.parse(fs.readFileSync(spentMeta, 'utf8')), retries: { 3: 3 } }));
  fs.writeFileSync(EDITS, 'not JSON: the stand-in for the model fails');
  await button('Start Agent 3').click();
  await heading('Agent 3 could not finish');
  ok('retry limit: no Retry button, the page says why', await button('Retry this agent').count() === 0
    && await page.getByText('This agent has been retried 3 times, the most for one job.').count() === 1 && await button('Try another site').count() === 1);
  await shot('retry-limit');
  await axe('retry limit');
  fs.writeFileSync(EDITS, GOOD);
  ok('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  ok('test run', false, e.stack.slice(0, 600));
}
await browser?.close();
stopAll();
await sleep(1000);
fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
