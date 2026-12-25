// Runs inside a theme preview frame: scrolls the whole page ONCE, fading blocks in, then goes back to the top and stops.
// The app page sends { arcwise: 'play', value: true|false } and { arcwise: 'replay' }; the frame answers 'ready' and 'ended'.
// It starts paused until told otherwise. With reduced motion it never scrolls.
addEventListener('load', () => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  const css = document.createElement('style');
  css.textContent = '::-webkit-scrollbar{display:none}html{scrollbar-width:none}.reveal-wait{opacity:1!important;transform:none!important}'
    + '.arc-wait{opacity:0;transform:translateY(16px)}.arc-in{opacity:1;transform:none;transition:opacity .5s ease,transform .5s ease}';
  document.head.appendChild(css);
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:0;bottom:0;height:9px;width:0;background:#BE185D;z-index:99';
  document.body.appendChild(bar);

  const blocks = [...document.querySelectorAll('main section > *, footer')];
  const show = () => blocks.forEach((b) => {
    if (b.classList.contains('arc-wait') && b.getBoundingClientRect().top < innerHeight - 40) { b.classList.remove('arc-wait'); b.classList.add('arc-in'); }
  });
  const hide = () => { if (!reduce) blocks.forEach((b) => { b.classList.remove('arc-in'); b.classList.add('arc-wait'); }); };

  let playing = false, ended = false, pos = 0, hold = 0, last = 0;
  addEventListener('message', (e) => {
    if (e.data?.arcwise === 'play') playing = !!e.data.value;
    if (e.data?.arcwise === 'replay' && !reduce) { ended = false; pos = 0; hold = 0; scrollTo(0, 0); hide(); show(); }
  });
  hide();
  show();
  requestAnimationFrame(function tick(ts) {
    const dt = last ? Math.min(50, ts - last) : 0;
    last = ts;
    if (playing && !ended && !reduce) {
      const total = Math.max(1, root.scrollHeight - innerHeight);
      if (hold > 0) {
        hold -= dt;
        if (hold <= 0) { ended = true; pos = 0; scrollTo(0, 0); parent.postMessage({ arcwise: 'ended' }, '*'); }
      } else {
        pos = Math.min(total, pos + dt * 0.09);
        if (pos >= total) hold = 1800;
        scrollTo(0, pos);
      }
      bar.style.width = `${ended ? 0 : Math.min(100, (pos / total) * 100)}%`;
      show();
    }
    requestAnimationFrame(tick);
  });
  parent.postMessage({ arcwise: 'ready' }, '*');
});
