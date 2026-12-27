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
  if (withHeader) { walk(content.header.nav); walk(content.header.actions || []); out.push(content.header.brand.text); }
  return out.map(squash).filter(Boolean);
}

// New templates: links that do not fit are behind the "More" button. It is opened before they are looked at.
export const openMore = async (page) => {
  const more = page.locator('[data-more][aria-expanded="false"]');
  if (await more.count() && await more.isVisible()) { await more.click(); await page.waitForTimeout(250); } // the list fades in
};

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
    await openMore(page);
    const { hidden, visible } = await readText(page);
    const seen = squash(visible.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    const missing = contentTexts(content, run.width >= 768).filter((t) => !seen.includes(t));
    problems.push(...hidden.slice(0, 5).map((h) => `${run.name}: ${h}`), ...missing.slice(0, 5).map((t) => `${run.name}: text not visible "${t.slice(0, 40)}"`));
    await page.close();
  }
  return { pass: problems.length === 0, problems };
}

// What the source page asks of its form fields (run on the fixed site). Header forms are not carried over.
export const sourceFields = () => [...document.querySelectorAll('form input, form select, form textarea')]
  .filter((e) => !['hidden', 'submit', 'button', 'image', 'reset'].includes(e.type) && !e.closest('header, #masthead') && e.getClientRects().length)
  .map((e) => ({ key: e.name || e.id || e.placeholder || e.type, required: e.required, autocomplete: e.getAttribute('autocomplete'), value: e.tagName === 'INPUT' ? e.getAttribute('value') : null }));

// Every control must look like a control and have a visible label; required, autocomplete and value must survive.
async function forms(browser, url, source) {
  const problems = [];
  for (const [name, width] of [['desktop', 1280], ['phone', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'load' });
    const { broken, fields } = await page.evaluate(() => {
      const paint = (c) => c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c);
      const behind = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (paint(c)) return c; } return 'rgb(255, 255, 255)'; };
      const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0.99;
      const broken = [];
      const fields = [];
      for (const el of document.querySelectorAll('#root input, #root select, #root textarea, #root button')) {
        if (el.type === 'hidden' || (el.closest('header') && !el.getClientRects().length)) continue;
        const button = el.tagName === 'BUTTON' || ['submit', 'button', 'reset'].includes(el.type);
        const what = `${el.tagName.toLowerCase()}${button ? '' : `[${el.type}]`} "${(el.labels?.[0]?.textContent || el.textContent || el.name || el.placeholder || '').trim().slice(0, 30)}"`;
        const cs = getComputedStyle(el);
        const bg = behind(el);
        const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) >= 1 && cs[`border${s}Style`] !== 'none' && paint(cs[`border${s}Color`]) && cs[`border${s}Color`] !== bg);
        const filled = paint(cs.backgroundColor) && cs.backgroundColor !== bg;
        const native = ['checkbox', 'radio'].includes(el.type) && cs.appearance !== 'none'; // drawn by the browser
        if (!shown(el) || el.getBoundingClientRect().width < 8) { broken.push(`${what} is not visible`); continue; }
        if (!border && !filled && !native) broken.push(`${what} has no visible border or background`);
        const label = button ? el.textContent.trim() : [...(el.labels || [])].find((l) => shown(l) && l.textContent.trim());
        if (!label) broken.push(`${what} has no visible label`);
        if (!button) fields.push({
          key: el.name || el.placeholder || (el.labels?.[0]?.textContent || '').replace(/\*/g, '').trim() || el.type, id: el.id, type: el.type,
          required: el.required, marked: /\*/.test(el.labels?.[0]?.textContent || ''), autocomplete: el.getAttribute('autocomplete'), value: el.tagName === 'INPUT' ? el.getAttribute('value') : null,
        });
      }
      return { broken, fields };
    });
    const left = [...fields];
    for (const s of source) {
      const i = left.findIndex((f) => [f.key, f.id, f.type].includes(s.key));
      if (i < 0) { broken.push(`field "${s.key}" is missing`); continue; }
      const [f] = left.splice(i, 1);
      if (s.required && !(f.required && f.marked)) broken.push(`field "${s.key}" is required in the source but not marked required`);
      if (s.autocomplete && f.autocomplete !== s.autocomplete) broken.push(`field "${s.key}" lost autocomplete="${s.autocomplete}"`);
      if (s.value && f.value !== s.value) broken.push(`field "${s.key}" lost value="${s.value}"`);
    }
    problems.push(...broken.map((b) => `${name}: ${b}`));
    await page.close();
  }
  return { pass: problems.length === 0, problems };
}

