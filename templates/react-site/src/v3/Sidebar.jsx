// Sidebar (design direction v3, styles.css #B): the name, the menu and the address in a full-height panel on the
// left; a bar on top on a phone. No motion here yet: photos do not open and the current link is simply filled.
import React, { useEffect, useState } from 'react';
import { Block, Blocks, Heading, Table, columns, plain } from './Blocks.jsx';
import Rich from './Rich.jsx';
import Nav from './Nav.jsx';
import Footer from './Footer.jsx';
import Logo from './Logo.jsx';
import { List, Shot, anchors, heroBlocks, heroParts, isPhoto, itemTag, toned, useDocument, withHero } from './shared.jsx';
import { useHeader } from '../useHeader.js';

const PHONE = '(max-width: 640px)';
const allPhotos = (b) => b.items.every((it) => it.blocks.some(isPhoto));

// what a section mainly holds decides its layout; its other blocks still show, in source order
function shape(s) {
  if (s.type === 'hero') return { kind: 'hero', tone: heroParts(s).photo ? 'white' : 'third' };
  const cards = s.blocks.filter((b) => b.t === 'cards');
  if (cards.length) return { kind: cards.length === 1 && allPhotos(cards[0]) ? 'photos' : 'list', tone: 'secondary' };
  const table = s.blocks.find((b) => b.t === 'table');
  if (table) return { kind: columns(table) > 3 ? 'wide' : 'table', tone: 'white' };
  if (s.blocks.some((b) => b.t === 'form')) return { kind: 'form', tone: 'third' };
  return { kind: 'text', tone: 'white' };
}

// Photo items stand in rows that are never left with one: threes, with two at the end where three would leave one over.
function rows(n) {
  const out = [];
  let left = n;
  while (left > 4) { out.push(3); left -= 3; }
  if (left === 4) out.push(2, 2);
  else if (left) out.push(left);
  return out;
}
// the width of each item, in twelfths: two side by side are one wide and one narrow, the other way round in the next row
const spans = (n) => rows(n).flatMap((size, row) => (size === 2 ? (row % 2 ? [5, 7] : [7, 5]) : Array(size).fill(12 / size)).map((span) => ({ size, span })));

function Section({ s, kind, tone }) {
  const title = s.title ? <Heading n={s.level} html={s.title} className="st" /> : null;
  const label = plain(s.title) || undefined;
  const box = (cls, children) => <section className={`pn ${cls} t-${tone}`} id={s.id || undefined}>{anchors(s)}{children}</section>;
  // the title on the left, everything else beside it
  const two = (cls, blocks) => box(title ? cls : `${cls} one`, <>{title}<div className="stack">{blocks}</div></>);

  if (kind === 'hero') {
    const { photo, words, rest } = heroParts(s);
    return box('sh1', <>
      <div className="tx">{title}<div className="words">{words}</div></div>
      {photo && <div className="wide"><Shot im={photo} /></div>}
      {rest.length > 0 && <div className="pg rest">{heroBlocks(rest, label)}</div>}
    </>);
  }

  if (kind === 'photos') {
    const at = s.blocks.findIndex((b) => b.t === 'cards');
    const [head, tail] = [s.blocks.slice(0, at), s.blocks.slice(at + 1)];
    const place = spans(s.blocks[at].items.length);
    return box('gr', <>
      {title}
      {head.length > 0 && <div className="pg all"><Blocks blocks={head} label={label} /></div>}
      {s.blocks[at].items.map((it, i) => {
        const photo = it.blocks.find(isPhoto);
        const Tag = itemTag(it);
        return (
          <article key={i} className={`of${place[i].size}`} style={{ gridColumn: `span ${place[i].span}` }}>
            <Shot im={photo} />
            {it.title && <Tag className="ih" style={{ '--q': plain(it.title).length > 30 ? 0.72 : 1 }}><Rich html={it.title} /></Tag>}
            <div className="stack"><Blocks blocks={it.blocks.filter((b) => b !== photo)} label={label} /></div>
          </article>
        );
      })}
      {tail.length > 0 && <div className="pg all"><Blocks blocks={tail} label={label} /></div>}
    </>);
  }

  if (kind === 'list') return box('bl', <>{title}<List s={s} label={label} /></>);

  if (kind === 'table' || kind === 'wide') {
    return two(kind === 'wide' ? 'hr full' : 'hr', s.blocks.map((b, i) => (b.t === 'table' ? <Table key={i} b={b} label={label} /> : <div className="pg" key={i}><Block b={b} /></div>)));
  }

  if (kind === 'form') {
    const photo = s.blocks.find(isPhoto);
    return box(title ? 'or' : 'or one', <>
      {title}
      <div className="stack"><Blocks blocks={s.blocks.filter((b) => b !== photo)} label={label} /></div>
      {photo && <div className="wide"><Shot im={photo} /></div>}
    </>);
  }

  return two('bt2', <div className="pg"><Blocks blocks={s.blocks} label={label} /></div>);
}

// on a computer the panel shows every link; only the bar on a phone can be too narrow
const tooWide = (nav) => window.matchMedia(PHONE).matches
  && (nav.scrollWidth > nav.clientWidth + 1 || nav.getBoundingClientRect().right > document.documentElement.clientWidth + 1);
const nothing = () => {};

export default function Sidebar({ content }) {
  const { site = {}, header = { nav: [] } } = content;
  const sections = withHero(content.sections || []);
  const brand = header.brand || {};
  const items = [...(header.nav || []), ...(header.actions || []).map((a) => ({ ...a, action: true }))];
  const { active } = useHeader(header);
  const list = toned(sections, shape);
  useDocument(site);
  // the name is measured again when the screen becomes a phone's (or stops being one) and when the fonts arrive
  const [phone, setPhone] = useState(false); // false until there is a screen to ask (the page is pre-rendered)
  const [, setFonts] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(PHONE);
    const change = () => setPhone(media.matches);
    change();
    media.addEventListener('change', change);
    document.fonts?.ready.then(() => setFonts(true));
    return () => media.removeEventListener('change', change);
  }, []);
  const long = site.name?.length > 20;

  return (
    <div className={long ? 'v3 sbt long' : 'v3 sbt'}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="sb">
        {(site.name || brand.img) && <Logo brand={brand} name={site.name} small={phone && long} fit />}
        {items.length > 0 && <Nav items={items} active={active} tooWide={tooWide} small setSmall={nothing} />}
        {site.address?.length > 0 && <address>{site.address.map((line, i) => <span key={i}>{line}<br /></span>)}</address>}
      </header>
      <div className="bm">
        <main id="main">{sections.map((s, i) => <Section key={i} s={s} {...list[i]} />)}</main>
        <Footer content={content} />
      </div>
    </div>
  );
}
