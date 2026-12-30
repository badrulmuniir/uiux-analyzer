// The page is hidden until React takes over (index.html). If a script fails, or React has not started after 3 seconds,
// the pre-rendered page is shown as it is, with the menu wrapped as it is without JavaScript. A file of its own,
// because a page may forbid scripts written inside it.
(function () {
  var plain = function () { document.documentElement.setAttribute('data-plain', ''); };
  var root = function (name) { var r = document.getElementById('root'); return !!r && r.hasAttribute(name); };
  // a script that cannot be loaded, or one that throws, before the page is taken over (a missing picture is neither)
  addEventListener('error', function (e) { if ((e.target === window || e.target.tagName === 'SCRIPT') && !root('data-ready')) plain(); }, true);
  setTimeout(function () { if (!root('data-started')) plain(); }, 3000);
})();
