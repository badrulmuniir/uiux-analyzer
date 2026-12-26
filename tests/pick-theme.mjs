// npm run test:pick -> the Pick theme step end to end, on its own server (3101) and web (5273) with a throw-away
// jobs folder. SKIP_FIX=1: no AI calls. Upload greenleaf, check both preview URLs, restart the server, use the
// page (gallery, full-screen dialog, phone, reduced motion), start the job and check the template of the build.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('tests/.out-pick');
const JOBS = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-pick-'));
const env = { ...process.env, PORT: '3101', SKIP_FIX: '1', JOBS_DIR: JOBS, API_PORT: '3101' };
const APP = 'http://localhost:5273';
const API = 'http://localhost:3101';
const ZIP = 'tests/sites/greenleaf.zip';
const WORDS = ['Slow mornings, good coffee', 'Single Origin Coffee', 'Book a table'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 300000) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(500); }
};
const start = (args, cwd) => spawn(process.execPath, args, { cwd, env, stdio: 'ignore' });
const stop = (p) => (process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']) : p.kill()); // only what this test started
const server = () => start(['server/index.mjs']);
const get = async (url) => (await fetch(url)).json();

let api, web, browser;
try {
  fs.mkdirSync(OUT, { recursive: true });
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  api = server();
  web = start(['node_modules/vite/bin/vite.js', '--port', '5273'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // ---- upload and previews
  await page.goto(`${APP}/app`);
  await page.setInputFiles('input[type=file]', ZIP);
  await page.getByRole('button', { name: 'Next: pick theme' }).click();
  await page.getByRole('heading', { name: 'Pick a theme for your new site' }).waitFor();
  ok('loading state, no "Not found"', /Building a preview/.test(await page.locator('main').innerText()) && !/not found/i.test(await page.locator('main').innerText()));
  const id = await waitFor('draft job', () => fs.readdirSync(JOBS).find((d) => /^[a-z0-9]{10}$/.test(d)), 10000);
  ok('a draft is not listed as a job', (await get(`${API}/api/jobs`)).length === 0);
  await waitFor('previews', async () => (await get(`${API}/api/jobs/${id}/previews`)).state === 'done');
  ok('cached in jobs/<id>/preview/', ['minimal', 'sidebar', 'pill'].every((t) => fs.existsSync(path.join(JOBS, id, 'preview', t, 'index.html'))));

  const checkUrls = async (label) => {
    for (const t of ['minimal', 'sidebar', 'pill']) {
      const url = `${APP}/api/jobs/${id}/preview/${t}/`;
      const res = await fetch(url);
      const p = await browser.newPage();
      await p.goto(url);
      const text = await p.locator('body').innerText();
      await sleep(1500);
      const media = await p.evaluate(async () => { await document.fonts.ready; return { images: document.images.length, broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length, fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family) }; });
      ok(`${label}: ${t} preview pictures and font load`, media.images > 0 && media.broken === 0 && media.fonts.some((f) => f.includes(t === 'minimal' ? 'Inter' : 'DM Sans')), JSON.stringify(media));
      await p.close();
      ok(`${label}: ${t} preview 200 with the site's words`, res.status === 200 && WORDS.every((w) => text.includes(w)), `status ${res.status}`);
    }
  };
  await checkUrls('first run');
  stop(api);
  await sleep(1500);
  api = server();
  await waitFor('server after restart', async () => (await fetch(`${API}/api/settings`)).ok, 60000);
  await checkUrls('after a server restart');
  ok('draft survives the restart', (await get(`${API}/api/jobs/${id}`)).status.state === 'draft');

  // ---- gallery
  const cards = page.locator('.gallery > .gcard');
  await waitFor('gallery frames', async () => (await page.locator('.gallery .pv-wait').count()) === 0, 60000);
  const scrollOf = (t) => page.frames().find((f) => f.url().endsWith(`/preview/${t}/`)).evaluate(() => Math.round(scrollY));
  const moving = async () => { await sleep(300); const a = await scrollOf('minimal'); await sleep(700); return (await scrollOf('minimal')) !== a; };
  await page.mouse.move(2, 2);
  await page.getByRole('heading', { level: 1 }).focus();
  ok('cards hold only the preview', (await cards.allInnerTexts()).every((t) => !t.trim()) && (await page.locator('.gallery button').count()) === 3);
  const labels = await page.locator('.gopen').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')));
  ok('card labels, minimal chosen by default', labels[0] === 'Light minimal theme, chosen. Open full preview.' && labels[1] === 'Sidebar theme. Open full preview.' && labels[2] === 'Pill theme. Open full preview.', labels.join(' | '));
  ok('one tick', (await page.locator('.tick').count()) === 1);
  ok('gallery scrolls', await moving());
  await cards.first().hover(); ok('hover pauses', !(await moving()));
  await page.mouse.move(2, 2); ok('leave resumes', await moving());
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '1-gallery.png') });

  // ---- full preview, by keyboard
  const side = page.locator('.gopen').nth(1);
  await side.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  ok('dialog is modal with focus inside', (await dialog.getAttribute('aria-modal')) === 'true' && (await page.evaluate(() => !!document.activeElement.closest('dialog'))));
  const big = await waitFor('full frame', () => page.frames().find((f) => f.url().endsWith('/sidebar/?full')), 20000);
  await sleep(1500);
  ok('full preview shows the site and can be scrolled', (await big.locator('body').innerText()).includes(WORDS[0]) && (await big.evaluate(() => { scrollTo({ top: 600, behavior: 'instant' }); return scrollY > 0; })));
  await sleep(800);
  await page.screenshot({ path: path.join(OUT, '2-full-sidebar.png') });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  ok('Escape returns focus to the card', await side.evaluate((b) => b === document.activeElement));
  await side.click(); await dialog.waitFor();
  await page.getByRole('button', { name: 'Close preview' }).click();
  ok('Close returns focus to the card', await side.evaluate((b) => b === document.activeElement));
  await side.click();
  const seen = [];
  for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: /Show the next theme/ }).click(); seen.push((await dialog.getAttribute('aria-label')).split(' theme')[0]); }
  ok('next arrow cycles through all three', seen.join() === 'Pill,Light minimal,Sidebar', seen.join());
  await page.getByRole('button', { name: 'Show the previous theme: Light minimal' }).click();
  ok('arrows switch theme', (await dialog.getAttribute('aria-label')).startsWith('Light minimal') && (await page.getByRole('button', { name: 'Chosen', exact: true }).getAttribute('aria-pressed')) === 'true');
  await page.getByRole('button', { name: 'Open Sidebar theme full preview' }).click();
  await page.getByRole('button', { name: 'Choose this theme' }).click();
  ok('Choose closes and sets the theme', (await dialog.count()) === 0 && (await side.getAttribute('aria-label')).includes(', chosen'));

  // ---- phone and reduced motion, on the same draft
  await page.setViewportSize({ width: 390, height: 800 });
  await side.click();
  const [view, panel] = [await page.locator('.fp-view').boundingBox(), await page.locator('.fp-side').boundingBox()];
  ok('phone: panel under the preview, no sideways scroll', panel.y >= view.y + view.height && (await page.evaluate(() => document.querySelector('.fp-body').scrollWidth <= innerWidth)));
  await sleep(2000);
  await page.screenshot({ path: path.join(OUT, '3-phone.png') });
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  const calm = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  for (const t of ['minimal', 'sidebar', 'pill']) {
    for (const q of ['', '?full']) {
      await calm.goto(`${APP}/api/jobs/${id}/preview/${t}/${q}`);
      await sleep(800);
      const r = await calm.evaluate(() => ({ y: scrollY, hidden: [...document.querySelectorAll('main section > *, footer')].filter((e) => getComputedStyle(e).opacity !== '1').length }));
      ok(`reduced motion ${t}${q}: still, all visible`, r.y === 0 && r.hidden === 0);
    }
  }

  // ---- colours: the previews take the chosen colours, and so does the build
  const navColour = (t) => page.frames().find((f) => f.url().endsWith(`/preview/${t}/`)).evaluate(() => getComputedStyle(document.querySelector('.arc-nav')).backgroundColor);
  const before = await navColour('sidebar');
  await page.getByRole('button', { name: 'Custom colours' }).click();
  await page.getByRole('button', { name: 'Harbour' }).click();
  const harbour = 'rgb(11, 34, 101)'; // #0B2265
  await waitFor('preview colours', async () => (await navColour('sidebar')) === harbour, 10000);
  ok('all three previews use the chosen colours', (await Promise.all(['minimal', 'sidebar', 'pill'].map(navColour))).every((c) => c === harbour));
  ok('four contrast lines pass', (await page.locator('.cols-checks li').allInnerTexts()).filter((t) => /pass$/.test(t)).length === 4);
  await page.locator('.cols').screenshot({ path: path.join(OUT, '4-colours.png') });
  await side.click(); await dialog.waitFor();
  const full = await waitFor('full frame', () => page.frames().find((f) => f.url().endsWith('/sidebar/?full')), 20000);
  await waitFor('full preview colours', async () => (await full.evaluate(() => getComputedStyle(document.querySelector('.arc-nav')).backgroundColor)) === harbour, 10000);
  ok('full preview uses the chosen colours', true);
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'From my site' }).click();
  await waitFor('site colours back', async () => (await navColour('sidebar')) === before, 10000);
  ok('From my site puts the preview back', true);
  await page.getByRole('button', { name: 'Custom colours' }).click();

  // ---- the chosen template is the one built
  await page.getByRole('button', { name: 'Start analysis' }).click();
  await waitFor('job done', async () => ['done', 'error'].includes((await get(`${API}/api/jobs/${id}`)).status.state), 400000);
  const job = await get(`${API}/api/jobs/${id}`);
  const built = JSON.parse(fs.readFileSync(path.join(JOBS, id, 'react-site', 'src', 'content.json'), 'utf8'));
  ok('final build uses the chosen template', job.status.state === 'done' && job.meta.template === 'sidebar' && job.result.react.template === 'sidebar' && built.site.template === 'sidebar', `${job.status.state} ${job.result?.react?.template}`);
  const theme = fs.readFileSync(path.join(JOBS, id, 'react-site', 'src', 'theme.css'), 'utf8');
  ok('final build uses the chosen colours', job.meta.colors?.primary === '#0B2265' && job.meta.shine === false && theme.includes('#0B2265'));
  ok('the job is now listed', (await get(`${API}/api/jobs`)).length === 1);
  await waitFor('queue idle', async () => !(await get(`${API}/api/settings`)).queue.running, 60000); // 'done' is written just before the job's process exits
  await fetch(`${API}/api/jobs`, { method: 'DELETE' });
  ok('previews are deleted with the job', !fs.existsSync(path.join(JOBS, id)));
  ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  ok('test run', false, e.message.slice(0, 300));
} finally {
  await browser?.close();
  for (const p of [api, web]) if (p) stop(p);
  await sleep(1000);
  fs.rmSync(JOBS, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
