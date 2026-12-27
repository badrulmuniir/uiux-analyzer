// Scroll reveal (and Sidebar's curtain). Only what is below the screen when the page is taken over waits, so nothing
// a visitor sees goes away. The attribute is data-mv, which React never touches; base.css gives it a look only when
// motion is wanted. With reduced motion, or without IntersectionObserver, nothing waits at all.
export const motionWanted = () => window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

const BLOCKS = 'main section > :not(span[id], .li, .rows), main .li > article, main .rows > article, footer > *';
const CONTROLS = 'a, button, input, select, textarea, [tabindex]';

// It is set up once the fonts are in: before that the page is not yet as long as it will be.
export function reveal(root) {
  if (!motionWanted() || !('IntersectionObserver' in window)) return undefined;
  let stop;
  let gone = false;
  (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(() => { if (!gone) stop = waitFor(root); }));
  return () => { gone = true; stop?.(); };
}

function waitFor(root) {
  const below = (el) => el.getBoundingClientRect().top > window.innerHeight;
  const curtains = [...root.querySelectorAll('.sbt main .shot')].filter(below);
  const blocks = [...root.querySelectorAll(BLOCKS)].filter((el) => below(el) && !el.matches('.shot, .wide') && !el.querySelector('.sbt .shot'));
  const waiting = new Set([...curtains, ...blocks]);
  const timers = [];
  const show = (el, now) => {
    if (!waiting.delete(el)) return;
    observer.unobserve(el);
    if (now) { el.removeAttribute('data-mv'); return; }
    el.setAttribute('data-mv', `${el.getAttribute('data-mv').split(' ')[0]} in`);
    timers.push(setTimeout(() => el.removeAttribute('data-mv'), 700));
  };
  const all = () => [...waiting].forEach((el) => show(el, true));
  let heard = false;
  // the margin above is endless: what a jump went past counts as seen
  const observer = new IntersectionObserver((entries) => { heard = true; entries.filter((e) => e.isIntersecting).forEach((e) => show(e.target, false)); }, { rootMargin: '1000000px 0px 0px 0px' });
  // a block with a link or a field only fades: a control never moves while someone is aiming at it
  for (const el of waiting) {
    el.setAttribute('data-mv', curtains.includes(el) ? 'curtain' : el.matches(CONTROLS) || el.querySelector(CONTROLS) ? 'fade' : 'rise');
    observer.observe(el);
  }
  timers.push(setTimeout(() => { if (!heard) all(); }, 1500)); // an observer that never reports must not keep text hidden
  const focus = (e) => [...waiting].filter((el) => el.contains(e.target)).forEach((el) => show(el, true));
  document.addEventListener('focusin', focus);
  window.addEventListener('beforeprint', all);
  return () => {
    observer.disconnect();
    timers.forEach(clearTimeout);
    document.removeEventListener('focusin', focus);
    window.removeEventListener('beforeprint', all);
    root.querySelectorAll('[data-mv]').forEach((el) => el.removeAttribute('data-mv'));
  };
}
