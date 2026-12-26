// The menu of the new templates: links that do not fit the width go, last first, into a "More" button. The real
// width is measured, again after every resize and when the fonts arrive.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { safeUrl } from './url.js';
import { Img } from './Blocks.jsx';

export default function Nav({ items, active, tooWide }) {
  const [fit, setFit] = useState({ shown: items.length, round: 0 });
  const [open, setOpen] = useState(false);
  const nav = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    const again = () => { setOpen(false); setFit((f) => ({ shown: items.length, round: f.round + 1 })); };
    let width = window.innerWidth; // a phone's address bar changes the height only: nothing to measure then
    const resize = () => { if (window.innerWidth !== width) { width = window.innerWidth; again(); } };
    window.addEventListener('resize', resize);
    document.fonts?.ready.then(again);
    const outside = (e) => { if (!nav.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('click', outside);
    return () => { window.removeEventListener('resize', resize); document.removeEventListener('click', outside); };
  }, [items.length]);
  // one link less until the bar fits (all before the browser paints)
  useLayoutEffect(() => { if (!open && fit.shown > 0 && tooWide(nav.current)) setFit({ ...fit, shown: fit.shown - 1 }); }, [fit]);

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
