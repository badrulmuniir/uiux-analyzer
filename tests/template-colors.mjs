// npm run test:template-colors -> each template, built with custom colours, shows them: nav = Primary, body =
// Secondary, button = Third, link = darkened Third. The Pick theme preview shows the same. No server, no AI.
// Another site: node tests/template-colors.mjs <folder> <entry.html>  (what it lacks, e.g. a button, shows "none")
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { extractSite } from '../lib/agent5/extract.mjs';
import { prepareSite, buildSite, unlinkModules } from '../lib/agent5/build.mjs';
import { customCss, palette, parseChoice } from '../shared/colors.mjs';

const COLORS = { primary: '#0B6547', secondary: '#EAF6F2', third: '#FFD400' };
const TEMPLATES = ['minimal', 'sidebar', 'pill'];
const [, , folder, page = 'index.html'] = process.argv;
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const css = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const pal = palette(COLORS);
const WANT = { nav: css(pal.nav), body: css(pal.body), button: css(pal.accent), link: css(pal.link) };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-tpl-'));
const upload = path.join(tmp, 'upload');
if (folder) fs.cpSync(folder, upload, { recursive: true });
else {
  fs.mkdirSync(upload);
  fs.writeFileSync(path.join(upload, page), `<!doctype html><html lang="en"><head><title>Colour test</title></head><body>
<header><a href="index.html">Colour test</a><nav><a href="index.html">Home</a><a href="#visit">Visit</a></nav></header>
<main><h1>Colour test</h1><p>Read <a href="https://example.com/">our notes</a> before you visit.</p>
<section id="visit"><h2>Visit</h2><form><label for="n">Your name</label><input id="n" name="n"><button type="submit">Send</button></form></section></main>
<footer><p>Footer words.</p></footer></body></html>`);
}

const read = (tab) => tab.evaluate(() => {
  const of = (selector, prop) => { const e = document.querySelector(selector); return e ? getComputedStyle(e)[prop] : 'none'; };
  return { nav: of('.arc-nav', 'backgroundColor'), body: of('body', 'backgroundColor'), button: of('.arc-btn', 'backgroundColor'), link: of('main p a:not(.arc-btn):not([data-chip])', 'color') };
});
const serve = async (dir) => {
  const srv = http.createServer((q, res) => {
    const file = path.join(dir, q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((done) => srv.listen(0, done));
  return srv;
};

let browser;
try {
  ok('the test colours pass the rules', !parseChoice(COLORS).error);
  // the previews, as the server builds them (they take the colours later, as a message)
  const previews = spawnSync(process.execPath, ['lib/agent5/preview-build.mjs', tmp, page], { encoding: 'utf8' });
  if (previews.status !== 0) throw new Error(`previews: ${fs.readFileSync(path.join(tmp, 'preview', 'status.json'), 'utf8')}`);
  browser = await chromium.launch();
  for (const template of TEMPLATES) {
    const stage = path.join(tmp, template, 'extract'), site = path.join(tmp, template, 'site');
    const { content } = extractSite(upload, stage, { entry: page, template });
    prepareSite(site, stage, content, { colors: COLORS, shine: false });
    let built;
    try { built = buildSite(site); } finally { unlinkModules(site); }
    if (!built.ok) throw new Error(`${template} did not build: ${built.log.slice(-300)}`);
    const assets = path.join(site, 'dist', 'assets');
    const sheet = fs.readdirSync(assets).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(assets, f), 'utf8')).join('');
    // the minifier may lower-case the hex
    ok(`${template}: built CSS has Primary for the nav`, new RegExp(`\\.arc-nav\\{[^}]*background-color:${COLORS.primary}`, 'i').test(sheet));
    ok(`${template}: built CSS has Secondary for the body`, new RegExp(`body[^{}]*\\{[^}]*background-color:${COLORS.secondary}`, 'i').test(sheet));

    const shown = {};
    for (const [what, dir] of [['built', path.join(site, 'dist')], ['preview', path.join(tmp, 'preview', template)]]) {
      const srv = await serve(dir);
      const tab = await browser.newPage({ reducedMotion: 'reduce' });
      await tab.goto(`http://localhost:${srv.address().port}/`);
      await tab.locator('.arc-nav').waitFor();
      if (what === 'preview') await tab.evaluate((text) => new Promise((done) => { postMessage({ arcwise: 'theme', css: text }, '*'); setTimeout(done, 200); }), customCss(COLORS));
      shown[what] = await read(tab);
      // nav items: the current one, a hovered one, and the keyboard focus outline
      const items = tab.locator('.arc-nav ul a:visible:not(.arc-btn)');
      const style = (a) => a.evaluate((e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, text: s.color, weight: s.fontWeight, line: s.boxShadow, outline: `${s.outlineStyle} ${s.outlineColor}` }; });
      for (const [size, width] of [['wide', 1280], ['phone', 390]]) {
        await tab.setViewportSize({ width, height: 800 });
        if (size === 'phone') await tab.locator('.arc-nav button').click();
        const current = tab.locator('.arc-nav ul a[aria-current]:visible').first();
        const other = tab.locator('.arc-nav ul a:visible:not([aria-current]):not(.arc-btn)').first();
        await current.waitFor();
        await other.hover();
        const [on, over] = [await style(current), await style(other)];
        const good = (s) => s.bg === css(pal.navItem) && s.text === 'rgb(255, 255, 255)';
        ok(`${template} ${what} ${size}: current item is darker, bold, with a white line`, good(on) && on.weight === '600' && /rgb\(255, 255, 255\) 0px -2px 0px 0px inset/.test(on.line), JSON.stringify(on));
        ok(`${template} ${what} ${size}: hovered item is darker, without a line`, good(over) && over.line === 'none', JSON.stringify(over));
      }
      await items.first().focus();
      await tab.keyboard.press('Tab');
      const focus = await tab.evaluate(() => { const s = getComputedStyle(document.activeElement); return `${s.outlineStyle} ${s.outlineColor}`; });
      ok(`${template} ${what}: white keyboard focus outline`, focus === 'solid rgb(255, 255, 255)', focus);
      await tab.close();
      srv.close();
    }
    console.log(`     ${template} built:`, JSON.stringify(shown.built));
    ok(`${template}: built site shows the four colours`, Object.entries(shown.built).every(([k, v]) => v === WANT[k] || (folder && v === 'none')), `want ${JSON.stringify(WANT)}`);
    ok(`${template}: preview matches the built site`, JSON.stringify(shown.preview) === JSON.stringify(shown.built), JSON.stringify(shown.preview));
  }
} catch (e) {
  ok('test run', false, e.message.slice(0, 400));
} finally {
  await browser?.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
