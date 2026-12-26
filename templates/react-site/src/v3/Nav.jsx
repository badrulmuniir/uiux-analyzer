// The menu of the new templates: links that do not fit the width go, last first, into a "More" button. The real
// width is measured, again after every resize and when the fonts arrive.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { safeUrl } from './url.js';
import { Img } from './Blocks.jsx';

export default function Nav({ items, active, tooWide, small, setSmall }) {
  const [fit, setFit] = useState({ shown: items.length, round: 0 });
  const [open, setOpen] = useState(false);
  const nav = useRef(null);
  const button = useRef(null);
  // fonts that arrive change every width; an open "More" is not closed for that, the menu is measured once it closes
  const stale = useRef(false);
  const [arrived, setArrived] = useState(0);

  useEffect(() => {
    const again = () => { setOpen(false); setSmall(false); setFit((f) => ({ shown: items.length, round: f.round + 1 })); };
    let width = window.innerWidth; // a phone's address bar changes the height only: nothing to measure then
    const resize = () => { if (window.innerWidth !== width) { width = window.innerWidth; again(); } };
    window.addEventListener('resize', resize);
    const fonts = () => { stale.current = true; setArrived((n) => n + 1); };
    document.fonts?.ready.then(fonts);
    document.fonts?.addEventListener('loadingdone', fonts);
    const outside = (e) => { if (!nav.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('click', outside);
    return () => { window.removeEventListener('resize', resize); document.fonts?.removeEventListener('loadingdone', fonts); document.removeEventListener('click', outside); };
  }, [items.length]);
  useEffect(() => {
    if (!stale.current || open) return;
    stale.current = false;
    setSmall(false);
    setFit((f) => ({ shown: items.length, round: f.round + 1 }));
  }, [arrived, open]);
  // One link less until the bar fits (all before the browser paints). Only when the site name does not fit on one
  // line even beside "More" alone is it set small, and the links are tried again.
  useLayoutEffect(() => {
    if (open || !tooWide(nav.current)) return;
    if (fit.shown > 0) setFit({ ...fit, shown: fit.shown - 1 });
    else if (!small) { setSmall(true); setFit({ ...fit, shown: items.length }); }
  }, [fit, small]);

  const link = (x, i) => {
    const href = safeUrl(x.href);
    const inner = x.img ? <Img im={x.img} /> : x.label;
    if (x.href === null || href === undefined) return <span key={i} className="nl">{inner}</span>;
    return <a key={i} className="nl" data-action={x.action ? '' : undefined} href={href} aria-label={x.ariaLabel} aria-current={!x.action && active && x.href === active ? 'location' : undefined} onClick={() => setOpen(false)}>{inner}</a>;
  };
  const rest = items.slice(fit.shown);
  const marked = rest.some((x) => !x.action && active && x.href === active);
  const close = (e) => { if (e.key === 'Escape' && open) { setOpen(false); button.current.focus(); } };

  return (
    <nav aria-label="Main" ref={nav} onKeyDown={close}>
      {items.slice(0, fit.shown).map(link)}
      {rest.length > 0 && (
        <div className={marked ? 'mo-w on' : 'mo-w'}>
          <button type="button" ref={button} className="mo-b" data-more="" aria-expanded={open} aria-controls="more-links" onClick={() => setOpen((v) => !v)}>More</button>
          <div id="more-links" className="mo-l" hidden={!open}>{rest.map((x, i) => link(x, fit.shown + i))}</div>
        </div>
      )}
    </nav>
  );
}
