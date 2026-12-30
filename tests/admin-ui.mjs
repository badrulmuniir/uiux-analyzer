// npm run test:admin-ui -> the Admin page (and the template page with its choices) by clicking, with axe, dark and light, and a phone's width.
// Own server (3109) and web (5281), DATABASE_URL_TEST (which it empties), a throw-away jobs folder, no fixes and no
// Google or Claude calls. Screenshots: tests/.out-pick/admin-ui/
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import pg from 'pg';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:admin-ui not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
if (!/^[A-Za-z0-9_]+_test$/.test(decodeURIComponent(new URL(URL_TEST).pathname.slice(1)))) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-admin-ui-'));
const OUT = path.resolve('tests/.out-pick/admin-ui');
const API = 'http://localhost:3109';
const APP = 'http://localhost:5281';
const env = {
  ...process.env, PORT: '3109', API_PORT: '3109', JOBS_DIR: path.join(TMP, 'jobs'), SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: URL_TEST, ARCWISE_DB: '1', ARCWISE_AUTH: '1', ARCWISE_TEST_LOGIN: '1',
  ADMIN_EMAILS: 'boss@example.com', NODE_ENV: '', GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: randomBytes(32).toString('base64url'),
  FRONTEND_URL: APP, GOOGLE_REDIRECT_URI: `${API}/auth/google/callback`,
};

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (what, fn, ms = 120000, every = 300) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};
const children = [];
const start = (args, cwd) => { const c = spawn(process.execPath, args, { cwd, env, stdio: 'ignore' }); children.push(c); return c; };
const stopAll = () => { // only what this test started
  for (const c of children) if (c.exitCode === null) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/t', '/f']); else c.kill(); }
};

