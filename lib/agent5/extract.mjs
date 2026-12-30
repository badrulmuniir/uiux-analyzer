// Agent 5 extractor: fixed site (index.html) -> content.json + extraction.json + public/
// Layers: 1 landmarks, 2 code patterns, 3 optional AI labels (see label.mjs), 4 raw fallback, coverage rule.
// Rule: code copies all text from the DOM. Nothing is written by an AI.
import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { imageSize } from './imagesize.mjs';
import { savedChoice } from '../../shared/design.mjs';

// opts: { entry = 'index.html', template = 'floatbar' } (an old template name is mapped to its new one). inDir is the folder that holds the entry page (images and CSS resolve from it).
export function extractSite(inDir, outDir, opts = {}) {
const { entry = 'index.html' } = opts;
const templateName = savedChoice({ template: opts.template }).template;
fs.mkdirSync(outDir, { recursive: true });

const html = fs.readFileSync(path.join(inDir, entry), 'utf8');
const $ = cheerio.load(html);
const $doc = cheerio.load(html); // untouched copy: header and footer are cut out of $

let tables = 0, inGroup = 0;
const loneCards = new WeakSet();
const improvements = [], tableWarnings = [];
const dropped = [];
const pagesSkipped = new Set();
const formsNeedServer = [];
const imageFiles = new Set();
const textUnits = []; // plain text of every output unit, for the coverage rule
const attrSizes = new Map();
$('img[src][width][height]').each((_, e) => { const w = Number($(e).attr('width')), hh = Number($(e).attr('height')); if (w > 0 && hh > 0) attrSizes.set($(e).attr('src'), { width: w, height: hh }); });

const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const INLINE_KEEP = new Set(['cite', 'strong', 'b', 'em', 'i', 'br', 'small', 'sup', 'sub', 'code', 'mark', 'abbr', 'time', 'u']);
const INLINE_ALL = new Set([...INLINE_KEEP, 'span', 'a', 'label', 'cite', 'q', 'bdi', 'wbr', 'font', 'big', 'kbd', 'samp', 'var', 's', 'del', 'ins']);
const SKIP = new Set(['script', 'style', 'noscript', 'link', 'meta', 'template', 'title', 'head']);
const MEDIA_DROP = new Set(['iframe', 'video', 'audio', 'embed', 'object', 'canvas', 'svg', 'map']);
const BLOCKISH = 'p,h1,h2,h3,h4,h5,h6,ul,ol,table,form,figure,img,blockquote,pre,dl,div,section,article,aside,header,footer,nav,main,iframe,video,svg,hr';

function isHidden(el) {
  if (el.attr('hidden') !== undefined) return true;
  const st = (el.attr('style') || '').replace(/\s+/g, '').toLowerCase();
  return st.includes('display:none') || st.includes('visibility:hidden');
}

function href(h) {
  if (!h) return h;
  const t = h.trim();
  if (/^(#|mailto:|tel:|https?:|\/\/)/i.test(t)) return t;
  if (/\.(html?|php)(#.*)?$/i.test(t) || !/\./.test(t.split('#')[0].split('/').pop() || '')) {
    if (t.split('#')[0] !== '' && t.split('#')[0] !== 'index.html') pagesSkipped.add(t);
  }
  return t;
}

// sanitized inline html: only a few safe tags, links keep href
function inline(el) {
  let out = '';
  const walk = (nodes) => {
    nodes.each((_, n) => {
      if (n.type === 'text') { out += esc(n.data.replace(/\s+/g, ' ')); return; }
      if (n.type !== 'tag') return;
      const e = $(n), name = n.name;
      if (SKIP.has(name)) return;
      if (isHidden(e)) return;
      if (name === 'a') {
        const h = e.attr('href');
        if (h) { out += `<a href="${esc(href(h))}">`; walk(e.contents()); out += '</a>'; }
        else walk(e.contents());
        return;
      }
      // a list nested in a list item or a table cell stays a list (only here: a list is never "inline text")
      if (name === 'ul' || name === 'ol' || name === 'li') { out += `<${name}>`; walk(e.contents()); out += `</${name}>`; return; }
      if (INLINE_KEEP.has(name)) {
        if (name === 'br') { out += '<br>'; return; }
        out += `<${name}>`; walk(e.contents()); out += `</${name}>`; return;
      }
      if (name === 'img') { dropped.push({ what: 'inline image', alt: e.attr('alt') || '' }); if (e.attr('alt')) out += esc(e.attr('alt')); return; }
      if (MEDIA_DROP.has(name)) { dropped.push({ what: name }); return; }
      if (BLOCKISH.split(',').includes(name)) out += ' ';
      walk(e.contents());
      if (BLOCKISH.split(',').includes(name)) out += ' ';
    });
  };
  walk(el.contents());
  return out.replace(/\s+/g, ' ').replace(/ ?<br> ?/g, '<br>').trim();
}
const plain = (htmlStr) => norm(cheerio.load(`<x>${htmlStr}</x>`)('x').text());

function hasBlock(el) { return el.find(BLOCKISH).length > 0; }

function sigOf(el) {
  const kids = el.children().toArray().filter((c) => !SKIP.has(c.name));
  return el.get(0).name + ':' + kids.map((c) => c.name).join(',');
}

// One card by itself is still a card (decision 30), judged by structure only: a box holding one picture, one heading
// from h3 to h6 and its text. It is the innermost such box: no single child of it holds both picture and heading.
function isCard(el) {
  if (!el.is('div, article, section, aside, li') || el.is('[role=main], #main, #content')) return false;
  if (el.find('img').length !== 1 || el.find('h3,h4,h5,h6').length !== 1) return false;
  if (el.find('h1,h2,table,form,input,select,textarea,nav,header,footer,section,article,blockquote,pre,dl').length) return false;
  if (el.find('img, h3, h4, h5, h6').toArray().some((x) => isHidden($(x)))) return false;
  const holds = (c, what) => $(c).is(what) || $(c).find(what).length > 0;
  if (el.children().toArray().some((c) => holds(c, 'img') && holds(c, 'h3,h4,h5,h6'))) return false;
  const heading = norm(el.find('h3,h4,h5,h6').text());
  return heading !== '' && norm(el.text()) !== heading;
}

function repeatGroup(el) {
  // the page's own top-level sections look alike too: they are sections, not cards
  if (el.is('main, body, [role=main], #main, #content') || el.children().toArray().some((c) => $(c).is('h1') || $(c).find('h1').length)) return false;
  const kids = el.children().toArray().filter((c) => !SKIP.has(c.name) && !isHidden($(c)));
  if (kids.length < 2) return false;
  const containerish = new Set(['div', 'section', 'article', 'li', 'figure', 'aside']);
  if (!kids.every((k) => containerish.has(k.name))) return false;
  const counts = {};
  kids.forEach((k) => { const s = sigOf($(k)); counts[s] = (counts[s] || 0) + 1; });
  const best = Math.max(...Object.values(counts));
  if (best < 2 || best / kids.length < 0.75) return false;
  return kids.every((k) => norm($(k).text()) !== '' || $(k).find('img').length > 0);
}

function formUnit(el) {
  const fields = [];
  el.find('input,textarea,select').each((_, f) => {
    const e = $(f), tag = f.name, type = (e.attr('type') || (tag === 'input' ? 'text' : tag)).toLowerCase();
    if (type === 'hidden') { dropped.push({ what: 'hidden field', name: e.attr('name') || '' }); return; }
    if (type === 'submit' || type === 'button' || type === 'image' || type === 'reset') return;
    const id = e.attr('id') || '';
    let label = '';
    if (id) label = norm(el.find(`label[for="${id}"]`).first().text());
    if (!label) label = norm(e.closest('label').text());
    if (!label) label = e.attr('aria-label') || '';
    if (!label && e.prev().is('label') && !e.prev().attr('for')) label = norm(e.prev().text()); // <label>Name</label><input>
    const required = e.attr('required') !== undefined;
    if (required) label = label.replace(/\s*\*+\s*$/, ''); // the template adds its own required marker
    const fld = { tag, type, name: e.attr('name') || id, id: id || undefined, label, placeholder: e.attr('placeholder') || '', required: e.attr('required') !== undefined,
      autocomplete: e.attr('autocomplete'), value: tag === 'input' ? e.attr('value') : undefined, checked: e.attr('checked') !== undefined || undefined };
    if (tag === 'select') fld.options = e.find('option').toArray().map((o) => ({ value: $(o).attr('value') ?? norm($(o).text()), label: norm($(o).text()) }));
    if (tag === 'textarea') fld.rows = Number(e.attr('rows')) || 5;
    fields.push(fld);
  });
  // The first button that sends the form is its submit button; every other one with a name is kept as a button.
  // A button that stood outside any <form> sends nothing unless it says type=submit.
  const loose = el.attr('data-arc-loose') !== undefined;
  let submit = '';
  const buttons = [];
  el.find('button, input[type=submit], input[type=image], input[type=button], input[type=reset]').each((_, b) => {
    const e = $(b);
    const stated = (e.attr('type') || '').toLowerCase();
    const type = stated === 'image' ? 'submit' : stated || (loose ? 'button' : 'submit');
    // the text it shows, else what the source calls it. Nothing is made up.
    const label = norm(b.name === 'input' ? e.attr('value') : e.text()) || norm(e.attr('aria-label')) || norm(e.attr('title'))
      || norm(e.attr('value')) || norm(e.attr('alt')) || norm(e.find('img[alt]').map((_, i) => $(i).attr('alt')).get().join(' '));
    // a button with no stated type sends its form, also among fields that had no <form> around them
    const sends = type === 'submit' || (!stated && !submit);
    if (!label) dropped.push({ what: sends ? 'Submit button has no name' : 'button without text', name: e.attr('name') || '' });
    else if (type === 'submit' && !submit) submit = label;
    else buttons.push({ label });
  });
  const action = el.attr('action') || '';
  formsNeedServer.push({ action, method: (el.attr('method') || 'get').toLowerCase() });
  return { k: 'form', fields, submit, buttons: buttons.length ? buttons : undefined };
}

// unit stream from a container
function units(parent, out) {
  let buf = '';
  const flush = () => { const t = buf.replace(/\s+/g, ' ').trim(); if (t && plain(t)) out.push({ k: 'p', html: t }); buf = ''; };
  const sig = (n) => {
    // is the sibling in this direction meaningful inline content?
    return n && ((n.type === 'text' && norm(n.data) !== '') || (n.type === 'tag' && INLINE_ALL.has(n.name)));
  };
  parent.contents().each((_, n) => {
    if (n.type === 'text') { buf += esc(n.data.replace(/\s+/g, ' ')); return; }
    if (n.type !== 'tag') return;
    const el = $(n), name = n.name;
    const start = out.length, id = el.attr('id');
    visit(n, el, name);
    // remember the id on the first unit this element produced, so #links to it still work
    if (id && !/^h[1-6]$/.test(name) && !buf && out.length > start) (out[start].anchors ||= []).unshift(id);
  });
  function visit(n, el, name) {
    if (SKIP.has(name)) { if (name === 'script' || name === 'style') dropped.push({ what: name, src: el.attr('src') || undefined }); return; }
    if (isHidden(el)) { dropped.push({ what: 'hidden element', tag: name }); return; }
    if (INLINE_ALL.has(name) && name !== 'a') { buf += inline($('<x/>').append(el.clone())).replace(/^$/, ''); return; }
    if (name === 'a') {
      const prevN = n.prev, nextN = n.next;
      const inlineCtx = buf.trim() !== '' || sig(nextN && nextN.type === 'text' ? nextN : null) || (nextN && nextN.type === 'tag' && INLINE_ALL.has(nextN.name) && norm($(nextN).text()) !== '') || (prevN && prevN.type === 'text' && norm(prevN.data) !== '');
      if (inlineCtx) { buf += inline($('<x/>').append(el.clone())); return; }
      flush();
      const imgOnly = el.find('img').length > 0 && norm(el.text()) === '';
      if (imgOnly) { const im = el.find('img').first(); imageFiles.add(im.attr('src')); out.push({ k: 'img', src: im.attr('src'), alt: im.attr('alt') ?? '', href: href(el.attr('href')) }); return; }
      if (el.attr('href')) out.push({ k: 'a', html: inline(el), href: href(el.attr('href')) });
      else buf += inline(el);
      return;
    }
    flush();
    if (name === 'address') { const h = inline(el); if (plain(h)) out.push({ k: 'p', html: h, address: true }); return; }
    if (/^h[1-6]$/.test(name)) { const h = inline(el); if (plain(h)) out.push({ k: 'h', level: Number(name[1]), html: h, id: el.attr('id') || '' }); return; }
    if (name === 'p') { const h = inline(el); if (plain(h)) out.push({ k: 'p', html: h }); return; }
    if (name === 'ul' || name === 'ol') {
      const lis = el.children('li').toArray();
      if (lis.length && lis.every((li) => $(li).find('img').length && norm($(li).clone().find('figcaption').remove().end().text()) === '')) { lis.forEach((li) => units($(li), out)); return; }
      // a list whose items hold headings is not a list of text lines: reading it as one would turn each heading into
      // plain text. With a picture in every item it is a group of cards; otherwise it stays a list, block by block.
      if (lis.some(hasHeading)) {
        if (lis.every((li) => $(li).find('img').length)) out.push({ k: 'group', el });
        else out.push({ k: 'hlist', ordered: name === 'ol', items: lis.map(listItem).filter((i) => i.length) });
        return;
      }
      const items = el.children('li').toArray().map((li) => inline($(li))).filter((x) => plain(x));
      if (items.length) out.push({ k: 'list', ordered: name === 'ol', items });
      return;
    }
    if (name === 'img') { imageFiles.add(el.attr('src')); out.push({ k: 'img', src: el.attr('src'), alt: el.attr('alt') ?? '' }); return; }
    if (name === 'figure') {
      // a figure of figures (a gallery) keeps every picture, inside one figure as in the source
      if (el.find('figure').length) {
        const rest = el.clone();
        rest.children('figcaption').remove();
        const images = units(rest, []);
        if (images.length && images.every((x) => x.k === 'img')) { out.push({ k: 'gallery', images, caption: inline(el.children('figcaption').first()) }); return; }
        units(el, out);
        return;
      }
      const im = el.find('img').first();
      const link = im.closest('a').attr('href');
      if (im.length) { imageFiles.add(im.attr('src')); out.push({ k: 'img', src: im.attr('src'), alt: im.attr('alt') ?? '', caption: inline(el.find('figcaption').first()), href: link ? href(link) : undefined }); }
      else units(el, out);
      return;
    }
    if (name === 'table') {
      const trs = el.find('tr').toArray().filter((tr) => $(tr).closest('table').is(el));
      const part = (tr) => { const p = $(tr).parent().get(0).name; return p === 'thead' ? 0 : p === 'tfoot' ? 2 : 1; };
      trs.sort((a, b) => part(a) - part(b));
      const rows = trs.map((tr) => $(tr).children('th,td').toArray().map((c) => ({ th: c.name === 'th', html: inline($(c)), scope: $(c).attr('scope'), colSpan: Number($(c).attr('colspan')) || undefined, rowSpan: Number($(c).attr('rowspan')) || undefined })));
      let head = trs.filter((tr) => part(tr) === 0).length;
      // A table without any header cell: a first row of short plain text becomes the header row. Words are unchanged.
      const n = ++tables;
      if (rows.length && !rows.some((r) => r.some((c) => c.th))) {
        const first = $(trs[0]).children('td').toArray();
        const short = (c) => { const t = $(c).text().replace(/\s+/g, ' ').trim(); return t.length > 0 && t.length <= 30 && !$(c).find('a,img,svg,table,ul,ol,input,select,textarea,button').length; };
        if (rows.length >= 2 && first.length && first.every(short)) {
          rows[0] = rows[0].map((c) => ({ ...c, th: true, scope: 'col' }));
          head = Math.max(head, 1);
          improvements.push(`table ${n}: first row made the header row`);
        } else tableWarnings.push(`table ${n} has no header cells and its first row does not look like headings, so none were added`);
      }
      const foot = trs.filter((tr) => part(tr) === 2).length;
      out.push({ k: 'table', caption: inline(el.find('caption').first()), rows, head, foot });
      return;
    }
    if (name === 'form') { out.push(formUnit(el)); return; }
    if (name === 'blockquote') {
      const parts = el.contents().toArray().map((c) => {
        if (c.type === 'text') return norm(c.data) ? `<p>${esc(norm(c.data))}</p>` : '';
        if (c.type !== 'tag' || SKIP.has(c.name) || isHidden($(c))) return '';
        const tag = c.name === 'footer' ? 'footer' : c.name === 'cite' ? 'cite' : 'p';
        const h = inline($(c));
        return plain(h) ? `<${tag}>${h}</${tag}>` : '';
      });
      out.push({ k: 'quote', html: el.children('p,footer,div').length ? parts.join('') : inline(el) });
      return;
    }
    if (name === 'pre') { out.push({ k: 'pre', text: el.text() }); return; }
    if (name === 'hr') return;
    if (name === 'button') { dropped.push({ what: 'button without action', label: norm(el.text()) }); return; }
    if (MEDIA_DROP.has(name)) { dropped.push({ what: name, title: el.attr('title') || el.attr('src') || '' }); return; }
    if (name === 'dl') {
      const items = el.find('dt,dd').toArray().filter((x) => $(x).closest('dl').is(el)).map((x) => ({ tag: x.name, html: inline($(x)) })).filter((x) => plain(x.html));
      if (items.length) out.push({ k: 'dl', items });
      return;
    }
    if (name === 'input' || name === 'select' || name === 'textarea') { dropped.push({ what: 'field outside a form' }); return; }
    // containers
    if (!inGroup && isCard(el)) { out.push({ k: 'group', el, lone: true }); return; }
    if (repeatGroup(el)) { out.push({ k: 'group', el }); return; }
    const beside = mediaPair(el);
    if (beside) { out.push(beside); return; }
    if (!hasBlock(el)) { const h = inline(el); if (plain(h)) out.push({ k: 'p', html: h }); return; }
    units(el, out);
  }
  flush();
  return out;
}

const hasHeading = (li) => $(li).find('h1,h2,h3,h4,h5,h6').toArray().some((h) => !isHidden($(h)) && norm($(h).text()));
// the blocks of one list item, in their own order
function listItem(li) {
  if (isHidden($(li))) return [];
  inGroup++;
  const us = units($(li), []);
  inGroup--;
  return us;
}

// a container holding exactly one picture and one column of text stays side by side
function mediaPair(el) {
  const kids = el.children().toArray().filter((c) => !SKIP.has(c.name) && !isHidden($(c)));
  if (kids.length !== 2 || el.contents().toArray().some((n) => n.type === 'text' && norm(n.data))) return null;
  const pic = kids.findIndex((c) => c.name === 'img' || c.name === 'figure');
  const other = $(kids[1 - pic]);
  // a column with its own section heading, or a background picture behind a banner, is not "photo next to text"
  if (pic < 0 || !other.is('div,article') || other.find('img,h1,h2').length || !norm(other.text())) return null;
  if (/background|cover|hero|banner/i.test(`${el.attr('class') || ''} ${$(kids[pic]).attr('class') || ''}`)) return null;
  const image = units($('<x/>').append($(kids[pic]).clone()), [])[0];
  return image?.k === 'img' ? { k: 'media', image, text: units(other, []), imageFirst: pic === 0 } : null;
}

// three or more pictures in a row are a gallery
function groupImages(blocks) {
  const out = [];
  let run = [];
  const flush = () => { if (run.length >= 3) out.push({ t: 'gallery', images: run }); else out.push(...run); run = []; };
  for (const b of blocks) { if (b.t === 'img') run.push(b); else { flush(); out.push(b); } }
  flush();
  return out;
}

function toBlock(u) {
  switch (u.k) {
    case 'p': return { t: 'p', html: u.html, address: u.address };
    case 'list': return { t: 'list', ordered: u.ordered, items: u.items };
    case 'img': return { t: 'img', src: u.src, alt: u.alt, caption: u.caption || undefined, href: u.href || undefined };
    case 'table': return { t: 'table', caption: u.caption || undefined, rows: u.rows, head: u.head, foot: u.foot };
    case 'form': return { t: 'form', fields: u.fields, submit: u.submit, buttons: u.buttons };
    case 'quote': return { t: 'quote', html: u.html };
    case 'dl': return { t: 'dl', items: u.items };
    case 'pre': return { t: 'pre', text: u.text };
    case 'raw': return { t: 'raw', html: u.html };
    case 'a': return { t: 'link', html: u.html, href: u.href };
    case 'h': return { t: 'h', level: u.level, html: u.html, id: u.id || undefined };
    case 'gallery': return { t: 'gallery', figure: true, images: u.images.map(toBlock), caption: u.caption || undefined };
    case 'hlist': return { t: 'items', list: true, ordered: u.ordered, items: u.items.map((us) => ({ blocks: us.map(toBlock) })) };
    case 'group': return u.lone ? loneBlock(u) : groupBlock(u.el);
    case 'media': return { t: 'media', image: toBlock(u.image), blocks: u.text.map(toBlock), imageFirst: u.imageFirst };
    default: return { t: 'raw', html: '' };
  }
}

// the heading and the rest of one item of a group. Inside an item, a card-like box is not made a card again.
function itemOf(c) {
  inGroup++;
  const us = c.name === 'figure' ? units($('<x/>').append($(c).clone()), []) : units($(c), []);
  const h = us.find((x) => x.k === 'h');
  const item = { h, rest: us.filter((x) => x !== h).map(toBlock) };
  inGroup--;
  return item;
}
const cardOf = (i) => ({ title: i.h ? i.h.html : null, level: i.h ? i.h.level : 3, blocks: i.rest });

function loneBlock(u) {
  const item = itemOf(u.el.get(0));
  if (item.h?.id) (u.anchors ||= []).push(item.h.id); // a link to the card's heading still lands here
  const block = { t: 'cards', items: [cardOf(item)] };
  loneCards.add(block);
  return block;
}

function groupBlock(g) {
  const items = g.children().toArray().filter((c) => !SKIP.has(c.name) && !isHidden($(c))).map(itemOf);
  const withHead = items.filter((i) => i.h).length;
  const allImg = items.every((i) => !i.h && i.rest.length && i.rest.every((b) => b.t === 'img'));
  if (allImg) return { t: 'gallery', images: items.flatMap((i) => i.rest) };
  if (withHead / items.length >= 0.6) return { t: 'cards', items: items.map(cardOf) };
  return { t: 'items', items: items.map((i) => ({ blocks: [...(i.h ? [toBlock(i.h)] : []), ...i.rest] })) };
}

// ---------- landmarks ----------
function findLandmark(sels, root) {
  for (const s of sels) { const e = root.find(s).first(); if (e.length) return e; }
  return null;
}
const body = $('body');
let headerEl = findLandmark(['header[role=banner]', 'header', '[role=banner]', '#masthead', '.site-header', '.header', '#header'], body);
if (!headerEl) {
  // layer-1 fallback: first block with a list of 3+ links and no heading
  body.find('div,section,nav').each((_, d) => {
    const e = $(d);
    if (!headerEl && e.find('h1,h2,h3').length === 0 && e.find('ul a').length >= 3 && e.text().length < 400) headerEl = e;
  });
}
let footerEl = findLandmark(['footer[role=contentinfo]', 'footer', '[role=contentinfo]', '#colophon', '.site-footer', '#footer'], body);

function headerData(h) {
  if (!h) return { brand: { text: '', href: 'index.html' }, nav: [], actions: [] };
  let brandEl = h.find('.logo, .site-title, .site-branding a, a[rel=home], [class*=logo] a, [class*=brand]').first();
  if (!brandEl.length) brandEl = h.find('a').first();
  const img = brandEl.is('img') ? brandEl : brandEl.find('img').first();
  const brand = { text: norm(brandEl.text()) || (img.length ? img.attr('alt') || '' : ''), href: href(brandEl.attr('href') || brandEl.find('a').attr('href') || 'index.html') };
  if (img.length) { brand.img = { src: img.attr('src'), alt: img.attr('alt') ?? '' }; imageFiles.add(img.attr('src')); }
  // menu = the list inside <nav> (or the first list of links); every other header link is an "action"
  const shown = (a) => !isHidden($(a)) && !$(a).parents().toArray().some((p) => isHidden($(p)))
    && !(/skip|screen-reader/i.test($(a).attr('class') || '') && ($(a).attr('href') || '').startsWith('#')); // the template has its own skip link
  const isBrand = (a) => $(a).is(brandEl) || $(a).closest(brandEl).length > 0 || $(a).find(brandEl).length > 0;
  const all = h.find('a[href]').toArray().filter((a) => !isBrand(a) && shown(a));
  const linkData = (a) => {
    const e = $(a), text = norm(e.text()), aria = e.attr('aria-label') || undefined, im = e.find('img').first();
    const d = { label: text || (im.length ? '' : aria || e.attr('title') || ''), href: href(e.attr('href')), ariaLabel: aria };
    if (!text && im.length) { d.img = { src: im.attr('src'), alt: im.attr('alt') ?? '' }; imageFiles.add(d.img.src); }
    return d;
  };
  const name = (x) => x.label || x.ariaLabel || x.img?.alt || '';
  const buttonLike = (a) => /btn|button|cta/i.test(`${$(a).attr('class') || ''} ${$(a).parent().attr('class') || ''}`);
  let list = null;
  for (const sel of ['nav ul, [role=navigation] ul', 'ul']) h.find(sel).each((_, u) => { if (!list && $(u).find('a').length >= 2) list = $(u); });
  let menu;
  if (list) menu = list.find('a[href]').toArray();
  else if (h.find('nav a[href]').length) menu = h.find('nav a[href]').toArray();
  else menu = all.filter((a) => !/^(tel|mailto):/i.test($(a).attr('href')) && !buttonLike(a) && norm($(a).text()));
  menu = menu.filter((a) => all.includes(a) && !buttonLike(a));
  const nav = menu.map(linkData).filter((x) => name(x));
  // the same link again (a second logo link, a copy of the menu for phones) is not shown twice
  const seen = new Set([`${brand.text}\u0000${brand.href}`, ...nav.map((x) => `${name(x)}\u0000${x.href}`)]);
  const actions = [];
  for (const a of all.filter((x) => !menu.includes(x))) {
    const d = linkData(a), key = `${name(d)}\u0000${d.href}`;
    if (!name(d) || seen.has(key)) continue;
    seen.add(key);
    actions.push({ ...d, button: buttonLike(a) || undefined });
  }
  return { brand, nav, actions };
}
// Labels, fields and buttons that stand next to each other outside any <form> are wrapped in one, so they stay a
// form in the built site. A run without a visible field is left alone.
const FIELDS = 'select, textarea, input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image])';
const PART_BOXES = new Set(['div', 'p', 'span', 'fieldset', 'li', 'ul', 'ol']);
function part(n) {
  if (['input', 'select', 'textarea', 'label', 'button'].includes(n.name)) return true;
  if (!PART_BOXES.has(n.name) || n.children.some((c) => c.type === 'text' && norm(c.data))) return false;
  const kids = n.children.filter((c) => c.type === 'tag' && c.name !== 'br' && !isHidden($(c)));
  return kids.length > 0 && kids.every(part);
}
let looseForms = 0;
function groupLoose(parent) {
  let run = [];
  const flush = () => {
    if (run.some((n) => $(n).is(FIELDS) || $(n).find(FIELDS).length)) {
      const form = $('<form data-arc-loose="1"></form>');
      const id = run.map((n) => $(n).attr('id')).find(Boolean);
      if (id) form.attr('id', id);
      $(run[0]).before(form);
      run.forEach((n) => form.append(n));
      looseForms++;
    }
    run = [];
  };
  for (const n of [...parent.children]) {
    if (n.type === 'text') { if (norm(n.data)) flush(); continue; }
    if (n.type !== 'tag' || SKIP.has(n.name) || n.name === 'br') continue;
    if (['form', 'header', 'footer', 'nav'].includes(n.name) || n === headerEl?.get(0) || n === footerEl?.get(0) || isHidden($(n))) { flush(); continue; }
    if (part(n)) { run.push(n); continue; }
    flush();
    if (['div', 'section', 'article', 'main', 'aside', 'li', 'ul', 'ol', 'fieldset'].includes(n.name)) groupLoose(n);
  }
  flush();
}
// A button outside any <form> that says nothing (only a symbol such as "+"), has no label and stands with no field
// is left out and listed in the report.
function stripSymbolButtons(q, record) {
  q('button, input[type=button]').each((_, b) => {
    const e = q(b);
    if (e.closest('form, header, footer, nav').length || e.attr('aria-label') || e.attr('aria-labelledby') || e.attr('title')) return;
    const text = norm(b.name === 'input' ? e.attr('value') : e.text());
    if (!text || /[\p{L}\p{N}]/u.test(text) || e.parent().find(FIELDS).length) return;
    if (record) dropped.push({ what: 'button without a name', label: text });
    e.remove();
  });
}
// a picture written from the site's top ("/wp-content/…") is that file of the upload, when the upload has it
$('img[src^="/"]').each((_, i) => {
  const rel = $(i).attr('src').replace(/^\/+/, '');
  if ($(i).attr('src').startsWith('//') || rel.split(/[\\/]/).includes('..')) return;
  let file = rel.split(/[?#]/)[0];
  try { file = decodeURIComponent(file); } catch {}
  if (fs.existsSync(path.join(inDir, file))) $(i).attr('src', rel);
});
stripSymbolButtons($, true);
groupLoose(body.get(0));
if (looseForms) improvements.push(`fields outside a <form> grouped into ${looseForms} form${looseForms > 1 ? 's' : ''}`);

const head = headerData(headerEl);
const headerNodes = headerEl ? headerEl.get(0) : null;
const footerNodes = footerEl ? footerEl.get(0) : null;

// ---------- main sections ----------
// Site name: header brand text (the brand link's own text, or the name written next to the logo), else the logo's
// alt text, else og:site_name, else the page title.
const linkText = headerEl ? norm(headerEl.find('.logo, .site-title, .site-branding a, a[rel=home], [class*=logo] a, [class*=brand]').first().text() || '') : '';
const beside = headerEl ? norm(headerEl.find('.site-name, .site-title, .brand-name, .logo-text').filter((_, e) => !$(e).closest('nav').length && !isHidden($(e))).first().text()) : '';
const ownText = head.brand.img && head.brand.text === head.brand.img.alt ? linkText : head.brand.text;
const siteName = ownText || beside || head.brand.img?.alt || norm($('meta[property="og:site_name"]').attr('content')) || norm($('title').first().text());
// the name stands beside a logo link that says something else: the link keeps its own words only
if (beside && !ownText && head.brand.img?.alt && head.brand.img.alt !== beside) head.brand.text = '';
else if (beside && !ownText) head.brand.text = beside;

// Postal address: only from an <address> element. Never guessed.
const addressEl = $('address').filter((_, e) => !isHidden($(e))).first();
const address = addressEl.length ? inline(addressEl).split('<br>').map(plain).filter(Boolean) : [];

function removeNode(node) { if (node) $(node).replaceWith(''); }

let footerData = null;
if (footerEl) {
  const fu = units(footerEl, []);
  footerData = { blocks: fu.map(toBlock) };
}
removeNode(headerNodes);
removeNode(footerNodes);

const us = units($('body'), []);
const sections = [];
let cur = null, heroDone = false;
const madeIds = new Set();
for (const u of us) {
  const ids = u.anchors || [];
  if (u.k === 'h') {
    if (!heroDone && u.level === 1) { cur = { type: 'hero', title: u.html, level: 1, id: u.id || ids[0] || '', anchors: ids.slice(u.id ? 0 : 1), blocks: [] }; heroDone = true; sections.push(cur); continue; }
    cur = { type: 'section', title: u.html, level: u.level, id: u.id || ids[0] || slug(plain(u.html)), anchors: ids.slice(u.id ? 0 : 1), blocks: [] };
    if (!u.id && !ids[0]) madeIds.add(cur); // no id in the source: made from the title
    sections.push(cur); continue;
  }
  if (!cur) { cur = { type: 'section', title: null, level: 2, id: '', blocks: [] }; sections.push(cur); }
  if (cur.type === 'hero' && u.k === 'a' && !cur.cta) { if (ids.length) (cur.anchors ||= []).push(...ids); cur.cta = { html: u.html, href: u.href }; continue; }
  const block = toBlock(u); // may add the card heading's id to the unit's anchors
  if (u.anchors?.length) (cur.anchors ||= []).push(...u.anchors);
  // single cards that stand one after another are one group of cards
  const before = cur.blocks.at(-1);
  if (loneCards.has(block) && loneCards.has(before)) before.items.push(...block.items);
  else cur.blocks.push(block);
}

for (const s of sections) s.blocks = groupImages(s.blocks);
// pictures that stand right before the main heading belong to the hero, above its title
const h = sections.findIndex((s) => s.type === 'hero');
if (h > 0 && sections[h - 1].title === null && sections[h - 1].blocks.every((b) => b.t === 'img')) {
  sections[h].lead = sections[h - 1].blocks;
  sections[h].anchors.push(...(sections[h - 1].anchors || []));
  sections.splice(h - 1, 1);
}

// ---------- text units for coverage ----------
function collect(b) {
  if (!b) return;
  if (Array.isArray(b)) return b.forEach(collect);
  if (typeof b === 'object') {
    for (const [k, v] of Object.entries(b)) {
      if (['html'].includes(k) && typeof v === 'string') textUnits.push(plain(v));
      else if (['title'].includes(k) && typeof v === 'string') textUnits.push(plain(v));
      else if (k === 'items' && Array.isArray(v) && v.every((x) => typeof x === 'string')) v.forEach((x) => textUnits.push(plain(x)));
      else if (['alt', 'label', 'placeholder', 'submit', 'text', 'caption'].includes(k) && typeof v === 'string') textUnits.push(norm(v));
      else collect(v);
    }
  }
}
collect(sections); collect(footerData); collect(head);
head.nav.forEach((n) => textUnits.push(n.label));
if (head.brand.text) textUnits.push(head.brand.text);
textUnits.push(siteName, ...address);

// ---------- coverage rule ----------
const origTexts = [];
const origRoot = cheerio.load(html);
stripSymbolButtons(origRoot, false); // left out on purpose: not "missing text"
// walk the ORIGINAL document so header/footer text counts too
{
  const $o = origRoot;
  const walk = (node, anc) => {
    if (node.type === 'text') { const t = norm(node.data); if (t) origTexts.push({ t, parent: anc }); return; }
    if (node.type !== 'tag' && node.type !== 'root') return;
    if (node.type === 'tag') {
      if (SKIP.has(node.name) || MEDIA_DROP.has(node.name)) return;
      if (isHiddenOrig($o(node))) return;
    }
    const isBlock = node.type === 'tag' && (BLOCKISH.split(',').includes(node.name) || ['li', 'td', 'th', 'dt', 'dd', 'button'].includes(node.name));
    (node.children || []).forEach((c) => walk(c, isBlock ? node : anc));
  };
  function isHiddenOrig(e) { if (e.attr('hidden') !== undefined) return true; const st = (e.attr('style') || '').replace(/\s+/g, '').toLowerCase(); return st.includes('display:none') || st.includes('visibility:hidden'); }
  walk($o('body').get(0), $o('body').get(0));
  var parentText = (n) => norm($o(n).text());
}
const noStar = (t) => t.replace(/\s*\*+\s*$/, '');
const missing = [];
const seen = new Set();
for (const o of origTexts) {
  if (textUnits.some((u) => u.includes(noStar(o.t)))) continue;
  if (o.parent && !seen.has(o.parent)) { seen.add(o.parent); missing.push({ t: o.t, parentText: parentText(o.parent) }); }
}
let otherContentCount = 0;
if (missing.length) {
  const blocks = [];
  for (const m of missing) {
    if (textUnits.some((u) => u.includes(m.parentText))) continue;
    blocks.push({ t: 'p', html: esc(m.parentText) });
    textUnits.push(m.parentText); otherContentCount++;
  }
  if (blocks.length) {
    sections.push({ type: 'section', title: 'Other content', level: 2, id: 'other-content', other: true, blocks });
    madeIds.add(sections.at(-1));
  }
}

// ---------- ids ----------
// Every id on the built page is used once. The templates have ids of their own (RESERVED): a source element with one
// of those gets a new id, and links to it are pointed there. Of a source id used twice, the first keeps it, which is
// where a browser takes a link to it. Ids made from titles give way to the source's own.
function uniqueIds(list, footer) {
  const RESERVED = ['root', 'main', 'more-links'];
  const taken = new Set(RESERVED);
  const moved = new Map();
  const free = (id) => { let n = 2; while (taken.has(`${id}-${n}`)) n++; return `${id}-${n}`; };
  // the id to use, or '' when another element already has it
  const claim = (id) => {
    if (!id) return id;
    if (RESERVED.includes(id) && !moved.has(id)) { const to = free(id); moved.set(id, to); taken.add(to); return to; }
    if (taken.has(id)) return '';
    taken.add(id);
    return id;
  };
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.t === 'h' && node.id) node.id = claim(node.id) || undefined;
    if (node.t === 'form') for (const f of node.fields) if (f.id) f.id = claim(f.id) || undefined; // without one, the template gives it its own
    Object.values(node).forEach(walk);
  };
  for (const s of list) {
    if (!madeIds.has(s)) s.id = claim(s.id);
    if (s.anchors) s.anchors = s.anchors.map(claim).filter(Boolean);
    walk(s.lead);
    walk(s.blocks);
  }
  walk(footer);
  for (const s of list) if (madeIds.has(s) && s.id) { if (taken.has(s.id)) s.id = free(s.id); taken.add(s.id); }
  return moved;
}

// ---------- links ----------
// A link to a page or file that is not in the upload stays a real link with its own href, and is listed for the owner.
// Only a link that goes nowhere at all (no href, no section with that id) becomes plain text.
const deadLinks = [];
const missingPages = [];
const linkChanges = []; // [link text, original href, new href or null], for the content check
const movedIds = uniqueIds(sections, footerData);
const anchorIds = new Set(['top', 'main', ...sections.flatMap((s) => [s.id, ...(s.anchors || [])]).filter(Boolean)]);
const headingIds = (n) => { if (!n || typeof n !== 'object') return; if (n.t === 'h' && n.id) anchorIds.add(n.id); Object.values(n).forEach(headingIds); };
headingIds(sections); headingIds(footerData);
const linkedFiles = new Set();
const inUpload = (rel) => {
  const f = path.resolve(inDir, rel);
  return f.startsWith(path.resolve(inDir) + path.sep) && fs.existsSync(f) ? f : null;
};
function target(h, label) {
  if (/^(mailto:|tel:|https?:|\/\/)/i.test(h)) return { to: h };
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return { reason: 'not a web address' }; // javascript:, data: and the like
  if (h === '' || h === '#') return /^home$/i.test(label) ? { to: '#' } : { reason: 'placeholder link with no target' };
  if (h.startsWith('#')) {
    const id = movedIds.get(h.slice(1)) || h.slice(1);
    return anchorIds.has(id) ? { to: `#${id}` } : { reason: 'nothing on the page has this id' };
  }
  const [file, frag] = h.split('#');
  let rel = file.split('?')[0].replace(/^(\.?\/)+/, '');
  try { rel = decodeURIComponent(rel); } catch {}
  if (rel === '' || rel === entry) return frag ? target('#' + frag, label) : { to: 'index.html' };
  const found = inUpload(rel);
  const isPage = /\.(html?|php)$/i.test(rel) || !path.extname(rel);
  if (isPage) return { missing: found ? 'the page is in the upload but only the entry page is converted' : 'the page is not in the upload' };
  if (!found || !fs.statSync(found).isFile()) return { missing: 'the file is not in the upload' };
  linkedFiles.add(rel);
  return { to: rel + (frag ? '#' + frag : '') };
}
// returns the href to use, or null when the link has to become plain text
function resolve(h, label, where) {
  const t = target(String(h).trim(), norm(label));
  if (t.missing) { missingPages.push({ label: norm(label), href: h, where, reason: t.missing }); return h; }
  const to = t.to ?? null;
  if (to !== h) linkChanges.push([norm(label), h, to]);
  if (to === null) deadLinks.push({ label: norm(label), href: h, where, reason: t.reason });
  return to;
}
function fixHtml(str, where) {
  if (!str || !str.includes('<a ')) return str;
  const q = cheerio.load(str, null, false);
  q('a[href]').each((_, a) => {
    const e = q(a), to = resolve(e.attr('href'), e.text(), where);
    if (to === null) e.replaceWith(e.contents()); else e.attr('href', to);
  });
  return q.html();
}
function fixNode(node, where) {
  if (Array.isArray(node)) { node.forEach((v, i) => { if (typeof v === 'string') node[i] = fixHtml(v, where); else fixNode(v, where); }); return; }
  if (!node || typeof node !== 'object') return;
  if (node.t === 'link') {
    node.html = fixHtml(node.html, where);
    const to = resolve(node.href, plain(node.html), where);
    if (to === null) { node.t = 'p'; delete node.href; } else node.href = to;
    return;
  }
  if (node.t === 'img' && node.href) { const to = resolve(node.href, node.alt || '', where); if (to === null) delete node.href; else node.href = to; }
  for (const [k, v] of Object.entries(node)) {
    if (['html', 'title', 'caption'].includes(k) && typeof v === 'string') node[k] = fixHtml(v, where);
    else if (v && typeof v === 'object') fixNode(v, where);
  }
}
for (const s of sections) {
  if (s.cta) {
    const to = resolve(s.cta.href, plain(s.cta.html), 'page');
    if (to === null) { s.blocks.push({ t: 'p', html: s.cta.html }); delete s.cta; } else s.cta.href = to;
  }
  fixNode(s, 'page');
}
fixNode(footerData, 'footer');
head.nav.forEach((n) => { n.href = resolve(n.href, n.label || n.ariaLabel || n.img?.alt, 'nav'); });
head.actions.forEach((n) => { n.href = resolve(n.href, n.label || n.ariaLabel || n.img?.alt, 'header'); });
head.brand.href = resolve(head.brand.href, head.brand.text, 'brand');

// an empty href in the page or footer became text while the blocks were read: list it too
origRoot('a[href]').each((_, a) => {
  const e = origRoot(a);
  if (e.attr('href').trim() !== '' || e.closest('header, nav').length || [a, ...e.parents().toArray()].some((p) => isHidden(origRoot(p)))) return;
  const label = norm(e.text()) || e.attr('aria-label') || e.find('img').first().attr('alt') || '';
  if (!deadLinks.some((d) => d.label === label && !d.href.trim())) deadLinks.push({ label, href: '', where: e.closest('footer').length ? 'footer' : 'page', reason: 'placeholder link with no target' });
});

const EMBEDS = 'iframe,video,audio,embed,object,map';
const embeds = $doc(EMBEDS).toArray().map((e) => {
  const el = $doc(e);
  const src = el.attr('src') || el.attr('data') || el.find('source[src]').first().attr('src') || '';
  const what = e.name === 'iframe' && /(google\.[a-z.]+\/maps|maps\.google\.|openstreetmap\.org|waze\.com)/i.test(src) ? 'map' : e.name;
  return { what, src: src || undefined, title: el.attr('title') || el.attr('name') || undefined };
});
const embedNames = new Set([...EMBEDS.split(','), 'map']);
for (let i = dropped.length - 1; i >= 0; i--) if (embedNames.has(dropped[i].what)) dropped.splice(i, 1);
dropped.push(...embeds);
$('script').each((_, sc) => { const e = $(sc); dropped.push({ what: 'script', src: e.attr('src') || 'inline' }); });
// CSS background images are not carried over
for (const l of $('link[rel=stylesheet]').toArray()) {
  const h = $(l).attr('href');
  if (h && !/^https?:/.test(h) && fs.existsSync(path.join(inDir, h))) {
    const c = fs.readFileSync(path.join(inDir, h), 'utf8');
    for (const m of c.matchAll(/background[^;{}]*url\(([^)]+)\)/gi)) dropped.push({ what: 'CSS background image', src: m[1].replace(/['"]/g, '') });
  }
}

// ---------- write ----------
const content = {
  site: {
    lang: $('html').attr('lang') || 'en',
    title: norm($('title').first().text()),
    description: $('meta[name=description]').attr('content') || '',
    name: siteName,
    address,
    template: templateName,
  },
  header: head,
  sections,
  footer: footerData || { blocks: [] },
};
// images
const pub = path.join(outDir, 'public');
fs.mkdirSync(pub, { recursive: true });
for (const rel of linkedFiles) { const to = path.join(pub, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.resolve(inDir, rel), to); }
const copied = [], missingImgs = [];
for (const src of imageFiles) {
  if (!src || /^(https?:)?\/\//.test(src) || src.startsWith('data:')) continue;
  if (path.isAbsolute(src) || src.split(/[\\/]/).includes('..')) { missingImgs.push(src); continue; }
  const from = path.join(inDir, src);
  if (fs.existsSync(from)) { const to = path.join(pub, src); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); copied.push(src); }
  else missingImgs.push(src);
}

// width/height reserve the space before a picture loads; the first picture on the page is not lazy
let pictures = 0;
const sizeImages = (node) => {
  if (!node || typeof node !== 'object') return;
  if (node.src !== undefined && node.alt !== undefined) {
    const local = node.src && !/^([a-z]+:|\/\/)/i.test(node.src) && !node.src.split(/[\\/]/).includes('..');
    const real = local ? imageSize(path.join(inDir, decodeURI(node.src.split(/[?#]/)[0]))) : null;
    const given = attrSizes.get(node.src);
    Object.assign(node, real || given || {});
    if (local && !fs.existsSync(path.join(inDir, decodeURI(node.src.split(/[?#]/)[0])))) node.missing = true;
    if (!node.src) node.missing = true;
    node.lazy = pictures++ > 0 || undefined;
    return;
  }
  for (const k of ['img', 'lead', 'blocks', 'items', 'images', 'image']) if (node[k]) sizeImages(node[k]);
  if (Array.isArray(node)) node.forEach(sizeImages);
};
sizeImages(head.brand); if (head.brand.img) delete head.brand.img.lazy;
for (const x of head.actions) if (x.img) sizeImages(x.img);
sections.forEach(sizeImages);
sizeImages(footerData);
fs.writeFileSync(path.join(outDir, 'content.json'), JSON.stringify(content, null, 2));

const count = {};
const sectionCount = { hero: 0, section: 0, other: 0 };
sections.forEach((s) => { sectionCount[s.other ? 'other' : s.type] += 1; });
const bump = (b) => { count[b.t] = (count[b.t] || 0) + 1; };
sections.forEach((s) => s.blocks.forEach(bump));
const extraction = {
  aiUsed: false,
  sections: sectionCount,
  sectionTotal: sections.length,
  hero: sections.some((s) => s.type === 'hero'),
  blocks: count,
  rawCount: count.raw || 0,
  otherContentCount,
  dropped,
  pagesSkipped: [...pagesSkipped],
  formsNeedServer,
  deadLinks,
  missingPages,
  linkChanges,
  improvements,
  tableWarnings,
  imagesCopied: copied,
  imagesMissing: missingImgs,
  headerFound: !!headerEl,
  footerFound: !!footerEl,
};
fs.writeFileSync(path.join(outDir, 'extraction.json'), JSON.stringify(extraction, null, 2));
return { content, extraction, summary: sections.map((s) => `${s.type}:${plain(s.title || '') || '(none)'} [${s.blocks.map((b) => b.t).join(',')}]`) };

}
