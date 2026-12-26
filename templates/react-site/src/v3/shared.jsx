// What both templates of design v3 do the same way.
import React, { useEffect } from 'react';
import { Block, Blocks, Img, Linked } from './Blocks.jsx';
import Rich from './Rich.jsx';
import { safeUrl } from './url.js';

// a photo the templates can give its own place: the file is there and it has no caption of its own
export const isPhoto = (b) => b?.t === 'img' && !b.missing && !b.caption && !!safeUrl(b.src, { image: true });
const isText = (b) => b.t === 'p' || b.t === 'link' || (b.t === 'items' && b.items.every((it) => it.blocks.every(isText)));
export const Shot = ({ im }) => <figure className="shot"><Linked href={im.href}><Img im={im} /></Linked></figure>;

// A page without an h1 has no hero of its own: its first section is drawn as one, with its own title (at its own
// level) and first photo. Pictures that stand before the first title join it.
export function withHero(sections) {
  if (!sections.length || sections.some((s) => s.type === 'hero')) return sections;
  let [first, ...rest] = sections;
  const onlyPictures = !first.title && first.blocks.every((b) => b.t === 'img' || b.t === 'gallery');
  if (onlyPictures && rest[0]?.title) {
    const [next, ...after] = rest;
    first = { ...next, lead: [...(first.blocks || []), ...(next.lead || [])], anchors: [...(first.anchors || []), ...(next.anchors || [])] };
    rest = after;
  }
  return [{ ...first, type: 'hero' }, ...rest];
}
// Standalone links of the hero all look alike: the one button style, side by side.
const isLink = (b) => b.t === 'link';
// a paragraph that holds one link and nothing else is a standalone link too (read here, made again by Rich)
function alone(b) {
  if (b.t !== 'p' || b.address) return b;
  const nodes = new DOMParser().parseFromString(b.html, 'text/html').body.childNodes;
  return nodes.length === 1 && nodes[0].nodeName === 'A' ? { t: 'link', html: nodes[0].innerHTML, href: nodes[0].getAttribute('href') } : b;
}
const unwrap = (b) => (b.t === 'items' && b.items.every((it) => it.blocks.every(isLink)) ? b.items.flatMap((it) => it.blocks) : [b]);
function action(b, key) {
  const href = safeUrl(b.href);
  return href === undefined ? <span key={key} className="bt"><Rich html={b.html} /></span> : <a key={key} className="bt" href={href}><Rich html={b.html} /></a>;
}
export function heroBlocks(blocks, label) {
  const out = [];
  let run = [];
  const flush = () => { if (run.length) out.push(<div className="acts" key={`a${out.length}`}>{run.map(action)}</div>); run = []; };
  for (const b of blocks.flatMap(unwrap).map(alone)) {
    if (isLink(b)) run.push(b);
    else { flush(); out.push(<Block key={out.length} b={b} label={label} />); }
  }
  flush();
  return out;
}
// every block of a list section; a cards block becomes rows with big names and lines
export const List = ({ s, label }) => s.blocks.map((b, i) => (b.t === 'cards' ? (
  <div className="li" key={i}>
    {b.items.map((it, j) => {
      const Tag = itemTag(it);
      const thumbs = it.blocks.filter((x) => x.t === 'img'); // only some items have photos: they stay small
      return (
        <article key={j}>
          <div>{it.title && <Tag className="ih"><Rich html={it.title} /></Tag>}{thumbs.map((im, k) => <figure key={k} className="thumb"><Linked href={im.href}><Img im={im} /></Linked>{im.caption && <figcaption><Rich html={im.caption} /></figcaption>}</figure>)}</div>
          <div className="stack"><Blocks blocks={it.blocks.filter((x) => x.t !== 'img')} label={label} /></div>
        </article>
      );
    })}
  </div>
) : <div className="pg" key={i}><Block b={b} label={label} /></div>));

// what the hero shows: its first photo, the text and links up to the first other block, and the rest
export function heroParts(s) {
  const all = [...(s.lead || []), ...s.blocks];
  const photo = all.find(isPhoto);
  const others = all.filter((b) => b !== photo);
  const cut = others.findIndex((b) => !isText(b));
  const [text, rest] = cut < 0 ? [others, []] : [others.slice(0, cut), others.slice(cut)];
  return { photo, words: heroBlocks(s.cta ? [...text, { t: 'link', ...s.cta }] : text), rest };
}

export const itemTag = (it) => `h${Math.min(Math.max(it.level || 3, 1), 6)}`;
export const anchors = (s) => (s.anchors || []).map((id) => <span key={id} id={id} />);
// two sections side by side never share a background (the primary one is the hero)
export function toned(sections, shape) {
  let before = null;
  return sections.map((s) => {
    const x = shape(s);
    if (x.tone === before && x.tone !== 'primary') x.tone = before === 'secondary' ? 'white' : 'secondary';
    before = x.tone;
    return x;
  });
}
export function useDocument(site) {
  useEffect(() => {
    document.documentElement.lang = site.lang || 'en';
    if (site.title) document.title = site.title;
  }, [site.lang, site.title]);
}