let browser, db;
try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  db = new pg.Client({ connectionString: URL_TEST });
  await db.connect();
  await db.query('DROP TABLE IF EXISTS admin_log, choices, sessions, jobs, users, schema_migrations');
  const migrated = spawnSync(process.execPath, ['db/migrate.mjs'], { env, encoding: 'utf8' });
  if (migrated.status !== 0) throw new Error(`migrate: ${migrated.stderr}`);
  start(['server/index.mjs']);
  start(['node_modules/vite/bin/vite.js', '--port', '5281', '--strictPort'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);

  browser = await chromium.launch();
  const errors = [];
  const visitor = async (email, options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark', ...options });
    if (email) await context.request.post(`${APP}/auth/test-login`, { data: { email } });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page };
  };
  const boss = await visitor('boss@example.com');
  const pat = await visitor('pat@example.com');
  const page = boss.page;

  // two finished jobs that have only a record, and a failed one
  const patId = (await db.query("SELECT id FROM users WHERE email = 'pat@example.com'")).rows[0].id;
  const record = (id, name, status, progress, extra = {}) => db.query(
    'INSERT INTO jobs (id, user_id, site_name, status, created_at, score_before, score_after, ai_runs, meta, progress) VALUES ($1, $2, $3, $4, now(), $5, $6, $7, $8, $9)',
    [id, patId, name, status, extra.before ?? null, extra.after ?? null, extra.runs ?? null, JSON.stringify({ originalName: name }), JSON.stringify(progress)],
  );
  await record('donejob001', 'greenleaf.zip', 'done', { state: 'done' }, { before: 54, after: 91, runs: 2 });
  await record('failjob001', 'hillside-cafe.zip', 'error', { state: 'error', agent: 4, error: 'The score stayed low after 3 retries.' }, { before: 62, runs: 3 });
  await record('waitjob001', 'old-portfolio.zip', 'waiting', { state: 'waiting', agent: 2 }, { before: 48 });

  const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ timeout: 60000 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  const axe = async (name, on = page) => {
    await on.waitForTimeout(500);
    const found = (await new AxeBuilder({ page: on }).analyze()).violations;
    ok(`axe, ${name}`, found.length === 0, found.map((v) => `${v.id} ${v.nodes[0]?.target}`).join('; '));
  };
  const filters = async () => (await page.locator('.adm-seg button').allInnerTexts()).join();
  const dialog = page.getByRole('alertdialog');
  const toast = (text) => page.locator('.adm-toast', { hasText: text }).waitFor({ timeout: 30000 });
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');

  // ---- who sees it
  await pat.page.goto(`${APP}/app`);
  await pat.page.locator('input[type=file]').waitFor();
  ok('a plain user has no Admin link', (await pat.page.getByRole('link', { name: 'Admin', exact: true }).count()) === 0);
  await pat.page.goto(`${APP}/admin`);
  await pat.page.waitForURL(`${APP}/app`);
  ok('a plain user who types /admin lands on the upload screen', pat.page.url() === `${APP}/app`);
  await page.goto(`${APP}/app`);
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await heading('Jobs');
  ok('an admin has the link, and it opens Jobs', page.url() === `${APP}/admin` && (await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link').allInnerTexts()).join() === 'Jobs,Users,Templates,Colours and fonts');

  // ---- jobs
  await page.locator('.adm-table').waitFor();
  ok('filters count every state, unfinished ones under Running', await filters() === 'All 3,Running 1,Done 1,Failed 1', await filters());
  const rowOf = (name) => page.locator('.adm-table tbody', { has: page.getByRole('button', { name: new RegExp(`details of ${name.replace('.', '\\.')}`) }) });
  const done = await rowOf('greenleaf.zip').innerText();
  ok('a row has file, user, state, score and date', /greenleaf\.zip/.test(done) && /pat@example\.com/.test(done) && /Done/.test(done) && /54 to 91/.test(done) && /Today \d\d:\d\d/.test(done), done);
  ok('the failed row says where', /Failed at Agent 4/.test(await rowOf('hillside-cafe.zip').innerText()));
  ok('the dots say each agent', (await rowOf('old-portfolio.zip').getByRole('img').getAttribute('aria-label')) === 'Agent 1 Analysis done, Agent 2 Evaluate done, Agent 3 Improver not started, Agent 4 Validate not started, Agent 5 Design not started');
  await button('Show details of hillside-cafe.zip').click();
  const more = await page.locator('.adm-more').innerText();
  ok('details show the runs and why it stopped', /Agent 3 runs \(Claude API\): 3/.test(more) && /Why it stopped: The score stayed low/.test(more) && /Agent 4 Validate\s+Failed/.test(more), more);
  await shot('jobs');
  await axe('Jobs, dark');
  await page.locator('.adm-seg button', { hasText: 'Failed' }).click();
  ok('a filter shows its jobs only', (await page.locator('.adm-table tbody').count()) === 1);
  await page.locator('.adm-seg button', { hasText: 'All' }).click();

  await button('Delete job greenleaf.zip').focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  ok('Delete asks first, and the safe button has the focus', /greenleaf\.zip and all its files/.test(await dialog.innerText()) && await focused() === 'Cancel', await focused());
  await axe('delete dialog');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await sleep(200);
  ok('Escape keeps the job and gives the focus back', (await rowOf('greenleaf.zip').count()) === 1 && await focused() === 'Delete job greenleaf.zip', await focused());
  await button('Delete job greenleaf.zip').click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await toast('Job deleted.');
  await waitFor('row gone', async () => (await rowOf('greenleaf.zip').count()) === 0);
  await sleep(200);
  ok('deleted: the row goes and the focus moves to the heading', await focused() === 'Jobs' && (await db.query("SELECT 1 FROM jobs WHERE id = 'donejob001'")).rowCount === 0, await focused());

  // a running job and a queued one, uploaded by the user
  const upload = async (name, mode) => {
    const zip = new AdmZip();
    zip.addLocalFolder('tests/fixtures/v3/tiny');
    const form = { file: { name, mimeType: 'application/zip', buffer: zip.toBuffer() }, ...(mode && { mode }) };
    return (await (await pat.context.request.post(`${APP}/api/jobs`, { multipart: form })).json()).id;
  };
  await upload('running.zip');
  await upload('queued.zip');
  await button('Cancel job queued.zip').waitFor({ timeout: 30000 });
  ok('a queued job says so and can be cancelled', /Queued/.test(await rowOf('queued.zip').innerText()));
  await button('Cancel job queued.zip').click();
  await dialog.getByRole('button', { name: 'Cancel job', exact: true }).click();
  await toast('Job cancelled.');
  await waitFor('queued stopped', async () => /Failed/.test(await rowOf('queued.zip').innerText()));
  await button('Cancel job running.zip').click();
  await dialog.getByRole('button', { name: 'Cancel job', exact: true }).click();
  await toast('Job cancelled.');
  await waitFor('running stopped', async () => /Failed/.test(await rowOf('running.zip').innerText()));
  await button('Show details of running.zip').click();
  ok('a cancelled job says who stopped it', /Stopped by admin/.test(await page.locator('.adm-more').innerText()));

  // ---- users
  await page.getByRole('link', { name: 'Users', exact: true }).click();
  await heading('Users');
  await page.locator('.adm-users').waitFor();
  const person = (email) => page.locator('.adm-users tbody tr', { hasText: email });
  ok('each person with role, jobs, AI runs and status', /User/.test(await person('pat@example.com').innerText()) && /Active/.test(await person('pat@example.com').innerText()));
  ok('you are marked, and an admin has no Block button', /\(you\)/.test(await person('boss@example.com').innerText()) && (await person('boss@example.com').getByRole('button').count()) === 0);
  await shot('users');
  await axe('Users, dark');
  await person('pat@example.com').getByRole('button').click();
  await dialog.waitFor();
  ok('Block says what it does', /signed out, their queued and running jobs stop/.test(await dialog.innerText()));
  await dialog.getByRole('button', { name: 'Block', exact: true }).click();
  await toast('User blocked.');
  await waitFor('blocked', async () => /Blocked/.test(await person('pat@example.com').innerText()));
  await pat.page.goto(`${APP}/app`);
  await pat.page.waitForURL(`${APP}/login`);
  ok('the blocked user is signed out', pat.page.url() === `${APP}/login`);
  await pat.page.goto(`${APP}/login?error=blocked`);
  ok('the sign-in page says the account is blocked', (await pat.page.getByRole('alert').innerText()) === 'This account is blocked. Ask the owner.');
  ok('and what the owner can see', (await pat.page.getByText('The owner of ArcWise can see your email address').count()) === 1);
  await axe('sign in, blocked', pat.page);
  await person('pat@example.com').getByRole('button').click();
  await toast('can sign in again.');
  await waitFor('unblocked', async () => /Active/.test(await person('pat@example.com').innerText()));
  ok('Unblock gives the account back', (await pat.context.request.post(`${APP}/auth/test-login`, { data: { email: 'pat@example.com' } })).ok());

  // ---- templates, colours and fonts
  const nav = (name) => page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name, exact: true });
  const sw = (name) => page.getByRole('switch', { name: `Show ${name} to users`, exact: true });
  const checked = (name) => sw(name).getAttribute('aria-checked');
  await nav('Templates').click();
  await heading('Templates');
  await sw('Floatbar').waitFor();
  ok('the three templates, all shown, with no Add or Delete', (await page.getByRole('switch').count()) === 3 && (await page.getByRole('button', { name: /^(Add|Delete)/ }).count()) === 0);
  await shot('templates');
  await axe('Templates, dark');
  await sw('Floatbar').focus();
  await page.keyboard.press('Space');
  await toast('Floatbar is now hidden.');
  await sleep(200);
  ok('a switch hides a template and keeps the focus', await checked('Floatbar') === 'false' && await focused() === 'Show Floatbar to users', await focused());
  await button('Edit Sidebar').click();
  const form = page.getByRole('form', { name: 'Edit Sidebar' });
  await form.getByLabel('Name').fill('Big name');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await waitFor('name refused', async () => /This name is in use/.test(await form.innerText()));
  await form.getByLabel('Name').fill('Side rail');
  await form.getByLabel('Short description').fill('Menu on the left');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await toast('Saved Side rail.');
  await sleep(200);
  ok('Edit renames a template and returns the focus', /Side rail\s+Menu on the left/.test(await page.locator('.adm-list').innerText()) && await focused() === 'Edit Side rail', await focused());

  await nav('Colours and fonts').click();
  await heading('Colours and fonts');
  await sw('Moonlight').waitFor();
  await button('Add colour set').click();
  const add = page.getByRole('form', { name: 'Add a colour set' });
  await add.getByLabel('Name').fill('Sea');
  await add.getByLabel('Main colour').fill('#aaaaaa');
  await add.getByRole('button', { name: 'Save colour set' }).click();
  await waitFor('refused', async () => /4\.5 to 1/.test(await add.innerText()));
  ok('a set that is hard to read is refused with the reason', /Too hard to read/.test(await add.innerText()));
  await axe('add colour set');
  await add.getByLabel('Main colour').fill('#0b3d66');
  await add.getByLabel('Soft background').fill('#e8f1f8');
  await add.getByLabel('Accent').fill('#ffb703');
  await add.getByRole('button', { name: 'Save colour set' }).click();
  await toast('Saved Sea.');
  await sleep(200);
  ok('the set is added, and the focus returns to the button', (await sw('Sea').count()) === 1 && await focused() === 'Add colour set', await focused());
  await sw('Moonlight').click();
  await toast('Moonlight is now hidden.');
  await sw('Classic').click();
  await toast('Classic is now hidden.');
  await sw('Friendly').click();
  await toast('Friendly is now hidden.');
  await sw('Strong').click();
  await toast('Keep at least one font shown.');
  ok('the last font stays shown, and fonts have no Remove', await checked('Strong') === 'true' && (await button('Remove Strong').count()) === 0);
  await shot('looks');
  await axe('Colours and fonts, dark');

  // what the user sees on the template page
  const draft = await upload('draft.zip', 'steps');
  await waitFor('agent 1', async () => (await (await pat.context.request.get(`${APP}/api/jobs/${draft}`)).json()).status.state === 'waiting', 300000);
  for (const n of [2, 3, 4]) {
    const res = await pat.context.request.post(`${APP}/api/jobs/${draft}/next`, { data: { agent: n } });
    if (!res.ok()) throw new Error(`agent ${n}: ${await res.text()}`);
    await waitFor(`agent ${n}`, async () => { const s = (await (await pat.context.request.get(`${APP}/api/jobs/${draft}`)).json()).status; return s.state === 'waiting' && s.agent === n; }, 300000);
  }
  const user = pat.page;
  await user.goto(`${APP}/app/${draft}/template`);
  await user.getByRole('heading', { level: 1, name: 'Pick a template for your new site' }).waitFor({ timeout: 60000 });
  ok('the hidden template is not offered, the renamed one has its new name', (await user.locator('.tcard>strong').allInnerTexts()).join() === 'Side rail,Big name');
  const radios = async (name) => user.locator(`input[name=${name}]`).evaluateAll((els) => els.map((e) => `${e.value.startsWith('c-') ? 'added' : e.value}${e.checked ? '*' : ''}`).join());
  ok('colour sets and fonts as the admin set them', await radios('colours') === 'garden*,fiesta,added' && await radios('font') === 'strong*', `${await radios('colours')} | ${await radios('font')}`);
  ok('the text does not call a stand-in set suggested', /This template starts with: Garden and Strong\./.test(await user.locator('.look').innerText()), await user.locator('.look>p').innerText());
  await user.locator('.opt', { hasText: 'Sea' }).click();
  await waitFor('previews', async () => (await user.locator('.tcard iframe').count()) === 2, 400000);
  ok('the previews are asked for the added set', /colours=c-/.test(await user.locator('.tcard iframe').first().getAttribute('src')));
  await user.waitForTimeout(2000);
  await user.screenshot({ path: path.join(OUT, 'pick.png'), fullPage: true });
  await axe('template page', user);
  await user.getByRole('button', { name: 'Build React site' }).click();
  await waitFor('agent 5', async () => (await (await pat.context.request.get(`${APP}/api/jobs/${draft}`)).json()).status.state === 'done', 400000);
  const built = await (await pat.context.request.get(`${APP}/api/jobs/${draft}`)).json();
  ok('the site is built with the renamed template and the added set', built.meta.templateName === 'Side rail' && built.meta.colourSet?.primary === '#0B3D66' && built.result.react.checks.build === 'pass');
  await user.goto(`${APP}/app/${draft}`);
  const rebuilds = user.locator('button', { hasText: /^Rebuild with/ }); // in a section that may be closed
  await user.locator('button', { hasText: 'Rebuild with Big name' }).waitFor({ state: 'attached', timeout: 60000 });
  ok('the job page uses the new name, and offers shown templates only', /Side rail/.test(await user.locator('body').textContent()) && (await rebuilds.count()) === 1, (await rebuilds.allTextContents()).join());

  // removing the set
  await page.goto(`${APP}/admin/looks`);
  await sw('Sea').waitFor();
  await button('Remove Sea').click();
  ok('Remove asks first', /Sites already built keep their look/.test(await dialog.innerText()));
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await toast('Colour set removed.');
  await waitFor('gone', async () => (await sw('Sea').count()) === 0);
  await sleep(200);
  ok('removed: the row goes and the focus moves to the heading', await focused() === 'Colours and fonts', await focused());

  // ---- light theme and a phone's width
  await page.evaluate(() => localStorage.setItem('arcwise-theme', 'light'));
  await page.goto(`${APP}/admin`);
  await page.locator('.adm-table').waitFor();
  await shot('jobs-light');
  await axe('Jobs, light');
  await page.goto(`${APP}/admin/users`);
  await page.locator('.adm-users').waitFor();
  await axe('Users, light');
  for (const [url, name] of [['/admin/templates', 'templates-light'], ['/admin/looks', 'looks-light']]) {
    await page.goto(APP + url);
    await page.locator('.adm-item').first().waitFor();
    await shot(name);
    await axe(name);
  }
  await page.setViewportSize({ width: 360, height: 780 });
  for (const [url, name] of [['/admin', 'phone-jobs'], ['/admin/users', 'phone-users'], ['/admin/templates', 'phone-templates'], ['/admin/looks', 'phone-looks']]) {
    await page.goto(APP + url);
    await page.locator('.adm-table, .adm-item').first().waitFor();
    ok(`360px ${url}: the page itself does not scroll sideways`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(name);
    await axe(`360px ${url}`);
  }
  ok('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  ok('test run', false, e.stack.slice(0, 600));
}
await browser?.close();
stopAll();
await db?.end().catch(() => {});
await sleep(1000);
fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} check(s) failed` : 'all passed');
process.exit(failed ? 1 : 0);
