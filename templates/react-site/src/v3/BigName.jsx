// Big name (design direction v3, styles.css #C): the menu bar on top, the site name as wide as the screen under it.
// No motion here yet: the name does not shrink, every photo item shows its own photo, letters do not widen.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Block, Blocks, Heading, Table, columns, plain } from './Blocks.jsx';
import Rich from './Rich.jsx';
import Nav from './Nav.jsx';
import Footer from './Footer.jsx';
import Logo from './Logo.jsx';
import { List, Shot, anchors, heroBlocks, heroParts, isPhoto, itemTag, toned, useDocument, withHero } from './shared.jsx';
import { useHeader } from '../useHeader.js';

const allPhotos = (b) => b.items.every((it) => it.blocks.some(isPhoto));

// what a section mainly holds decides its layout; its other blocks still show, in source order
function shape(s) {
  if (s.type === 'hero') return { kind: 'hero', tone: heroParts(s).photo ? 'secondary' : 'third' };
  const cards = s.blocks.filter((b) => b.t === 'cards');
  if (cards.length) return { kind: cards.length === 1 && allPhotos(cards[0]) ? 'photos' : 'list', tone: 'primary' };
  const table = s.blocks.find((b) => b.t === 'table');
  if (table) return columns(table) > 3 ? { kind: 'wide', tone: 'secondary' } : { kind: 'table', tone: 'third' };
  if (s.blocks.some((b) => b.t === 'form')) return { kind: 'form', tone: 'secondary' };
  return { kind: 'text', tone: 'white' };
}

function Section({ s, kind, tone, site }) {
  const title = s.title ? <Heading n={s.level} html={s.title} className="st" /> : null;
  const label = plain(s.title) || undefined;
  const box = (cls, children) => <section className={`pn ${cls} t-${tone}`} id={s.id || undefined}>{anchors(s)}{children}</section>;

  if (kind === 'hero') {
    const { photo, words, rest } = heroParts(s);
    return box('in', <>
      <div className="tx">{title}<div className="words">{words}</div></div>
      {photo && <div className="wide"><Shot im={photo} /></div>}
      {rest.length > 0 && <div className="pg rest">{heroBlocks(rest, label)}</div>}
    </>);
  }

  if (kind === 'photos') {
    const at = s.blocks.findIndex((b) => b.t === 'cards');
    const [head, tail] = [s.blocks.slice(0, at), s.blocks.slice(at + 1)];
    return box('sw', <>
      {title}
      {head.length > 0 && <div className="pg"><Blocks blocks={head} label={label} /></div>}
      <div className="li ph">
        {s.blocks[at].items.map((it, i) => {
          const photo = it.blocks.find(isPhoto);
          const Tag = itemTag(it);
          return (
            <article key={i}>
              <Shot im={photo} />
              <div className="stack">
                {it.title && <Tag className="ih" style={{ '--q': plain(it.title).length > 30 ? 0.72 : 1 }}><Rich html={it.title} /></Tag>}
                <Blocks blocks={it.blocks.filter((b) => b !== photo)} label={label} />
              </div>
            </article>
          );
        })}
      </div>
      {tail.length > 0 && <div className="pg"><Blocks blocks={tail} label={label} /></div>}
    </>);
  }

  if (kind === 'list') return box('solo', <>{title}<List s={s} label={label} /></>);

  if (kind === 'table' || kind === 'wide') {
    return box(kind === 'wide' ? 'hr full' : 'hr', <>
      {title}
      <div className="stack">{s.blocks.map((b, i) => (b.t === 'table' ? <Table key={i} b={b} label={label} /> : <div className="pg" key={i}><Block b={b} /></div>))}</div>
    </>);
  }

  if (kind === 'form') {
    const photo = s.blocks.find(isPhoto);
    // the address stands under the title, unless the section already shows one
    const address = !s.blocks.some((b) => b.address) && site.address?.length > 0;
    return box(title || address ? 'or' : 'or one', <>
      {(title || address) && <div className="side">{title}{address && <address>{site.address.map((line, i) => <span key={i}>{line}<br /></span>)}</address>}</div>}
      <div className="stack"><Blocks blocks={s.blocks.filter((b) => b !== photo)} label={label} /></div>
      {photo && <div className="wide"><Shot im={photo} /></div>}
    </>);
  }

  return box(title ? 'ct' : 'ct one', <>{title}<div className="pg"><Blocks blocks={s.blocks} label={label} /></div></>);
}

// the menu has its own row: too wide is when its links do not fit in it
const tooWide = (nav) => nav.scrollWidth > nav.clientWidth + 1;
const nothing = () => {};

// The name's size. Up to 20 letters: one line, as wide as the screen. Longer: normal size on one line, and only when
// that does not fit, small on more lines (shared Logo).
function useNameSize(header, long, name) {
  const [small, setSmall] = useState(false);
  const [screen, setScreen] = useState({ width: 0, fonts: 0 });
  useEffect(() => {
    const again = () => { setSmall(false); setScreen((s) => ({ width: window.innerWidth, fonts: s.fonts + 1 })); };
    const resize = () => { setSmall(false); setScreen((s) => (s.width === window.innerWidth ? s : { ...s, width: window.innerWidth })); };
    window.addEventListener('resize', resize);
    resize();
    document.fonts?.ready.then(again);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useLayoutEffect(() => {
    const logo = header.current?.querySelector('.logo');
    const words = logo && [...logo.querySelectorAll('span')].find((e) => e.textContent === name);
    if (!words || small) return;
    const style = getComputedStyle(logo);
    const room = document.documentElement.clientWidth - parseFloat(style.marginLeft) - parseFloat(style.marginRight);
    const picture = [...logo.querySelectorAll('img:not(.gone)')].reduce((n, i) => n + i.getBoundingClientRect().width + 8, 0);
    words.style.whiteSpace = 'nowrap';
    const width = (size) => { words.style.fontSize = `${size}px`; return words.getBoundingClientRect().width; };
    if (!long) {
      width(Math.floor(Math.min(280, (100 * (room - picture)) / width(100)) * 10) / 10);
      return;
    }
    const phone = window.innerWidth <= 640;
    for (let size = phone ? 17 : 26; size >= (phone ? 15 : 18); size--) if (width(size) <= room - picture) return;
    words.style.whiteSpace = '';
    words.style.fontSize = '';
    setSmall(true);
  });
  return small;
}

export default function BigName({ content }) {
  const { site = {}, header = { nav: [] } } = content;
  const sections = withHero(content.sections || []);
  const brand = header.brand || {};
  const items = [...(header.nav || []), ...(header.actions || []).map((a) => ({ ...a, action: true }))];
  const { active } = useHeader(header);
  const list = toned(sections, shape);
  useDocument(site);
  const long = site.name?.length > 20;
  const top = useRef(null);
  const small = useNameSize(top, long, site.name);

  return (
    <div className={long ? 'v3 bnt long' : 'v3 bnt'}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="mh" ref={top}>
        {items.length > 0 && <Nav items={items} active={active} tooWide={tooWide} small setSmall={nothing} />}
        {(site.name || brand.img) && <Logo brand={brand} name={site.name} small={small} />}
      </header>
      <main id="main">{sections.map((s, i) => <Section key={i} s={s} {...list[i]} site={site} />)}</main>
      <Footer content={content} edge={list.at(-1)?.tone === 'primary'} />
    </div>
  );
}
