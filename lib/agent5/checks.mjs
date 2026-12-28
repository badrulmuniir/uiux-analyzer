// Checks on dist/ served over http: accessibility (existing Analyzer + Evaluator), content kept, offline.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { evaluate } from '../../evaluate.mjs';
import { checkBehaviour, sourceFields, openMore } from './behaviour.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon' };

export function serveDir(dir) {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.resolve(root, '.' + p);
    if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' }).end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) })));
}

// analyze.mjs as a child process (async: the page is served by THIS process, so we must not block)
function analyze(target) {
  return new Promise((resolve, reject) => {
    // reduced motion: the audit reads final colours, not a half-faded page. The site itself behaves the same for everyone.
    const c = spawn(process.execPath, [path.join(ROOT, 'analyze.mjs'), target], { cwd: ROOT, windowsHide: true, env: { ...process.env, ANALYZE_REDUCED_MOTION: '1' } });
    let out = '', err = '';
    c.stdout.on('data', (b) => (out += b));
    c.stderr.on('data', (b) => (err += b));
    c.on('close', (code) => {
      if (code !== 0) return reject(new Error(`analyze.mjs failed: ${(err || out).trim().slice(0, 300)}`));
      try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
    });
  });
}

export async function scoreOf(target) {
  for (let i = 0; ; i++) {
    try { return evaluate(await analyze(target)); }
    catch (e) { if (i >= 1) throw e; }
  }
}

const norm = (s) => String(s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []);

// Scroll the whole page (scroll fade-in), then read what a visitor can see.
export async function collect(browser, url, { shot, blockExternal = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const external = [];
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (/^(http:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:|about:)/i.test(u)) return route.continue();
    external.push(u);
    return blockExternal ? route.abort() : route.continue();
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 300) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(60); }
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  await openMore(page); // links behind "More" count as kept content
  const data = await page.evaluate(() => {
    const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    return {
      text: document.body.innerText,
      heads: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map((e) => [Number(e.tagName[1]), e.textContent]),
      // name = what the link says: its text, else its aria-label, else its image description
      links: [...document.querySelectorAll('a[href]')].filter(vis).filter((a) => !(/skip|screen-reader/i.test(a.className) && a.getAttribute('href').startsWith('#')) && a.getAttribute('href') !== '#main')
        .map((a) => [a.textContent.trim() || a.getAttribute('aria-label') || a.querySelector('img')?.getAttribute('alt') || '', a.getAttribute('href')]),
      headerAria: [...document.querySelectorAll('header a[href][aria-label], [role=banner] a[href][aria-label], #masthead a[href][aria-label], .site-header a[href][aria-label]')].filter(vis).map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')]),
      imgs: [...document.querySelectorAll('img')].filter(vis).map((i) => i.getAttribute('alt')),
      labels: [...document.querySelectorAll('label')].filter(vis).map((l) => l.textContent),
      h1: document.querySelectorAll('h1').length,
    };
  });
  const fields = await page.evaluate(sourceFields);
  // how many of each meaningful element the content (not the header) has
  data.tags = await page.evaluate(() => Object.fromEntries(['table', 'caption', 'thead', 'tfoot', 'th', 'th[scope=col]', 'th[scope=row]', 'ul > li', 'ol > li', 'blockquote', 'blockquote p', 'dt', 'dd', 'figure', 'figcaption'].map((sel) =>
    [sel, [...document.querySelectorAll(sel)].filter((e) => !e.closest('header, #masthead, nav') && e.getClientRects().length && (e.textContent.trim() || e.querySelector('img')) && !(e.tagName === 'LI' && e.querySelector('img'))).length])));
  // bullets and numbers that a visitor sees, and lists wrongly wrapped in a paragraph
  data.tags['list items with a bullet or number'] = await page.evaluate(() => [...document.querySelectorAll('li')].filter((e) => !e.closest('header, #masthead, nav, p') && e.getClientRects().length && e.textContent.trim() && !e.querySelector('img')
    && getComputedStyle(e).display === 'list-item' && getComputedStyle(e).listStyleType !== 'none').length);
  await page.keyboard.press('Escape');
  if (shot) { await page.screenshot({ path: shot, fullPage: true }); }
  await page.close();
  return { ...data, fields, external, errors };
}

