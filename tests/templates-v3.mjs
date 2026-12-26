// npm run test:v3 -> the new templates on real builds (React step only, no AI). Phase 2a: Floatbar.
// Sites: the 4 samples (tests/fixtures/v3), the demo site (Tech Solutions) and the zips in tests/sites.
// Screenshots: tests/.out-v3/screens/<site>-<width>.png. One site only: node tests/templates-v3.mjs demo
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { runReact } from '../lib/agent5/react.mjs';
import { extractSite } from '../lib/agent5/extract.mjs';
import { prepareSite, buildSite, unlinkModules } from '../lib/agent5/build.mjs';
import { serveDir } from '../lib/agent5/checks.mjs';
import { buildHtml } from '../server/report.mjs';
import { safeUrl } from '../templates/react-site/src/v3/url.js';

const TEMPLATE = 'floatbar';
const OUT = path.resolve('tests/.out-v3');
const SHOTS = path.join(OUT, 'screens');
const only = process.argv.slice(2);
if (!only.length) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? `  ${extra}` : ''}`); };

// ---- the sites
const copy = (from, name) => { const to = path.join(OUT, name, 'upload'); fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(from, to, { recursive: true }); return to; };
const demo = () => { const to = path.join(OUT, 'demo', 'upload'); fs.mkdirSync(to, { recursive: true }); fs.copyFileSync('testing1/demo-site.html', path.join(to, 'index.html')); return to; };
const unzip = (name) => {
  const to = path.join(OUT, name, 'upload');
  new AdmZip(path.join('tests/sites', `${name}.zip`)).extractAllTo(to, true);
  const html = fs.readdirSync(to, { recursive: true }).filter((f) => /\.html?$/i.test(f));
  const entry = html.includes('index.html') ? 'index.html' : html.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length)[0];
  return { dir: to, entry };
};
const sites = [
  ...['bakery', 'clinic', 'uni', 'tiny'].map((name) => ({ name, sample: true, make: () => ({ dir: copy(`tests/fixtures/v3/${name}`, name), entry: 'index.html' }) })),
  { name: 'demo', sample: true, make: () => ({ dir: demo(), entry: 'index.html' }) },
  ...fs.readdirSync('tests/sites').filter((f) => f.endsWith('.zip')).map((f) => ({ name: f.slice(0, -4), make: () => unzip(f.slice(0, -4)) })),
].filter((s) => !only.length || only.includes(s.name));

// ---- what the built page shows, at one width
const look = () => {
  const boxes = [...document.querySelectorAll('.shot, .big, .gal, figure, .lo, .rows article')].filter((e) => !e.querySelector('img:not(.gone)') && !e.textContent.trim());
  const pictures = [...document.querySelectorAll('#root img:not(.gone)')].filter((i) => !i.closest('[hidden]') && (!i.naturalWidth || i.getBoundingClientRect().width < 8 || i.getBoundingClientRect().height < 8));
  const tones = [...document.querySelectorAll('main > section')].map((s) => [...s.classList].find((c) => c.startsWith('t-')));
  return {
    sideways: document.documentElement.scrollWidth - window.innerWidth,
    empty: [...boxes.map((b) => `empty .${b.className || b.tagName}`), ...pictures.map((i) => `picture not drawn: ${i.getAttribute('src')}`)],
    same: tones.filter((t, i) => i && t === tones[i - 1] && t !== 't-primary'),
    // text that sticks out of the window (a wide table scrolls in its own box)
    off: [...document.querySelectorAll('#root *')].filter((e) => !e.closest('.tw, pre, .skip, .gone, [hidden]') && e.getClientRects().length && e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 3).map((e) => `${e.tagName}.${e.className}`),
  };
};

const browser = await chromium.launch();
const summary = [];
for (const site of sites) {
  console.log(`\n== ${site.name}`);
  const { dir, entry } = site.make();
  const jobDir = path.join(OUT, site.name, 'job');
  const { react: r, ok: passed } = await runReact({ fixedDir: dir, entry, template: TEMPLATE, jobDir, skipAi: true });
  const checks = Object.entries(r.checks).map(([k, v]) => `${k} ${v}`).join(', ');
  ok(`${site.name}: build, content, accessibility, links, menu, forms`, passed && Object.values(r.checks).every((v) => v === 'pass'), r.stopReason || '');
  // The one exception: menu labels that the source ran together ("homeservices") are compared with the spaces removed.
  const checked = path.join(jobDir, 'content-check.json');
  const missed = fs.existsSync(checked) ? JSON.parse(fs.readFileSync(checked, 'utf8')).content.missedWords : [];
  const labels = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8')).header.nav.map((n) => n.label.toLowerCase().replace(/\s+/g, ''));
  const ranTogether = (w) => labels.some((_, i) => labels.slice(i + 1).some((__, j) => labels.slice(i, i + j + 2).join('') === w));
  ok(`${site.name}: all content kept`, r.contentKeptPct === 100 || (missed.length > 0 && missed.every(ranTogether)), `${r.contentKeptPct}%${missed.length ? `, not found as one word: ${missed.join(' ')}` : ''} (${checks})`);
  summary.push([site.name, `${r.scoreFixedSite} -> ${r.scoreReact}`, `${r.contentKeptPct}%`]);

  const dist = path.join(jobDir, 'react-site', 'dist');
  if (!fs.existsSync(dist)) continue;
  const server = await serveDir(dist);
  const origin = await serveDir(dir);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const sourcePage = await context.newPage();
  await sourcePage.goto(`${origin.url}/${entry.split(path.sep).join('/')}`, { waitUntil: 'load' });
  const onSource = new Set((await new AxeBuilder({ page: sourcePage }).analyze()).violations.map((a) => a.id));
  await context.close();
  await origin.close();
  for (const width of [360, 820, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: width < 700 ? 700 : 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } await document.fonts.ready; });
    await page.waitForTimeout(200);
    const v = await page.evaluate(look);
    ok(`${site.name} ${width}px: no sideways scroll, nothing off the screen`, v.sideways <= 0 && v.off.length === 0, v.sideways > 0 ? `${v.sideways}px too wide` : v.off.join(' '));
    ok(`${site.name} ${width}px: no empty photo box`, v.empty.length === 0, v.empty.join('; '));
    ok(`${site.name} ${width}px: neighbour sections differ`, v.same.length === 0, v.same.join());
    const axe = (await new AxeBuilder({ page }).analyze()).violations;
    for (const a of axe.filter((x) => onSource.has(x.id))) console.log(`IGNORED ${site.name} ${width}px: axe ${a.id} (${a.nodes.length}: ${a.nodes[0].target}), the source page fails the same rule`);
    const added = axe.filter((a) => !onSource.has(a.id));
    ok(`${site.name} ${width}px: axe finds no new problem`, added.length === 0, added.map((a) => `${a.id} (${a.nodes.length}: ${a.nodes[0].target})`).join('; '));
    if (width !== 820) await page.screenshot({ path: path.join(SHOTS, `${site.name}-${width}.png`), fullPage: true });

    // the More button, with the keyboard only
    const more = page.locator('[data-more]');
    if (await more.count()) {
      const links = () => page.locator('#more-links a');
      await more.focus();
      await page.keyboard.press('Enter');
      const opened = (await more.getAttribute('aria-expanded')) === 'true' && (await links().first().isVisible());
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => !!document.activeElement.closest('#more-links'));
      await page.keyboard.press('Escape');
      const closed = (await more.getAttribute('aria-expanded')) === 'false' && (await page.evaluate(() => document.activeElement.hasAttribute('data-more')));
      await page.keyboard.press('Space');
      const space = (await more.getAttribute('aria-expanded')) === 'true';
      await page.keyboard.press('Escape');
      ok(`${site.name} ${width}px: More opens with Enter and Space, Tab goes in, Escape closes and returns focus`, opened && inside && closed && space);
      const target = await page.locator('#more-links a[href^="#"]:not([data-action])').evaluateAll((as) => as.at(-1)?.getAttribute('href'));
      if (target) {
        await page.evaluate((h) => document.getElementById(h.slice(1)).closest('section').scrollIntoView(), target);
        await page.waitForTimeout(300);
        ok(`${site.name} ${width}px: More is marked when the current link is inside`, await page.locator('.mo-w.on').count() === 1);
      }
    }
    await context.close();
  }

  if (site.name === 'bakery' || site.name === 'clinic' || site.name === 'uni') {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${server.url}/`);
    const count = (s) => page.locator(s).count();
    if (site.name === 'bakery') {
      ok('bakery: 4 items with photos are one big photo and rows', await count('.p2') === 1 && await count('.p2 .rows article') === 3 && await count('.p2 .big img') === 1);
      ok('bakery: hero with photo, table on Third, form with photo, footer with address', await count('.p1:not(.np) .lo img') === 1 && await count('.p3.t-third table') === 1 && await count('.p4:not(.nf) .shot img') === 1 && await count('footer address, footer .addr') === 1);
      ok('bakery: table header row is shown', await page.locator('.p3 thead th').first().isVisible());
    }
    if (site.name === 'clinic') ok('clinic: no photos: big-text hero, list, no photo box', await count('.p1.np .nx') === 1 && await count('.pl .li article') === 6 && await count('.shot') === 0 && await count('.p4.nf') === 1);
    if (site.name === 'uni') {
      ok('uni: long name stays at normal size in its own box', await count('.fbt.long') === 1);
      const tw = page.locator('.pw .tw');
      ok('uni: 6 columns scroll in a named box that takes keyboard focus', await tw.count() === 1 && await tw.getAttribute('tabindex') === '0' && !!(await tw.getAttribute('aria-label')));
      const q = await page.$$eval('.p1 > .st, .pt > .st', (all) => all.map((h) => `${h.textContent.length}:${h.style.getPropertyValue('--q')}`));
      ok('uni: long headings are set smaller', q.join() === '64:0.52,50:0.72', q.join());
    }
    await page.close();
  }
  await server.close();
}

