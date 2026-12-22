// Behaviour checks on the built site: text stays visible while scrolling, header links reach something,
// and the active nav link follows the section in view.
const squash = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[\s*]+/g, '');

// every piece of visible text content.json asks the page to show
function contentTexts(content, withHeader) {
  const out = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'anchors') continue; // ids, not text
      if (k === 'items' && v.every((x) => typeof x === 'string')) out.push(...v); // list items
      if (['html', 'title', 'caption', 'label', 'submit', 'text'].includes(k) && typeof v === 'string') out.push(v);
      else if (v && typeof v === 'object') walk(v);
    }
  };
  walk(content.sections);
  walk(content.footer);
  if (withHeader) { walk(content.header.nav); out.push(content.header.brand.text); }
  return out.map(squash).filter(Boolean);
}

const jump = (page, y) => page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);

// returns the hidden text nodes and all the text that is visible
const readText = (page) => page.evaluate(() => {
  const hidden = [];
  let visible = '';
  const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || el.closest('a[href="#main"]')) continue; // the skip link shows on focus only
    if (el.closest('option')) { visible += n.textContent; continue; } // drawn by the browser's own list
    // parts of the header that this screen width does not use are display:none on purpose
    if (el.closest('header') && !el.getClientRects().length) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    let why = !r.width || !r.height ? 'not drawn' : getComputedStyle(el).visibility !== 'visible' ? 'visibility hidden' : '';
    let opacity = 1;
    for (let p = el; p && !why; p = p.parentElement) {
      const cs = getComputedStyle(p);
      opacity *= Number(cs.opacity);
      if (p === document.body || p === document.documentElement) continue;
      const box = p.getBoundingClientRect();
      if (/hidden|clip/.test(cs.overflowX) && (r.left < box.left - 1 || r.right > box.right + 1)) why = 'clipped';
      if (/hidden|clip/.test(cs.overflowY) && (r.top < box.top - 1 || r.bottom > box.bottom + 1)) why = 'clipped';
    }
    if (!why && opacity <= 0.99) why = `opacity ${opacity.toFixed(2)}`;
    if (!why && (r.right > document.documentElement.scrollWidth + 1 || r.left < -1) && !el.closest('[role=region],pre')) why = 'off the page';
    if (why) hidden.push(`${why}: "${n.textContent.trim().slice(0, 40)}"`);
    else visible += n.textContent;
  }
  return { hidden, visible };
});

