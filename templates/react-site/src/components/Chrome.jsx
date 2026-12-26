import React, { useEffect, useRef, useState } from 'react';
import { useT } from '../theme-context.js';
import { Block, Img } from './Blocks.jsx';
import { isShort } from '../accents.js';

const HOME = ['index.html', './', '#', '#top'];

// menu state and the active link, the same for every template
function useHeader({ brand = {}, nav = [] }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      // focus goes back to the Menu button if it was inside the menu
      const button = ref.current?.querySelector('button[aria-expanded="true"]');
      if (button && ref.current.contains(document.activeElement)) button.focus();
      setOpen(false);
    };
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('click', onClick); };
  }, []);

  // Active link = the nav target in view. Top of the page: Home. Really at the bottom: the last target.
  useEffect(() => {
    const isHome = (h) => HOME.includes(h) || (h && h === brand.href);
    const update = () => {
      const targets = nav.map((n) => {
        if (isHome(n.href)) return { href: n.href, top: 0 };
        const el = n.href?.startsWith('#') ? document.getElementById(n.href.slice(1)) : null;
        return el ? { href: n.href, top: (el.closest('section') || el).getBoundingClientRect().top + window.scrollY } : null;
      }).filter(Boolean).sort((a, b) => a.top - b.top);
      const { scrollHeight } = document.documentElement;
      const y = window.scrollY;
      let cur;
      if (y < 8) cur = targets.find((t) => isHome(t.href));
      else if (window.innerHeight + y >= scrollHeight - 2) cur = targets[targets.length - 1];
      // a section that has just landed at the top (a clicked link) wins over a short one's neighbour below it
      else cur = targets.find((t) => t.top >= y && t.top <= y + 100) || targets.filter((t) => t.top <= y + Math.max(120, window.innerHeight * 0.35)).pop();
      setActive(cur ? cur.href : '');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    window.addEventListener('load', update);
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); window.removeEventListener('load', update); };
  }, [nav, brand.href]);

  return { scrolled, open, setOpen, active, ref };
}

export function Header({ header }) {
  const T = useT();
  return T.sidebar || T.linkHeader ? <SidebarHeader header={header} /> : <TopHeader header={header} />;
}

// Sidebar and Pill templates: one list of links (a column or a row on desktop), behind the Menu button on a phone.
function SidebarHeader({ header }) {
  const T = useT();
  const { brand = {}, nav = [], actions = [] } = header;
  const { open, setOpen, active, ref } = useHeader(header);
  const Brand = brand.href === null ? 'span' : 'a';
  const item = (x, key, action) => {
    const inner = x.img ? <Img im={x.img} className="h-6 w-auto" /> : x.label;
    const current = !action && active && x.href === active;
    const cls = x.button ? `${T.navButton} arc-btn` : `${T.navLink} ${current ? T.navActive : T.navIdle}`;
    return (
      <li key={key} className="flex flex-col">
        {x.href
          ? <a data-action={action ? '' : undefined} className={cls} href={x.href} aria-label={x.ariaLabel} aria-current={current ? 'location' : undefined} onClick={() => setOpen(false)}>{inner}</a>
          : <span className={T.navText}>{inner}</span>}
      </li>
    );
  };
  const any = nav.length + actions.length > 0;
  return (
    <header className={`${T.header} arc-nav`} ref={ref}>
      <nav aria-label="Main" className={T.headerIn}>
        <Brand className={T.brand} href={brand.href === null ? undefined : brand.href || 'index.html'}>
          {brand.img ? <Img im={brand.img} className="h-7 w-auto" /> : null}
          {brand.text}
        </Brand>
        {any && (
          <>
            <button type="button" className={T.summary} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
              {open ? 'Close' : 'Menu'}
            </button>
            <div id="mobile-nav" className={`${open ? 'block' : 'hidden'} ${T.menu}`}>
              {nav.length > 0 && <ul className={T.navList}>{nav.map((n, i) => item(n, i))}</ul>}
              {actions.length > 0 && <ul className={`${T.navList} ${T.actions}`}>{actions.map((a, i) => item(a, i, true))}</ul>}
            </div>
          </>
        )}
      </nav>
    </header>
  );
}

function TopHeader({ header }) {
  const T = useT();
  const { brand = {}, nav = [], actions = [] } = header;
  const wide = actions.length > 0; // more to fit: wider bar, and the mobile menu up to a larger screen
  const { scrolled, open, setOpen, active, ref } = useHeader(header);

  // href null = the link had no target (see extraction.deadLinks): it is shown as plain text
  const links = () => nav.map((n, i) => {
    const isActive = active && n.href === active;
    return (
      <li key={i}>
        {n.href
          ? <a className={`${T.navLink} ${isActive ? T.navActive : ''}`} href={n.href}
              aria-current={isActive ? 'location' : undefined} onClick={() => setOpen(false)}>{n.label}</a>
          : <span className={T.navText}>{n.label}</span>}
      </li>
    );
  });
  // header links that are not menu items. Text, href and aria-label are the source's own.
  const actionLinks = () => actions.map((a, i) => {
    const inner = a.img ? <Img im={a.img} className="h-6 w-auto" /> : a.label;
    const cls = a.button ? `${T.navButton} arc-btn` : T.navLink;
    return (
      <li key={`a-${i}`}>
        {a.href
          ? <a data-action="" className={cls} href={a.href} aria-label={a.ariaLabel} onClick={() => setOpen(false)}>{inner}</a>
          : <span className={T.navText}>{inner}</span>}
      </li>
    );
  });
  const Brand = brand.href === null ? 'span' : 'a';

  return (
    <header className={T.header} ref={ref}>
      <div className={`${T.headerIn} ${wide ? T.headerWide : T.headerNarrow} ${scrolled ? T.headerScrolled : ''} relative arc-nav`}>
        <Brand className={T.brand} href={brand.href === null ? undefined : brand.href || 'index.html'}>
          {brand.img ? <Img im={brand.img} className="h-7 w-auto" /> : null}
          {brand.text}
        </Brand>
        {(nav.length > 0 || wide) && (
          <nav aria-label="Main">
            <div className={`${wide ? T.navDesktopWide : T.navDesktop} items-center gap-2`}>
              {nav.length > 0 && <ul className={T.navList}>{links()}</ul>}
              {wide && <ul className={`${T.navList} ${T.actions}`}>{actionLinks()}</ul>}
            </div>
            <div className={wide ? T.navMobileWide : T.navMobile}>
              <button type="button" className={T.summary} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
                {open ? 'Close' : 'Menu'}
              </button>
              {open && <ul id="mobile-nav" className={`${T.navList} flex-col items-stretch ${T.mobilePanel}`}>{links()}{actionLinks()}</ul>}
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}

export function Footer({ footer }) {
  const T = useT();
  const blocks = footer.blocks || [];
  // Sidebar and Pill templates: one short line sits in a pill, more content in a rounded box
  const shape = !T.footerPill ? '' : blocks.length === 1 && blocks[0].t === 'p' && isShort(blocks[0].html) ? T.footerPill : T.footerBox;
  return (
    <footer className={shape ? `${T.footer} ${shape}` : T.footer}>
      <div className={T.footerIn}>
        {blocks.map((b, i) => <Block key={i} b={b} dark />)}
      </div>
    </footer>
  );
}
