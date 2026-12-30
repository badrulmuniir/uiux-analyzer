// npm run test:login -> the sign-in screen and the signed-in app, in a browser. Uses DATABASE_URL_TEST only, and empties
// it (same rules as test:db). Own server (3106) and web (5278), throw-away jobs folders, fake Google values, SKIP_FIX=1.
// Sessions come from the test login; Google is never called.
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const URL_TEST = process.env.DATABASE_URL_TEST?.trim();
const where = (u) => { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`.replace(/^(127\.0\.0\.1|\[::1\]):/, 'localhost:'); };
const stopHere = (why) => { console.log(`FAIL test:login not run: ${why}`); process.exit(1); };
if (!URL_TEST) stopHere('DATABASE_URL_TEST is not set (see .env.example)');
const DB_NAME = decodeURIComponent(new URL(URL_TEST).pathname.slice(1));
if (!/^[A-Za-z0-9_]+_test$/.test(DB_NAME)) stopHere('the DATABASE_URL_TEST database name must end in _test');
if (process.env.DATABASE_URL?.trim() && where(process.env.DATABASE_URL) === where(URL_TEST)) stopHere('DATABASE_URL_TEST is the main database');

const OUT = path.resolve('tests/.out-pick/login');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-login-test-'));
const API = 'http://localhost:3106';
const APP = 'http://localhost:5278';
const env = (extra) => ({ ...process.env, PORT: '3106', API_PORT: '3106', SKIP_FIX: '1', ANTHROPIC_API_KEY: '', DATABASE_URL: '', ARCWISE_DB: '', ARCWISE_AUTH: '', ARCWISE_TEST_LOGIN: '', NODE_ENV: '',
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_SECRET: randomBytes(32).toString('base64url'), FRONTEND_URL: APP, GOOGLE_REDIRECT_URI: `${API}/auth/google/callback`, ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 60000, every = 200) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(every); }
};
const stop = async (p) => { // only what this test started
  if (!p || p.exitCode !== null) return;
  const gone = new Promise((r) => p.once('exit', r));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']); else p.kill();
  await gone;
};

let server, web, browser, db;
const startServer = async (extra) => {
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: env(extra), stdio: 'ignore' });
  await waitFor('server', async () => (await fetch(`${API}/api/settings`)).ok);
};
const at = (page, p) => page.waitForURL(`${APP}${p}`, { timeout: 15000 }).then(() => true, () => false);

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
  const migrated = spawnSync(process.execPath, ['db/migrate.mjs'], { env: env({ DATABASE_URL: URL_TEST }), encoding: 'utf8' });
  if (migrated.status !== 0) throw new Error(`migrate failed: ${migrated.stderr}`);

  await startServer({ JOBS_DIR: path.join(TMP, 'jobs'), DATABASE_URL: URL_TEST, ARCWISE_DB: '1', ARCWISE_AUTH: '1', ARCWISE_TEST_LOGIN: '1' });
  if (await fetch(APP).then(() => true, () => false)) throw new Error(`${APP} is already in use`);
  web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5278'], { cwd: 'web', env: env({}), stdio: 'ignore' });
  await waitFor('web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();

  // ---- the screen, in both themes
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => localStorage.setItem('arcwise-theme', 'system'));
    const page = await context.newPage();
    for (const p of ['/app', '/app/settings', '/app/aaaaaaaaaa']) {
      await page.goto(APP + p);
      ok(`${theme}: signed out, ${p} opens /login`, await at(page, '/login'), page.url());
    }
    await page.getByRole('heading', { level: 1, name: 'Sign in to ArcWise' }).waitFor();
    const button = page.getByRole('link', { name: 'Continue with Google' });
    const box = await button.boundingBox();
    ok(`${theme}: the button goes to /auth/google and is at least 44px high`, await button.getAttribute('href') === '/auth/google' && box.height >= 44, `${box.height}`);
    ok(`${theme}: one h1, one main, no password or email field, no error`, await page.locator('h1').count() === 1 && await page.locator('main').count() === 1 && await page.locator('input').count() === 0 && await page.getByRole('alert').count() === 0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, `login-${theme}.png`) });
    for (let i = 0; i < 2; i++) await page.keyboard.press('Tab'); // the logo link, the button
    const focus = await button.evaluate((b) => ({ here: document.activeElement === b, outline: getComputedStyle(b).outlineStyle }));
    ok(`${theme}: the keyboard reaches the button and the focus shows`, focus.here && focus.outline === 'solid', JSON.stringify(focus));
    for (const [query, text] of [['not_allowed', 'This Google account is not approved yet. Ask the owner to add it.'], ['failed', 'Sign-in did not work. Try again.']]) {
      await page.goto(`${APP}/login?error=${query}`);
      ok(`${theme}: error ${query} is announced`, await page.getByRole('alert').textContent() === text);
      const found = (await new AxeBuilder({ page }).analyze()).violations;
      ok(`${theme}: axe finds 0 violations (error ${query})`, found.length === 0, JSON.stringify(found.map((v) => v.id)));
    }
    await page.goto(`${APP}/login`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    const clean = (await new AxeBuilder({ page }).analyze()).violations;
    ok(`${theme}: axe finds 0 violations on /login`, clean.length === 0 && await page.getAttribute('html', 'data-theme') === theme, JSON.stringify(clean.map((v) => v.id)));
    await context.close();
  }

  // ---- signed in
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const login = () => context.request.post(`${APP}/auth/test-login`, { data: { email: 'pat@example.com' } });
  ok('test login makes a session', (await login()).ok());
  await page.goto(`${APP}/login`);
  ok('after test-login the app lands on the upload screen', await at(page, '/app') && await page.locator('input[type=file]').count() === 1, page.url());
  const trigger = page.locator('.user-btn');
  ok('the sidebar shows the name, not "Guest session"', (await trigger.textContent()).includes('Test user') && await page.getByText('Guest session').count() === 0);
  ok('no picture: a circle with the first letter', await trigger.locator('span.avatar').textContent() === 'T');

  await trigger.focus();
  await page.keyboard.press('Enter');
  const out = page.getByRole('button', { name: 'Sign out' });
  ok('the keyboard opens the menu, with the email, on "Sign out"', await trigger.getAttribute('aria-expanded') === 'true' && await page.getByText('pat@example.com').isVisible() && await out.evaluate((b) => document.activeElement === b));
  const menu = (await new AxeBuilder({ page }).include('.side').analyze()).violations;
  ok('axe finds 0 violations in the sidebar with the menu open', menu.length === 0, JSON.stringify(menu.map((v) => v.id)));
  await page.keyboard.press('Escape');
  ok('Esc closes it and focus returns', await out.count() === 0 && await trigger.getAttribute('aria-expanded') === 'false' && await trigger.evaluate((b) => document.activeElement === b));
  await page.keyboard.press('Space');
  await page.locator('h1').first().click();
  ok('a click elsewhere closes it', await out.count() === 0);

  // ---- a picture, and one that cannot be loaded
  await db.query("UPDATE users SET avatar_url = $1", ['data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==']);
  await page.reload();
  ok('the Google picture is shown', await page.locator('.user-btn img.avatar').waitFor().then(() => true, () => false));
  await db.query('UPDATE users SET avatar_url = $1', [`${APP}/no-such-picture.png.missing`]);
  await page.reload();
  ok('a picture that does not load falls back to the letter', await page.locator('.user-btn span.avatar').waitFor().then(() => true, () => false));

  // ---- sign out, by keyboard
  await trigger.focus();
  await page.keyboard.press('Enter');
  await out.waitFor();
  await page.keyboard.press('Enter');
  ok('sign out returns to /login', await at(page, '/login'), page.url());
  ok('and /api/me is 401', (await context.request.get(`${APP}/api/me`)).status() === 401);

  // ---- the session ends while the app is open
  await login();
  await page.goto(`${APP}/app`);
  await page.locator('.user-btn').waitFor();
  await db.query('DELETE FROM sessions');
  ok('a later 401 goes to /login', await at(page, '/login'), page.url()); // the job list asks every 5 seconds
  await context.close();
  await stop(server);

  // ---- sign-in off
  await startServer({ JOBS_DIR: path.join(TMP, 'open') });
  const open = await (await browser.newContext()).newPage();
  await open.goto(`${APP}/app`);
  await open.getByText('Guest session').waitFor({ timeout: 15000 }).catch(() => {});
  ok('ARCWISE_AUTH unset: the app opens with "Guest session" and no user menu', open.url() === `${APP}/app` && await open.getByText('Guest session').count() === 1 && await open.locator('.user-btn').count() === 0, open.url());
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