// ---- no sample words or pictures in a site made from other content
if (sites.some((s) => s.name === 'demo') && fs.existsSync(path.join(OUT, 'demo', 'job', 'react-site', 'dist'))) {
  console.log('\n== sample text');
  const S = new Function(`${fs.readFileSync('reference/templates-v3/sample-sites.js', 'utf8')};return SITES`)();
  const words = new Set(['Sunrise', 'Klinik Damai', 'Northern Valley']);
  const walk = (v) => (typeof v === 'string' ? v.length >= 20 && words.add(v) : v && typeof v === 'object' && Object.values(v).forEach(walk));
  walk(S);
  const source = fs.readFileSync('testing1/demo-site.html', 'utf8').replace(/&copy;/g, '©');
  const site = path.join(OUT, 'demo', 'job', 'react-site');
  const made = ['dist', 'src'].flatMap((d) => fs.readdirSync(path.join(site, d), { recursive: true }).filter((f) => /\.(html|js|jsx|css|json)$/.test(f)).map((f) => fs.readFileSync(path.join(site, d, f), 'utf8'))).join('\n');
  const found = [...words].filter((w) => !source.includes(w) && made.includes(w));
  ok(`demo: none of ${words.size} sample strings in the generated site`, found.length === 0, found.slice(0, 3).join(' | '));
}

