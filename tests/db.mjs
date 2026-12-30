// npm run test:db -> job records in PostgreSQL. Uses DATABASE_URL_TEST only, and empties it: the database name must end
// in _test and must not be the DATABASE_URL one. Own server (3104) and web (5276), throw-away jobs folders, SKIP_FIX=1.
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import pg from 'pg';
import { chromium } from 'playwright';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:db not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
const DB_NAME = decodeURIComponent(new URL(URL_TEST).pathname.slice(1));
if (!/^[A-Za-z0-9_]+_test$/.test(DB_NAME)) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const OUT = path.resolve('tests/.out-pick/db');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-db-test-'));
const API = 'http://localhost:3104';
const APP = 'http://localhost:5276';
const GONE = 'The files for this job are no longer available (deleted after 24 hours).';
// DATABASE_URL is always given (empty = unset), so the one in .env never reaches a child process
const env = (extra) => ({ ...process.env, PORT: '3104', API_PORT: '3104', SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 400000, every = 500) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};
const stop = async (p) => { // only what this test started
  if (!p || p.exitCode !== null) return;
  const gone = new Promise((r) => p.once('exit', r));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']); else p.kill();
  await gone;
};
const get = async (url) => (await fetch(url)).json();
const node = (args, extra) => spawnSync(process.execPath, args, { env: env(extra), encoding: 'utf8' });

let server, web, browser, db;
const startServer = async (extra) => {
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env(extra), stdio: 'ignore' });
  await waitFor('server', async () => (await fetch(`${API}/api/settings`)).ok, 60000, 200);
};
const upload = async (name) => {
  const zip = new AdmZip();
  zip.addLocalFolder('tests/fixtures/v3/tiny');
  const form = new FormData();
  form.append('file', new Blob([zip.toBuffer()]), name);
  form.append('template', 'sidebar');
  return (await (await fetch(`${API}/api/jobs`, { method: 'POST', body: form })).json()).id;
};
const finished = (id) => waitFor(`job ${id}`, async () => { const j = await get(`${API}/api/jobs/${id}`); return ['done', 'error'].includes(j.status?.state) && j; });
const row = async (id) => (await db.query('SELECT * FROM jobs WHERE id = $1', [id])).rows[0];
const rows = async () => Number((await db.query('SELECT count(*) FROM jobs')).rows[0].count);