// Pictures need width and height (matching the file). Tables need header cells, except the `headerless` ones whose
// source has none and no row that reads as headings (the extractor reports those as warnings).
async function markup(browser, url, headerless = 0) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url, { waitUntil: 'load' });
  const problems = await page.evaluate(async (allowed) => {
    const out = [];
    for (const img of document.querySelectorAll('#root img')) {
      img.loading = 'eager';
      await img.decode().catch(() => {});
      const name = img.getAttribute('src');
      if (!img.naturalWidth) continue; // the file is missing or external: its size is not knowable
      const w = Number(img.getAttribute('width')), h = Number(img.getAttribute('height'));
      if (!w || !h) out.push(`image ${name} has no width and height`);
      else if (Math.abs(w / h - img.naturalWidth / img.naturalHeight) > 0.02 * (w / h)) out.push(`image ${name}: width/height ${w}x${h} do not match the file ${img.naturalWidth}x${img.naturalHeight}`);
    }
    const bare = [...document.querySelectorAll('#root table')].map((t, i) => (t.querySelector('th') ? 0 : i + 1)).filter(Boolean);
    if (bare.length > allowed) bare.forEach((n) => out.push(`table ${n} has no header cells`));
    return out;
  }, headerless);
  // wide content (tables) scrolls in its own box, the page itself does not
  await page.setViewportSize({ width: 360, height: 700 });
  await page.waitForTimeout(200);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) problems.push(`the page scrolls sideways on a phone (${over}px too wide)`);
  await page.close();
  return { pass: problems.length === 0, problems };
}

// missing: the hrefs the extractor lists as not in the upload. They are kept on purpose; nothing else may be dead.
async function links(browser, url, missing = []) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const open = () => page.goto(url, { waitUntil: 'load' });
  const problems = [];
  const clicks = [];
  await open();
  const all = await page.$$eval('#root a[href]', (as) => as.filter((a) => a.getAttribute('href') !== '#main').map((a) => ({
    href: a.getAttribute('href'), label: a.textContent.trim() || a.getAttribute('aria-label') || a.querySelector('img')?.alt || '',
    where: a.hasAttribute('data-action') ? 'action' : a.closest('nav') ? 'nav' : a.closest('header') ? 'brand' : a.closest('footer') ? 'footer' : 'page',
  })));
  for (const [i, l] of all.entries()) {
    let target, happened, ok = true;
    if (/^(mailto:|tel:|https?:|\/\/)/i.test(l.href)) { target = 'external'; happened = 'not opened (checks run offline)'; }
    else if (missing.includes(l.href)) { target = 'not in this upload'; happened = 'kept as a link, listed in the report'; }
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
    if (['nav', 'brand', 'action'].includes(l.where)) {
      if (target !== 'external' && target !== 'not in this upload' && ok) {
        await open();
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        const link = page.locator('#root a[href]:not([href="#main"])').nth(i);
        if (!(await link.isVisible())) await openMore(page);
        await link.click();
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
  // on a phone: the menu opens with Enter and closes with Escape, every header link is in it, targets are 44px
  await page.setViewportSize({ width: 390, height: 700 });
  await open();
  const menu = page.locator('header nav button');
  const state = () => menu.evaluate((b) => ({ expanded: b.getAttribute('aria-expanded'), controls: !!document.getElementById(b.getAttribute('aria-controls')) }));
  if (await menu.isVisible()) {
    await menu.focus();
    await page.keyboard.press('Enter');
    const opened = await state();
    if (opened.expanded !== 'true' || !opened.controls) problems.push('phone: Enter does not open the menu (aria-expanded / aria-controls)');
    await page.keyboard.press('Escape');
    if ((await state()).expanded !== 'false') problems.push('phone: Escape does not close the menu');
    await menu.click();
  }
  const onPhone = await page.$$eval('header a[href]', (as) => as.filter((a) => a.getClientRects().length).map((a) => a.getAttribute('href')));
  for (const l of all.filter((x) => ['nav', 'action'].includes(x.where))) if (!onPhone.includes(l.href)) problems.push(`phone: header link "${l.label}" is not in the menu`);
  const small = await page.$$eval('header a[href], header button, [data-chip], form input:not([type=checkbox]):not([type=radio]), form select, form textarea, form button',
    (els) => els.filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => `"${(e.textContent || e.name || e.type).trim().slice(0, 30)}" ${Math.round(e.getBoundingClientRect().height)}px`));
  for (const t of small) problems.push(`phone: touch target under 44px: ${t}`);
  await page.close();
  return { pass: problems.length === 0, problems, clicks };
}

async function activeNav(browser, url, content) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  await page.goto(url, { waitUntil: 'load' });
  // measure a settled page: the height still changes until fonts are in and the reveal timeout has passed
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2200);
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
  // a link to the first section counts as Home: at the top of the page it is the one in view
  const home = targets.find((t) => HOME.includes(t.href)) || targets.find((t) => t.top === 0);
  await read('top', 0, home?.label);
  for (const t of targets) {
    if (t === home) continue;
    // a section too near the end cannot be scrolled up to the header: then the page is at the bottom
    if (info.max < 8) break; // the whole page is on screen: there is nowhere to scroll to
    const atBottom = t.top >= info.max - 2;
    await read(t.href, Math.min(t.top, info.max), atBottom ? targets[targets.length - 1].label : t.label);
  }
  if (info.max > 8 && targets.length) await read('bottom', info.max, targets[targets.length - 1].label);
  await page.close();
  return { pass: problems.length === 0, problems, reads };
}

export async function checkBehaviour(browser, url, content, fields = [], headerless = 0, missing = []) {
  return { markup: await markup(browser, url, headerless), forms: await forms(browser, url, fields), visibility: await visibility(browser, url, content), links: await links(browser, url, missing), nav: await activeNav(browser, url, content) };
}
