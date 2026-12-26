import { useEffect, useRef, useState } from 'react';

const HOME = ['index.html', './', '#', '#top'];

// menu state and the active link, the same for every template
export function useHeader({ brand = {}, nav = [] }) {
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
      // a link to the first section (no section above it) counts as Home
      if (y < 8) cur = targets.find((t) => isHome(t.href)) || targets.find((t) => t.top < 88);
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
