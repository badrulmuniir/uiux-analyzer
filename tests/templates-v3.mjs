// npm run test:v3 -> the new templates on real builds (React step only, no AI): Floatbar and Sidebar.
// Sites: the 4 samples (tests/fixtures/v3), the demo site (Tech Solutions) and the zips in tests/sites.
// Screenshots: tests/.out-v3/screens/<site>-<width>.png (Sidebar: <site>-sidebar-<width>.png).
// One site or template only: node tests/templates-v3.mjs demo sidebar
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

// where each template puts the things the checks look at
const PARTS = {
  floatbar: { root: '.fbt', bar: '.fb', hero: '.p1', heroPhoto: '.lo img', title: '.p1 > .st', headings: '.p1 > .st, .pt > .st', wide: '.pw .tw', overlap: 'beside', job: 'job', tag: '' },
  sidebar: { root: '.sbt', bar: '.sb', hero: '.sh1', heroPhoto: '.wide img', title: '.sh1 .st', headings: '.sh1 .st, .bt2 > .st', wide: '.hr.full .tw', overlap: 'area', job: 'job-sidebar', tag: '-sidebar' },
  bigname: { root: '.bnt', bar: '.mh', hero: '.in', heroPhoto: '.wide img', title: '.in .st', headings: '.in .st, .ct > .st', wide: '.hr.full .tw', overlap: 'area', job: 'job-bigname', tag: '-bigname' },
};
const OUT = path.resolve('tests/.out-v3');
const SHOTS = path.join(OUT, 'screens');
const args = process.argv.slice(2);
const only = args.filter((a) => !PARTS[a]);
const templates = args.some((a) => PARTS[a]) ? args.filter((a) => PARTS[a]) : Object.keys(PARTS);
if (!args.length) fs.rmSync(OUT, { recursive: true, force: true });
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

// ---- the look fixes (Decisions 10 to 18), measured on the built page
const lookFixes = ([name, P]) => {
  const textBox = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  const seen = (e) => e.getClientRects().length > 0 && !e.closest('.gone, [hidden], span[id]:empty') && getComputedStyle(e).visibility === 'visible';
  const out = { title: [], height: [], column: [], links: [], name: [] };
  for (const s of document.querySelectorAll('main > section')) {
    const what = s.querySelector('.st')?.textContent.slice(0, 24) || s.className;
    // 2: the title comes first: it starts at the left, and nothing of its section stands above it
    const title = s.querySelector('.st');
    if (title) {
      const t = textBox(title);
      const main = s.parentElement.getBoundingClientRect(); // the whole window, or what is beside the panel
      if (t.left - main.left > window.innerWidth * 0.08 + 4) out.title.push(`"${what}" starts ${Math.round(t.left - main.left)}px in`);
      const above = [...s.querySelectorAll('img, p, li, label, a, h1, h2, h3, h4, table, input')].filter((e) => e !== title && !title.contains(e) && seen(e) && e.getBoundingClientRect().bottom <= t.top);
      if (above.length) out.title.push(`"${what}": ${above[0].tagName} stands above the title`);
    }
    // 4: full screen height for the hero, the photo items and the short table only
    const box = s.getBoundingClientRect();
    if (s.matches('.p1, .p2, .p3')) { if (box.height < window.innerHeight - 1) out.height.push(`"${what}" is shorter than the screen`); }
    else {
      const css = getComputedStyle(s);
      const lowest = Math.max(box.top, ...[...s.querySelectorAll('*')].filter(seen).map((e) => e.getBoundingClientRect().bottom));
      if (!['0px', 'auto'].includes(css.minHeight) || box.bottom - lowest > parseFloat(css.paddingBottom) + 24) out.height.push(`"${what}": ${Math.round(box.bottom - lowest)}px empty below the content`);
    }
  }
  // 7: one alignment for each column, header included
  for (const table of document.querySelectorAll('table')) {
    const columns = new Map();
    for (const c of table.querySelectorAll('th, td')) {
      const x = Math.round(c.getBoundingClientRect().left);
      columns.set(x, (columns.get(x) || new Set()).add(getComputedStyle(c).textAlign));
    }
    for (const [x, set] of columns) if (set.size > 1) out.column.push(`column at ${x}px: ${[...set].join(' and ')}`);
  }
  // 9: footer links on one line stand apart
  const links = [...document.querySelectorAll('footer a')].map((a) => [a.textContent, a.getBoundingClientRect()]);
  links.forEach(([t, r], i) => {
    const next = links[i + 1];
    if (next && Math.abs(next[1].top - r.top) < 4 && next[1].left - r.right < 6) out.links.push(`${t}${next[0]}`);
  });
  // 6: the site name once in the footer
  const footer = document.querySelector('footer');
  out.names = footer && name ? [...footer.querySelectorAll('*')].filter((e) => e.textContent.trim() === name && ![...e.children].some((c) => c.textContent.trim() === name)).length : null;
  // 8: the name's box fits its text; small only when one line at full size does not fit beside "More"
  const logo = document.querySelector(`${P.bar} .logo`);
  const words = logo && [...logo.querySelectorAll('span')].find((e) => e.textContent === name);
  if (words && P.bar === '.sb') {
    // Sidebar: the name stands whole in its column, at 12px or more, and no word of it is broken
    const box = logo.getBoundingClientRect();
    if (parseFloat(getComputedStyle(words).fontSize) < 12) out.name.push('under 12px');
    for (const w of words.textContent.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(words.firstChild, w.index);
      r.setEnd(words.firstChild, w.index + w[0].length);
      const rects = [...r.getClientRects()];
      if (rects.length > 1 && !w[0].includes('-')) out.name.push(`"${w[0]}" is broken`);
      if (rects.some((x) => x.left < box.left - 1 || x.right > box.right + 1)) out.name.push(`"${w[0]}" sticks out`);
    }
  } else if (words) {
    const range = document.createRange();
    range.selectNodeContents(words);
    const lines = [...range.getClientRects()];
    const textWidth = Math.max(...lines.map((r) => r.right)) - Math.min(...lines.map((r) => r.left));
    const inner = [...logo.querySelectorAll('img:not(.gone)')].reduce((n, i) => n + i.getBoundingClientRect().width + 8, textWidth);
    const spare = logo.getBoundingClientRect().width - inner - (window.innerWidth <= 640 ? 16 : 36);
    const small = logo.classList.contains('small');
    if (spare > 4 && !(window.innerWidth <= 640 && logo.getBoundingClientRect().width <= 55)) out.name.push(`box is ${Math.round(spare)}px wider than its text`);
    if (!small && lines.length > 1) out.name.push('full-size name on two lines');
    if (small) {
      const one = words.cloneNode(true);
      one.style.cssText = `position:absolute;white-space:nowrap;width:auto;font-size:${window.innerWidth <= 640 ? 15 : 18}px;font-stretch:var(--w);letter-spacing:var(--ls)`;
      logo.appendChild(one);
      const more = document.querySelector('[data-more]')?.getBoundingClientRect().width || 0;
      const needed = one.getBoundingClientRect().width + (window.innerWidth <= 640 ? 16 + more + 30 : 36 + more + 44);
      one.remove();
      if (needed <= window.innerWidth) out.name.push(`set small though one line needs ${Math.round(needed)}px of ${window.innerWidth}`);
    }
  }
  return out;
};
// 5: no menu link, and not "More", is cut or covered
const cut = (P) => {
  const out = [];
  const nav = document.querySelector(`${P.bar} nav`);
  if (!nav) return out;
  const bar = nav.getBoundingClientRect();
  const logo = document.querySelector(`${P.bar} .logo`)?.getBoundingClientRect();
  // Floatbar: the name stands left of the menu. Sidebar: above it, so the two areas must not meet.
  if (logo && logo.right > bar.left + 1 && (P.overlap === 'beside' || (logo.bottom > bar.top + 1 && logo.top < bar.bottom - 1))) out.push('the site name covers the menu');
  if (bar.left < 0 || bar.right > window.innerWidth) out.push('the menu leaves the window');
  for (const e of [...nav.querySelectorAll('.nl, [data-more]')].filter((x) => !x.closest('#more-links'))) {
    if (P.bar === '.sb') e.scrollIntoView({ block: 'nearest' }); // the panel scrolls by itself
    const r = e.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(e);
    const t = range.getBoundingClientRect();
    const covered = [r.left + 3, r.left + r.width / 2, r.right - 3].some((x) => !e.contains(document.elementFromPoint(x, r.top + r.height / 2)));
    if (e.scrollWidth > e.clientWidth + 1 || t.left < r.left - 1 || t.right > r.right + 1 || r.left < bar.left - 1 || r.right > bar.right + 1 || covered) out.push(`"${e.textContent}" ${covered ? 'covered' : 'cut'}`);
  }
  return out;
};

