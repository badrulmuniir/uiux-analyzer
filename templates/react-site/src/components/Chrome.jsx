import React, { useEffect, useRef, useState } from 'react';
import { useT } from '../theme-context.js';
import { Block } from './Blocks.jsx';

export function Header({ header }) {
  const T = useT();
  const { brand = {}, nav = [] } = header;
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
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('click', onClick); };
  }, []);

  useEffect(() => {
    const ids = nav.map((n) => (n.href || '').startsWith('#') ? n.href.slice(1) : null).filter(Boolean);
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setActive('#' + e.target.id); });
    }, { rootMargin: '-35% 0px -55% 0px' });
    els.forEach((el) => io.observe(el));
    // the last section can never reach the middle band: at the bottom of the page it is the active one
    const onEnd = () => { if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) setActive('#' + els[els.length - 1].id); };
    window.addEventListener('scroll', onEnd, { passive: true });
    return () => { io.disconnect(); window.removeEventListener('scroll', onEnd); };
  }, [nav]);

  const links = (cls) => nav.map((n, i) => {
    const last = i === nav.length - 1 && nav.length > 2 && T.navLast;
    const isActive = active && n.href === active;
    return (
      <li key={i}>
        <a className={`${T.navLink} ${isActive ? T.navActive : ''} ${last ? T.navLast : ''}`} href={n.href}
           aria-current={isActive ? 'location' : undefined} onClick={() => setOpen(false)}>{n.label}</a>
      </li>
    );
  });

  return (
    <header className={T.header} ref={ref}>
      <div className={`${T.headerIn} ${scrolled ? T.headerScrolled : ''} relative`}>
        <a className={T.brand} href={brand.href || 'index.html'}>
          {brand.img ? <img src={brand.img.src} alt={brand.img.alt} className="h-7 w-auto" /> : null}
          {brand.text}
        </a>
        {nav.length > 0 && (
          <nav aria-label="Main">
            <ul className={`${T.navList} ${T.navDesktop}`}>{links()}</ul>
            <div className={T.navMobile}>
              <button type="button" className={T.summary} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
                {open ? 'Close' : 'Menu'}
              </button>
              {open && <ul id="mobile-nav" className={`${T.navList} flex-col items-stretch ${T.mobilePanel}`}>{links()}</ul>}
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
  return (
    <footer className={T.footer}>
      <div className={T.footerIn}>
        {blocks.map((b, i) => <Block key={i} b={b} dark />)}
      </div>
    </footer>
  );
}
