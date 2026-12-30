// npm run test:picker -> the Pick template screen on its own server (3102) and web (5274) with a throw-away jobs folder.
// SKIP_FIX=1: no AI calls. Upload the bakery sample, then: default choice, colour set and font, what the previews show,
// keyboard, Back, the fields Start analysis sends, the plain card, and ArcWise's own analyzer on the screen.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { chromium } from 'playwright';
import { serveDir } from '../lib/agent5/checks.mjs';

const OUT = path.resolve('tests/.out-pick/screen');
const JOBS = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-picker-'));
const env = { ...process.env, PORT: '3102', SKIP_FIX: '1', JOBS_DIR: JOBS, API_PORT: '3102' };
const APP = 'http://localhost:5274';
const API = 'http://localhost:3102';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const waitFor = async (what, fn, ms = 300000) => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(500); }
};
const start = (args, cwd) => spawn(process.execPath, args, { cwd, env, stdio: 'ignore' });
const stop = (p) => (process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']) : p.kill()); // only what this test started

// ArcWise's analyzer reads an address, and this screen exists only after an upload: it gets a copy of the screen as it
// stands (styles included, scripts and preview frames left out).
async function analyzed(page, name) {
  const html = await page.evaluate(() => {
    document.querySelectorAll('input').forEach((i) => { if (i.checked) i.setAttribute('checked', ''); });
    const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
    const root = document.documentElement.cloneNode(true);
    root.querySelectorAll('script, style, link[rel="stylesheet"], iframe').forEach((e) => e.remove());
    const style = document.createElement('style');
    style.textContent = css;
    root.querySelector('head').appendChild(style);
    return `<!doctype html>${root.outerHTML}`;
  });
  const dir = path.join(OUT, `copy-${name}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  const s = await serveDir(dir);
  const out = await new Promise((resolve) => {
    const c = spawn(process.execPath, ['analyze.mjs', s.url], { env: { ...process.env, ANALYZE_REDUCED_MOTION: '1' } });
    let text = '';
    c.stdout.on('data', (b) => (text += b));
    c.on('close', () => resolve(JSON.parse(text)));
  });
  await s.close();
  return out;
}

let api, web, browser;
try {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const zip = path.join(OUT, 'demo-site.zip');
  const z = new AdmZip();
  z.addLocalFolder('tests/fixtures/v3/bakery');
  z.writeZip(zip);
  for (const url of [API, APP]) if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use`);
  api = start(['server/index.mjs']);
  web = start(['node_modules/vite/bin/vite.js', '--port', '5274'], 'web');
  await waitFor('server and web', async () => (await fetch(`${APP}/api/settings`)).ok, 90000);
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 1180 }, colorScheme: 'dark' });
  await context.addInitScript(() => { try { localStorage.setItem('arcwise-theme', 'system'); } catch {} }); // the previews are sandboxed
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${APP}/app`);
  await page.setInputFiles('input[type=file]', zip);
  await page.getByRole('button', { name: 'Upload and start Agent 1' }).click();
  for (const n of [2, 3, 4]) await page.getByRole('button', { name: `Start Agent ${n}` }).click({ timeout: 300000 });
  await page.getByRole('link', { name: 'Pick a template' }).click({ timeout: 300000 });
  await page.getByRole('heading', { name: 'Pick a template for your new site' }).waitFor();
  const card = (name) => page.getByRole('button', { name: new RegExp(`^${name}: .*See the whole site`) });
  const radio = (name) => page.getByRole('radio', { name: new RegExp(`^${name}`) });
  const chosen = () => page.locator('.gopen[aria-pressed="true"]').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label').split(':')[0]));
  const checked = () => page.locator('.look input:checked').evaluateAll((i) => i.map((x) => x.value));
  const srcs = () => page.locator('.gallery iframe').evaluateAll((f) => f.map((x) => x.getAttribute('src').split('/preview/')[1]));
  const frameVar = async (part, name) => page.frames().find((f) => f.url().includes(`/preview/${part}`)).evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  const loaded = () => waitFor('gallery frames', async () => (await page.locator('.gallery iframe').count()) === 3 && (await page.locator('.gallery .pv-wait').count()) === 0, 300000);
  await loaded();

  // which previews (Floatbar, Sidebar, Big name) move within a few seconds; the wait covers the stop at the bottom
  async function scrolling(p) {
    const read = () => Promise.all(['floatbar', 'sidebar', 'bigname'].map((t) => p.frames().find((f) => f.url().includes(`/preview/${t}/`)).evaluate(() => Math.round(scrollY))));
    await sleep(400);
    const first = await read(), moved = [false, false, false];
    for (let i = 0; i < 6; i++) { await sleep(500); (await read()).forEach((y, n) => { if (y !== first[n]) moved[n] = true; }); }
    return moved;
  }

  // ---- what is on the screen
  const main = await page.locator('main').innerText();
  ok('no step bar and no Back', (await page.locator('.stepbar').count()) === 0 && (await page.getByRole('button', { name: 'Back' }).count()) === 0);
  ok('file line', /demo-site\.zip · 1 page(?! found)/.test(main));
  ok('three cards with names', (await page.locator('.tcard').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).join('|')
    === 'Floatbar Menu floats on top|Sidebar Menu in a side panel|Big name Your name fills the top');
  ok('default: Floatbar, Moonlight, Strong', (await chosen()).join() === 'Floatbar' && (await checked()).join() === 'moonlight,strong');
  ok('each preview as suggested until a pick', (await srcs()).join('|') === `floatbar/|sidebar/|bigname/`.split('|').join('|') && (await frameVar('sidebar/', '--p')) === '#0B6547');
  const rows = async () => page.locator('.ratios dd').allInnerTexts();
  ok('contrast rows of Moonlight', (await rows()).join('|') === '13.5 to 1, pass|14.7 to 1, pass|12.0 to 1, pass|5.3 to 1, pass', (await rows()).join('|'));
  const suggested = () => page.locator('.look .opt').filter({ hasText: 'Suggested' }).evaluateAll((l) => l.map((x) => x.querySelector('input').value).join());
  ok('suggested marks for Floatbar', (await suggested()) === 'moonlight,strong');
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, 'dark.png'), fullPage: true });

  // ---- one button pauses and plays all the previews (WCAG 2.2.2)
  const pause = page.getByRole('button', { name: 'Pause previews', exact: true });
  const play = page.getByRole('button', { name: 'Play previews', exact: true });
  await page.mouse.move(2, 2);
  ok('pause button above the cards, previews playing', (await pause.count()) === 1 && (await pause.getAttribute('aria-pressed')) === null
    && (await pause.boundingBox()).y < (await page.locator('.gallery').boundingBox()).y && (await scrolling(page)).every(Boolean));
  await pause.click();
  await page.mouse.move(2, 2);
  ok('click pauses all three', (await play.count()) === 1 && !(await scrolling(page)).some(Boolean));
  await play.click();
  await page.mouse.move(2, 2);
  ok('click again plays', (await pause.count()) === 1 && (await scrolling(page)).every(Boolean));
  await page.getByRole('heading', { level: 1 }).focus();
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => ({ text: document.activeElement.textContent, outline: getComputedStyle(document.activeElement).outlineStyle, width: getComputedStyle(document.activeElement).outlineWidth }));
  ok('Tab reaches the button, focus visible on it', ring.text === 'Pause previews' && ring.outline === 'solid' && ring.width === '3px', JSON.stringify(ring));
  await page.keyboard.press('Enter');
  ok('Enter pauses', (await play.count()) === 1 && !(await scrolling(page)).some(Boolean));
  await page.keyboard.press('Space');
  ok('Space plays', (await pause.count()) === 1 && (await scrolling(page)).every(Boolean));
  await card('Sidebar').hover();
  ok('hover still pauses its own preview only', (await scrolling(page)).join() === 'true,false,true');
  await page.mouse.move(2, 2);

  // ---- choosing a template moves colours and font to its suggested ones
  await card('Sidebar').click();
  await page.getByRole('dialog').waitFor();
  ok('a click selects and shows the whole site', (await page.getByRole('dialog').getAttribute('aria-label')) === 'Sidebar template, full preview');
  await page.keyboard.press('Escape');
  ok('Sidebar chosen, Garden and Friendly', (await chosen()).join() === 'Sidebar' && (await checked()).join() === 'garden,friendly' && (await suggested()) === 'garden,friendly');
  ok('panel names the template', (await page.locator('#look-h').innerText()) === 'Colours and font for Sidebar');

  // ---- a picked colour set and font show in all previews, the full one too
  await radio('Fiesta').check({ force: true });
  await radio('Classic').check({ force: true });
  await loaded();
  ok('pick is in every preview address', (await srcs()).every((s) => /\?colours=fiesta&font=classic$/.test(s)), (await srcs()).join(' '));
  await waitFor('new look', async () => (await frameVar('floatbar/', '--p')) === '#813405');
  for (const t of ['floatbar', 'sidebar', 'bigname']) {
    const got = await waitFor(`${t} font`, () => page.frames().find((f) => f.url().includes(`/preview/${t}/?`)).evaluate(async () => {
      await document.fonts.ready;
      const h = document.querySelector('h1, h2');
      return h && { p: getComputedStyle(document.documentElement).getPropertyValue('--p').trim(), font: getComputedStyle(h).fontFamily, loaded: [...document.fonts].some((f) => f.status === 'loaded' && f.family.includes('Roboto Serif')) };
    }), 20000);
    ok(`${t} preview is in Fiesta and Classic`, got.p === '#813405' && got.font.includes('Roboto Serif') && got.loaded, JSON.stringify(got));
  }
  await card('Sidebar').click();
  ok('full preview has the pick', /\/sidebar\/\?full&colours=fiesta&font=classic$/.test(await page.locator('.fp-view iframe').getAttribute('src')));
  await page.keyboard.press('Escape');
  ok('clicking the chosen card keeps the pick', (await checked()).join() === 'fiesta,classic');

  // ---- keyboard: the radios are reached by Tab, moved by the arrows, and show where the focus is
  await card('Big name').focus();
  await page.keyboard.press('Tab');
  const focused = () => page.evaluate(() => ({ v: document.activeElement.value, outline: getComputedStyle(document.activeElement.closest('.opt') || document.activeElement).outlineStyle }));
  let at = await focused();
  ok('Tab goes from the cards to the colour sets, focus visible', at.v === 'fiesta' && at.outline === 'solid', JSON.stringify(at));
  await page.keyboard.press('ArrowRight');
  ok('arrows change the colour set', (await checked()).join() === 'moonlight,classic');
  await page.keyboard.press('Tab');
  at = await focused();
  ok('Tab goes on to the fonts', at.v === 'classic' && at.outline === 'solid', JSON.stringify(at));
  await page.keyboard.press('ArrowLeft');
  ok('arrows change the font', (await checked()).join() === 'moonlight,friendly');
  const unnamed = await page.locator('main :is(button, input)').evaluateAll((all) => all.filter((e) => !(e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent).trim()).length);
  ok('every control has a name', unnamed === 0, String(unnamed));

  // ---- another template: back to its suggested set and font, previews too
  await card('Big name').click();
  await page.keyboard.press('Escape');
  await loaded();
  ok('another template resets the pick', (await checked()).join() === 'fiesta,classic' && (await srcs()).every((s) => !s.includes('?')), (await srcs()).join(' '));

  // ---- light mode, narrow screen, and the analyzer
  await page.emulateMedia({ colorScheme: 'light' });
  await waitFor('light mode', async () => (await page.getAttribute('html', 'data-theme')) === 'light', 5000);
  await card('Floatbar').click();
  await page.keyboard.press('Escape');
  await loaded();
  await page.getByRole('heading', { level: 1 }).focus();
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, 'light.png'), fullPage: true });
  for (const mode of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: mode });
    await waitFor(mode, async () => (await page.getAttribute('html', 'data-theme')) === mode, 5000);
    await sleep(500);
    const a = await analyzed(page, mode);
    const clean = Array.isArray(a) && a.length === 0; // the report is the list of problems; a failure is an object
    ok(`ArcWise analyzer, ${mode}: no problems`, clean, clean ? '' : Array.isArray(a) ? a.map((v) => `${v.id}(${v.nodes.length}) ${v.nodes[0]?.target}`).join('; ') : a.message);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await sleep(500);
  ok('360px: no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1280, height: 1180 });

  // ---- Build React site sends the template, colours and font
  let sent;
  await page.route('**/api/jobs/*/next', async (route) => { sent = route.request().postDataJSON(); await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"held by the test"}' }); });
  const startButton = page.getByRole('button', { name: 'Build React site' });
  await startButton.click();
  await waitFor('request', () => sent, 5000);
  ok('no pick: the suggested colours and font are sent', JSON.stringify(sent) === '{"agent":5,"template":"floatbar","colours":"moonlight","font":"strong"}', JSON.stringify(sent));
  await radio('Garden').check({ force: true });
  sent = null;
  await startButton.click();
  await waitFor('request', () => sent, 5000);
  ok('one pick: it is sent, the other is the suggested one', JSON.stringify(sent) === '{"agent":5,"template":"floatbar","colours":"garden","font":"strong"}', JSON.stringify(sent));
  await page.unroute('**/api/jobs/*/next');
  await startButton.click();
  await page.waitForURL(/\/app\/[a-z0-9]{10}$/);
  const id = page.url().split('/').pop();
  const meta = JSON.parse(fs.readFileSync(path.join(JOBS, id, 'meta.json'), 'utf8'));
  ok('the server holds the choice', meta.template === 'floatbar' && meta.colours === 'garden' && meta.font === 'strong', `${meta.template} ${meta.colours} ${meta.font}`);
  await waitFor('job done', async () => ['done', 'error'].includes((await (await fetch(`${API}/api/jobs/${id}`)).json()).status.state), 400000);

  // ---- no preview: a plain card with the template's name
  const none = await context.newPage();
  await none.route('**/api/jobs/*/previews', (route) => route.fulfill({ contentType: 'application/json', body: '{"state":"error","ready":[],"error":"The preview could not be built"}' }));
  await none.goto(`${APP}/app`);
  await none.setInputFiles('input[type=file]', zip);
  await none.getByRole('button', { name: 'Upload and start Agent 1' }).click();
  for (const n of [2, 3, 4]) await none.getByRole('button', { name: `Start Agent ${n}` }).click({ timeout: 300000 });
  await none.getByRole('link', { name: 'Pick a template' }).click({ timeout: 300000 });
  await none.locator('.gallery .pv-wait strong').first().waitFor();
  ok('no preview: plain cards with the names', (await none.locator('.gallery .pv-wait strong').allInnerTexts()).join() === 'Floatbar,Sidebar,Big name' && (await none.locator('.gallery iframe').count()) === 0);
  ok('no preview: the choice still works', (await none.getByRole('button', { name: 'Retry' }).count()) === 3 && (await none.locator('.look input').count()) === 6);
  await none.screenshot({ path: path.join(OUT, 'no-preview.png'), fullPage: true });

  // ---- reduced motion: the previews start paused, and play when asked
  const calm = await (await browser.newContext({ viewport: { width: 1280, height: 1180 }, reducedMotion: 'reduce' })).newPage();
  calm.on('pageerror', (e) => errors.push(e.message));
  await calm.goto(`${APP}/app`);
  await calm.setInputFiles('input[type=file]', zip);
  await calm.getByRole('button', { name: 'Upload and start Agent 1' }).click();
  for (const n of [2, 3, 4]) await calm.getByRole('button', { name: `Start Agent ${n}` }).click({ timeout: 300000 });
  await calm.getByRole('link', { name: 'Pick a template' }).click({ timeout: 300000 });
  await waitFor('calm frames', async () => (await calm.locator('.gallery iframe').count()) === 3 && (await calm.locator('.gallery .pv-wait').count()) === 0, 300000);
  await sleep(1500);
  ok('reduced motion: starts paused, button says Play previews', (await calm.getByRole('button', { name: 'Play previews', exact: true }).count()) === 1 && !(await scrolling(calm)).some(Boolean));
  await calm.getByRole('button', { name: 'Play previews', exact: true }).click();
  await calm.mouse.move(2, 2);
  ok('reduced motion: Play previews plays', (await scrolling(calm)).every(Boolean));
  ok('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  ok('test run', false, e.message.slice(0, 400));
} finally {
  await browser?.close();
  for (const p of [api, web]) if (p) stop(p);
  await sleep(1000);
  fs.rmSync(JOBS, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