// ---- the polish fixes (Decisions 19 to 23), measured on a phone
const phone = ([name, P]) => {
  const out = { table: [], name: [], title: [], links: [] };
  const range = (node, from, to) => { const r = document.createRange(); if (from === undefined) r.selectNodeContents(node); else { r.setStart(node, from); r.setEnd(node, to); } return r; };
  // 19: table text is on the screen, or in a named box that scrolls and shows it; no word is broken
  for (const table of document.querySelectorAll('table')) {
    const box = table.closest('.tw');
    const scrolls = !!box && box.scrollWidth > box.clientWidth + 1;
    if (scrolls) {
      const named = box.getAttribute('aria-label') || box.getAttribute('aria-labelledby');
      if (box.tabIndex !== 0 || box.getAttribute('role') !== 'region' || !named) out.table.push('the scroll box cannot be focused or has no name');
      if (getComputedStyle(box.parentElement, '::after').content === 'none') out.table.push('nothing shows that the table scrolls');
      box.scrollLeft = box.scrollWidth;
      const last = table.querySelector('tr').lastElementChild.getBoundingClientRect();
      if (last.right > box.getBoundingClientRect().right + 1) out.table.push('the last column cannot be scrolled into view');
      box.scrollLeft = 0;
    }
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const word of n.textContent.matchAll(/\S+/g)) {
        const rects = range(n, word.index, word.index + word[0].length).getClientRects();
        if (rects.length > 1 && !word[0].includes('-')) out.table.push(`"${word[0]}" is broken over two lines`);
        const r = rects[0];
        if (!r || scrolls) continue;
        let cut = r.left < -1 || r.right > window.innerWidth + 1;
        for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
          const css = getComputedStyle(p), b = p.getBoundingClientRect();
          if (css.overflowX !== 'visible' && (r.left < b.left - 1 || r.right > b.right + 1)) cut = true;
        }
        if (cut) out.table.push(`"${word[0]}" is cut`);
      }
    }
  }
  // 20: the name in the menu bar is at least 12px; a shortened one is whole in the hero or the footer
  const words = document.querySelector(`${P.bar} .logo span`);
  if (words && name) {
    const size = parseFloat(getComputedStyle(words).fontSize);
    if (size < 12) out.name.push(`${size}px`);
    const logo = words.closest('.logo'), box = logo.getBoundingClientRect(), text = range(words).getBoundingClientRect();
    if (text.top < box.top - 1 || text.bottom > box.bottom + 1 || text.left < box.left - 1 || text.right > box.right + 1) out.name.push('the name sticks out of its box');
    const shown = words.textContent;
    if (shown !== name) {
      if (!shown.endsWith('\u2026') || !name.startsWith(shown.slice(0, -1))) out.name.push(`"${shown}" is not the start of the name`);
      const elsewhere = [...document.querySelectorAll('main > section:first-child, footer')].some((e) => e.getClientRects().length && e.innerText.includes(name));
      if (!elsewhere) out.name.push('the whole name is in neither the hero nor the footer');
    }
  }
  // 21: hero title lines at least 1.05 apart, and the letters of two lines never meet
  const title = document.querySelector(P.title);
  if (title) {
    const css = getComputedStyle(title), size = parseFloat(css.fontSize), height = parseFloat(css.lineHeight);
    if (!(height / size >= 1.049)) out.title.push(`line height ${(height / size).toFixed(2)}`);
    const lines = new Map();
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const w of n.textContent.matchAll(/\S+/g)) {
        const top = Math.round(range(n, w.index, w.index + w[0].length).getClientRects()[0].top);
        lines.set(top, `${lines.get(top) || ''} ${w[0]}`);
      }
    }
    const draw = document.createElement('canvas').getContext('2d');
    draw.font = `${css.fontWeight} ${size}px ${css.fontFamily}`;
    const rows = [...lines].sort((a, b) => a[0] - b[0]).map(([top, t]) => ({ top, m: draw.measureText(t) }));
    rows.slice(1).forEach((row, i) => { if (row.top - rows[i].top - rows[i].m.actualBoundingBoxDescent - row.m.actualBoundingBoxAscent <= 0) out.title.push(`lines ${i + 1} and ${i + 2} touch`); });
  }
  // 23: the standalone links of the hero look the same
  const actions = [...document.querySelectorAll(`${P.hero} .acts > *`)];
  const style = (e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.color, c.paddingTop, c.paddingLeft, c.borderRadius, c.fontWeight, c.fontSize, c.textDecorationLine].join('|'); };
  if (new Set(actions.map(style)).size > 1) out.links.push('they look different');
  if (actions.some((e) => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)')) out.links.push('not a button');
  for (const a of document.querySelectorAll(`${P.hero} a`)) {
    const alone = a.parentElement.textContent.trim() === a.textContent.trim();
    if (alone && !a.closest('.acts, table, figure, li, h1, h2, h3, h4')) out.links.push(`"${a.textContent}" stands alone and is not a button`);
  }
  out.actions = actions.map((e) => e.textContent);
  return out;
};

// Decisions 29 and 30 (Sidebar), measured on the built page
const panel = () => {
  const sb = document.querySelector('.sb'), address = sb?.querySelector('address');
  const [logo, nav] = ['.logo', 'nav'].map((s) => { const e = sb?.querySelector(s); return e?.getClientRects().length ? e : null; });
  const box = (e) => e.getBoundingClientRect();
  return { name: !!logo, menu: !!nav, gap: logo && nav ? Math.round(box(nav).top - box(logo).bottom) : null, address: address ? Math.round(box(sb).bottom - box(address).bottom) : null };
};
// whether the source page has a menu: a link in <nav>, or a header link that is not the one home
const sourceHasMenu = () => !!document.querySelector('nav a[href]')
  || [...document.querySelectorAll('header a[href]')].some((a) => !/^(\.?\/|#|#top|(\.\/)?index\.html?)?$/i.test(a.getAttribute('href')));
// a single card: in the card layout of the template, holding its photo, and as wide as the inside of its section
// (Sidebar: the photo too). Its title starts no section of its own.
const loneCard = (grid) => {
  const card = [...document.querySelectorAll(grid ? '.gr > article' : '.li > article')].find((e) => e.textContent.includes('Item 1'));
  if (!card || !card.querySelector('img')) return 'it is not one card with its photo';
  if ([...document.querySelectorAll('main > section > .st')].some((e) => e.textContent === 'Item 1')) return 'its title starts a section of its own';
  const section = card.closest('section'), css = getComputedStyle(section), box = section.getBoundingClientRect();
  const left = box.left + parseFloat(css.paddingLeft), right = box.right - parseFloat(css.paddingRight);
  const parts = (grid ? [card, card.querySelector('.shot')] : [card]).map((e) => e?.getBoundingClientRect());
  return parts.every((r) => r && Math.abs(r.left - left) <= 1 && Math.abs(r.right - right) <= 1) ? ''
    : `it is ${parts.map((r) => r && Math.round(r.width)).join(' and ')}px of ${Math.round(right - left)}px`;
};
const photoRows = () => [...document.querySelectorAll('.gr')].map((grid) => {
  const rows = new Map();
  for (const a of grid.querySelectorAll(':scope > article')) {
    const top = Math.round(a.getBoundingClientRect().top);
    rows.set(top, [...(rows.get(top) || []), Math.round(a.querySelector('.shot').getBoundingClientRect().height)]);
  }
  return [...rows.values()];
});
// no item alone in a row (unless the whole grid is one column, or has one item), one photo height in each row
const rowFaults = (grid) => {
  const n = grid.flat().length;
  const oneColumn = grid.every((r) => r.length === 1);
  return [
    ...(!oneColumn && n > 1 && grid.some((r) => r.length === 1) ? ['an item is alone in a row'] : []),
    ...(grid.some((r) => Math.max(...r) - Math.min(...r) > 1) ? [`heights differ: ${grid.map((r) => r.join('/')).join(' ')}`] : []),
  ];
};

// Big name: the site name's size, and the photo items (one under another, each photo beside its words)
const bigName = () => {
  const logo = document.querySelector('.mh .logo'), span = logo?.querySelector('span');
  if (!span) return null;
  const c = getComputedStyle(logo), picture = [...logo.querySelectorAll('img:not(.gone)')].reduce((n, i) => n + i.getBoundingClientRect().width + 8, 0);
  return { size: parseFloat(getComputedStyle(span).fontSize), fills: (span.getBoundingClientRect().width + picture) / (document.documentElement.clientWidth - parseFloat(c.marginLeft) - parseFloat(c.marginRight)) };
};
const photoList = () => [...document.querySelectorAll('.ph')].map((list) => [...list.querySelectorAll(':scope > article')].map((a) => {
  const r = a.getBoundingClientRect(), shot = a.querySelector('.shot').getBoundingClientRect();
  return { top: Math.round(r.top), full: Math.abs(r.width - list.closest('section').clientWidth) <= 1, height: Math.round(shot.height), shown: shot.width > 100 && shot.height > 100 };
}));
const listFaults = (list) => [
  ...(new Set(list.map((a) => a.top)).size !== list.length ? ['two items share a row'] : []),
  ...(list.some((a) => !a.full) ? ['an item does not use the full width'] : []),
  ...(list.some((a) => !a.shown) ? ['a photo is not shown'] : []),
  ...(Math.max(...list.map((a) => a.height)) - Math.min(...list.map((a) => a.height)) > 1 ? [`heights differ: ${list.map((a) => a.height).join(' ')}`] : []),
];

// Tab goes the way the eye goes: the next item is lower, or further along the same row, or in a column to the right
async function focusOrder(page) {
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press('Tab');
    const fresh = await page.evaluate((n) => { const e = document.activeElement; if (!e || e === document.body || e.hasAttribute('data-tab')) return false; e.setAttribute('data-tab', n); return true; }, i);
    if (!fresh) break;
  }
  return page.evaluate(() => {
    document.activeElement?.blur();
    scrollTo({ top: 0, behavior: 'instant' });
    for (const e of document.querySelectorAll('*')) { e.scrollLeft = 0; e.scrollTop = 0; }
    const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]');
    const all = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')].filter((e) => shown(e) && !e.disabled && !e.matches('.skip'));
    const items = [...document.querySelectorAll('[data-tab]:not(.skip)')].sort((a, b) => a.dataset.tab - b.dataset.tab);
    const path = (e) => { const up = []; for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).display !== 'contents') up.unshift(e); return up; };
    const name = (e) => `${e.tagName} "${(e.textContent || e.name || '').trim().slice(0, 24)}"`;
    const wrong = items.slice(1).flatMap((b, i) => {
      const a = items[i], x = a.getClientRects()[0], y = b.getClientRects()[0];
      if (y.top >= x.bottom - 2 || (y.top < x.bottom && y.bottom > x.top && y.left >= x.left)) return [];
      const [p, q] = [path(a), path(b)];
      const at = p.findIndex((e, k) => e !== q[k]);
      return at >= 0 && q[at] && q[at].getBoundingClientRect().left >= p[at].getBoundingClientRect().right - 2 ? [] : [`${name(b)} comes after ${name(a)} but stands before it`];
    });
    const missed = all.filter((e) => !e.hasAttribute('data-tab')).map((e) => `not reached: ${name(e)}`);
    return [...wrong, ...missed, ...(items.length ? [] : ['nothing to focus'])];
  });
}

