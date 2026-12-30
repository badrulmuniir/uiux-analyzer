// npm run test:steps -> step-by-step jobs through the API: "waiting", next, rerun, finish, restart and cleanup, then the
// same jobs with the database and sign-in. Own server (3106), throw-away jobs folders, fake fixes (no Claude API calls).
// The database part uses DATABASE_URL_TEST only, and empties it (same rules as test:db).
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import pg from 'pg';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:steps not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
if (!/^[A-Za-z0-9_]+_test$/.test(decodeURIComponent(new URL(URL_TEST).pathname.slice(1)))) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-steps-'));
const API = 'http://localhost:3106';
const APP = 'http://localhost:5278';
const EDITS = path.join(TMP, 'edits.json');
const page = (head, body) => `<!doctype html><html>${head}<body><main>${body}</main></body></html>`;
const HTML = page('<head><title>Shop</title><meta name="viewport" content="width=device-width"></head>', '<h1>Shop</h1><p>Fresh bread every day.</p><img src="a.png"><button></button>');
fs.writeFileSync(EDITS, JSON.stringify({ edits: [
  { file: 'index.html', find: '<html>', replace: '<html lang="en">' },
  { file: 'index.html', find: '<img src="a.png">', replace: '<img src="a.png" alt="Shop front">' },
  { file: 'index.html', find: '<button></button>', replace: '<button type="button">Order</button>' },
] }));
const FAKE = { GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: randomBytes(32).toString('base64url'), FRONTEND_URL: APP, GOOGLE_REDIRECT_URI: `${API}/auth/google/callback` };
// every variable is given (empty = unset), so nothing in .env reaches the server
const env = (extra) => ({ ...process.env, PORT: '3106', API_PORT: '3106', SKIP_FIX: '', ANTHROPIC_API_KEY: '', ARCWISE_TEST_EDITS: EDITS, DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ARCWISE_TEST_LOGIN: '', NODE_ENV: '', ...FAKE, ...extra });

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (what, fn, ms = 400000, every = 500) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};

let server, db, serverEnv;
const stop = async () => { // only what this test started
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server.once('exit', r));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']); else server.kill();
  await gone;
};
const startServer = async (extra) => {
  await stop();
  serverEnv = extra;
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env(extra), stdio: 'ignore' });
  await waitFor('server', () => fetch(`${API}/api/settings`).then((r) => r.ok, () => false), 60000, 200);
};
const call = async (p, { as, method = 'GET', body, headers = {} } = {}) => {
  const json = body && !(body instanceof FormData);
  const res = await fetch(API + p, { method, headers: { ...(as && { Cookie: as }), ...(json && { 'Content-Type': 'application/json' }), ...headers }, body: json ? JSON.stringify(body) : body });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : null;
  if (!data) await res.arrayBuffer();
  return { status: res.status, data, type, headers: res.headers };
};
const post = (p, body, as) => call(p, { as, method: 'POST', body });
const upload = (fields, as) => {
  const zip = new AdmZip();
  zip.addFile('index.html', Buffer.from(HTML));
  const form = new FormData();
  form.append('file', new Blob([zip.toBuffer()]), 'shop.zip');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return post('/api/jobs', form, as);
};
// the job, once it waits after agent n (or is done)
const reaches = (id, state, agent, as) => waitFor(`job ${state} ${agent ?? ''}`, async () => {
  const j = (await call(`/api/jobs/${id}`, { as })).data;
  if (j.status?.state === 'error') throw new Error(`job failed: ${j.status.error}`);
  return j.status?.state === state && (agent === undefined || j.status.agent === agent) && j;
});
const waiting = (id, n, as) => reaches(id, 'waiting', n, as);
const next = (id, agent, more = {}, as) => post(`/api/jobs/${id}/next`, { agent, ...more }, as);
const newJob = async (as) => (await upload({ mode: 'steps' }, as)).data.id;
const walk = async (id, from, to, as) => {
  for (let n = from; n <= to; n++) { const r = await next(id, n, {}, as); if (r.status !== 202) throw new Error(`next ${n}: ${r.status} ${r.data?.error}`); await waiting(id, n, as); }
};

