// Floatbar (design direction v3, styles.css #A): a small menu bar floats on top, full-screen sections below.
// No motion here yet: sections do not stack and the current link is simply filled.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Block, Blocks, Heading, Img, Linked, Table, columns, plain } from './Blocks.jsx';
import Rich from './Rich.jsx';
import Nav from './Nav.jsx';
import Footer from './Footer.jsx';
import { safeUrl } from './url.js';
import { useHeader } from '../useHeader.js';

// a photo the templates can give its own place: the file is there and it has no caption of its own
const isPhoto = (b) => b?.t === 'img' && !b.missing && !b.caption && !!safeUrl(b.src, { image: true });
const isText = (b) => b.t === 'p' || b.t === 'link' || (b.t === 'items' && b.items.every((it) => it.blocks.every(isText)));
const Shot = ({ im }) => <figure className="shot"><Linked href={im.href}><Img im={im} /></Linked></figure>;

// A page without an h1 has no hero of its own: its first section is drawn as one, with its own title (at its own
// level) and first photo. Pictures that stand before the first title join it.
function withHero(sections) {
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
// Standalone links of the hero all look alike: the one button style, side by side. One whose page is not in the upload
// looks the same and is plain text.
const isLink = (b) => b.t === 'link' || (b.t === 'p' && b.dead);
// a paragraph that holds one link and nothing else is a standalone link too (read here, made again by Rich)
function alone(b) {
  if (b.t !== 'p' || b.dead || b.address) return b;
  const nodes = new DOMParser().parseFromString(b.html, 'text/html').body.childNodes;
  return nodes.length === 1 && nodes[0].nodeName === 'A' ? { t: 'link', html: nodes[0].innerHTML, href: nodes[0].getAttribute('href') } : b;
}
const unwrap = (b) => (b.t === 'items' && b.items.every((it) => it.blocks.every(isLink)) ? b.items.flatMap((it) => it.blocks) : [b]);
function action(b, key) {
  const href = b.t === 'link' ? safeUrl(b.href) : undefined;
  return href === undefined ? <span key={key} className="bt"><Rich html={b.html} /></span> : <a key={key} className="bt" href={href}><Rich html={b.html} /></a>;
}
function heroBlocks(blocks, label) {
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
// what a section mainly holds decides its layout; its other blocks still show, in source order
function shape(s) {
  if (s.type === 'hero') return { kind: 'hero', tone: 'primary' };
  const cards = s.blocks.filter((b) => b.t === 'cards');
  if (cards.length) {
    const items = cards[0].items;
    const photos = cards.length === 1 && items.length >= 2 && items.length <= 4 && items.every((it) => it.blocks.some(isPhoto));
    return { kind: photos ? 'photos' : 'list', tone: 'secondary' };
  }
  const table = s.blocks.find((b) => b.t === 'table');
  if (table) return columns(table) > 3 ? { kind: 'wide', tone: 'white' } : { kind: 'table', tone: 'third' };
  if (s.blocks.some((b) => b.t === 'form')) return { kind: 'form', tone: 'secondary' };
  return { kind: 'text', tone: 'white' };
}
// two sections side by side never share a background
function shapes(sections) {
  let before = null;
  return sections.map((s) => {
    const x = shape(s);
    if (x.tone === before && x.tone !== 'primary') x.tone = before === 'secondary' ? 'white' : 'secondary';
    before = x.tone;
    return x;
  });
}

function Section({ s, kind, tone, site }) {
  const anchors = (s.anchors || []).map((id) => <span key={id} id={id} />);
  const title = s.title ? <Heading n={s.level} html={s.title} className="st" /> : null;
  const label = plain(s.title) || undefined;
  const box = (cls, children) => <section className={`pn ${cls} t-${tone}`} id={s.id || undefined}>{anchors}{children}</section>;

  if (kind === 'hero') {
    const all = [...(s.lead || []), ...s.blocks];
    const photo = all.find(isPhoto);
    const others = all.filter((b) => b !== photo);
    const cut = others.findIndex((b) => !isText(b));
    const [text, rest] = cut < 0 ? [others, []] : [others.slice(0, cut), others.slice(cut)];
    const words = heroBlocks(s.cta ? [...text, { t: 'link', ...s.cta }] : text);
    return box(photo ? 'p1' : 'p1 np', <>
      {title}
      {photo ? <div className="lo"><div>{words}</div><Shot im={photo} /></div> : <div className="nx">{words}</div>}
      {rest.length > 0 && <div className="pg rest">{heroBlocks(rest, label)}</div>}
    </>);
  }

  if (kind === 'photos') {
    const at = s.blocks.findIndex((b) => b.t === 'cards');
    const [head, tail] = [s.blocks.slice(0, at), s.blocks.slice(at + 1)];
    const items = s.blocks[at].items.map((it) => {
      const photo = it.blocks.find(isPhoto);
      const Tag = `h${Math.min(Math.max(it.level || 3, 1), 6)}`;
      return { photo, words: <>{it.title && <Tag className="ih" style={{ '--q': plain(it.title).length > 30 ? 0.72 : 1 }}><Rich html={it.title} /></Tag>}<Blocks blocks={it.blocks.filter((b) => b !== photo)} /></> };
    });
    return box('p2', <>
      {head.length > 0 ? <div className="sh">{title}<Blocks blocks={head} label={label} /></div> : title}
      <div className="big"><Shot im={items[0].photo} /><div className="cap">{items[0].words}</div></div>
      <div className="rows">
        {items.slice(1).map((x, i) => <article key={i}><Shot im={x.photo} /><div>{x.words}</div></article>)}
      </div>
      {tail.length > 0 && <div className="pg rest"><Blocks blocks={tail} label={label} /></div>}
    </>);
  }

  if (kind === 'list') {
    return box('pl', <>
      {title}
      {s.blocks.map((b, i) => (b.t === 'cards' ? (
        <div className="li" key={i}>
          {b.items.map((it, j) => {
            const Tag = `h${Math.min(Math.max(it.level || 3, 1), 6)}`;
            const thumbs = it.blocks.filter((x) => x.t === 'img'); // only some items have photos: they stay small
            return (
              <article key={j}>
                <div>{it.title && <Tag className="ih"><Rich html={it.title} /></Tag>}{thumbs.map((im, k) => <figure key={k} className="thumb"><Linked href={im.href}><Img im={im} /></Linked>{im.caption && <figcaption><Rich html={im.caption} /></figcaption>}</figure>)}</div>
                <div className="stack"><Blocks blocks={it.blocks.filter((x) => x.t !== 'img')} label={label} /></div>
              </article>
            );
          })}
        </div>
      ) : <div className="pg" key={i}><Block b={b} label={label} /></div>))}
    </>);
  }

  if (kind === 'table' || kind === 'wide') {
    const own = s.blocks.some((b) => b.address);
    return box(kind === 'wide' ? 'pw' : 'p3', <>
      {title}
      <div className="stack">{s.blocks.map((b, i) => (b.t === 'table' ? <Table key={i} b={b} label={label} /> : <div className="pg" key={i}><Block b={b} /></div>))}</div>
      {kind === 'table' && !own && site.address?.length > 0 && <address>{site.address.map((line, i) => <span key={i}>{line}<br /></span>)}</address>}
    </>);
  }

  if (kind === 'form') {
    const photo = s.blocks.find(isPhoto);
    const rest = s.blocks.filter((b) => b !== photo);
    return photo
      ? box('p4', <><div className="fm">{title}<div className="stack"><Blocks blocks={rest} label={label} /></div></div><Shot im={photo} /></>)
      : box(title ? 'p4 nf' : 'p4 nf one', <>{title}<div className="stack"><Blocks blocks={rest} label={label} /></div></>);
  }

  return box(title ? 'pt' : 'pt one', <>{title}<div className="pg"><Blocks blocks={s.blocks} label={label} /></div></>);
}

// the bar is too wide: it leaves the window, or the menu runs into the site name
function tooWide(nav) {
  const bar = nav.getBoundingClientRect();
  const name = nav.parentElement.querySelector('.logo')?.getBoundingClientRect();
  return nav.scrollWidth > nav.clientWidth + 1 || bar.right > document.documentElement.clientWidth - 7 || bar.left < 4 || (!!name && (name.left < 4 || name.right > bar.left + 1));
}

// Logo and site name. The link says what it said on the source page: where the logo has its own description that is
// not the name, the name stands beside the link, not in it.
function Logo({ brand, name, small }) {
  const words_ = useRef(null);
  // wrapped text: the box is made as wide as its longest line
  useLayoutEffect(() => {
    const el = words_.current;
    if (!el) return;
    const link = el.closest('a');
    const text = el.firstChild;
    const measure = () => { const range = document.createRange(); range.selectNodeContents(el); return [...range.getClientRects()]; };
    text.nodeValue = name;
    link?.removeAttribute('aria-label');
    el.style.width = '';
    if (!small) return;
    // On a phone the name is never set under 12px: when it needs more than three lines, the words that fit are shown.
    // The whole name is in the footer, and is what the link is called.
    if (window.innerWidth <= 640) {
      const words = name.split(/\s+/);
      while (words.length > 1 && new Set(measure().map((r) => Math.round(r.top))).size > 3) {
        words.pop();
        text.nodeValue = `${words.join(' ')}\u2026`;
      }
      if (text.nodeValue !== name) link?.setAttribute('aria-label', name);
    }
    const lines = measure();
    if (lines.length) el.style.width = `${Math.ceil(Math.max(...lines.map((r) => r.right)) - Math.min(...lines.map((r) => r.left)))}px`;
  });
  const href = brand.href === null ? undefined : safeUrl(brand.href || 'index.html');
  const img = brand.img;
  const inside = !img || !img.alt || img.alt === name || brand.text === name;
  const picture = img && (img.missing && inside && name ? <img className="gone" src={safeUrl(img.src, { image: true })} alt={img.alt || ''} /> : <Img im={img} />);
  const words = name ? <span ref={words_}>{name}</span> : null;
  const box = small ? 'logo small' : 'logo';
  const Link = href === undefined ? 'span' : 'a';
  return inside
    ? <div className={box}><Link className="in" href={href}>{picture}{words}</Link></div>
    : <div className={box}><Link className="in" href={href}>{picture}</Link>{words}</div>;
}

export default function Floatbar({ content }) {
  const { site = {}, header = { nav: [] } } = content;
  const sections = withHero(content.sections || []);
  const [small, setSmall] = useState(false);
  const brand = header.brand || {};
  const items = [...(header.nav || []), ...(header.actions || []).map((a) => ({ ...a, action: true }))];
  const { active } = useHeader(header);
  const list = shapes(sections);
  useEffect(() => {
    document.documentElement.lang = site.lang || 'en';
    if (site.title) document.title = site.title;
  }, [site.lang, site.title]);

  const logo = <Logo brand={brand} name={site.name} small={small} />;
  return (
    <div className={site.name?.length > 20 ? 'fbt long' : 'fbt'}>
      <a className="skip" href="#main">Skip to content</a>
      <header className={items.length ? 'fb' : 'fb alone'}>
        {(site.name || brand.img) && logo}
        {items.length > 0 && <Nav items={items} active={active} tooWide={tooWide} small={small} setSmall={setSmall} />}
      </header>
      <main id="main">{sections.map((s, i) => <Section key={i} s={s} {...list[i]} site={site} />)}</main>
      <Footer content={content} edge={list.at(-1)?.tone === 'primary'} />
    </div>
  );
}