// The menu's text while its mark moves: the slide is held at several points, and each link's text colour is compared
// with every pixel behind its letters (the picture is taken with the letters made invisible).
const holdSlide = () => { // before the page's own scripts: the slide must not end while it is looked at
  const later = window.setTimeout;
  window.setTimeout = (f, ms, ...rest) => later(f, ms === 300 ? 600000 : ms, ...rest);
};
async function slideContrast(page) {
  const started = await page.evaluate(async () => {
    const wait = () => new Promise((done) => setTimeout(done, 500));
    // at the very top nothing may be marked (the first section starts under the name or the bar): go to it first
    const targets = [...document.querySelectorAll('header nav > a.nl[href^="#"]:not([data-action])')].filter((a) => document.getElementById(a.hash.slice(1)));
    const first = targets[1] || targets[0]; // the very first may be at the top already, where nothing is marked
    if (first && !document.querySelector('header nav > .nl[aria-current]')) { document.getElementById(first.hash.slice(1)).scrollIntoView({ behavior: 'instant' }); await wait(); }
    document.querySelectorAll('[data-slide]').forEach((e) => e.removeAttribute('data-slide'));
    const current = () => document.querySelector('header nav > .nl[aria-current]');
    const marked = current();
    if (!marked) return false;
    // a short page cannot scroll to every section: try the others until the mark moves
    let moved = false;
    for (const other of [...targets].reverse()) {
      if (other === current()) continue;
      document.getElementById(other.hash.slice(1)).scrollIntoView({ behavior: 'instant' });
      for (let i = 0; i < 60 && !document.querySelector('[data-slide]'); i++) await new Promise(requestAnimationFrame);
      moved = moved || (!!current() && current() !== marked);
      if (document.querySelector('[data-slide]')) break;
    }
    if (!document.querySelector('[data-slide]')) return moved ? 'no slide' : false;
    window.held = document.getAnimations().filter((a) => a.effect?.target?.closest?.('header nav'));
    window.held.forEach((a) => a.pause());
    return true;
  });
  if (started !== true) return { started };
  const faint = [];
  let looked = 0;
  for (const time of [20, 70, 130, 210]) {
    const links = await page.evaluate((t) => {
      window.held.forEach((a) => { a.currentTime = t; });
      return [...document.querySelectorAll('header nav > .nl')].map((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const r = range.getBoundingClientRect();
        return { name: e.textContent.trim(), colour: getComputedStyle(e).color, x: r.left, y: r.top, w: r.width, h: r.height };
      }).filter((l) => l.name && l.w > 1 && l.x >= 0 && l.x + l.w <= innerWidth);
    }, time);
    const veil = await page.addStyleTag({ content: 'header nav > .nl { color: transparent !important; transition: none !important; text-decoration: none !important; }' });
    const shot = (await page.screenshot({ animations: 'allow' })).toString('base64');
    await veil.evaluate((e) => e.remove());
    const ratios = await page.evaluate(async ([png, list]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const pen = canvas.getContext('2d');
      pen.drawImage(img, 0, 0);
      const light = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return list.map((l) => {
        const text = light(l.colour.match(/[\d.]+/g).slice(0, 3).map(Number));
        // the letters' own box, without the line spacing above and below them
        const data = pen.getImageData(Math.ceil(l.x), Math.ceil(l.y + l.h * 0.15), Math.max(1, Math.floor(l.w) - 1), Math.max(1, Math.floor(l.h * 0.7))).data;
        let worst = 21;
        for (let i = 0; i < data.length; i += 4) { const back = light([data[i], data[i + 1], data[i + 2]]); worst = Math.min(worst, (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05)); }
        return worst;
      });
    }, [shot, links]);
    looked += ratios.length;
    ratios.forEach((ratio, i) => { if (ratio < 4.5) faint.push(`${links[i].name} ${ratio.toFixed(1)}:1 at ${time}ms`); });
  }
  return { started, looked, faint };
}

