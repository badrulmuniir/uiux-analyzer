// npm run test:auth -> Google sign-in and private jobs. Uses DATABASE_URL_TEST only, and empties it (same rules as
// test:db). Own server (3105) and web (5277), throw-away jobs folders, fake Google values, SKIP_FIX=1. Google itself is
// never called: sessions come from the test login.
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import pg from 'pg';
import { chromium } from 'playwright';
import { signInUser } from '../lib/auth/users.mjs';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:auth not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
const DB_NAME = decodeURIComponent(new URL(URL_TEST).pathname.slice(1));
if (!/^[A-Za-z0-9_]+_test$/.test(DB_NAME)) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const OUT = path.resolve('tests/.out-pick/auth');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-auth-test-'));
const JOBS = path.join(TMP, 'jobs');
const API = 'http://localhost:3105';
const APP = 'http://localhost:5277';
const FAKE = { GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: randomBytes(32).toString('base64url'), FRONTEND_URL: APP, GOOGLE_REDIRECT_URI: `${API}/auth/google/callback` };
const NOT_YOURS = 'Job not found';
const GONE_JOB = 'This job does not exist (it may have been deleted after 24 hours).';
const GONE_FILES = 'The files for this job are no longer available (deleted after 24 hours).';
// every setting is given here, so none from .env reaches a child process
const env = (extra) => {
  const e = { ...process.env, PORT: '3105', API_PORT: '3105', SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ARCWISE_TEST_LOGIN: '', NODE_ENV: '', ...FAKE, ...extra };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  return e;
};
const on = { JOBS_DIR: JOBS, DATABASE_URL: URL_TEST, ARCWISE_DB: '1', ARCWISE_AUTH: '1', ARCWISE_TEST_LOGIN: '1' };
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
const node = (args, extra) => spawnSync(process.execPath, args, { env: env(extra), encoding: 'utf8' });

let server, web, browser, db;
const startServer = async (extra) => {
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env(extra), stdio: 'ignore' });
  await waitFor('server', async () => (await fetch(`${API}/api/settings`)).ok, 60000, 200);
};
const call = async (p, { as, method = 'GET', body, headers = {} } = {}) => {
  const json = body && !(body instanceof FormData);
  const res = await fetch(API + p, { method, redirect: 'manual', headers: { ...(as && { Cookie: as }), ...(json && { 'Content-Type': 'application/json' }), ...headers }, body: json ? JSON.stringify(body) : body });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text, headers: res.headers };
};
const login = async (email) => {
  const res = await call('/auth/test-login', { method: 'POST', body: { email } });
  const set = res.headers.getSetCookie().find((c) => c.startsWith('arcwise_session='));
  return { id: res.data.id, cookie: set.split(';')[0], set };
};
const zipBytes = () => { const zip = new AdmZip(); zip.addLocalFolder('tests/fixtures/v3/tiny'); return zip.toBuffer(); };
const upload = async (as, name, route = '/api/jobs') => {
  const form = new FormData();
  form.append('file', new Blob([zipBytes()]), name);
  form.append('template', 'sidebar');
  return call(route, { as, method: 'POST', body: form });
};
const finished = (as, id) => waitFor(`job ${id}`, async () => { const j = (await call(`/api/jobs/${id}`, { as })).data; return ['done', 'error'].includes(j.status?.state) && j; });
const routes = (id) => [
  ['GET', `/api/jobs/${id}`], ['DELETE', `/api/jobs/${id}`], ['GET', `/api/jobs/${id}/previews`], ['POST', `/api/jobs/${id}/previews`],
  ['GET', `/api/jobs/${id}/preview/sidebar/`], ['POST', `/api/jobs/${id}/start`], ['POST', `/api/jobs/${id}/rebuild`],
  ['GET', `/api/jobs/${id}/download/react-site`], ['GET', `/api/jobs/${id}/download/fixed-site`], ['GET', `/api/jobs/${id}/download/report`],
  ['GET', `/api/jobs/${id}/preview/before.png`], ['GET', `/api/jobs/${id}/preview/react.png`],
];
const allAnswer = async (list, as, check) => {
  const wrong = [];
  for (const [method, p] of list) { const r = await call(p, { as, method }); if (!check(r)) wrong.push(`${method} ${p} ${r.status}`); }
  return wrong;
};