async function visibility(browser, url, content) {
  const problems = [];
  const runs = [
    { name: 'desktop', width: 1280, height: 900, scroll: true },
    { name: 'phone', width: 390, height: 700, scroll: true },
    { name: 'observer never fires', width: 1280, height: 600, scroll: false },
  ];
  for (const run of runs) {
    const page = await browser.newPage({ viewport: { width: run.width, height: run.height } });
    if (!run.scroll) await page.addInitScript(() => { window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }; });
    await page.goto(url, { waitUntil: 'load' });
    if (run.scroll) {
      for (const to of ['bottom', 'top', 'bottom']) {
        const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        for (let k = 1; k <= 12; k++) { await jump(page, (to === 'bottom' ? k : 12 - k) * max / 12); await page.waitForTimeout(40); }
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(800);
    } else await page.waitForTimeout(2500); // past the 1.5 s safety timeout and the fade
    const { hidden, visible } = await readText(page);
    const seen = squash(visible.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const missing = contentTexts(content, run.width >= 768).filter((t) => !seen.includes(t));
    problems.push(...hidden.slice(0, 5).map((h) => `${run.name}: ${h}`), ...missing.slice(0, 5).map((t) => `${run.name}: text not visible "${t.slice(0, 40)}"`));
    await page.close();
  }
  return { pass: problems.length === 0, problems };
}

async function links(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const open = () => page.goto(url, { waitUntil: 'load' });
  const problems = [];
  const clicks = [];
  await open();
  const all = await page.$$eval('#root a[href]', (as) => as.filter((a) => a.getAttribute('href') !== '#main').map((a) => ({
    href: a.getAttribute('href'), label: a.textContent.trim() || a.querySelector('img')?.alt || '',
    where: a.closest('nav') ? 'nav' : a.closest('header') ? 'brand' : a.closest('footer') ? 'footer' : 'page',
  })));
  for (const [i, l] of all.entries()) {
    let target, happened, ok = true;
    if (/^(mailto:|tel:|https?:|\/\/)/i.test(l.href)) { target = 'external'; happened = 'not opened (checks run offline)'; }
    else if (l.href.startsWith('#')) {
      const id = l.href.slice(1);
      ok = !id || id === 'top' || (await page.evaluate((x) => !!document.getElementById(x), id));
      target = ok ? (id && id !== 'top' ? `#${id} on this page` : 'top of this page') : 'missing';
    } else {
      const res = await page.request.get(new URL(l.href, page.url()).href);
      ok = res.ok();
      target = ok ? l.href.split('#')[0] : `missing (${res.status()})`;
    }
    // header links are really clicked; body and footer links are checked for their target only
    if (l.where === 'nav' || l.where === 'brand') {
      if (target !== 'external' && ok) {
        await open();
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        await page.locator('#root a[href]:not([href="#main"])').nth(i).click();
        await page.waitForTimeout(1200);
        happened = await page.evaluate((h) => {
          const el = h.startsWith('#') ? document.getElementById(h.slice(1)) : null;
          if (!el) return `${location.pathname.split('/').pop() || 'the page'} shown at scroll ${Math.round(scrollY)}`;
          const top = Math.round((el.closest('section') || el).getBoundingClientRect().top);
          return `scrolled to ${h}, its section is ${top}px from the top of the screen`;
        }, l.href);
      }
      clicks.push({ ...l, target, happened: happened || 'nothing to click' });
    }
    if (!ok) problems.push(`dead ${l.where} link "${l.label}" -> ${l.href}`);
  }
  await page.close();
  return { pass: problems.length === 0, problems, clicks };
}

async function activeNav(browser, url, content) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  await page.goto(url, { waitUntil: 'load' });
  const problems = [];
  const reads = [];
  const HOME = ['index.html', './', '#', '#top', content.header.brand.href];
  const nav = content.header.nav.filter((n) => n.href && (HOME.includes(n.href) || n.href.startsWith('#')));
  const info = await page.evaluate(({ hrefs, home }) => ({
    max: document.documentElement.scrollHeight - innerHeight,
    tops: hrefs.map((h) => {
      if (home.includes(h)) return 0;
      const el = document.getElementById(h.slice(1));
      return el ? Math.max(0, (el.closest('section') || el).getBoundingClientRect().top + scrollY - 80) : null;
    }),
  }), { hrefs: nav.map((n) => n.href), home: HOME });
  const targets = nav.map((n, i) => ({ ...n, top: info.tops[i] })).filter((t) => t.top !== null).sort((a, b) => a.top - b.top);
  const read = async (at, y, expected) => {
    await jump(page, y);
    await page.waitForTimeout(200);
    const got = await page.$$eval('header nav a[aria-current]', (as) => [...new Set(as.map((a) => a.textContent))].join(', '));
    reads.push({ at, expected: expected || '(none)', got: got || '(none)' });
    if (got !== (expected || '')) problems.push(`active link at ${at} is "${got || 'none'}", expected "${expected || 'none'}"`);
  };
  const home = targets.find((t) => HOME.includes(t.href));
  await read('top', 0, home?.label);
  for (const t of targets) {
    if (t === home) continue;
    // a section too near the end cannot be scrolled up to the header: then the page is at the bottom
    const atBottom = t.top >= info.max - 2;
    await read(t.href, Math.min(t.top, info.max), atBottom ? targets[targets.length - 1].label : t.label);
  }
  if (info.max > 8 && targets.length) await read('bottom', info.max, targets[targets.length - 1].label);
  await page.close();
  return { pass: problems.length === 0, problems, reads };
}

export async function checkBehaviour(browser, url, content) {
  return { visibility: await visibility(browser, url, content), links: await links(browser, url), nav: await activeNav(browser, url, content) };
}
