// npm run test:upload -> the upload size limit (MAX_UPLOAD_MB), on the server and on the upload screen. Own server (3107)
// and web (5279), throw-away jobs folders, no database, no sign-in, SKIP_FIX=1.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { chromium } from 'playwright';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-upload-test-'));
const API = 'http://localhost:3107';
const APP = 'http://localhost:5279';
// the other two limits start as not set too
Object.assign(process.env, { MAX_ZIP_FILES: '', MAX_UNPACKED_MB: '' });
// an empty value counts as not set, and keeps .env from filling it in
const env = (extra) => ({ ...process.env, PORT: '3107', API_PORT: '3107', SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', MAX_UPLOAD_MB: '', ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(200); }
};
const stop = async (p) => { // only what this test started
  if (!p || p.exitCode !== null) return;
  const gone = new Promise((r) => p.once('exit', r));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']); else p.kill();
  await gone;
};

// a zip of about `mb` MB: a page, and random bytes that do not compress
const zipOf = (mb, name) => {
  const zip = new AdmZip();
  zip.addFile('index.html', Buffer.from('<!doctype html><html lang="en"><title>Small site</title><main><h1>Small site</h1></main></html>'));
  if (mb) zip.addFile('photo.bin', randomBytes(mb * 1048576));
  const file = path.join(TMP, name);
  fs.writeFileSync(file, zip.toBuffer());
  return file;
};
// a zip with this many files, the first of them the page
const zipWith = (count) => {
  const zip = new AdmZip();
  zip.addFile('index.html', Buffer.from('<!doctype html><html lang="en"><title>Small site</title><main><h1>Small site</h1></main></html>'));
  for (let i = 1; i < count; i++) zip.addFile(`f${i}.txt`, Buffer.from('x'));
  const file = path.join(TMP, `${count}-files.zip`);
  fs.writeFileSync(file, zip.toBuffer());
  return file;
};
const send = async (route, file) => {
  const body = new FormData();
  body.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const res = await fetch(API + route, { method: 'POST', body });
  return { status: res.status, ...(await res.json()) };
};
const limit = async () => (await (await fetch(`${API}/api/settings`)).json()).uploadLimitBytes;

let server, web, browser;
const startServer = async (jobs, extra) => {
  await stop(server);
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env({ JOBS_DIR: path.join(TMP, jobs), ...extra }), stdio: 'ignore' });
  await waitFor('server', async () => (await fetch(`${API}/api/settings`)).ok);
};

try {
  const small = zipOf(0, 'small.zip');
  const two = zipOf(2, 'two.zip');
  const huge = zipOf(51, 'big.zip'); // made up front: making it later leaves an open connection to go stale
  const [three, six, full, over] = [3, 6, 500, 501].map(zipWith);

  // ---- MAX_ZIP_FILES=5
  await startServer('files', { MAX_ZIP_FILES: '5' });
  const many = await send('/api/drafts', six);
  ok('files 5: a zip with 6 files is rejected', many.status === 400 && many.error === 'The zip has more than 5 files', `${many.status} ${many.error}`);
  ok('files 5: nothing is written for it', fs.readdirSync(path.join(TMP, 'files')).length === 0);
  const few = await send('/api/drafts', three);
  ok('files 5: a zip with 3 files is accepted', few.status === 201, `${few.status} ${few.error ?? ''}`);

  // ---- MAX_UNPACKED_MB=1
  await startServer('unpacked', { MAX_UNPACKED_MB: '1' });
  const wide = await send('/api/drafts', two);
  ok('unpacked 1: a zip that unpacks to 2 MB is rejected', wide.status === 400 && wide.error === 'The zip is too large when unpacked', `${wide.status} ${wide.error}`);

  // ---- MAX_UPLOAD_MB=1
  await startServer('one', { MAX_UPLOAD_MB: '1' });
  ok('limit 1: the settings give 1 MB', await limit() === 1048576);
  for (const route of ['/api/drafts', '/api/jobs']) {
    const r = await send(route, two);
    ok(`limit 1: ${route} rejects a 2 MB zip`, r.status === 413 && r.error === 'That file is 2.0 MB. The limit is 1 MB.', `${r.status} ${r.error}`);
  }
  ok('limit 1: nothing is written for a rejected zip', fs.readdirSync(path.join(TMP, 'one')).length === 0);
  const taken = await send('/api/drafts', small);
  ok('limit 1: a small zip is accepted', taken.status === 201 && Boolean(taken.id), `${taken.status}`);

  if (await fetch(APP).then(() => true, () => false)) throw new Error(`${APP} is already in use`);
  web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5279'], { cwd: 'web', env: env({}), stdio: 'ignore' });
  await waitFor('web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(90000); // the first load waits for Vite to prepare the app
  await page.goto(`${APP}/app`);
  await page.getByText('Up to 1 MB.').waitFor();
  ok('limit 1: the upload screen says Up to 1 MB', true);
  await page.locator('input[type=file]').setInputFiles(two);
  const alert = await page.getByRole('alert').innerText();
  ok('limit 1: the upload screen rejects a 2 MB zip', alert === 'That file is 2.0 MB. The limit is 1 MB.', alert);
  await page.locator('input[type=file]').setInputFiles(small);
  await page.getByText('small.zip (').waitFor();
  ok('limit 1: the upload screen takes a small zip', await page.getByRole('alert').count() === 0);
  await page.goto(`${APP}/app/settings`);
  await page.getByText('1 MB', { exact: true }).waitFor();
  ok('limit 1: Settings shows 1 MB', true);

  // ---- not set: 50 MB
  await startServer('unset', {});
  ok('not set: the settings give 50 MB', await limit() === 50 * 1048576);
  const mid = await send('/api/drafts', two);
  ok('not set: a 2 MB zip is accepted', mid.status === 201, `${mid.status} ${mid.error ?? ''}`);
  const big = await send('/api/drafts', huge);
  ok('not set: a 51 MB zip is rejected', big.status === 413 && big.error === 'That file is 51.0 MB. The limit is 50 MB.', `${big.status} ${big.error}`);
  const most = await send('/api/drafts', full);
  ok('not set: a zip with 500 files is accepted', most.status === 201, `${most.status} ${most.error ?? ''}`);
  const extra = await send('/api/drafts', over);
  ok('not set: a zip with 501 files is rejected', extra.status === 400 && extra.error === 'The zip has more than 500 files', `${extra.status} ${extra.error}`);
  await page.goto(`${APP}/app`);
  await page.getByText('Up to 50 MB.').waitFor();
  ok('not set: the upload screen says Up to 50 MB', true);
} catch (e) {
  ok(`the test ran to the end: ${e.message.split('\n')[0]}`, false);
} finally {
  await browser?.close();
  await stop(web);
  await stop(server);
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