try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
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
  const migrated = node(['db/migrate.mjs'], { DATABASE_URL: URL_TEST });
  ok('migration 002 adds sessions', migrated.status === 0 && migrated.stdout.includes('002_sessions.sql'), migrated.stdout + migrated.stderr);

  await startServer(on);

  // ---- no session
  const list = [['GET', '/api/jobs'], ['DELETE', '/api/jobs'], ['POST', '/api/jobs'], ['POST', '/api/drafts'], ...routes('aaaaaaaaaa')];
  let wrong = await allAnswer(list, null, (r) => r.status === 401);
  ok('no session: 401 on every job route', wrong.length === 0, wrong.join('; '));
  wrong = await allAnswer(list, 'arcwise_session=made-up', (r) => r.status === 401);
  ok('a made-up cookie: 401 on every job route', wrong.length === 0, wrong.join('; '));
  ok('no session: /api/me is 401', (await call('/api/me')).status === 401);

  // ---- sessions
  const a = await login('a@example.com');
  const b = await login('b@example.com');
  const me = await call('/api/me', { as: a.cookie });
  ok('/api/me gives id, email, name, avatar_url', me.status === 200 && me.data.id === a.id && me.data.email === 'a@example.com' && Object.keys(me.data).join() === 'id,email,name,avatar_url', me.text);
  ok('cookie: httpOnly, sameSite lax, 30 days, not secure outside production', /HttpOnly/i.test(a.set) && /SameSite=Lax/i.test(a.set) && /Max-Age=2592000/.test(a.set) && !/; Secure/i.test(a.set));
  const stored = (await db.query("SELECT id_hash, expires_at - created_at > interval '29 days' AS long FROM sessions WHERE user_id = $1", [a.id])).rows;
  ok('the table holds a hash, not the cookie, for 30 days', stored.length === 1 && stored[0].long && !a.cookie.includes(stored[0].id_hash), '');
  ok('a change sent from another page is refused', (await call('/api/jobs', { as: a.cookie, method: 'DELETE', headers: { Origin: 'http://localhost:9999' } })).status === 403);

  // ---- private jobs
  const mine = (await upload(a.cookie, 'a.zip')).data.id;
  await finished(a.cookie, mine);
  const owner = async (id) => (await db.query('SELECT user_id FROM jobs WHERE id = $1', [id])).rows[0]?.user_id;
  ok('a new job belongs to the signed-in user', await owner(mine) === a.id);
  ok('the owner opens, lists and downloads it', (await call(`/api/jobs/${mine}`, { as: a.cookie })).status === 200 && (await call('/api/jobs', { as: a.cookie })).data.map((j) => j.id).join() === mine
    && (await call(`/api/jobs/${mine}/download/fixed-site`, { as: a.cookie })).status === 200 && (await call(`/api/jobs/${mine}/preview/before.png`, { as: a.cookie })).status === 200);
  const none = await call('/api/jobs/zzzzzzzzzz', { as: b.cookie });
  wrong = await allAnswer(routes(mine), b.cookie, (r) => r.status === 404 && r.data?.error === NOT_YOURS);
  ok('another user gets 404 on every route, like a job that does not exist', none.status === 404 && none.data.error === NOT_YOURS && wrong.length === 0, wrong.join('; '));
  ok('and does not see it in the list', (await call('/api/jobs', { as: b.cookie })).data.length === 0);
  const bDelete = await call('/api/jobs', { as: b.cookie, method: 'DELETE' });
  ok('their delete all leaves it', bDelete.data.deleted === 0 && fs.existsSync(path.join(JOBS, mine)) && await owner(mine) === a.id, bDelete.text);

  // ---- drafts, and the previews in the real app
  web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5277'], { cwd: 'web', env: env({}), stdio: 'ignore' });
  await waitFor('web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();
  const context = await browser.newContext();
  const [name, value] = b.cookie.split('=');
  await context.addCookies([{ name, value, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  const assets = [];
  page.on('response', (r) => { if (/\/preview\/(floatbar|sidebar|bigname)\//.test(r.url())) assets.push([r.status(), new URL(r.url()).pathname]); });
  await page.goto(`${APP}/app`);
  await page.locator('input[type=file]').setInputFiles({ name: 'draft.zip', mimeType: 'application/zip', buffer: zipBytes() });
  await page.getByRole('button', { name: 'Upload and start Agent 1' }).click();
  for (const n of [2, 3, 4]) await page.getByRole('button', { name: `Start Agent ${n}` }).click({ timeout: 300000 });
  await page.getByRole('link', { name: 'Pick a template' }).click({ timeout: 300000 });
  await waitFor('preview frames', async () => {
    let drawn = 0;
    for (const f of page.frames()) if (/\/preview\//.test(f.url()) && await f.locator('h1, h2').count().catch(() => 0)) drawn++;
    return drawn === 3;
  }, 400000, 1000).catch(() => {});
  await sleep(1500);
  const signed = assets.filter(([, p]) => p.includes('/k/'));
  ok('signed in: the three previews load with their scripts and styles', new Set(signed.filter(([s, p]) => s === 200 && p.endsWith('.js')).map(([, p]) => p.split('/')[5])).size === 3 && assets.every(([s]) => s < 400),
    JSON.stringify(assets.filter(([s]) => s >= 400).slice(0, 4)));
  await page.screenshot({ path: path.join(OUT, 'previews.png') });
  const draft = fs.readdirSync(JOBS).find((d) => d !== mine);
  ok('a draft belongs to its uploader only', (await call(`/api/jobs/${draft}/previews`, { as: b.cookie })).status === 200 && (await call(`/api/jobs/${draft}/previews`, { as: a.cookie })).status === 404);
  const jsPath = signed.find(([s, p]) => s === 200 && p.endsWith('.js'))?.[1];
  ok('a signed preview address cannot be altered or reused for another job', !!jsPath && (await call(jsPath)).status === 200
    && (await call(jsPath.replace(/\/k\/\d/, '/k/9'))).status === 404 && (await call(jsPath.replace(draft, mine))).status === 404);

  // ---- delete all
  const theirs = (await upload(b.cookie, 'b.zip')).data.id;
  await finished(b.cookie, theirs);
  const aDelete = await call('/api/jobs', { as: a.cookie, method: 'DELETE' });
  ok('delete all removes only my jobs and files', aDelete.data.deleted === 1 && !fs.existsSync(path.join(JOBS, mine)) && await owner(mine) === undefined
    && fs.existsSync(path.join(JOBS, theirs)) && fs.existsSync(path.join(JOBS, draft)) && await owner(theirs) === b.id, aDelete.text);

  // ---- claim-jobs
  await db.query('UPDATE jobs SET user_id = NULL WHERE id = $1', [theirs]); // as a job from before sign-in
  fs.writeFileSync(path.join(JOBS, theirs, 'meta.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(JOBS, theirs, 'meta.json'), 'utf8')), userId: undefined }));
  ok('a job without an owner is nobody\'s', (await call(`/api/jobs/${theirs}`, { as: b.cookie })).status === 404);
  const one = node(['db/claim-jobs.mjs', 'A@example.com'], { DATABASE_URL: URL_TEST });
  const two = node(['db/claim-jobs.mjs', 'a@example.com'], { DATABASE_URL: URL_TEST });
  ok('claim-jobs gives ownerless jobs to the user', one.status === 0 && /Gave 1 job /.test(one.stdout) && await owner(theirs) === a.id && (await call(`/api/jobs/${theirs}`, { as: a.cookie })).status === 200, one.stdout + one.stderr);
  ok('claim-jobs is safe to run twice', two.status === 0 && /Gave 0 jobs/.test(two.stdout) && await owner(theirs) === a.id, two.stdout + two.stderr);
  ok('claim-jobs for an unknown email changes nothing', node(['db/claim-jobs.mjs', 'nobody@example.com'], { DATABASE_URL: URL_TEST }).status === 1);

  // ---- logout and expiry
  const a2 = await login('a@example.com');
  const out = await call('/auth/logout', { as: a.cookie, method: 'POST' });
  ok('logout ends that session and deletes its row', out.status === 204 && (await call('/api/me', { as: a.cookie })).status === 401 && (await call('/api/jobs', { as: a.cookie })).status === 401
    && (await call('/api/me', { as: a2.cookie })).status === 200 && Number((await db.query('SELECT count(*) FROM sessions WHERE user_id = $1', [a.id])).rows[0].count) === 1);
  await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [a.id]);
  ok('an expired session is rejected', (await call('/api/me', { as: a2.cookie })).status === 401 && (await call('/api/jobs', { as: a2.cookie })).status === 401);

  // ---- Google: the way out, and a callback that must be refused
  const start = await call('/auth/google');
  const to = new URL(start.headers.get('location'));
  const flow = start.headers.getSetCookie().find((c) => c.startsWith('arcwise_oauth='));
  const q = to.searchParams;
  ok('sign-in goes to Google with PKCE, state and nonce', start.status === 302 && to.hostname === 'accounts.google.com' && q.get('scope') === 'openid email profile' && q.get('code_challenge_method') === 'S256'
    && !!q.get('code_challenge') && !!q.get('state') && !!q.get('nonce') && q.get('redirect_uri') === FAKE.GOOGLE_REDIRECT_URI && /HttpOnly/i.test(flow) && /SameSite=Lax/i.test(flow));
  const flowCookie = flow.split(';')[0];
  const sessions = async () => Number((await db.query('SELECT count(*) FROM sessions')).rows[0].count);
  const before = await sessions();
  const callback = (query, as) => call(`/auth/google/callback?${query}`, { as });
  ok('callback: a wrong state is rejected', (await callback('state=wrong&code=x', flowCookie)).status === 400);
  ok('callback: no cookie is rejected', (await callback(`state=${q.get('state')}&code=x`)).status === 400);
  ok('callback: an altered cookie is rejected', (await callback(`state=${q.get('state')}&code=x`, `${flowCookie}x`)).status === 400);
  const denied = await callback(`state=${q.get('state')}&error=access_denied`, flowCookie);
  ok('callback: an account that is not allowed goes to the login page', denied.status === 302 && denied.headers.get('location') === `${APP}/login?error=not_allowed`, `${denied.status}`);
  ok('none of these made a session', await sessions() === before);

  // ---- finding the user (what the callback does with a verified account)
  const g = { sub: 'g-1', email: 'New@Example.com', name: 'New Person', picture: 'https://example.com/p.png' };
  const first = await signInUser(db, g);
  const again = await signInUser(db, { ...g, name: 'Renamed' });
  const row = (await db.query('SELECT * FROM users WHERE id = $1', [first])).rows[0];
  ok('a new account is created, then found by google_sub', first === again && row.email === 'new@example.com' && row.name === 'Renamed' && row.avatar_url === g.picture && row.last_login_at !== null);
  const known = (await db.query("INSERT INTO users (email) VALUES ('known@example.com') RETURNING id")).rows[0].id;
  ok('a user known by email is linked to the Google account', await signInUser(db, { sub: 'g-2', email: 'known@example.com' }) === known);
  ok('another Google account with the same email is refused', await signInUser(db, { sub: 'g-3', email: 'known@example.com' }) === null);

  // ---- files removed: the new message; no job at all: the old one
  const c = await login('a@example.com');
  await stop(server);
  const metaFile = path.join(JOBS, theirs, 'meta.json');
  fs.writeFileSync(metaFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(metaFile, 'utf8')), createdAt: new Date(Date.now() - 25 * 3600e3).toISOString() }));
  await startServer(on);
  const gone = await call(`/api/jobs/${theirs}/download/fixed-site`, { as: c.cookie });
  ok('a download of removed files says so', gone.status === 404 && gone.data.error === GONE_FILES, gone.text);
  const [n2, v2] = c.cookie.split('=');
  await context.addCookies([{ name: n2, value: v2, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${APP}/app/${theirs}`);
  await page.locator('.scores').waitFor();
  const text = await page.locator('body').innerText();
  ok('the result page says the files are gone', text.includes(GONE_FILES) && !text.includes(GONE_JOB));
  await page.goto(`${APP}/app/zzzzzzzzzz`);
  await page.getByRole('heading', { name: 'Job not found' }).waitFor();
  ok('a job that does not exist keeps its message', (await page.locator('body').innerText()).includes(GONE_JOB));
  await browser.close();
  await stop(web);
  await stop(server);

  // ---- test login off
  const enabled = { ...on };
  delete enabled.ARCWISE_TEST_LOGIN;
  await startServer(enabled);
  ok('test-login is 404 when not enabled', (await call('/auth/test-login', { method: 'POST', body: { email: 'x@example.com' } })).status === 404);
  await stop(server);
  await startServer({ ...on, NODE_ENV: 'production' });
  ok('test-login is 404 in production', (await call('/auth/test-login', { method: 'POST', body: { email: 'x@example.com' } })).status === 404);
  ok('production cookies are secure', (await call('/auth/google')).headers.getSetCookie().every((v) => /; Secure/i.test(v)));
  await stop(server);
  const noSecret = node(['server/index.mjs'], { ...on, SESSION_SECRET: '' });
  ok('sign-in without SESSION_SECRET: the server says so and stops', noSecret.status === 1 && /SESSION_SECRET/.test(noSecret.stderr), noSecret.stderr);

  // ---- ARCWISE_AUTH unset, and set only in a .env file for a test server
  const envFile = path.join(TMP, 'auth.env');
  fs.writeFileSync(envFile, 'ARCWISE_AUTH=1\n');
  for (const [label, extra] of [['ARCWISE_AUTH unset', {}], ['ARCWISE_AUTH only in .env, own jobs folder', { ARCWISE_AUTH: undefined, DOTENV_CONFIG_PATH: envFile }]]) {
    const FILES = path.join(TMP, label.replace(/\W+/g, '-'));
    await startServer({ JOBS_DIR: FILES, ARCWISE_TEST_LOGIN: '1', ...extra });
    const id = (await upload(null, 'open.zip')).data.id;
    const job = await finished(null, id);
    ok(`${label}: a job runs, opens and is listed without signing in`, job.status.state === 'done' && (await call('/api/jobs')).data.some((j) => j.id === id) && (await call('/api/me')).status === 404
      && (await call('/auth/test-login', { method: 'POST', body: { email: 'x@example.com' } })).status === 404, job.status.error ?? '');
    ok(`${label}: delete all works`, (await call('/api/jobs', { method: 'DELETE' })).data.deleted === 1);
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
