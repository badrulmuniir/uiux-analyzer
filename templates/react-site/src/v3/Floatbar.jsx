// Floatbar (design direction v3, styles.css #A): a small menu bar floats on top, full-screen sections below.
// No motion here yet: sections do not stack and the current link is simply filled.
import React, { useState } from 'react';
import { Block, Blocks, Heading, Table, columns, plain } from './Blocks.jsx';
import Rich from './Rich.jsx';
import Nav from './Nav.jsx';
import Footer from './Footer.jsx';
import Logo from './Logo.jsx';
import { List, Shot, anchors, heroBlocks, heroParts, isPhoto, itemTag, toned, useDocument, withHero } from './shared.jsx';
import { useHeader } from '../useHeader.js';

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
function Section({ s, kind, tone, site }) {
  const title = s.title ? <Heading n={s.level} html={s.title} className="st" /> : null;
  const label = plain(s.title) || undefined;
  const box = (cls, children) => <section className={`pn ${cls} t-${tone}`} id={s.id || undefined}>{anchors(s)}{children}</section>;

  if (kind === 'hero') {
    const { photo, words, rest } = heroParts(s);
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
      const Tag = itemTag(it);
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

  if (kind === 'list') return box('pl', <>{title}<List s={s} label={label} /></>);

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

export default function Floatbar({ content }) {
  const { site = {}, header = { nav: [] } } = content;
  const sections = withHero(content.sections || []);
  const [small, setSmall] = useState(false);
  const brand = header.brand || {};
  const items = [...(header.nav || []), ...(header.actions || []).map((a) => ({ ...a, action: true }))];
  const { active } = useHeader(header);
  const list = toned(sections, shape);
  useDocument(site);

  const logo = <Logo brand={brand} name={site.name} small={small} />;
  return (
    <div className={site.name?.length > 20 ? 'v3 fbt long' : 'v3 fbt'}>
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
