// npm run test:admin -> the Admin area on the server: the migration, who is an admin, and the users list with block and
// unblock. Uses only DATABASE_URL_TEST (which it empties), stand-in jobs with no fixes, and no Google or Claude calls.
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import AdmZip from 'adm-zip';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { buildHtml } from '../server/report.mjs';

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
  await sql('DELETE FROM choices'); // the server reads this table when it starts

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

  // ---- users: list, block, unblock
  const upload = async (as) => {
    const zip = new AdmZip();
    zip.addLocalFolder('tests/fixtures/v3/tiny');
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'pat-site.zip');
    form.append('mode', 'steps');
    const res = await fetch(`${API}/api/jobs`, { method: 'POST', headers: { Cookie: as }, body: form });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const post = (p, who, headers) => call(p, { as: who?.cookie, method: 'POST', headers });
  const users = async () => (await call('/api/admin/users', { as: boss.cookie })).data;
  const find = async (email) => (await users()).find((u) => u.email === email);
  const job = (await upload(pat.cookie)).data.id;
  await waitFor('Agent 1', async () => (await call(`/api/jobs/${job}`, { as: pat.cookie })).data.status.state === 'waiting');
  const list = await users();
  const [b, p] = [list.find((u) => u.email === 'boss@example.com'), list.find((u) => u.email === 'pat@example.com')];
  ok('the list has each person with role, jobs, AI runs, status', p && p.role === 'user' && p.jobs === 1 && p.aiRuns === 0 && p.blocked === false && p.you === false && b.role === 'admin' && b.you === true
    && Object.keys(p).join() === 'id,name,email,role,jobs,aiRuns,blocked,you', JSON.stringify(list));
  ok("an admin still cannot open another user's job or its files", (await call(`/api/jobs/${job}`, { as: boss.cookie })).status === 404 && (await call(`/api/jobs/${job}/preview/before.png`, { as: boss.cookie })).status === 404);

  const second = await login('second@example.com');
  const own = await post(`/api/admin/users/${boss.id}/block`, boss);
  const peer = await post(`/api/admin/users/${second.id}/block`, boss);
  ok('no admin can be blocked: not yourself, not another admin', own.status === 409 && peer.status === 409 && (await call('/api/me', { as: second.cookie })).status === 200, `${own.status} ${peer.status}`);
  ok('an unknown or malformed user is 404', (await post('/api/admin/users/00000000-0000-0000-0000-000000000000/block', boss)).status === 404 && (await post('/api/admin/users/nobody/block', boss)).status === 404);
  ok('a plain user cannot block, and another web page cannot either', (await post(`/api/admin/users/${boss.id}/block`, pat)).status === 404
    && (await post(`/api/admin/users/${pat.id}/block`, boss, { Origin: 'http://evil.example' })).status === 403 && (await find('pat@example.com')).blocked === false);

  const sessions = async (id) => (await sql('SELECT 1 FROM sessions WHERE user_id = $1', [id])).length;
  ok('block is accepted', (await post(`/api/admin/users/${pat.id}/block`, boss)).data?.blocked === true && (await find('pat@example.com')).blocked === true);
  ok('blocked: signed out at once, sessions deleted', (await call('/api/me', { as: pat.cookie })).status === 401 && (await call(`/api/jobs/${job}`, { as: pat.cookie })).status === 401 && await sessions(pat.id) === 0);
  ok('blocked: no upload', (await upload(pat.cookie)).status === 401);
  const again = await login('pat@example.com');
  ok('blocked: cannot sign in again', again.status === 403 && !again.cookie && await sessions(pat.id) === 0, `${again.status}`);
  await post(`/api/admin/users/${pat.id}/block`, boss); // twice: still one log line
  await post(`/api/admin/users/${pat.id}/unblock`, boss);
  const back = await login('pat@example.com');
  ok('unblocked: signs in again and has the job', back.status === 200 && (await call(`/api/jobs/${job}`, { as: back.cookie })).status === 200);
  await sql('UPDATE users SET blocked_at = now() WHERE id = $1', [pat.id]);
  ok('a session that is still in the table does not work for a blocked user', (await call('/api/me', { as: back.cookie })).status === 401);
  await sql('UPDATE users SET blocked_at = NULL WHERE id = $1', [pat.id]);
  const log = await sql('SELECT admin_id, admin_email, action, target FROM admin_log ORDER BY id');
  ok('each change is logged once, with who and whom', log.map((l) => `${l.admin_email} ${l.action} ${l.target}`).join('; ') === 'boss@example.com block user pat@example.com; boss@example.com unblock user pat@example.com'
    && log.every((l) => l.admin_id === boss.id), JSON.stringify(log));

  // ---- AI runs: Agent 3's attempts, with stand-in fixes instead of the model
  const EDITS = path.join(TMP, 'edits.json');
  fs.writeFileSync(EDITS, JSON.stringify({ edits: [] })); // fixes nothing, so all 3 attempts are used
  await startServer({ ...on, ADMIN_EMAILS: ADMINS, SKIP_FIX: '', ARCWISE_TEST_EDITS: EDITS });
  const PAGE = '<!doctype html><html><head><title>Shop</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Shop</h1><img src="a.png"><button></button></main></body></html>';
  const kim = await login('kim@example.com');
  const bad = async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from(PAGE));
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'kim-site.zip');
    form.append('mode', 'steps');
    return (await (await fetch(`${API}/api/jobs`, { method: 'POST', headers: { Cookie: kim.cookie }, body: form })).json()).id;
  };
  const state = async (id, want) => waitFor(`${want}`, async () => { const s = (await call(`/api/jobs/${id}`, { as: kim.cookie })).data.status; return s.state === want && s; });
  const next = (id, agent) => call(`/api/jobs/${id}/next`, { as: kim.cookie, method: 'POST', body: { agent } });
  const jobRuns = async (id) => (await sql('SELECT ai_runs FROM jobs WHERE id = $1', [id]))[0]?.ai_runs;
  const total = async () => (await find('kim@example.com')).aiRuns;
  const counted = async (id, job, user) => waitFor('count', async () => (await jobRuns(id)) === job && (await total()) === user, 10000).then(() => true, () => false);
  const walk = async (id, to) => { await state(id, 'waiting'); for (let n = 2; n <= to; n++) { await next(id, n); await state(id, 'waiting'); } };

  const first = await bad();
  await walk(first, 2);
  ok('no AI run before Agent 3', await counted(first, 0, 0));
  await next(first, 3); await state(first, 'waiting');
  ok('Agent 3 is one run', await counted(first, 1, 1));
  await next(first, 4); await state(first, 'waiting');
  ok("Agent 4's retries of the fix count: 3 runs", await counted(first, 3, 3), `${await jobRuns(first)} ${await total()}`);
  await call(`/api/jobs/${first}`, { as: kim.cookie });
  ok('reading the job again adds nothing', await counted(first, 3, 3));

  const fragile = await bad();
  await walk(fragile, 2);
  fs.writeFileSync(EDITS, 'not JSON: the call fails');
  await next(fragile, 3); await state(fragile, 'error');
  ok('a failed call counts too', await counted(fragile, 1, 4), `${await jobRuns(fragile)} ${await total()}`);
  await call(`/api/jobs/${fragile}/retry`, { as: kim.cookie, method: 'POST' }); await state(fragile, 'error');
  ok('and so does its retry', await counted(fragile, 2, 5), `${await jobRuns(fragile)} ${await total()}`);
  await waitFor('delete all', async () => (await call('/api/jobs', { as: kim.cookie, method: 'DELETE' })).data.kept === 0 && (await sql('SELECT 1 FROM jobs WHERE user_id = $1', [kim.id])).length === 0, 30000);
  ok('"Delete all" keeps the total', await total() === 5, `${await total()}`);
  ok("a job from before the count has none, not 0", (await sql("INSERT INTO jobs (id, site_name, status, created_at, meta) VALUES ('oldjob0000', 'old.zip', 'done', now(), '{}') RETURNING ai_runs"))[0].ai_runs === null);
  await sql("DELETE FROM jobs WHERE id = 'oldjob0000'");

  // ---- jobs: list, cancel, delete
  await startServer({ ...on, ADMIN_EMAILS: ADMINS });
  const jobsList = async () => (await call('/api/admin/jobs', { as: boss.cookie })).data;
  const row = async (id) => (await jobsList()).find((j) => j.id === id);
  const cancel = (id, who = boss) => call(`/api/admin/jobs/${id}/cancel`, { as: who.cookie, method: 'POST' });
  const remove = (id, who = boss, headers) => call(`/api/admin/jobs/${id}`, { as: who.cookie, method: 'DELETE', headers });
  const own2 = async (id, who) => (await call(`/api/jobs/${id}`, { as: who.cookie }));
  const inState = (id, who, want) => waitFor(want, async () => { const s = (await own2(id, who)).data.status; return s.state === want && s; });
  const full = async (who, steps) => {
    const zip = new AdmZip();
    zip.addLocalFolder('tests/fixtures/v3/tiny');
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'sam-site.zip');
    if (steps) form.append('mode', 'steps');
    return (await (await fetch(`${API}/api/jobs`, { method: 'POST', headers: { Cookie: who.cookie }, body: form })).json()).id;
  };
  const sam = await login('sam@example.com');
  const one = await full(sam, true);
  const two = await full(sam, true);
  const listed = await row(one);
  ok('the list has every user\'s jobs: file, user, state, agent, scores, date, AI runs', listed.file === 'sam-site.zip' && listed.user === 'sam@example.com' && listed.agent === 1 && listed.aiRuns === 0 && !!listed.createdAt
    && Object.keys(listed).join() === 'id,file,user,state,agent,scoreBefore,scoreAfter,createdAt,aiRuns,error', JSON.stringify(listed));
  ok('a plain user gets 404 on the job routes', (await call('/api/admin/jobs', { as: sam.cookie })).status === 404 && (await cancel(one, sam)).status === 404 && (await remove(one, sam)).status === 404);
  ok('another web page cannot delete', (await remove(one, boss, { Origin: 'http://evil.example' })).status === 403);
  ok('a running or queued job cannot be deleted', (await remove(one)).status === 409 && (await remove(two)).status === 409);
  const queued = await cancel(two);
  ok('cancel a queued job', queued.status === 200 && queued.data.state === 'error' && queued.data.error === 'Stopped by admin', queued.text);
  const killed = await cancel(one);
  ok('cancel a running job', killed.status === 200 && killed.data.state === 'error' && killed.data.error === 'Stopped by admin', killed.text);
  ok('its owner reads why', (await own2(one, sam)).data.status.error === 'Stopped by admin');
  ok('nothing is left running', (await call('/api/settings')).data.queue.running === false && (await call('/api/settings')).data.queue.waiting === 0);
  ok('cancelling again is refused', (await cancel(one)).status === 409);
  const three = await full(sam, true);
  await inState(three, sam, 'waiting');
  ok('the queue goes on; a waiting job cannot be cancelled', (await cancel(three)).status === 409);
  ok('a waiting job can be deleted', (await remove(three)).status === 200 && !fs.existsSync(path.join(JOBS, three)) && (await own2(three, sam)).status === 404 && !(await row(three)));

  // a build killed midway: its link to the template's node_modules must go, not what it points to
  const shared = path.resolve('templates/react-site/node_modules/vite/package.json');
  const built = await full(sam, false);
  await waitFor('React build', async () => fs.existsSync(path.join(JOBS, built, 'react-site', 'node_modules')), 240000, 50);
  ok('cancel a full run while it builds', (await cancel(built)).data?.state === 'error');
  ok('and delete it: the shared node_modules stay', (await remove(built)).status === 200 && !fs.existsSync(path.join(JOBS, built)) && fs.existsSync(shared));

  // blocking stops what the user has queued and running
  const four = await full(sam, true);
  const five = await full(sam, true);
  await post(`/api/admin/users/${sam.id}/block`, boss);
  const after = [await row(four), await row(five)];
  ok('blocking a user stops their running and queued jobs', after.every((j) => j.state === 'error' && j.error === 'Stopped by admin') && (await call('/api/settings')).data.queue.running === false, JSON.stringify(after));
  ok('deletes and cancels are logged', (await sql("SELECT action FROM admin_log WHERE target LIKE '%' || $1 || '%' OR target LIKE '%' || $2 || '%'", [three, four])).map((l) => l.action).sort().join() === 'cancel job,delete job');

  await sql('UPDATE jobs SET progress = $2 WHERE id = $1', [four, JSON.stringify({ state: 'error', agent: 3, error: `ENOENT: open '${path.join(JOBS, four, 'upload', 'secret.html')}'\n    at file:///C:/x/y.mjs` })]);
  const hidden2 = (await row(four)).error;
  ok('an error shown to an admin names no folder of this computer', !hidden2.includes(TMP) && !/[A-Z]:\\/.test(hidden2) && !hidden2.includes('\n') && /ENOENT/.test(hidden2), hidden2);
  await sql('UPDATE jobs SET progress = $2 WHERE id = $1', [four, JSON.stringify({ state: 'error', agent: 3, error: 'Failed to parse model output as JSON: "Dear customer, your password is..."' })]);
  ok('and nothing the model answered', (await row(four)).error === 'The AI answer could not be read');

  // ---- templates, colour sets and fonts
  const admin = (p, method = 'GET', body, who = boss) => call(`/api/admin/choices${p}`, { as: who.cookie, method, body });
  const offered = async () => (await call('/api/choices', { as: sam.cookie })).data;
  const keys = (list) => list.map((c) => c.key).join();
  await post(`/api/admin/users/${sam.id}/unblock`, boss);
  Object.assign(sam, await login('sam@example.com'));
  const start = await offered();
  ok('with no changes, users are offered the three built-ins of each', keys(start.templates) === 'floatbar,sidebar,bigname' && keys(start.colours) === 'moonlight,garden,fiesta' && keys(start.fonts) === 'strong,friendly,classic');
  ok('a plain user gets 404, no sign-in 401', (await admin('', 'GET', undefined, sam)).status === 404 && (await admin('/colours', 'POST', { name: 'x' }, sam)).status === 404 && (await call('/api/choices')).status === 401);

  const weak = await admin('/colours', 'POST', { name: 'Pale', primary: '#AAAAAA', secondary: '#FFFFFF', third: '#FFD400' });
  ok('a colour set that is hard to read is refused, with the pairs', weak.status === 400 && /4\.5 to 1/.test(weak.data.error) && /main colour/.test(weak.data.error), weak.text);
  ok('a bad colour or name is refused', (await admin('/colours', 'POST', { name: 'Bad', primary: 'red;}', secondary: '#FFFFFF', third: '#FFD400' })).status === 400
    && (await admin('/colours', 'POST', { name: 'garden', primary: '#123456', secondary: '#FFFFFF', third: '#FFD400' })).status === 400);
  const SEA = { name: 'Sea', primary: '#0B3D66', secondary: '#E8F1F8', third: '#FFB703' };
  const sea = await admin('/colours', 'POST', SEA);
  ok('a readable set is added, with a readable button text', sea.status === 201 && /^c-[a-z0-9]{8}$/.test(sea.data.key) && sea.data.onThird === '#1F1E1D' && (await offered()).colours.at(-1).name === 'Sea', sea.text);
  const key = sea.data.key;

  ok('hide a font', (await admin('/font/classic', 'POST', { shown: false })).status === 200 && keys((await offered()).fonts) === 'strong,friendly');
  await admin('/font/friendly', 'POST', { shown: false });
  const last = await admin('/font/strong', 'POST', { shown: false });
  ok('the last one shown cannot be hidden', last.status === 409 && /at least one font/.test(last.data.error), last.text);
  ok('an unknown choice is 404, and only colour sets can be removed', (await admin('/font/comic', 'POST', { shown: false })).status === 404 && (await admin('/colours/nope', 'DELETE')).status === 404 && (await admin('/template/floatbar', 'DELETE')).status === 404);
  await admin('/template/floatbar', 'POST', { shown: false });
  await admin('/template/sidebar', 'POST', { name: 'Side rail', description: 'Menu on the left' });
  const changed = await offered();
  ok('hide and rename a template', keys(changed.templates) === 'sidebar,bigname' && changed.templates[0].name === 'Side rail' && changed.templates[0].description === 'Menu on the left');

  // hidden choices are refused; what is not asked for falls back to something offered
  const send = async (fields) => {
    const zip = new AdmZip();
    zip.addLocalFolder('tests/fixtures/v3/tiny');
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'sam-look.zip');
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const res = await fetch(`${API}/api/jobs`, { method: 'POST', headers: { Cookie: sam.cookie }, body: form });
    return { status: res.status, data: await res.json() };
  };
  const meta = (id) => JSON.parse(fs.readFileSync(path.join(JOBS, id, 'meta.json'), 'utf8'));
  ok('a hidden template or font is refused', (await send({ template: 'floatbar' })).status === 400 && (await send({ font: 'classic' })).status === 400);
  const made = (await send({ template: 'sidebar', colours: key })).data.id;
  ok('the job keeps the values of an added set, and the new template name', meta(made).colours === key && meta(made).colourSet.primary === '#0B3D66' && meta(made).templateName === 'Side rail' && meta(made).font === 'strong', JSON.stringify(meta(made)));
  const done = (await own2(made, sam)).data && await waitFor('full run', async () => { const j = (await own2(made, sam)).data; return ['done', 'error'].includes(j.status.state) && j; }, 400000);
  const css = () => fs.readFileSync(path.join(JOBS, made, 'react-site', 'src', 'v3', 'look.css'), 'utf8');
  ok('the added set reaches the built site', done.status.state === 'done' && done.result.react.checks.build === 'pass' && css().includes('--p:#0B3D66') && css().includes('--t:#FFB703'), done.status.error ?? '');
  const report = buildHtml({ id: made, meta: meta(made), status: done.status, result: done.result, jobDir: path.join(JOBS, made) }).html;
  ok('the report names the template as the admin did', report.includes('Template: Side rail.'));

  // removed or hidden later: a finished job keeps what it has, nobody else can pick it
  ok('remove the added set', (await admin(`/colours/${key}`, 'DELETE')).status === 200 && !keys((await offered()).colours).includes(key));
  await admin('/template/sidebar', 'POST', { shown: false });
  ok('a removed set cannot be picked for a new job', (await send({ colours: key })).status === 400);
  const rebuild = (body) => call(`/api/jobs/${made}/rebuild`, { as: sam.cookie, method: 'POST', body });
  await waitFor('queue', async () => !(await call('/api/settings')).data.queue.running);
  const kept = await rebuild({});
  ok('rebuild keeps the job\'s own set and template', kept.status === 200 && css().includes('--p:#0B3D66') && meta(made).colourSet.primary === '#0B3D66' && meta(made).template === 'sidebar', kept.text.slice(0, 200));
  const other = await rebuild({ template: 'bigname', colours: 'garden' });
  ok('rebuild with other choices drops the added values', other.status === 200 && meta(made).colours === 'garden' && !('colourSet' in meta(made)) && !('templateName' in meta(made)) && css().includes('--p:#0B6547'), JSON.stringify(meta(made)));
  ok('a hidden template cannot be picked again', (await rebuild({ template: 'floatbar' })).status === 400);

  const sky = (await admin('/colours', 'POST', { ...SEA, name: 'Sky' })).data.key;
  const draft = await (async () => {
    const zip = new AdmZip();
    zip.addLocalFolder('tests/fixtures/v3/tiny');
    const form = new FormData();
    form.append('file', new Blob([zip.toBuffer()]), 'draft.zip');
    return (await (await fetch(`${API}/api/drafts`, { method: 'POST', headers: { Cookie: sam.cookie }, body: form })).json()).id;
  })();
  const previews = async () => (await call(`/api/jobs/${draft}/previews`, { as: sam.cookie })).data;
  await waitFor('previews', async () => (await previews()).state === 'done', 400000);
  const driver = fs.readFileSync(path.join(JOBS, draft, 'preview', 'sidebar', 'preview-driver.js'), 'utf8');
  ok('previews can show an added set', driver.includes(sky) && (await previews()).state === 'done');
  await admin('/colours', 'POST', { ...SEA, name: 'Night' });
  ok('a set added later makes the old previews out of date', (await previews()).state === 'error');

  const actions = (await sql('SELECT action FROM admin_log ORDER BY id')).map((l) => l.action);
  ok('changes to choices are logged', ['add colour set', 'hide font', 'hide template', 'edit template', 'remove colour set'].every((a) => actions.includes(a)));
  await startServer({ ...on, ADMIN_EMAILS: ADMINS });
  ok('the changes are still there after a restart', keys((await offered()).fonts) === 'strong' && keys((await offered()).templates) === 'bigname');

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