// ---- extractor and converter rules, on small pages made here
if (!only.length || only.includes('rules')) {
  console.log('\n== rules');
  const tmp = path.join(OUT, 'rules');
  const extract = (name, head, body, template = TEMPLATE) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`);
    return extractSite(dir, path.join(dir, 'out'), { template });
  };
  const og = '<meta property="og:site_name" content="From OG"><title>From title</title>';
  const header = (logo) => `<header>${logo}<nav><ul><li><a href="#a">A</a></li></ul></nav></header><main><h2 id="a">A</h2></main>`;
  const name = (n, logo, head = og) => extract(n, head, header(logo)).content.site.name;
  ok('site name: header brand text first', name('n1', '<a class="logo" href="index.html">From header</a>') === 'From header');
  ok('site name: text written next to the logo counts as header text', name('n2', '<div class="logo-wrap"><a href="index.html"><img src="l.png" alt="From alt"></a><span class="site-name">From span</span></div>') === 'From span');
  ok('site name: then the logo alt text', name('n3', '<a class="logo" href="index.html"><img src="l.png" alt="From alt"></a>') === 'From alt');
  ok('site name: then og:site_name', name('n4', '<a class="logo" href="index.html"><img src="l.png" alt=""></a>') === 'From OG');
  ok('site name: then the page title', name('n5', '<a class="logo" href="index.html"><img src="l.png" alt=""></a>', '<title>From title</title>') === 'From title');

  const x = extract('media', '<title>M</title>', `<main><h2>Find us</h2><iframe src="https://www.google.com/maps/embed?pb=1" title="Our map"></iframe>
    <video controls><source src="tour.mp4"></video><figure><img src="p.png" alt="p"><iframe src="https://player.example.org/v/1"></iframe></figure>
    <p>Listen <audio src="a.mp3"></audio></p><div><object data="x.swf"></object></div><address>1 Test Road<br>Testville</address></main>`);
  const list = x.extraction.dropped.map((d) => `${d.what}:${d.src}`);
  const want = ['map:https://www.google.com/maps/embed?pb=1', 'video:tour.mp4', 'iframe:https://player.example.org/v/1', 'audio:a.mp3', 'object:x.swf'];
  ok('every dropped video, map, frame, audio and object is listed once', want.every((w) => list.filter((d) => d === w).length === 1) && list.length === want.length, list.join(' '));
  const html = buildHtml({ id: 'test', meta: {}, status: {}, result: { react: { dropped: x.extraction.dropped, checks: {} } }, jobDir: tmp });
  ok('the report lists them', ['Videos, maps and frames dropped', 'tour.mp4', 'google.com/maps', 'player.example.org', 'a.mp3', 'x.swf'].every((s) => html.html.includes(s)));
  ok('the address is read from <address>', x.content.site.address.join('|') === '1 Test Road|Testville', JSON.stringify(x.content.site.address));
  ok('no <address>: no address', extract('noaddr', '<title>N</title>', '<main><p>12 Jalan Contoh</p></main>').content.site.address.length === 0);

  ok('safe URLs', ['#a', 'page.html', 'a/b.png', 'https://x.org', '//x.org', 'mailto:a@b.c', 'tel:123', 'a.html?t=1:2'].every((u) => safeUrl(u) === u)
    && ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///c:/x'].every((u) => safeUrl(u) === undefined)
    && safeUrl('data:image/png;base64,AA==', { image: true }) !== undefined && safeUrl('data:image/svg+xml,<svg>', { image: true }) === undefined);

  // hostile strings straight into content.json, then built: what reaches the page
  const evil = extract('evil', '<title>E</title>', '<main><h2>Start</h2><p>one</p></main>');
  evil.content.sections[0].blocks = [
    { t: 'p', html: '<a href="javascript:window.hit=1">bad link</a> <img src="x" onerror="window.hit=2" alt="bad image"> <script>window.hit=3</script><marquee onmouseover="window.hit=4" style="color:red">unknown <b>tag</b></marquee> <a href="https://example.org/" onclick="window.hit=5">good link</a>' },
    { t: 'raw', html: '<div><iframe src="https://example.org/"></iframe><form action="javascript:1"><button>go</button></form><p>raw text</p></div>' },
    { t: 'link', html: 'block link', href: 'javascript:window.hit=6' },
  ];
  const siteDir = path.join(tmp, 'evil', 'site');
  prepareSite(siteDir, path.join(tmp, 'evil', 'out'), evil.content);
  let built;
  try { built = buildSite(siteDir); } finally { unlinkModules(siteDir); }
  ok('hostile page builds', built.ok, built.ok ? '' : built.log);
  if (built.ok) {
    const server = await serveDir(path.join(siteDir, 'dist'));
    const page = await browser.newPage();
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    const seen = await page.evaluate(() => ({
      text: document.querySelector('main').textContent, hit: window.hit || 0,
      bad: document.querySelectorAll('main script, main iframe, main marquee, main form, main [onerror], main [onclick], main [onmouseover], main [style]:not(.st), main a[href^="javascript"]').length,
      links: [...document.querySelectorAll('main a')].map((a) => a.textContent),
    }));
    ok('unknown tags keep their text, only allowed tags and safe URLs are made', ['bad link', 'unknown tag', 'good link', 'raw text', 'go', 'block link'].every((t) => seen.text.includes(t)) && seen.bad === 0 && seen.hit === 0 && seen.links.join() === 'good link', JSON.stringify(seen));
    await page.close();
    await server.close();
  }
  const src = fs.readdirSync('templates/react-site/src/v3').map((f) => fs.readFileSync(path.join('templates/react-site/src/v3', f), 'utf8')).join('\n');
  ok('no innerHTML in the new components', !/innerHTML\s*[=:]|dangerouslySetInnerHTML/.test(src));
}

await browser.close();
console.log(`\n${'site'.padEnd(18)} | score before -> after | content`);
for (const [n, s, c] of summary) console.log(`${n.padEnd(18)} | ${s.padEnd(21)} | ${c}`);
console.log(`\nScreenshots: ${SHOTS}\n${failed ? `${failed} FAILED` : 'all passed'}`);
process.exit(failed ? 1 : 0);