export function compareContent(a, d, linkChanges = []) {
  const misses = [];
  // a heading must still be a heading, at the same level
  const dh = new Set(d.heads.map(([l, t]) => `${l}\u0000${norm(t)}`));
  const shownAsText = (t) => norm(d.text).toLowerCase().includes(norm(t).toLowerCase());
  const absent = (t) => (shownAsText(t) ? 'the text is on the page, but' : 'the text is not on the page, and');
  for (const [l, t] of a.heads) {
    if (!norm(t) || dh.has(`${l}\u0000${norm(t)}`)) continue;
    const other = d.heads.find(([, x]) => norm(x) === norm(t));
    misses.push({ kind: 'heading', text: norm(t), why: other ? `level h${l} in the source, h${other[0]} in the built site` : `${absent(t)} there is no heading with it` });
  }
  // every visible link appears in the built site, and not more often than in the source.
  // Links the extractor rewrote are expected under their new href; dead ones are expected as plain text.
  const changed = new Map(linkChanges.map(([t, h, to]) => [`${norm(t)}\u0000${h}`, to]));
  const newHref = (t, h) => (changed.has(`${norm(t)}\u0000${h}`) ? changed.get(`${norm(t)}\u0000${h}`) : h);
  const tally = (list) => list.reduce((m, [t, h]) => m.set(`${norm(t)}\u0000${h}`, (m.get(`${norm(t)}\u0000${h}`) || 0) + 1), new Map());
  const want = tally(a.links.filter(([t]) => norm(t)).map(([t, h]) => [t, newHref(t, h)]).filter(([, h]) => h !== null));
  const got = tally(d.links);
  for (const [key, n] of want) {
    const [t, to] = key.split('\u0000');
    const found = got.get(key) || 0;
    if (found >= 1 && found <= n) continue;
    const other = d.links.find(([x]) => norm(x) === t);
    const why = found ? `it appears ${found} times, ${n} in the source` : other ? `it should go to ${to}, it goes to ${other[1]}` : `${absent(t)} there is no link with it`;
    misses.push({ kind: 'link', text: t, href: to, why });
  }
  for (const [label, h] of a.headerAria || []) {
    const to = changed.size ? [...changed].find(([k]) => k.endsWith(`\u0000${h}`))?.[1] : undefined;
    if (to === null) continue;
    if (!(d.headerAria || []).some(([l, x]) => l === label && x === (to ?? h))) misses.push({ kind: 'link', text: label, href: to ?? h, why: 'its aria-label is not on the header link in the built site' });
  }
  const times = (list) => list.filter((x) => x !== null).reduce((m, x) => m.set(norm(x), (m.get(norm(x)) || 0) + 1), new Map());
  const shownImgs = times(d.imgs);
  for (const [al, n] of times(a.imgs)) if (shownImgs.has(al) && shownImgs.get(al) < n) misses.push({ kind: 'alt', text: al || '(empty)', why: `${n} images have this description in the source, ${shownImgs.get(al)} in the built site` });
  const da = new Set(d.imgs.filter((x) => x !== null).map(norm));
  for (const al of a.imgs) if (al !== null && !da.has(norm(al))) misses.push({ kind: 'alt', text: norm(al), why: 'no image in the built site has this description' });
  const dlab = new Set(d.labels.map(norm));
  for (const l of a.labels) if (norm(l) && !dlab.has(norm(l))) misses.push({ kind: 'label', text: norm(l), why: `${absent(l)} there is no form label with it` });
  const aw = words(a.text), dset = new Set(words(d.text));
  const missedWords = aw.filter((w) => !dset.has(w));
  const keptPct = aw.length ? Math.round(((aw.length - missedWords.length) / aw.length) * 1000) / 10 : 100;
  for (const [sel, n] of Object.entries(a.tags || {})) {
    const got = d.tags?.[sel] || 0;
    if (got < n) misses.push({ kind: 'structure', text: sel.includes(' with ') ? sel : `<${sel}>`, why: `the source has ${n}, the built site ${got}` });
  }
  // the word count can fail on its own: then the missing words are the items
  if (!misses.length && keptPct < 98) for (const w of [...new Set(missedWords)].slice(0, 20)) misses.push({ kind: 'word', text: w, why: `the word is not shown (only ${keptPct}% of words kept, 98% needed)` });
  return { misses, keptPct, missedWords: [...new Set(missedWords)].slice(0, 60), pass: misses.length === 0 && keptPct >= 98 };
}

// fixedUrl/distUrl are http://127.0.0.1 urls. Returns everything the react block needs.
export async function checkSite({ fixedDir, fixedEntry, distDir, shot, phoneShot, content: siteContent, linkChanges, headerless, missingPages = [] }) {
  const fixedSrv = await serveDir(fixedDir);
  const distSrv = await serveDir(distDir);
  const browser = await chromium.launch();
  try {
    const fixedUrl = `${fixedSrv.url}/${fixedEntry.split(path.sep).join('/')}`;
    const distUrl = `${distSrv.url}/`;
    const a = await collect(browser, fixedUrl, { blockExternal: false });
    const d = await collect(browser, distUrl, { shot });
    if (phoneShot) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      await page.goto(distUrl, { waitUntil: 'load' });
      await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } await document.fonts.ready; });
      await page.screenshot({ path: phoneShot, fullPage: true });
      await page.close();
    }
    const content = compareContent(a, d, linkChanges);
    const behaviour = await checkBehaviour(browser, distUrl, siteContent, a.fields, headerless, missingPages.map((m) => m.href));
    const offline = { pass: d.external.length === 0, externalRequests: d.external.slice(0, 10) };
    let accessibility;
    try {
      const before = await scoreOf(fixedUrl);
      const after = await scoreOf(distUrl);
      const crit = (r) => new Set(r.issues.filter((i) => i.impact === 'critical').map((i) => i.id));
      const cb = crit(before);
      const newCritical = [...crit(after)].filter((x) => !cb.has(x));
      accessibility = { pass: after.score >= before.score && newCritical.length === 0, scoreBefore: before.score, scoreAfter: after.score, newCritical, issues: after.issues.map((i) => i.id) };
    } catch (e) {
      accessibility = { pass: false, error: String(e.message).slice(0, 200), scoreBefore: null, scoreAfter: null, newCritical: [] };
    }
    return { content, behaviour, accessibility, offline, jsErrors: d.errors, h1: d.h1 };
  } finally {
    await browser.close();
    await fixedSrv.close();
    await distSrv.close();
  }
}