try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // ---- the test database: made if missing, then emptied
  const probe = new pg.Client({ connectionString: URL_TEST });
  try { await probe.connect(); await probe.end(); }
  catch (e) {
    if (e.code !== '3D000') stopHere(e.message);
    const admin = new pg.Client({ connectionString: Object.assign(new URL(URL_TEST), { pathname: '/postgres' }).href });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${DB_NAME}`);
    await admin.end();
  }
  db = new pg.Pool({ connectionString: URL_TEST });
  await db.query('DROP TABLE IF EXISTS admin_log, choices, sessions, jobs, users, schema_migrations');

  // ---- migrate
  const first = node(['db/migrate.mjs'], { DATABASE_URL: URL_TEST });
  ok('migrate makes the tables', first.status === 0 && /Applied: 001_users_jobs\.sql/.test(first.stdout), first.stdout + first.stderr);
  const again = node(['db/migrate.mjs'], { DATABASE_URL: URL_TEST });
  ok('migrate a second time changes nothing', again.status === 0 && /Nothing to apply/.test(again.stdout), again.stdout + again.stderr);
  const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((r) => r.table_name);
  ok('tables are users and jobs', tables.join() === 'admin_log,choices,jobs,schema_migrations,sessions,users', tables.join());

  const none = node(['server/index.mjs'], { DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none_test', JOBS_DIR: path.join(TMP, 'none'), ARCWISE_DB: '1' });
  ok('unreachable database: the server says so and stops', none.status === 1 && /Cannot use the database/.test(none.stderr) && !none.stderr.includes('postgres://'), none.stderr);

  // ---- a job through the API
  const JOBS = path.join(TMP, 'jobs');
  const dbEnv = { JOBS_DIR: JOBS, DATABASE_URL: URL_TEST, ARCWISE_DB: '1' };
  await startServer(dbEnv);
  const id = await upload('tiny.zip');
  const early = await row(id);
  ok('create: a record as soon as the job exists', early?.site_name === 'tiny.zip' && ['queued', 'running', 'done'].includes(early.status) && early.template === 'sidebar', JSON.stringify(early && [early.site_name, early.status]));
  const job = await finished(id);
  const r = await row(id);
  ok('status is updated', job.status.state === 'done' && r.status === 'done' && r.finished_at !== null && r.files_removed_at === null, `${job.status.state} ${r.status} ${job.status.error ?? ''}`);
  ok('scores and problem counts are saved', r.score_before === job.result.scoreBefore && r.score_after === null && r.score_react === job.result.reactScore && r.score_react !== null
    && r.problems_before === job.result.issuesFound && r.problems_after === null && r.problems_react === job.result.reactProblems,
    JSON.stringify([r.score_before, r.score_after, r.score_react, r.problems_before, r.problems_after, r.problems_react]));
  ok('template, colours and font are saved', r.template === 'sidebar' && !!r.colours && !!r.font, `${r.template} ${r.colours} ${r.font}`);
  const list = await get(`${API}/api/jobs`);
  ok('list comes from the records', list.length === 1 && list[0].id === id && list[0].name === 'tiny.zip' && list[0].state === 'done' && list[0].scoreBefore === r.score_before && !!list[0].createdAt, JSON.stringify(list));

  const resultFile = path.join(JOBS, id, 'result.json');
  const kept = fs.readFileSync(resultFile);
  fs.writeFileSync(resultFile, '{"scoreBefore":1}');
  ok('the result is read from the record, not the folder', (await get(`${API}/api/jobs/${id}`)).result.scoreBefore === r.score_before);
  fs.writeFileSync(resultFile, kept);
  ok('downloads work while the files are there', (await fetch(`${API}/api/jobs/${id}/download/fixed-site`)).status === 200);

  // ---- a user can own a job
  const user = (await db.query("INSERT INTO users (email, name) VALUES ('person@example.com', 'Example') RETURNING id, google_sub")).rows[0];
  await db.query("INSERT INTO users (email) VALUES ('other@example.com')"); // a second user with no google_sub
  await db.query('UPDATE jobs SET user_id = $1 WHERE id = $2', [user.id, id]);
  ok('users: google_sub may be empty, email is unique', user.google_sub === null && await db.query("INSERT INTO users (email) VALUES ('person@example.com')").then(() => false, () => true));

  // ---- the 24 hour rule
  await stop(server);
  const metaFile = path.join(JOBS, id, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  fs.writeFileSync(metaFile, JSON.stringify({ ...meta, createdAt: new Date(Date.now() - 25 * 3600e3).toISOString() }));
  await startServer(dbEnv);
  const old = await row(id);
  ok('after 24 h the files go and the record stays', !fs.existsSync(path.join(JOBS, id)) && old?.files_removed_at !== null && old.status === 'done' && old.score_before === r.score_before);
  ok('a copy of the folder never takes the owner away', old.user_id === user.id);
  const gone = await get(`${API}/api/jobs/${id}`);
  ok('the job still opens, marked as without files', !!gone.filesRemovedAt && gone.result?.scoreBefore === r.score_before && gone.meta.originalName === 'tiny.zip', JSON.stringify(Object.keys(gone)));
  const codes = await Promise.all(['download/fixed-site', 'download/react-site', 'download/report', 'preview/before.png'].map(async (p) => (await fetch(`${API}/api/jobs/${id}/${p}`)).status));
  ok('its downloads and screenshots answer 404', codes.every((c) => c === 404), codes.join());
  ok('it stays in the list', (await get(`${API}/api/jobs`)).some((j) => j.id === id));

  web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5276'], { cwd: 'web', env: env({}), stdio: 'ignore' });
  await waitFor('web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${APP}/app/${id}`);
  await page.locator('.scores').waitFor();
  const text = await page.locator('body').innerText();
  ok('the result page says the files are gone', text.includes(GONE) && text.includes('Problems: before and after'));
  ok('and offers no preview or download', await page.locator('a[href*="/download"]').count() === 0 && await page.locator('#pv-h').count() === 0 && await page.getByRole('button', { name: /Rebuild|Retry/ }).count() === 0);
  await page.screenshot({ path: path.join(OUT, 'files-removed.png'), fullPage: true });
  await browser.close();
  await stop(web);

  // ---- delete all
  const second = await upload('second.zip');
  await finished(second);
  const res = await (await fetch(`${API}/api/jobs`, { method: 'DELETE' })).json();
  ok('delete all removes records and files', res.deleted === 2 && await rows() === 0 && !fs.existsSync(path.join(JOBS, second)) && (await get(`${API}/api/jobs`)).length === 0, JSON.stringify(res));
  await stop(server);

  // ---- import a sample jobs folder
  const SAMPLE = path.join(TMP, 'sample');
  const make = (name, files) => {
    fs.mkdirSync(path.join(SAMPLE, name), { recursive: true });
    for (const [f, v] of Object.entries(files)) fs.writeFileSync(path.join(SAMPLE, name, f), typeof v === 'string' ? v : JSON.stringify(v));
  };
  const m = { originalName: 'old.zip', createdAt: '2026-01-02T03:04:05.000Z', entry: 'index.html' };
  const done = { state: 'done', scoreBefore: 40, updatedAt: '2026-01-02T03:05:00.000Z' };
  // an accepted fix, a job from before the React score existed
  make('aaaaaaaaaa', { 'meta.json': m, 'status.json': done, 'result.json': { scoreBefore: 40, scoreAfter: 90, fixSkipped: false, fixAccepted: true, issuesFound: 3, issuesRemaining: ['x'], finishedAt: '2026-01-02T03:05:00.000Z' } });
  make('bbbbbbbbbb', { 'meta.json': { ...m, originalName: 'nul.zip' }, 'result.json': { scoreBefore: 50, issues: [{ html: 'a\u0000b' }] } });
  make('cccccccccc', { 'meta.json': m, 'status.json': done });
  make('dddddddddd', { 'meta.json': m, 'result.json': '{ broken' });
  make('manual-run', { 'result.json': { scoreBefore: 1 } });
  const one = node(['db/import-jobs.mjs'], { DATABASE_URL: URL_TEST, JOBS_DIR: SAMPLE });
  ok('import makes the records', one.status === 0 && /Imported 2 new, updated 0, skipped 3\./.test(one.stdout), one.stdout + one.stderr);
  ok('import lists what it skipped', ['cccccccccc', 'dddddddddd', 'manual-run'].every((n) => one.stdout.includes(`skipped ${n}:`)), one.stdout);
  const two = node(['db/import-jobs.mjs'], { DATABASE_URL: URL_TEST, JOBS_DIR: SAMPLE });
  ok('import a second time adds nothing', two.status === 0 && /Imported 0 new, updated 2, skipped 3\./.test(two.stdout) && await rows() === 2, two.stdout + two.stderr);
  const a = await row('aaaaaaaaaa');
  ok('imported values', a.site_name === 'old.zip' && a.score_before === 40 && a.score_after === 90 && a.score_react === null && a.problems_before === 3 && a.problems_after === 1 && a.created_at.toISOString() === m.createdAt, JSON.stringify([a.score_after, a.problems_after]));

  // ---- DATABASE_URL unset, and a test server that did not ask for the database: files only
  const before = await rows();
  for (const [name, extra] of [['DATABASE_URL unset', {}], ['own jobs folder without ARCWISE_DB', { DATABASE_URL: URL_TEST }]]) {
    const FILES = path.join(TMP, name.replace(/\W+/g, '-'));
    await startServer({ JOBS_DIR: FILES, ...extra });
    const f = await upload('files.zip');
    const j = await finished(f);
    const l = await get(`${API}/api/jobs`);
    ok(`${name}: a job runs, is listed and opens`, j.status.state === 'done' && !j.filesRemovedAt && l.length === 1 && l[0].id === f, `${j.status.state} ${j.status.error ?? ''}`);
    const d = await (await fetch(`${API}/api/jobs`, { method: 'DELETE' })).json();
    ok(`${name}: delete all removes the files, the database is untouched`, d.deleted === 1 && !fs.existsSync(path.join(FILES, f)) && await rows() === before, JSON.stringify(d));
    await stop(server);
  }
} catch (e) {
  failed++;
  console.log(`FAIL stopped: ${e.message}`);
} finally {
  await browser?.close().catch(() => {});
  await stop(web);
  await stop(server);
  await db?.end().catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `${failed} check(s) failed` : 'all passed');
process.exit(failed ? 1 : 0);