try {
  const JOBS = path.join(TMP, 'jobs');
  const has = (id, f) => fs.existsSync(path.join(JOBS, id, ...f.split('/')));
  const json = (id, f) => JSON.parse(fs.readFileSync(path.join(JOBS, id, f), 'utf8'));
  const ago = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
  const rewrite = (dir, id, file, more) => { const f = path.join(dir, id, file); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...more })); };
  const age = (id, dir = JOBS) => { rewrite(dir, id, 'meta.json', { createdAt: ago(30), lastActionAt: ago(25) }); rewrite(dir, id, 'status.json', { updatedAt: ago(25) }); };
  await startServer({ JOBS_DIR: JOBS });

  // ---- one job, to the React site
  ok('an unknown mode is refused', (await upload({ mode: 'fast' })).status === 400);
  const id = await newJob();
  ok('next while an agent runs: 409', (await next(id, 2)).status === 409);
  let j = await waiting(id, 1);
  ok('upload runs Agent 1, then the job waits', j.result.partial === true && j.result.scoreBefore === null && j.result.issuesFound > 0 && has(id, 'agents/1.json') && !has(id, 'agents/2.json'));
  ok('the job list says waiting', (await call('/api/jobs')).data.find((x) => x.id === id)?.status === 'waiting' || (await call('/api/jobs')).data.find((x) => x.id === id)?.state === 'waiting');
  const wrong = [await next(id, 3), await post(`/api/jobs/${id}/start`, {}), await call(`/api/jobs/${id}`, { method: 'DELETE' }), await post(`/api/jobs/${id}/rebuild`, {}), await post(`/api/jobs/${id}/finish`), await post(`/api/jobs/${id}/rerun`)];
  ok('after Agent 1: wrong agent, start, delete, rebuild, finish and rerun are all 409', wrong.every((r) => r.status === 409), wrong.map((r) => r.status).join());

  const twice = await Promise.all([next(id, 2), next(id, 2)]);
  ok('a double click starts Agent 2 once', twice.map((r) => r.status).sort().join() === '202,409', twice.map((r) => r.status).join());
  j = await waiting(id, 2);
  ok('after Agent 2: the score is there', j.result.partial === true && j.status.scoreBefore === j.result.scoreBefore && j.result.scoreBefore < 100);
  await walk(id, 3, 4);
  j = await waiting(id, 4);
  ok('after Agent 4: the fix is accepted', j.result.fixAccepted === true && j.result.scoreAfter > j.result.scoreBefore && !j.status.error, `${j.result.scoreBefore} -> ${j.result.scoreAfter}`);
  ok('Agent 5 needs a template', (await next(id, 5)).status === 400 && (await next(id, 5, { template: 'nope' })).status === 400);

  // ---- run again from Agent 2
  const again = await post(`/api/jobs/${id}/rerun`);
  ok('rerun: accepted, 2 left', again.status === 202 && again.data.rerunsLeft === 2, `${again.status} ${again.data.rerunsLeft}`);
  j = await waiting(id, 2);
  ok('rerun: what Agents 3 and 4 made is gone', !has(id, 'candidate') && !has(id, 'agents/3.json') && !has(id, 'agents/4.json') && !has(id, 'previews/after.png') && j.result.scoreAfter === null);
  await walk(id, 3, 4);
  fs.writeFileSync(path.join(JOBS, id, 'meta.json'), JSON.stringify({ ...json(id, 'meta.json'), reruns: 3 }));
  const limit = await post(`/api/jobs/${id}/rerun`);
  ok('rerun: the 4th time is refused', limit.status === 409 && /3 times/.test(limit.data.error), limit.data.error);
  ok('a refused rerun throws nothing away', has(id, 'agents/4.json') && has(id, 'candidate/index.html'));

  // ---- the template step, then Agent 5
  await post(`/api/jobs/${id}/previews`);
  const previews = await waitFor('previews', async () => { const p = (await call(`/api/jobs/${id}/previews`)).data; return p.state !== 'building' && p; });
  ok('a waiting job can build template previews', previews.state === 'done' && previews.ready.length === 3, `${previews.state} ${previews.ready}`);
  ok('Agent 5 starts', (await next(id, 5, { template: 'sidebar' })).status === 202);
  j = await reaches(id, 'done');
  ok('done, with the chosen template', j.result.react?.template === 'sidebar' && j.meta.template === 'sidebar' && !j.result.partial && j.status.agent === 5);
  ok('a finished job cannot be continued', (await next(id, 5, { template: 'sidebar' })).status === 409 && (await post(`/api/jobs/${id}/rerun`)).status === 409 && (await post(`/api/jobs/${id}/finish`)).status === 409);
  const report = await call(`/api/jobs/${id}/download/report`);
  ok('report and React site download', report.status === 200 && report.type.includes('pdf') && (await call(`/api/jobs/${id}/download/react-site`)).status === 200);

  // ---- finish without a new design
  const plain = await newJob();
  await waiting(plain, 1);
  await walk(plain, 2, 4);
  ok('finish is accepted', (await post(`/api/jobs/${plain}/finish`)).status === 202);
  j = await reaches(plain, 'done');
  ok('done without a React site', j.result.react === null && j.result.noDesign === true && !has(plain, 'react-site'));
  ok('report and fixed site download, no React site', (await call(`/api/jobs/${plain}/download/report`)).status === 200
    && (await call(`/api/jobs/${plain}/download/fixed-site`)).status === 200 && (await call(`/api/jobs/${plain}/download/react-site`)).status !== 200);

  // ---- retry: an agent that failed runs again, without a new upload
  const fragile = await newJob();
  await waiting(fragile, 1);
  await walk(fragile, 2, 2);
  ok('retry without a failure: 409', (await post(`/api/jobs/${fragile}/retry`)).status === 409);
  const edits = fs.readFileSync(EDITS, 'utf8');
  fs.writeFileSync(EDITS, 'not JSON: the stand-in for the model fails');
  await next(fragile, 3);
  j = await waitFor('Agent 3 fails', async () => { const x = (await call(`/api/jobs/${fragile}`)).data; return x.status.state === 'error' && x; });
  ok('a failed Agent 3 says which agent, and keeps the earlier results', j.status.agent === 3 && !!j.status.error && !/^at |file:\/\//.test(j.status.error) && has(fragile, 'agents/2.json'), j.status.error);
  ok('a failed job cannot go on by itself', (await next(fragile, 4)).status === 409);
  fs.writeFileSync(EDITS, edits);
  const retried = await Promise.all([post(`/api/jobs/${fragile}/retry`), post(`/api/jobs/${fragile}/retry`)]);
  ok('retry starts the failed agent once', retried.map((r) => r.status).sort().join() === '202,409', retried.map((r) => r.status).join());
  j = await waiting(fragile, 3);
  ok('and the job goes on', has(fragile, 'candidate/index.html') && !j.status.error);
  ok('the retry is counted for Agent 3 only', JSON.stringify(json(fragile, 'meta.json').retries) === '{"3":1}', JSON.stringify(json(fragile, 'meta.json').retries));

  // ---- retry limit: 3 per agent per job
  const failing = await newJob();
  await waiting(failing, 1);
  await walk(failing, 2, 2);
  const failed = () => waitFor('Agent 3 fails', async () => { const x = (await call(`/api/jobs/${failing}`)).data; return x.status.state === 'error' && x; });
  rewrite(JOBS, failing, 'meta.json', { retries: { 2: 3 } }); // another agent's retries are used up
  fs.writeFileSync(EDITS, 'not JSON: the stand-in for the model fails');
  await next(failing, 3);
  await failed();
  const statuses = [], left3 = [];
  for (let i = 0; i < 3; i++) {
    const r = await post(`/api/jobs/${failing}/retry`);
    statuses.push(r.status);
    left3.push(r.data.retriesLeft);
    await failed();
  }
  ok('retry: 3 times for Agent 3, whatever Agent 2 used', statuses.join() === '202,202,202' && left3.join() === '2,1,0', `${statuses} ${left3}`);
  const fourth = await post(`/api/jobs/${failing}/retry`);
  ok('retry: the 4th time is refused, with a reason', fourth.status === 409 && /retried 3 times/.test(fourth.data.error), fourth.data.error);
  ok('a refused retry leaves the job as it was', (await call(`/api/jobs/${failing}`)).data.status.state === 'error' && has(failing, 'agents/2.json') && json(failing, 'meta.json').retries['3'] === 3);
  fs.writeFileSync(EDITS, edits);

  // ---- restart, age, delete all
  const left = await newJob();
  await waiting(left, 1);
  await startServer({ JOBS_DIR: JOBS });
  j = (await call(`/api/jobs/${left}`)).data;
  ok('a restart leaves a waiting job alone', j.status.state === 'waiting' && j.status.agent === 1, j.status.state);
  await walk(left, 2, 2);
  ok('and it goes on', has(left, 'agents/2.json'));
  rewrite(JOBS, left, 'meta.json', { createdAt: ago(30) });
  await startServer({ JOBS_DIR: JOBS });
  ok('uploaded 30 hours ago but used since: kept', fs.existsSync(path.join(JOBS, left)));
  age(left);
  await startServer({ JOBS_DIR: JOBS });
  ok('a waiting job left alone for more than 24 hours is deleted', !fs.existsSync(path.join(JOBS, left)) && (await call(`/api/jobs/${left}`)).status === 404);
  const last = await newJob();
  await waiting(last, 1);
  const wiped = await call('/api/jobs', { method: 'DELETE' });
  ok('"Delete all" removes a waiting job', wiped.status === 200 && !fs.existsSync(path.join(JOBS, last)), JSON.stringify(wiped.data));

  // ---- with the database and sign-in
  const DBJOBS = path.join(TMP, 'dbjobs');
  db = new pg.Client({ connectionString: URL_TEST });
  await db.connect();
  await db.query('DROP TABLE IF EXISTS admin_log, choices, sessions, jobs, users, schema_migrations');
  const migrated = spawnSync(process.execPath, ['db/migrate.mjs'], { env: env({ DATABASE_URL: URL_TEST }), encoding: 'utf8' });
  if (migrated.status !== 0) throw new Error(`migrate: ${migrated.stderr}`);
  const on = { JOBS_DIR: DBJOBS, DATABASE_URL: URL_TEST, ARCWISE_DB: '1', ARCWISE_AUTH: '1', ARCWISE_TEST_LOGIN: '1' };
  await startServer(on);
  const login = async (email) => (await post('/auth/test-login', { email })).headers.getSetCookie().find((c) => c.startsWith('arcwise_session=')).split(';')[0];
  const [a, b] = [await login('a@example.com'), await login('b@example.com')];
  const mine = await newJob(a);
  await waiting(mine, 1, a);
  const row = async () => (await db.query('SELECT * FROM jobs WHERE id = $1', [mine])).rows[0];
  const saved = await waitFor('record', async () => { const r = await row(); return r?.status === 'waiting' && r; });
  ok('the record says waiting and is not finished', saved.finished_at === null);
  const routes = ['next', 'rerun', 'finish'];
  const other = [];
  for (const route of routes) other.push((await post(`/api/jobs/${mine}/${route}`, { agent: 2 }, b)).status);
  const none = [];
  for (const route of routes) none.push((await post(`/api/jobs/${mine}/${route}`, { agent: 2 })).status);
  ok('another user gets 404, no sign-in gets 401', other.join() === '404,404,404' && none.join() === '401,401,401', `${other} ${none}`);
  const foreign = await call(`/api/jobs/${mine}/next`, { as: a, method: 'POST', body: { agent: 2 }, headers: { Origin: 'http://evil.example' } });
  ok('another web page cannot start an agent', foreign.status === 403);
  await walk(mine, 2, 2, a);
  ok('the record has the score', Number.isFinite((await waitFor('score', async () => { const r = await row(); return r.score_before !== null && r; })).score_before));
  age(mine, DBJOBS);
  await startServer(on);
  const after = await row();
  const seen = (await call(`/api/jobs/${mine}`, { as: a })).data;
  ok('after 24 hours the record stays, marked as not finished', after.status === 'error' && !!after.files_removed_at && /before the job was finished/.test(seen.status.error), `${after.status} ${seen.status?.error}`);
  ok('and it cannot be continued', (await next(mine, 3, {}, a)).status === 404);
} catch (e) {
  ok('test run', false, e.stack.slice(0, 600));
}
await stop().catch(() => {});
await db?.end().catch(() => {});
fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
