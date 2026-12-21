// Port of the prototype's jstest.py: scroll reveal, header shadow, active link, mobile menu, Esc, reduced motion, no-JS.
// usage: node tests/js-effects.mjs <dist-dir>
import { chromium } from 'playwright';
import { serveDir } from '../lib/agent5/checks.mjs';
const srv = await serveDir(process.argv[2]);
const b = await chromium.launch();
const r = {};
const real = (p) => p.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); // let the fade-in run
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
const p = await ctx.newPage(); await real(p);
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(srv.url + '/'); await p.waitForTimeout(900);
r.revealClassOn = await p.evaluate(() => document.documentElement.classList.contains('js-reveal'));
const lastOpacity = () => p.evaluate(() => getComputedStyle([...document.querySelectorAll('.reveal')].pop()).opacity);
r.belowFoldHiddenBeforeScroll = await lastOpacity();
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(1000);
r.belowFoldAfterScroll = await lastOpacity();
r.headerShadowOnScroll = (await p.evaluate(() => document.querySelector('header > div').className)).includes('shadow-lg');
r.activeLink = await p.evaluate(() => document.querySelector('nav a[aria-current]')?.textContent || null);
r.jsErrors = errs;
const m = await b.newPage({ viewport: { width: 390, height: 800 } }); await real(m);
await m.goto(srv.url + '/'); await m.waitForTimeout(600);
const btn = m.locator('button[aria-controls=mobile-nav]');
if (await btn.count()) {
  r.menuClosed = await btn.getAttribute('aria-expanded');
  await btn.click(); r.menuOpen = await btn.getAttribute('aria-expanded');
  await m.keyboard.press('Escape'); await m.waitForTimeout(150); r.escCloses = (await btn.getAttribute('aria-expanded')) === 'false';
  await btn.click(); await m.mouse.click(200, 700); await m.waitForTimeout(150); r.outsideClickCloses = (await btn.getAttribute('aria-expanded')) === 'false';
} else r.menu = 'no nav in this site';
const q = await (await b.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } })).newPage(); await real(q);
await q.goto(srv.url + '/'); await q.waitForTimeout(600);
r.reducedMotionRevealOff = !(await q.evaluate(() => document.documentElement.classList.contains('js-reveal')));
const n = await (await b.newContext({ javaScriptEnabled: false })).newPage(); await n.goto(srv.url + '/');
r.noJsTextLen = (await n.evaluate(() => document.body.innerText)).length;
await b.close(); await srv.close();
console.log(JSON.stringify(r, null, 1));
