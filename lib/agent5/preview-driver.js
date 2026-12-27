// Runs inside a theme preview frame. Two modes:
//   gallery (default): scrolls the whole page and loops (1.8s at the bottom). Paused until the app page sends
//                      { arcwise: 'play', value: true|false }. The app says true under reduced motion only when
//                      the user has pressed "Play previews".
//   full (?full):      the user scrolls; each block fades in once when it comes into view.
// ?colours= and ?font= show the page in another colour set or font set (ARC_LOOKS is put in front by the build).
// With reduced motion nothing moves by itself and everything is visible. The frame tells the app 'ready' and 'escape'.
// at once, not on load: the page's own script has not run yet, so it measures the menu and the name with this look
for (const [kind, sets] of Object.entries(ARC_LOOKS)) {
  const set = sets[new URLSearchParams(location.search).get(kind)];
  for (const [name, value] of Object.entries(set || {})) document.documentElement.style.setProperty(`--${name}`, value);
}

addEventListener('load', () => {
  const full = new URLSearchParams(location.search).has('full');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const css = document.createElement('style');
  // the site's own reveal is switched off here: the preview has its own
  css.textContent = '[data-mv],[data-mv] img{opacity:1!important;translate:none!important;clip-path:none!important}.arc-wait{opacity:0;transform:translateY(16px)}.arc-in{opacity:1;transform:none;transition:opacity .5s ease,transform .5s ease}'
    + (full ? '' : '::-webkit-scrollbar{display:none}html{scrollbar-width:none;scroll-behavior:auto!important}');
  document.head.appendChild(css);

  // a preview scrolls by itself: load every picture now, or it arrives after it has gone past
  document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });

  const blocks = [...document.querySelectorAll('main section > *, footer')];
  const reveal = (b, i) => {
    if (!b.classList.contains('arc-wait')) return;
    b.style.transitionDelay = `${Math.min(i, 4) * 80}ms`; // stagger blocks that arrive together
    b.classList.remove('arc-wait');
    b.classList.add('arc-in');
  };
  const show = () => blocks.filter((b) => b.classList.contains('arc-wait') && b.getBoundingClientRect().top < innerHeight - 40).forEach(reveal);
  const hide = () => { if (!reduce) blocks.forEach((b) => { b.classList.remove('arc-in'); b.classList.add('arc-wait'); }); };

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('header [aria-expanded="true"]')) parent.postMessage({ arcwise: 'escape' }, '*');
  });
  // a preview stays on its own page: in-page links scroll, every other link does nothing
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && !a.getAttribute('href').startsWith('#')) e.preventDefault(); });

  if (full) {
    if (!reduce && 'IntersectionObserver' in window) {
      hide();
      const io = new IntersectionObserver((entries) => entries.filter((x) => x.isIntersecting).forEach((x, i) => { reveal(x.target, i); io.unobserve(x.target); }));
      blocks.forEach((b) => io.observe(b));
    }
  } else {
    let playing = false, pos = 0, hold = 0, last = 0;
    addEventListener('message', (e) => { if (e.data?.arcwise === 'play') playing = !!e.data.value; });
    hide();
    show();
    requestAnimationFrame(function tick(ts) {
      const dt = last ? Math.min(50, ts - last) : 0;
      last = ts;
      if (playing) {
        if (hold > 0) {
          hold -= dt;
          if (hold <= 0) { pos = 0; scrollTo(0, 0); hide(); }
        } else {
          const total = Math.max(1, root.scrollHeight - innerHeight);
          pos = Math.min(total, pos + dt * 0.07);
          if (pos >= total) hold = 1800;
          scrollTo(0, pos);
        }
        show();
      }
      requestAnimationFrame(tick);
    });
  }
  parent.postMessage({ arcwise: 'ready' }, '*');
});
