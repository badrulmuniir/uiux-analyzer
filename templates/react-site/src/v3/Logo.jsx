import React, { useLayoutEffect, useRef } from 'react';
import { Img } from './Blocks.jsx';
import { safeUrl } from './url.js';

// Logo and site name. The link says what it said on the source page: where the logo has its own description that is
// not the name, the name stands beside the link, not in it.
export default function Logo({ brand, name, small, fit }) {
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
    el.style.fontSize = '';
    // a narrow column (Sidebar): a name is made smaller before any of its words is broken
    if (fit) {
      for (let size = parseFloat(getComputedStyle(el).fontSize); size > 14 && el.scrollWidth > el.parentElement.clientWidth + 1; size--) el.style.fontSize = `${size - 1}px`;
    }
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
