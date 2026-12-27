// node reference/evidence-scripts/mirror.mjs <out dir> <name> <url>
// A polite copy of ONE public page and the files it needs (styles, images, fonts in CSS). Used because wget is not
// installed. Obeys robots.txt for "*", waits 1.5 s between requests, at most 80 files / 20 MB. Scripts are not fetched.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { load } from 'cheerio';

const [, , outRoot, name, start] = process.argv;
const UA = 'static-site-mirror/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (url) => {
  await sleep(1500);
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return { url: res.url, type: res.headers.get('content-type') || '', body: Buffer.from(await res.arrayBuffer()) };
};

async function allowed(url) {
  const u = new URL(url);
  let text = '';
  try { text = (await get(`${u.origin}/robots.txt`)).body.toString('utf8'); } catch { return true; }
  let ours = false, last = '';
  const no = [], yes = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') { ours = (last === 'user-agent' && ours) || m[2] === '*'; }
    else if (ours && key === 'disallow' && m[2]) no.push(m[2]);
    else if (ours && key === 'allow' && m[2]) yes.push(m[2]);
    last = key;
  }
  const hit = (rule) => new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`).test(u.pathname + u.search);
  const longest = (list) => Math.max(0, ...list.filter(hit).map((r) => r.length));
  return longest(yes) >= longest(no);
}

const dir = path.join(outRoot, name);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
if (!(await allowed(start))) throw new Error('robots.txt does not allow this page');
const page = await get(start);
if (!/html/.test(page.type)) throw new Error(`not a page: ${page.type}`);
const html = page.body.toString('utf8');
if (!/wp-content|wp-includes/.test(html)) throw new Error('not a WordPress page');

const done = new Map();
let bytes = page.body.length, skipped = 0;
// returns the local path (from the site root) or null when the file is not copied
async function save(ref, base, isCss) {
  let url;
  try { url = new URL(ref, base); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  url.hash = '';
  if (done.has(url.href)) return done.get(url.href);
  if (done.size >= 80 || bytes > 20e6) { skipped++; return null; }
  done.set(url.href, null);
  try {
    if (url.origin === new URL(page.url).origin && !(await allowed(url.href))) { skipped++; return null; }
    const file = await get(url.href);
    bytes += file.body.length;
    const ext = (path.extname(url.pathname).match(/^\.[a-z0-9]{1,5}$/i) || [isCss ? '.css' : /png/.test(file.type) ? '.png' : /svg/.test(file.type) ? '.svg' : '.jpg'])[0];
    const local = `files/${crypto.createHash('sha1').update(url.href).digest('hex').slice(0, 12)}${isCss ? '.css' : ext}`;
    let body = file.body;
    if (isCss) body = Buffer.from(await css(body.toString('utf8'), file.url, ''));
    fs.writeFileSync(path.join(dir, local), body);
    done.set(url.href, isCss ? local : local);
    return local;
  } catch { skipped++; return null; }
}
async function css(text, base, prefix) {
  let out = text.replace(/@import[^;]+;/g, ''); // imported sheets are not followed
  for (const [all, , ref] of [...out.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)]) {
    if (ref.startsWith('data:') || ref.startsWith('#')) continue;
    const local = await save(ref, base, false);
    out = out.replace(all, () => `url("${local ? prefix + local.replace(/^files\//, prefix ? 'files/' : '') : ''}")`);
  }
  return out;
}

const $ = load(html);
const base = $('base[href]').attr('href') ? new URL($('base[href]').attr('href'), page.url).href : page.url;
$('base').remove();
for (const el of $('link[rel~="stylesheet"][href]').toArray()) {
  const local = await save($(el).attr('href'), base, true);
  if (local) $(el).attr('href', local); else $(el).remove();
}
for (const el of $('style').toArray()) $(el).text(await css($(el).text(), base, ''));
for (const el of $('img[src], link[rel~="icon"][href], source[src], input[type="image"][src]').toArray()) {
  const attr = $(el).attr('src') !== undefined ? 'src' : 'href';
  const local = await save($(el).attr(attr), base, false);
  if (local) $(el).attr(attr, local);
  $(el).removeAttr('srcset').removeAttr('sizes');
}
// links keep pointing at the real site
$('a[href]').each((_, a) => {
  const h = $(a).attr('href');
  if (!h || h.startsWith('#') || /^(mailto|tel|javascript):/i.test(h)) return;
  try {
    const u = new URL(h, base);
    $(a).attr('href', u.hash && u.origin + u.pathname === new URL(page.url).origin + new URL(page.url).pathname ? u.hash : u.href);
  } catch { /* leave a broken link as it is */ }
});
fs.writeFileSync(path.join(dir, 'index.html'), $.html());
console.log(`${name}: ${done.size} files asked, ${skipped} not copied, ${(bytes / 1e6).toFixed(1)} MB, from ${page.url}`);