const browser = await chromium.launch();
const summary = [];
for (const TEMPLATE of templates) for (const site of sites) {
  const P = PARTS[TEMPLATE];
  const label = `${site.name}${P.tag}`;
  console.log(`\n== ${label}`);
  const { dir, entry } = site.make();
  const jobDir = path.join(OUT, site.name, P.job);
  const { react: r, ok: passed } = await runReact({ fixedDir: dir, entry, template: TEMPLATE, jobDir, skipAi: true });
  const checks = Object.entries(r.checks).map(([k, v]) => `${k} ${v}`).join(', ');
  ok(`${label}: build, content, accessibility, links, menu, forms`, passed && Object.values(r.checks).every((v) => v === 'pass'), r.stopReason || '');
  // The one exception: menu labels that the source ran together ("homeservices") are compared with the spaces removed.
  const checked = path.join(jobDir, 'content-check.json');
  const missed = fs.existsSync(checked) ? JSON.parse(fs.readFileSync(checked, 'utf8')).content.missedWords : [];
  const labels = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8')).header.nav.map((n) => n.label.toLowerCase().replace(/\s+/g, ''));
  const ranTogether = (w) => labels.some((_, i) => labels.slice(i + 1).some((__, j) => labels.slice(i, i + j + 2).join('') === w));
  ok(`${label}: all content kept`, r.contentKeptPct === 100 || (missed.length > 0 && missed.every(ranTogether)), `${r.contentKeptPct}%${missed.length ? `, not found as one word: ${missed.join(' ')}` : ''} (${checks})`);
  summary.push([label, `${r.scoreFixedSite} -> ${r.scoreReact}`, `${r.contentKeptPct}%`]);

  const dist = path.join(jobDir, 'react-site', 'dist');
  if (!fs.existsSync(dist)) continue;
  const server = await serveDir(dist);
  const origin = await serveDir(dir);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const sourcePage = await context.newPage();
  await sourcePage.goto(`${origin.url}/${entry.split(path.sep).join('/')}`, { waitUntil: 'load' });
  const onSource = new Set((await new AxeBuilder({ page: sourcePage }).analyze()).violations.map((a) => a.id));
  const hasMenu = await sourcePage.evaluate(sourceHasMenu);
  await context.close();
  await origin.close();
  for (const width of [360, 820, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: width < 700 ? 700 : 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    const logged = []; // React reports a page it could not hydrate here; a picture missing from the upload is not an error of the page
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) logged.push(m.text().slice(0, 200)); });
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } await document.fonts.ready; });
    await page.waitForTimeout(200);
    const v = await page.evaluate(look);
    ok(`${label} ${width}px: no sideways scroll, nothing off the screen`, v.sideways <= 0 && v.off.length === 0, v.sideways > 0 ? `${v.sideways}px too wide` : v.off.join(' '));
    ok(`${label} ${width}px: no empty photo box`, v.empty.length === 0, v.empty.join('; '));
    ok(`${label} ${width}px: neighbour sections differ`, v.same.length === 0, v.same.join());
    const siteName = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8')).site.name;
    const f = await page.evaluate(lookFixes, [siteName, P]);
    ok(`${label} ${width}px: section titles come first`, f.title.length === 0, f.title.join('; '));
    ok(`${label} ${width}px: only hero, photo items and short table fill the screen`, f.height.length === 0, f.height.join('; '));
    ok(`${label} ${width}px: each table column has one alignment`, f.column.length === 0, f.column.join('; '));
    ok(`${label} ${width}px: footer links stand apart`, f.links.length === 0, f.links.join('; '));
    ok(`${label} ${width}px: the footer shows the site name once`, f.names === null || f.names === 1, `${f.names} times`);
    ok(`${label} ${width}px: the name box fits, small only when needed`, f.name.length === 0, f.name.join('; '));
    const axe = (await new AxeBuilder({ page }).analyze()).violations;
    for (const a of axe.filter((x) => onSource.has(x.id))) console.log(`IGNORED ${label} ${width}px: axe ${a.id} (${a.nodes.length}: ${a.nodes[0].target}), the source page fails the same rule`);
    const added = axe.filter((a) => !onSource.has(a.id));
    ok(`${label} ${width}px: axe finds no new problem`, added.length === 0, added.map((a) => `${a.id} (${a.nodes.length}: ${a.nodes[0].target})`).join('; '));
    if (width !== 820) await page.screenshot({ path: path.join(SHOTS, `${site.name}${P.tag}-${width}.png`), fullPage: true });

    if (TEMPLATE === 'sidebar' && width > 640) {
      const want = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8')).header;
      const shown = await page.$$eval('.sb nav .nl', (all) => all.filter((e) => e.getClientRects().length).length);
      const links = want.nav.length + (want.actions || []).length;
      ok(`${label} ${width}px: the panel shows every menu link, no "More"`, shown === links && await page.locator('[data-more]').count() === 0, `${shown} of ${links}`);
    }

    // from js-effects.mjs: with reduced motion nothing moves and nothing is hidden
    const calm = await page.evaluate(() => {
      const all = [...document.querySelectorAll('#root, #root *')];
      const moves = all.filter((e) => { const c = getComputedStyle(e); return c.animationName !== 'none' || c.transitionDuration.split(',').some((d) => parseFloat(d) > 0); });
      const faded = all.filter((e) => getComputedStyle(e).opacity !== '1');
      return { moves: moves.slice(0, 3).map((e) => e.tagName), faded: faded.slice(0, 3).map((e) => e.tagName), scroll: getComputedStyle(document.documentElement).scrollBehavior };
    });
    ok(`${label} ${width}px: reduced motion: nothing moves, nothing is faded`, !calm.moves.length && !calm.faded.length && calm.scroll === 'auto', JSON.stringify(calm));

    {
      const fresh = await context.newPage();
      await fresh.goto(`${server.url}/`, { waitUntil: 'load' });
      await fresh.evaluate(() => document.fonts.ready);
      await fresh.waitForTimeout(250);
      const order = await focusOrder(fresh);
      ok(`${label} ${width}px: Tab follows the order on screen`, order.length === 0, order.slice(0, 3).join('; '));
      await fresh.close();
    }

    // the More button, with the keyboard only
    const more = page.locator('[data-more]');
    if (await more.count()) {
      // When "More" holds no link at all (only plain text), there is nothing for Tab to reach.
      const links = await page.locator('#more-links a').count();
      const listed = async () => (await more.getAttribute('aria-expanded')) === 'true' && (await page.locator(links ? '#more-links a' : '#more-links').first().isVisible());
      const returned = async () => (await more.getAttribute('aria-expanded')) === 'false' && (await page.evaluate(() => document.activeElement.hasAttribute('data-more')));
      // from js-effects.mjs: a click outside closes the list
      await more.click();
      const opened = await more.getAttribute('aria-expanded');
      await page.mouse.click(2, page.viewportSize().height - 2);
      ok(`${label} ${width}px: a click outside closes More`, opened === 'true' && (await more.getAttribute('aria-expanded')) === 'false');
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await more.focus();
      await page.keyboard.press('Enter');
      const enter = await listed();
      let inside = true;
      if (links) {
        await page.keyboard.press('Tab');
        inside = await page.evaluate(() => !!document.activeElement.closest('#more-links a'));
      } else console.log(`WEAKER ${label} ${width}px: "More" holds no link, so Tab is not expected to reach one`);
      await page.keyboard.press('Escape');
      const closedAfterEnter = await returned();
      await page.keyboard.press('Space');
      const space = await listed();
      await page.keyboard.press('Escape');
      const closedAfterSpace = await returned();
      ok(`${label} ${width}px: Enter opens the More list`, enter);
      ok(`${label} ${width}px: Space opens the More list`, space);
      ok(`${label} ${width}px: Escape closes More and returns focus`, closedAfterEnter && closedAfterSpace);
      if (links) ok(`${label} ${width}px: Tab reaches a link in More`, inside);
      const target = await page.locator('#more-links a[href^="#"]:not([data-action])').evaluateAll((as) => as.at(-1)?.getAttribute('href'));
      if (target) {
        await page.evaluate((h) => document.getElementById(h.slice(1)).closest('section').scrollIntoView(), target);
        await page.waitForTimeout(300);
        ok(`${label} ${width}px: More is marked when the current link is inside`, await page.locator('.mo-w.on').count() === 1);
      }
    }
    const twice = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id).filter((id, i, all) => all.indexOf(id) !== i));
    ok(`${label} ${width}px: every id is used once`, twice.length === 0, twice.join(' '));
    ok(`${label} ${width}px: no console errors`, logged.length === 0, logged.slice(0, 2).join('; '));
    ok(`${label} ${width}px: no script errors`, jsErrors.length === 0, jsErrors.slice(0, 2).join('; '));
    await context.close();
  }

  // the page is pre-rendered: what it shows with JavaScript can be read without it
  for (const width of [360, 1280]) {
    const read = async (javaScriptEnabled) => {
      const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce', javaScriptEnabled });
      const page = await context.newPage();
      await page.goto(`${server.url}/`, { waitUntil: 'load' });
      if (javaScriptEnabled) {
        await page.waitForTimeout(300);
        if (await page.locator('[data-more]').count()) await page.locator('[data-more]').click(); // its links are content too
      }
      const text = await page.evaluate(() => document.body.innerText);
      if (!javaScriptEnabled) {
        const off = await page.evaluate(() => [...document.querySelectorAll('header nav a, header .logo span')].filter((x) => { const r = x.getBoundingClientRect(); return !r.width || r.right > document.documentElement.clientWidth + 1 || r.left < -1; }).map((x) => x.textContent));
        ok(`${label} ${width}px: without JavaScript the name and every menu link are on the screen`, off.length === 0, off.slice(0, 4).join(', '));
      }
      await context.close();
      return (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []).filter((w) => w !== 'more');
    };
    const [on, off] = [await read(true), await read(false)];
    const left = new Map();
    for (const w of off) left.set(w, (left.get(w) || 0) + 1);
    const kept = on.filter((w) => left.get(w) > 0 && left.set(w, left.get(w) - 1)).length;
    const pct = on.length ? Math.floor((1000 * kept) / on.length) / 10 : 0;
    ok(`${label} ${width}px: text visible without JavaScript`, pct >= 90, `${pct}% (${kept} of ${on.length} words)`);
  }

  // motion (Phase 3): with it and without it, at a phone's and a computer's width
  for (const width of [360, 1280]) {
    const height = 700;
    const open = async (reducedMotion) => {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
      const page = await context.newPage();
      const said = [];
      page.on('pageerror', (e) => said.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) said.push(m.text().slice(0, 200)); });
      await page.goto(`${server.url}/`, { waitUntil: 'load' });
      await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } await document.fonts.ready; });
      await page.waitForTimeout(500);
      return { context, page, said };
    };
    // text, pictures and fields that cannot be seen because something around them is faded or behind a curtain
    const unseen = (page) => page.evaluate(() => [...document.querySelectorAll('#root main *, #root footer *')].filter((e) => {
      if (!e.getClientRects().length || e.closest('.gone, [hidden]')) return false;
      for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (Number(c.opacity) < 1 || (c.clipPath !== 'none' && x.tagName === 'IMG')) return true; }
      return false;
    }).length);
    // where everything stands in the page; the panel and the bars that stay in view are left out
    const places = (page) => page.evaluate(() => { scrollTo({ top: 0, behavior: 'instant' }); return JSON.stringify([...document.querySelectorAll('#root main *, #root footer *')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })); });
    const scrollAll = async (page) => {
      for (let y = 0; y <= (await page.evaluate(() => document.documentElement.scrollHeight)); y += 350) { await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y); await page.waitForTimeout(60); }
      await page.waitForTimeout(900);
    };
    const tag = `${label} ${width}px`;

    const still = await open('reduce');
    const off = await still.page.evaluate(() => ({ waiting: document.querySelectorAll('[data-mv]').length, running: document.getAnimations().length }));
    ok(`${tag}: motion off: nothing waits, nothing moves, all is shown at once`, off.waiting === 0 && off.running === 0 && (await unseen(still.page)) === 0, JSON.stringify(off));
    await scrollAll(still.page);
    const stillPlaces = await places(still.page);
    ok(`${tag}: motion off: no script errors`, still.said.length === 0, still.said.slice(0, 2).join('; '));
    await still.context.close();

    const moving = await open('no-preference');
    const start = await moving.page.evaluate(() => ({
      waiting: document.querySelectorAll('[data-mv]').length,
      shown: [...document.querySelectorAll('[data-mv]')].filter((e) => e.getBoundingClientRect().top < innerHeight).length,
      pushed: [...document.querySelectorAll('[data-mv="rise"]')].filter((e) => e.querySelector('a, button, input, select, textarea')).length,
      long: document.documentElement.scrollHeight > innerHeight * 2,
    }));
    ok(`${tag}: motion on: only blocks below the screen wait, and no control is moved`, (!start.long || start.waiting > 0) && start.shown === 0 && start.pushed === 0, JSON.stringify(start));
    await scrollAll(moving.page);
    const left = await unseen(moving.page);
    ok(`${tag}: motion on: all is visible after scrolling`, left === 0 && (await moving.page.locator('[data-mv]').count()) === 0, `${left} unseen`);
    const movedPlaces = await places(moving.page);
    ok(`${tag}: motion on: no layout shift after the reveal`, movedPlaces === stillPlaces);
    ok(`${tag}: motion on: no sideways scroll`, (await moving.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0);
    ok(`${tag}: motion on: no script errors`, moving.said.length === 0, moving.said.slice(0, 2).join('; '));
    await moving.context.close();

    // a jump to the end: nothing that was passed stays hidden on the way back
    const jumped = await open('no-preference');
    await jumped.page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await jumped.page.waitForTimeout(900);
    const passed = await unseen(jumped.page);
    ok(`${tag}: motion on: after a jump to the end nothing is hidden`, passed === 0, `${passed} unseen`);
    await jumped.context.close();

    // the keyboard only, forwards then back: what has focus is shown at once and not under a bar
    const keys = await open('no-preference');
    const faults = [];
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 200; i++) {
        await keys.page.keyboard.press(key);
        await keys.page.waitForTimeout(40);
        const f = await keys.page.evaluate(() => {
          const e = document.activeElement;
          if (!e || e === document.body) return null;
          let faded = false;
          for (let x = e; x; x = x.parentElement) faded = faded || Number(getComputedStyle(x).opacity) < 0.05;
          return { faded, name: `${e.tagName} ${(e.textContent || e.name || '').trim().slice(0, 20)}`, main: !!e.closest('main, footer') };
        });
        if (!f) break;
        if (f.faded) faults.push(`${key} hidden: ${f.name}`);
        if (f.main) {
          // the page may still be scrolling to it: wait until it stands
          await keys.page.evaluate(() => new Promise((done) => { let at = scrollY, same = 0; const step = () => { same = scrollY === at ? same + 1 : 0; at = scrollY; if (same > 5) done(); else requestAnimationFrame(step); }; requestAnimationFrame(step); }));
          const covered = await keys.page.evaluate(() => { const e = document.activeElement; const r = e.getClientRects()[0]; if (!r) return false; const top = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 2), r.top + Math.min(r.height / 2, 8)); return !!top && !e.contains(top) && !!top.closest('header'); });
          if (covered) faults.push(`${key} under the bar: ${f.name}`);
        }
      }
    }
    ok(`${tag}: motion on: keyboard focus is always shown, never under a bar`, faults.length === 0, faults.slice(0, 4).join('; '));
    await keys.context.close();

    // the menu: the block slides to a clicked link, and More still opens and closes
    const menu = await open('no-preference');
    const target = menu.page.locator('header nav > a.nl[href^="#"]:not([data-action])').last();
    if ((await target.count()) && (await target.getAttribute('href')).length > 1 && (await target.getAttribute('aria-current')) === null) {
      await menu.page.evaluate(() => { window.slid = 0; new MutationObserver((all) => { window.slid += all.filter((m) => m.target.hasAttribute('data-slide')).length; }).observe(document.querySelector('header nav'), { subtree: true, attributes: true, attributeFilter: ['data-slide'] }); });
      const marked = (await menu.page.locator('header nav > .nl[aria-current]').count()) > 0; // only a mark that is there can slide
      await target.click();
      await menu.page.waitForTimeout(1500);
      const after = await menu.page.evaluate(() => ({ slid: window.slid, left: document.querySelectorAll('[data-slide]').length, current: !!document.querySelector('header nav > .nl[aria-current]') }));
      ok(`${tag}: motion on: the current mark slides to a clicked link and then rests`, after.left === 0 && (after.slid > 0 || !marked || !after.current), JSON.stringify(after));
    }
    const more = menu.page.locator('[data-more]');
    if (await more.count()) {
      await menu.page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await more.click();
      await menu.page.waitForTimeout(300);
      const opened = await menu.page.locator('#more-links').evaluate((e) => !e.hidden && getComputedStyle(e).opacity === '1');
      await menu.page.keyboard.press('Escape');
      ok(`${tag}: motion on: More opens and closes`, opened && (await more.getAttribute('aria-expanded')) === 'false');
    }
    await menu.context.close();
  }

  // the menu's text stays readable while the current mark slides
  for (const width of [600, 1280]) { // 600: Sidebar's top bar, with room for more than one link
    const context = await browser.newContext({ viewport: { width, height: 700 }, reducedMotion: 'no-preference' });
    await context.addInitScript(holdSlide);
    const page = await context.newPage();
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    const r = await slideContrast(page);
    if (r.started === false) console.log(`skipped: no mark to slide  ${label} ${width}px`);
    else ok(`${label} ${width}px: menu text is readable during the slide`, r.started === true && r.looked > 0 && r.faint.length === 0, r.started === true ? r.faint.slice(0, 4).join('; ') || `${r.looked} looked at` : r.started);
    await context.close();
  }

  // the page is hidden until React takes over: when the script does not get there, the page is shown all the same
  {
    const open = async (script) => {
      const context = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      if (script) await page.route('**/assets/*.js', script);
      await page.goto(`${server.url}/`, { waitUntil: 'commit' });
      await page.waitForSelector('footer, main', { state: 'attached' });
      return { context, page };
    };
    const words = async (page) => ((await page.evaluate(() => (getComputedStyle(document.getElementById('root')).opacity === '1' ? document.body.innerText : ''))).toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []).filter((w) => w !== 'more');
    const usual = await open();
    await usual.page.waitForTimeout(600);
    if (await usual.page.locator('[data-more]').count()) await usual.page.locator('[data-more]').click();
    const on = await words(usual.page);
    await usual.context.close();
    const ways = {
      'the script is blocked': [(route) => route.abort(), 600],
      'the script crashes': [(route) => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("broken")' }), 600],
      'the script has not arrived after 3 seconds': [() => {}, 3600],
    };
    for (const [way, [script, wait]] of Object.entries(ways)) {
      const { context, page } = await open(script);
      await page.waitForTimeout(wait);
      const left = new Map();
      for (const w of await words(page)) left.set(w, (left.get(w) || 0) + 1);
      const kept = on.filter((w) => left.get(w) > 0 && left.set(w, left.get(w) - 1)).length;
      const pct = on.length ? Math.floor((1000 * kept) / on.length) / 10 : 0;
      const off = await page.evaluate(() => [...document.querySelectorAll('header nav a, header .logo span')].filter((x) => { const r = x.getBoundingClientRect(); return !r.width || r.right > document.documentElement.clientWidth + 1 || r.left < -1; }).map((x) => x.textContent));
      ok(`${label}: ${way}: the page is shown`, pct >= 90 && off.length === 0, `${pct}% (${kept} of ${on.length} words)${off.length ? `, off the screen: ${off.slice(0, 3).join(', ')}` : ''}`);
      await context.close();
    }
  }
  // ... and when React itself fails after it has started
  if (site.name === 'tiny') {
    const broken = path.join(OUT, site.name, `broken-${TEMPLATE}`);
    const stage = path.join(jobDir, 'react-extract');
    prepareSite(broken, stage, JSON.parse(fs.readFileSync(path.join(stage, 'content.json'), 'utf8')));
    const file = path.join(broken, 'src', 'Page.jsx');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('return <App', "React.useEffect(() => { throw new Error('broken'); }, []);\n  return <App"));
    let built;
    try { built = buildSite(broken); } finally { unlinkModules(broken); }
    const own = await serveDir(path.join(broken, 'dist'));
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
    await page.goto(`${own.url}/`, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    const shown = await page.evaluate(() => (getComputedStyle(document.getElementById('root')).opacity === '1' ? document.querySelector('#root main')?.innerText.trim().length || 0 : 0));
    ok(`${label}: React crashes: the pre-rendered page stays`, built.ok && shown > 100, `${shown} characters`);
    await page.close();
    await own.close();
  }

  {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 }, reducedMotion: 'reduce' });
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const bad = [];
    for (let width = 320; width <= 1440; width += 40) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(120);
      bad.push(...(await page.evaluate(cut, P)).map((x) => `${width}px ${x}`));
    }
    ok(`${label}: no menu link is cut or covered, 320 to 1440px`, bad.length === 0, bad.slice(0, 4).join('; '));

    const siteName = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8')).site.name;
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(250);
      const p = await page.evaluate(phone, [siteName, P]);
      ok(`${label} ${width}px: no table text is clipped without a scroll box`, p.table.length === 0, p.table.slice(0, 4).join('; '));
      ok(`${label} ${width}px: the name in the menu bar is at least 12px and whole somewhere`, p.name.length === 0, p.name.join('; '));
      ok(`${label} ${width}px: the hero title's lines are apart`, p.title.length === 0, p.title.join('; '));
      ok(`${label} ${width}px: hero links look alike`, p.links.length === 0, p.links.join('; '));
      if (site.name === 'greenleaf') ok(`greenleaf${P.tag} ${width}px: "See the menu" matches "Find us"`, ['See the menu', 'Find us'].every((t) => p.actions.includes(t)), p.actions.join(', '));
    }

    // 24: every link to a page that is not in the upload is still a link
    const lost = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'extraction.json'), 'utf8')).missingPages;
    const hrefs = await page.$$eval('#root a[href]', (as) => as.map((a) => a.getAttribute('href')));
    ok(`${label}: links to pages not in the upload are still links`, lost.every((m) => hrefs.includes(m.href)), lost.filter((m) => !hrefs.includes(m.href)).map((m) => m.href).join(' '));
    if (site.name === 'greenleaf') {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.waitForTimeout(300);
      const nav = await page.$$eval(`${P.bar} nav a:not([aria-current])`, (as) => as.map((a) => [a.textContent, a.getAttribute('href'), getComputedStyle(a).color, getComputedStyle(a).opacity]));
      ok(`greenleaf${P.tag}: "Menu" and "Our Story" are links again, styled alike`, nav.map((x) => x.slice(0, 2).join('=')).join() === 'Menu=menu/index.html,Our Story=about/index.html' && new Set(nav.map((x) => `${x[2]} ${x[3]}`)).size === 1 && nav[0][3] === '1', JSON.stringify(nav));
    }

    // 29 and 30: the panel, and the rows of photo items
    if (TEMPLATE === 'sidebar') {
      for (const width of [820, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(250);
        const p = await page.evaluate(panel);
        const missing = [!p.name && 'the site name', hasMenu && !p.menu && 'the menu'].filter(Boolean).join(' and ');
        if (!hasMenu && !missing) console.log(`skipped: no menu  ${label} ${width}px`);
        else ok(`${label} ${width}px: the menu starts a fixed gap under the name`, !missing && p.gap === 24, missing ? `not found in the panel: ${missing}` : `${p.gap}px`);
        ok(`${label} ${width}px: the address stands at the bottom of the panel`, p.address === null || p.address === 26, `${p.address}px`);
      }
      for (const width of [360, 820, 1000, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(250);
        const grids = await page.evaluate(photoRows);
        const faults = grids.flatMap(rowFaults);
        const threes = grids.filter((g) => g.flat().length === 3).map((g) => g.map((r) => r.length).join());
        const room = width >= 1000;
        ok(`${label} ${width}px: photo items are never alone and share a height in their row`, faults.length === 0 && threes.every((t) => t === (room ? '3' : '1,1,1')), faults.join('; ') || threes.join(' '));
      }
    }

    // Big name: the name as wide as the screen (20 letters at most), else at normal size; the photo items
    if (TEMPLATE === 'bigname') {
      for (const width of [360, 820, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(300);
        const b = await page.evaluate(bigName);
        if (siteName?.length > 20) ok(`${label} ${width}px: a long name is not shown huge`, !!b && b.size >= 12 && b.size <= 26, JSON.stringify(b));
        else ok(`${label} ${width}px: the name is as wide as the screen`, !!b && b.fills > 0.97 && b.fills <= 1.005, JSON.stringify(b));
        const lists = await page.evaluate(photoList);
        const faults = lists.flatMap(listFaults);
        ok(`${label} ${width}px: photo items are one column, every photo shown at one height`, faults.length === 0, faults.join('; '));
      }
    }

    // 1: without an h1 the first section is the hero, with its own title, at its own level, and the first photo
    const content = JSON.parse(fs.readFileSync(path.join(jobDir, 'react-extract', 'content.json'), 'utf8'));
    if (!content.sections.some((s) => s.type === 'hero')) {
      const at = content.sections.findIndex((s) => s.title);
      const lead = at > 0 && content.sections.slice(0, at).every((s) => s.blocks.every((b) => b.t === 'img' || b.t === 'gallery'));
      const hero = await page.evaluate((P) => {
        const first = document.querySelector('main > section');
        return { hero: first.matches(P.hero), tag: first.querySelector('.st')?.tagName, photo: !!first.querySelector(P.heroPhoto) };
      }, P);
      const first = content.sections[lead ? at : 0];
      ok(`${label}: no h1: the first section is the hero and keeps its level`, hero.hero && hero.tag === `H${first.level}` && (!lead || hero.photo), JSON.stringify(hero));
    }
    // 3: the demo's fields stand outside any <form> in the source
    if (site.name === 'demo') {
      const form = await page.evaluate(() => {
        const f = document.querySelector('main form');
        const loose = [...document.querySelectorAll('main p, main div')].filter((e) => !e.closest('form') && !e.querySelector('form') && /^[+\-\s]+$/.test(e.textContent) && e.textContent.trim());
        return { fields: f?.querySelectorAll('input, select, textarea').length, buttons: [...(f?.querySelectorAll('button') || [])].map((b) => b.textContent).join(' '), loose: loose.length, other: !!document.getElementById('other-content') };
      });
      ok(`demo${P.tag}: fields outside a <form> are a form again, nothing left as loose text`, form.fields === 4 && form.buttons === '' && form.loose === 0 && !form.other, JSON.stringify(form));
    }
    // 7: "Closed" lines up with the times
    if (site.name === 'clinic') {
      await page.setViewportSize({ width: 1280, height: 800 });
      const edges = await page.$$eval('tbody td', (cells) => cells.map((c) => { const r = document.createRange(); r.selectNodeContents(c); return [c.textContent, c.cellIndex, Math.round(r.getBoundingClientRect().right)]; }));
      const closed = edges.filter(([t]) => t === 'Closed');
      ok(`clinic${P.tag}: "Closed" lines up with the times`, closed.length === 2 && closed.every(([, i, right]) => edges.filter((e) => e[1] === i).every((e) => Math.abs(e[2] - right) <= 1)), JSON.stringify(edges));
    }
    await page.close();
  }

  if (site.name === 'bakery' || site.name === 'clinic' || site.name === 'uni') {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${server.url}/`);
    const count = (s) => page.locator(s).count();
    if (site.name === 'bakery' && TEMPLATE === 'floatbar') {
      ok(`bakery${P.tag}: 4 items with photos are one big photo and rows`, await count('.p2') === 1 && await count('.p2 .rows article') === 3 && await count('.p2 .big img') === 1);
      ok(`bakery${P.tag}: hero with photo, table on Third, form with photo, footer with address`, await count('.p1:not(.np) .lo img') === 1 && await count('.p3.t-third table') === 1 && await count('.p4:not(.nf) .shot img') === 1 && await count('footer address, footer .addr') === 1);
      ok(`bakery${P.tag}: table header row is shown`, await page.locator('.p3 thead th').first().isVisible());
    }
    if (site.name === 'clinic' && TEMPLATE === 'floatbar') ok(`clinic${P.tag}: no photos: big-text hero, list, no photo box`, await count('.p1.np .nx') === 1 && await count('.pl .li article') === 6 && await count('.shot') === 0 && await count('.p4.nf') === 1);
    if (site.name === 'uni') {
      ok(`uni${P.tag}: long name stays at normal size in its own box`, await count(`${P.root}.long`) === 1);
      const tw = page.locator(P.wide);
      ok(`uni${P.tag}: 6 columns scroll in a named box that takes keyboard focus`, await tw.count() === 1 && await tw.getAttribute('tabindex') === '0' && !!(await tw.getAttribute('aria-label')));
      const q = await page.$$eval(P.headings, (all) => all.map((h) => `${h.textContent.length}:${h.style.getPropertyValue('--q')}`));
      ok(`uni${P.tag}: long headings are set smaller`, q.join() === '64:0.52,50:0.72', q.join());
    }
    if (site.name === 'bakery' && TEMPLATE === 'sidebar') {
      ok('bakery-sidebar: 4 items with photos are a staggered grid', await count('.gr') === 1 && await count('.gr article') === 4 && await count('.gr article .shot img') === 4);
      ok('bakery-sidebar: hero with photo, table on white, form on Third, address in panel and footer', await count('.sh1 .wide img') === 1 && await count('.hr.t-white table') === 1 && await count('.or.t-third form') === 1 && await count('.sb address') === 1 && await count('footer address, footer .addr') === 1);
      ok('bakery-sidebar: table header row is shown', await page.locator('.hr thead th').first().isVisible());
    }
    if (site.name === 'bakery' && TEMPLATE === 'bigname') {
      ok('bakery-bigname: 4 items with photos are 4 rows with their photos', await count('.ph') === 1 && await count('.ph > article .shot img') === 4);
      ok('bakery-bigname: hero with photo, table on Third, form with address, footer with address', await count('.in .wide img') === 1 && await count('.hr.t-third table') === 1 && await count('.or form') === 1 && await count('.or address') === 1 && await count('footer address, footer .addr') === 1);
      ok('bakery-bigname: table header row is shown', await page.locator('.hr thead th').first().isVisible());
    }
    if (site.name === 'clinic' && TEMPLATE === 'bigname') ok('clinic-bigname: no photos: hero on Third, list of big names, no photo box', await count('.in.t-third .st') === 1 && await count('.solo .li article') === 6 && await count('.shot') === 0 && await count('.or') === 1);
    if (site.name === 'clinic' && TEMPLATE === 'sidebar') ok('clinic-sidebar: no photos: hero on Third, list, no photo box', await count('.sh1.t-third .st') === 1 && await count('.bl .li article') === 6 && await count('.shot') === 0 && await count('.or') === 1);
    await page.close();
  }
  await server.close();
}

// ---- no sample words or pictures in a site made from other content
for (const TEMPLATE of templates) if (sites.some((s) => s.name === 'demo') && fs.existsSync(path.join(OUT, 'demo', PARTS[TEMPLATE].job, 'react-site', 'dist'))) {
  console.log(`\n== sample text${PARTS[TEMPLATE].tag}`);
  const S = new Function(`${fs.readFileSync('reference/templates-v3/sample-sites.js', 'utf8')};return SITES`)();
  const words = new Set(['Sunrise', 'Klinik Damai', 'Northern Valley']);
  const walk = (v) => (typeof v === 'string' ? v.length >= 20 && words.add(v) : v && typeof v === 'object' && Object.values(v).forEach(walk));
  walk(S);
  const source = fs.readFileSync('testing1/demo-site.html', 'utf8').replace(/&copy;/g, '©');
  const site = path.join(OUT, 'demo', PARTS[TEMPLATE].job, 'react-site');
  const made = ['dist', 'src'].flatMap((d) => fs.readdirSync(path.join(site, d), { recursive: true }).filter((f) => /\.(html|js|jsx|css|json)$/.test(f)).map((f) => fs.readFileSync(path.join(site, d, f), 'utf8'))).join('\n');
  const found = [...words].filter((w) => !source.includes(w) && made.includes(w));
  ok(`demo${PARTS[TEMPLATE].tag}: none of ${words.size} sample strings in the generated site`, found.length === 0, found.slice(0, 3).join(' | '));
}

// ---- extractor and converter rules, on small pages made here
if (!only.length || only.includes('rules')) for (const TEMPLATE of templates) {
  const P = PARTS[TEMPLATE];
  console.log(`\n== rules${P.tag}`);
  const tmp = path.join(OUT, `rules${P.tag}`);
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
  // fields and labels outside a <form>, and footer links with no space between them
  const loose = extract('loose', '<title>L</title>', '<main><h2>Ask</h2><div><p>Read this first.</p><div><label>Your name</label><input type="text"></div><textarea placeholder="Question"></textarea><button>Send it</button></div></main><footer><div><a href="https://example.org/f">Facebook</a><a href="https://example.org/i">Instagram</a></div></footer>');
  const blocks = loose.content.sections[0].blocks;
  const made = blocks.find((b) => b.t === 'form');
  ok('loose fields become one form, the text before them stays text', blocks.map((b) => b.t).join() === 'p,form' && made.fields.map((f) => f.label || f.placeholder).join() === 'Your name,Question' && made.buttons?.[0]?.label === 'Send it', JSON.stringify(blocks));
  const looseSite = path.join(tmp, 'loose', 'site');
  prepareSite(looseSite, path.join(tmp, 'loose', 'out'), loose.content);
  let looseBuilt;
  try { looseBuilt = buildSite(looseSite); } finally { unlinkModules(looseSite); }
  if (looseBuilt.ok) {
    const server = await serveDir(path.join(looseSite, 'dist'));
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    const gap = await page.$$eval('footer a', ([a, b]) => (b ? Math.round(b.getBoundingClientRect().left - a.getBoundingClientRect().right) : null));
    ok('footer links without a space in the source have one', gap >= 6, `${gap}px`);
    await page.close();
    await server.close();
  } else ok('the page with loose fields builds', false, looseBuilt.log);

  // symbol-only buttons with no field around them; a stepper beside a field stays
  const symbols = extract('symbols', '<title>S</title>', '<main><h2>Order</h2><div><label for="q">How many</label><input id="q" type="number"><button>&#8722;</button></div><div><button>+</button><button>-</button></div></main>');
  const parts = symbols.content.sections.flatMap((s) => s.blocks);
  const left = symbols.extraction.dropped.filter((d) => d.what === 'button without a name').map((d) => d.label);
  ok('buttons that say nothing and stand with no field are left out', left.join(' ') === '+ -' && !JSON.stringify(parts).includes('"+') && !symbols.content.sections.some((s) => s.other), `${left.join(' ')} ${JSON.stringify(parts)}`);
  ok('a symbol button beside a field stays in the form', parts.find((b) => b.t === 'form')?.buttons?.length === 1, JSON.stringify(parts));
  const listing = buildHtml({ id: 'test', meta: {}, status: {}, result: { react: { dropped: symbols.extraction.dropped, checks: {} } }, jobDir: tmp }).html;
  ok('the report lists the buttons left out', listing.includes('button without a name: +') && listing.includes('button without a name: -'));
  if (fs.existsSync(path.join(OUT, 'demo', P.job, 'react-extract', 'extraction.json'))) {
    const demoOut = JSON.parse(fs.readFileSync(path.join(OUT, 'demo', P.job, 'react-extract', 'extraction.json'), 'utf8'));
    ok('demo: "+" and "-" are listed as left out', demoOut.dropped.filter((d) => d.what === 'button without a name').map((d) => d.label).join(' ') === '+ -');
  }

  // a submit button without text takes the name the source gives it; with none, the form stays and it is listed
  const nameless = (n, button) => extract(`send-${n}`, '<title>B</title>', `<main><h2>Ask</h2><form><label for="q">Name</label><input id="q">${button}</form></main>`);
  const sent = (x) => x.content.sections[0].blocks.find((b) => b.t === 'form');
  const given = [
    nameless('aria', '<button aria-label="Send it"><svg></svg></button>'),
    nameless('title', '<button type="submit" title="Send it"><i></i></button>'),
    nameless('value', '<button value="Send it"></button>'),
    nameless('alt', '<button><img src="go.png" alt="Send it"></button>'),
    nameless('image', '<input type="image" src="go.png" alt="Send it">'),
  ].map((x) => sent(x).submit);
  ok('a submit button without text is named by aria-label, title, value or image alt', given.every((s) => s === 'Send it'), JSON.stringify(given));
  const none = nameless('none', '<button><svg></svg></button>');
  const listed = buildHtml({ id: 'test', meta: {}, status: {}, result: { react: { dropped: none.extraction.dropped, checks: {} } }, jobDir: tmp }).html;
  ok('without any name the form stays, no text is made up, and the report says so', sent(none)?.fields.length === 1 && !sent(none).submit && !sent(none).buttons && listed.includes('Submit button has no name'), JSON.stringify(sent(none)));
  const demoJob = path.join(OUT, 'demo', P.job);
  if (fs.existsSync(path.join(demoJob, 'react-extract', 'extraction.json'))) {
    const demoOut = JSON.parse(fs.readFileSync(path.join(demoJob, 'react-extract', 'extraction.json'), 'utf8'));
    const server = await serveDir(path.join(demoJob, 'react-site', 'dist'));
    const page = await browser.newPage();
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    const form = await page.evaluate(() => ({ fields: document.querySelectorAll('main form input, main form textarea, main form select').length, buttons: document.querySelectorAll('main form button').length }));
    await page.close();
    await server.close();
    ok(`demo${P.tag}: the icon-only send button is listed as "Submit button has no name", the form is kept`, demoOut.dropped.filter((d) => d.what === 'Submit button has no name').length === 1 && form.fields === 4 && form.buttons === 0, JSON.stringify(form));
  }

  // 30: every number of photo items (the sites have only 3 and 4)
  if (TEMPLATE === 'sidebar') {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      const dir = path.join(tmp, `photos-${n}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync('tests/fixtures/v3/bakery/cake.png', path.join(dir, 'p.png'));
      const item = (i) => `<div class="card"><img src="p.png" alt="Photo ${i}"><h3>Item ${i}</h3><p>Words about item ${i}.</p></div>`;
      const made = extract(`photos-${n}`, '<title>P</title>', `<main><section><h1>Shop</h1><p>Words.</p></section><section><h2>Things</h2><div class="cards">${Array.from({ length: n }, (_, i) => item(i + 1)).join('')}</div></section><section><h2>Also</h2><p>Text.</p></section></main>`);
      const site = path.join(dir, 'site');
      prepareSite(site, path.join(dir, 'out'), made.content);
      let built;
      try { built = buildSite(site); } finally { unlinkModules(site); }
      const faults = [];
      if (built.ok) {
        const server = await serveDir(path.join(site, 'dist'));
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        await page.goto(`${server.url}/`, { waitUntil: 'load' });
        for (const width of [1280, 360]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(200);
          const grids = await page.evaluate(photoRows);
          if (grids.flat(2).length !== n) faults.push(`${width}px: ${grids.flat(2).length} photos in the grid`);
          faults.push(...grids.flatMap(rowFaults).map((f) => `${width}px: ${f}`));
        }
        await page.close();
        await server.close();
      }
      ok(`${n} photo items: no item alone, one height in each row`, built.ok && faults.length === 0, built.ok ? faults.join('; ') : built.log);
    }
  }

  // Big name: every number of photo items
  if (TEMPLATE === 'bigname') {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      const dir = path.join(tmp, `photos-${n}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync('tests/fixtures/v3/bakery/cake.png', path.join(dir, 'p.png'));
      const item = (i) => `<div class="card"><img src="p.png" alt="Photo ${i}"><h3>Item ${i}</h3><p>Words about item ${i}.</p></div>`;
      const made = extract(`photos-${n}`, '<title>P</title>', `<main><section><h1>Shop</h1><p>Words.</p></section><section><h2>Things</h2><div class="cards">${Array.from({ length: n }, (_, i) => item(i + 1)).join('')}</div></section><section><h2>Also</h2><p>Text.</p></section></main>`);
      const site = path.join(dir, 'site');
      prepareSite(site, path.join(dir, 'out'), made.content);
      let built;
      try { built = buildSite(site); } finally { unlinkModules(site); }
      const faults = [];
      if (built.ok) {
        const server = await serveDir(path.join(site, 'dist'));
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        await page.goto(`${server.url}/`, { waitUntil: 'load' });
        for (const width of [1280, 360]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(200);
          const lists = await page.evaluate(photoList);
          if (lists.flat().length !== n) faults.push(`${width}px: ${lists.flat().length} items`);
          faults.push(...lists.flatMap(listFaults).map((f) => `${width}px: ${f}`));
        }
        await page.close();
        await server.close();
      }
      ok(`bigname, ${n} photo items: one column, one photo height`, built.ok && faults.length === 0, built.ok ? faults.join('; ') : built.log);
    }
  }

  // 30: one card by itself, in both templates
  {
    const parts = (i) => `<img src="p.png" alt="Photo ${i}"><h3>Item ${i}</h3><p>Words about item ${i}.</p>`;
    const build = (name, things) => {
      const dir = path.join(tmp, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync('tests/fixtures/v3/bakery/cake.png', path.join(dir, 'p.png'));
      const made = extract(name, '<title>P</title>', `<main><section><h1>Shop</h1><p>Words.</p></section><section><h2>Things</h2>${things}</section><section><h2>Also</h2><p>Text.</p></section></main>`);
      const site = path.join(dir, 'site');
      prepareSite(site, path.join(dir, 'out'), made.content);
      let built;
      try { built = buildSite(site); } finally { unlinkModules(site); }
      return { made, site, built };
    };
    for (const [name, what, things] of [
      ['one-class', '1 photo item: in a wrapper, class "card"', `<div class="cards"><div class="card">${parts(1)}</div></div>`],
      ['one-plain', '1 photo item: in a wrapper, no class', `<div><div>${parts(1)}</div></div>`],
      ['one-after-h2', '1 photo item: its box right after the h2, no wrapper', `<div>${parts(1)}</div>`],
    ]) {
      const { site, built } = build(name, things);
      const faults = [];
      if (built.ok) {
        const server = await serveDir(path.join(site, 'dist'));
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        await page.goto(`${server.url}/`, { waitUntil: 'load' });
        for (const width of [1280, 360]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(200);
          const fault = await page.evaluate(loneCard, TEMPLATE === 'sidebar');
          if (fault) faults.push(`${width}px: ${fault}`);
        }
        await page.close();
        await server.close();
      }
      ok(`${what}: one card, full width of its section`, built.ok && faults.length === 0, built.ok ? faults.join('; ') : built.log);
    }
    const titles = (x) => x.made.content.sections.map((s) => s.title).join();
    const cards = (x) => x.made.content.sections.flatMap((s) => s.blocks).filter((b) => b.t === 'cards').map((b) => b.items.length).join();
    const loose = build('one-loose', parts(1));
    ok('picture, h3 and text loose after the h2, with no box: not a card, the h3 starts its own section', cards(loose) === '' && titles(loose) === 'Shop,Things,Item 1,Also', `cards "${cards(loose)}", sections ${titles(loose)}`);
    const two = build('two-after-h2', `<div>${parts(1)}</div><div>${parts(2)}</div>`);
    ok('two card boxes right after the h2 are one group of two cards', cards(two) === '2' && titles(two) === 'Shop,Things,Also', `cards "${cards(two)}", sections ${titles(two)}`);
  }

  // a name too long for three lines on a phone (none of the sites has one), on a page without a footer
  const long = 'The Northern Valley Community Association for Adult Learning, Family Counselling and Neighbourhood Support Services'
    + (TEMPLATE !== 'floatbar' ? ' for the Districts of Kangar, Arau, Kuala Perlis and the Surrounding Villages and Islands' : '');
  const wordy = extract('wordy', '<title>W</title>', `<header><a class="logo" href="index.html">${long}</a><nav><ul><li><a href="#a">About</a></li></ul></nav></header><main><h2 id="a">About</h2><p>Text.</p></main>`);
  const wordySite = path.join(tmp, 'wordy', 'site');
  prepareSite(wordySite, path.join(tmp, 'wordy', 'out'), wordy.content);
  let wordyBuilt;
  try { wordyBuilt = buildSite(wordySite); } finally { unlinkModules(wordySite); }
  ok('the page with a very long name builds', wordyBuilt.ok, wordyBuilt.ok ? '' : wordyBuilt.log);
  if (wordyBuilt.ok) {
    const server = await serveDir(path.join(wordySite, 'dist'));
    const page = await browser.newPage({ viewport: { width: 360, height: 700 } });
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const read = () => page.evaluate(() => {
      const span = document.querySelector('header .logo span');
      const footer = document.querySelector('footer');
      return { shown: span.textContent, size: parseFloat(getComputedStyle(span).fontSize), label: span.closest('a')?.getAttribute('aria-label'), footer: footer?.getClientRects().length ? footer.innerText.trim() : '' };
    });
    const narrow = await read();
    ok('a very long name is shortened at a word, not set under 12px', narrow.size >= 12 && narrow.shown.endsWith('\u2026') && long.startsWith(`${narrow.shown.slice(0, -1)} `), JSON.stringify(narrow));
    ok('the whole name is the link\'s name and stands in the footer', narrow.label === long && narrow.footer === long, JSON.stringify(narrow));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(400);
    const wide = await read();
    ok('on a computer the name is whole again and no footer is added', wide.shown === long && !wide.label && wide.footer === '', JSON.stringify(wide));
    await page.close();
    await server.close();
  }

  // missing pages stay links in the hero, the menu, "More" and the footer; only links that go nowhere become text
  const filler = Array.from({ length: 8 }, (_, i) => `<li><a href="#a">Section number ${i + 1}</a></li>`).join('');
  const gone = extract('gone', '<title>G</title>', `<header><a class="logo" href="index.html">Shop</a><nav><ul><li><a href="menu/index.html">Menu</a></li><li><a href="#a">Here</a></li>${filler}<li><a href="#nowhere">Nowhere menu</a></li><li><a href="about/index.html">Our Story</a></li></ul></nav></header>
    <main><section><h1>Shop</h1><p>Words.</p><a href="menu/index.html">See the menu</a> <div><a href="#a">Find us</a></div> <div><a href="">Empty hero</a></div></section><section><h2 id="a">A</h2><p>Text.</p></section></main>
    <footer><div><a href="feed/index.html">RSS</a></div><div><a href="https://example.org/">Live</a></div><div><a href="#missing">Lost anchor</a></div><p><a href="brochure.pdf">Brochure</a></p></footer>`);
  const names = (list) => list.map((d) => d.label).sort().join();
  ok('missing pages and files are listed apart from links that go nowhere', names(gone.extraction.missingPages) === 'Brochure,Menu,Our Story,RSS,See the menu' && names(gone.extraction.deadLinks) === 'Empty hero,Lost anchor,Nowhere menu', `${names(gone.extraction.missingPages)} / ${names(gone.extraction.deadLinks)}`);
  const report = buildHtml({ id: 'test', meta: {}, status: {}, result: { react: { missingPages: gone.extraction.missingPages, deadLinks: gone.extraction.deadLinks, checks: {} } }, jobDir: tmp }).html;
  const part = (title) => report.slice(report.indexOf(title)).split('</ul>')[0];
  ok('the report lists "Links to pages not in this upload"', ['menu/index.html', 'about/index.html', 'feed/index.html', 'brochure.pdf'].every((s) => part('Links to pages not in this upload').includes(s)));
  ok('the report lists the links shown as plain text', ['#nowhere', '#missing', 'Empty hero'].every((s) => part('Links shown as plain text').includes(s)));
  const goneSite = path.join(tmp, 'gone', 'site');
  prepareSite(goneSite, path.join(tmp, 'gone', 'out'), gone.content);
  let goneBuilt;
  try { goneBuilt = buildSite(goneSite); } finally { unlinkModules(goneSite); }
  ok('the page with missing links builds', goneBuilt.ok, goneBuilt.ok ? '' : goneBuilt.log);
  if (goneBuilt.ok) {
    const server = await serveDir(path.join(goneSite, 'dist'));
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${server.url}/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    // Sidebar has no "More" on a computer: its menu is read there, "More" on a phone
    let desktopMenu = null;
    if (TEMPLATE === 'sidebar') {
      desktopMenu = await page.evaluate(() => {
        const look = (t) => { const c = getComputedStyle([...document.querySelectorAll('.sb nav > a.nl:not([aria-current])')].find((e) => e.textContent === t)); return [c.color, c.backgroundColor, c.opacity, c.fontWeight, c.textDecorationLine].join('|'); };
        return look('Menu') === look('Section number 1') && look('Our Story') === look('Section number 8');
      });
      await page.setViewportSize({ width: 360, height: 700 });
      await page.waitForTimeout(300);
    }
    await page.locator('[data-more]').click();
    const seen = await page.evaluate((P) => {
      const look = (e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.opacity, c.fontWeight, c.textDecorationLine].join('|'); };
      const find = (where, text) => [...document.querySelectorAll(where)].find((e) => e.textContent === text);
      const pair = (where, a, b) => { const x = find(where, a), y = find(where, b); return !!x && !!y && look(x) === look(y); };
      const links = [...document.querySelectorAll('#root a')].map((a) => `${a.textContent}=${a.getAttribute('href')}`);
      return {
        links,
        text: document.getElementById('root').textContent,
        hero: pair(`${P.hero} a.bt`, 'See the menu', 'Find us'),
        menu: P.bar === '.sb' ? null : pair(`${P.bar} nav > a.nl:not([aria-current])`, 'Menu', 'Section number 1'),
        more: [...document.querySelectorAll('#more-links a')].some((a) => a.textContent === 'Our Story') && pair('#more-links a:not([aria-current])', 'Our Story', 'Section number 8'),
        footer: pair('footer a', 'RSS', 'Live'),
      };
    }, P);
    if (TEMPLATE === 'sidebar') seen.menu = desktopMenu;
    const want = ['See the menu=menu/index.html', 'Menu=menu/index.html', 'Our Story=about/index.html', 'RSS=feed/index.html', 'Brochure=brochure.pdf'];
    ok('hero, menu, More and footer keep the original href', want.every((w) => seen.links.includes(w)), seen.links.join(' '));
    ok('a missing page looks like the other links in its place (hero, menu, More, footer)', seen.hero && seen.menu && seen.more && seen.footer, JSON.stringify({ hero: seen.hero, menu: seen.menu, more: seen.more, footer: seen.footer }));
    const dead = ['Nowhere menu', 'Empty hero', 'Lost anchor'];
    ok('a link that goes nowhere is plain text', dead.every((t) => seen.text.includes(t) && !seen.links.some((l) => l.startsWith(`${t}=`))), seen.links.join(' '));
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
