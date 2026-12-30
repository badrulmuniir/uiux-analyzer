// npm run test:admin -> the Admin area on the server: the migration, who is an admin, and the users list with block and
// unblock. Uses only DATABASE_URL_TEST (which it empties), stand-in jobs with no fixes, and no Google or Claude calls.
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:admin not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
if (!/^[A-Za-z0-9_]+_test$/.test(decodeURIComponent(new URL(URL_TEST).pathname.slice(1)))) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-admin-test-'));
const JOBS = path.join(TMP, 'jobs');
const API = 'http://localhost:3108';
const APP = 'http://localhost:5280';
const FAKE = { GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: randomBytes(32).toString('base64url'), FRONTEND_URL: APP, GOOGLE_REDIRECT_URI: `${API}/auth/google/callback` };
// every setting is given here, so none from .env reaches a child process
const env = (extra) => ({ ...process.env, PORT: '3108', SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ARCWISE_TEST_LOGIN: '', ADMIN_EMAILS: '', NODE_ENV: '', ...FAKE, ...extra });
const on = { JOBS_DIR: JOBS, DATABASE_URL: URL_TEST, ARCWISE_DB: '1', ARCWISE_AUTH: '1', ARCWISE_TEST_LOGIN: '1' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 120000, every = 200) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};

let server, db;
const stopServer = async () => {
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server.once('exit', r));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']); else server.kill(); // only what this test started
  await gone;
};
const startServer = async (extra) => {
  await stopServer();
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env(extra), stdio: 'ignore' });
  await waitFor('server', async () => (await fetch(`${API}/api/settings`)).ok, 60000);
};
const run = (args, extra) => spawnSync(process.execPath, args, { env: env(extra), encoding: 'utf8', timeout: 60000 });
const call = async (p, { as, method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(API + p, { method, redirect: 'manual', headers: { ...(as && { Cookie: as }), ...(body && { 'Content-Type': 'application/json' }), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text, headers: res.headers };
};
const sql = async (text, values) => (await db.query(text, values)).rows;
const refused = (text) => db.query(text).then(() => false, () => true);

try {
  // ---- migration
  db = new pg.Client({ connectionString: URL_TEST });
  await db.connect();
  await db.query('DROP TABLE IF EXISTS admin_log, choices, sessions, jobs, users, schema_migrations');
  const migrated = run(['db/migrate.mjs'], { DATABASE_URL: URL_TEST });
  ok('migration 003 adds the admin columns and tables', migrated.status === 0 && migrated.stdout.includes('003_admin.sql'), migrated.stdout + migrated.stderr);
  const [person] = await sql("INSERT INTO users (email) VALUES ('old@example.com') RETURNING role, blocked_at, ai_runs");
  ok('a user starts as a plain, unblocked user with 0 AI runs', person.role === 'user' && person.blocked_at === null && person.ai_runs === 0, JSON.stringify(person));
  ok('only user and admin are roles', await refused("UPDATE users SET role = 'owner'"));
  ok('a template that needs review cannot be shown', await refused("INSERT INTO choices (kind, key, shown, status) VALUES ('template', 'u-1', true, 'needs_review')"));
  ok('a built-in override needs no status', !(await refused("INSERT INTO choices (kind, key, shown) VALUES ('font', 'strong', false)")));

  // ---- a database that is behind is refused at start
  await db.query('ALTER TABLE jobs DROP COLUMN ai_runs');
  const behind = run(['server/index.mjs'], on);
  ok('without the migration the server stops and says what to run', behind.status === 1 && /npm run db:migrate/.test(behind.stderr) && !behind.stderr.includes('postgres://'), behind.stderr);
  await db.query('ALTER TABLE jobs ADD COLUMN ai_runs integer');

  // ---- who is an admin
  const ADMINS = 'Boss@Example.com, second@example.com';
  await startServer({ ...on, ADMIN_EMAILS: ADMINS });
  const login = async (email) => {
    const res = await call('/auth/test-login', { method: 'POST', body: { email } });
    return { id: res.data.id, status: res.status, cookie: res.headers.getSetCookie().find((c) => c.startsWith('arcwise_session='))?.split(';')[0] };
  };
  const boss = await login('boss@example.com');
  const pat = await login('pat@example.com');
  const roleOf = async (email) => (await sql('SELECT role FROM users WHERE email = $1', [email]))[0]?.role;
  ok('an email in ADMIN_EMAILS signs in as admin, whatever its capitals', await roleOf('boss@example.com') === 'admin' && await roleOf('pat@example.com') === 'user');
  const me = async (who) => (await call('/api/me', { as: who.cookie })).data;
  ok('/api/me says admin for an admin, and nothing for others', (await me(boss)).admin === true && !('admin' in (await me(pat))));
  ok('no session: an admin address is 401', (await call('/api/admin/users')).status === 401);
  const nowhere = await call('/api/admin/no-such-thing', { as: pat.cookie });
  const hidden = await call('/api/admin/users', { as: pat.cookie });
  ok('a plain user gets 404, like an address that does not exist', hidden.status === 404 && hidden.text === nowhere.text, `${hidden.status} ${hidden.text}`);
  ok('a role written into the database gives nothing', (await sql("UPDATE users SET role = 'admin' WHERE email = 'pat@example.com' RETURNING id")).length === 1
    && (await call('/api/admin/users', { as: pat.cookie })).status === 404 && !('admin' in (await me(pat))));

  // ---- taken off the list: demoted at the next start
  await startServer({ ...on, ADMIN_EMAILS: 'second@example.com' });
  ok('removed from ADMIN_EMAILS: no longer admin after a restart', await roleOf('boss@example.com') === 'user' && !('admin' in (await me(boss))) && await roleOf('pat@example.com') === 'user');
  await startServer(on);
  ok('no ADMIN_EMAILS: nobody is an admin', (await sql("SELECT 1 FROM users WHERE role = 'admin'")).length === 0);
  await startServer({ JOBS_DIR: JOBS, ADMIN_EMAILS: ADMINS });
  ok('sign-in off: there is no admin address', (await call('/api/admin/users')).status === 404);
} catch (e) {
  failed++;
  console.log(`FAIL stopped: ${e.message}`);
} finally {
  await stopServer();
  await db?.end().catch(() => {});
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `${failed} check(s) failed` : 'all passed');
process.exit(failed ? 1 : 0);
