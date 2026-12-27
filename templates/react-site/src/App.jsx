import React, { useEffect } from 'react';
import business from './templates/business.js';
import minimal from './templates/minimal.js';
import sidebar from './templates/sidebar.js';
import pill from './templates/pill.js';
import { firstAccents } from './accents.js';
import { TemplateContext } from './theme-context.js';
import { Header, Footer } from './components/Chrome.jsx';
import Section from './components/Section.jsx';
import Floatbar from './v3/Floatbar.jsx';
import Sidebar from './v3/Sidebar.jsx';
import BigName from './v3/BigName.jsx';

const TEMPLATES = { business, minimal, sidebar, pill };

export default function App({ content }) {
  const { site = {}, header = { nav: [] }, sections = [], footer = { blocks: [] } } = content;
  const base = Object.hasOwn(TEMPLATES, site.template) ? TEMPLATES[site.template] : minimal; // unknown value: minimal
  // the sidebar and pill templates put the brand colour on one button and one card: find which
  const T = base.linkHeader || base.sidebar ? { ...base, ...firstAccents(sections) } : base;

  useEffect(() => {
    document.documentElement.lang = site.lang || 'en';
    if (site.title) document.title = site.title;
  }, [site.lang, site.title]);

  // Scroll reveal. Content is visible by default; only sections still below the fold wait for their fade-in.
  // Each is revealed once and never hidden again, and a timer reveals all of them if the observer does not fire.
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) return;
    const waiting = [...document.querySelectorAll('.reveal')].filter((el) => el.getBoundingClientRect().top >= window.innerHeight);
    if (!waiting.length) return;
    let io;
    const reveal = (el) => { el.classList.add('reveal-in'); el.classList.remove('reveal-wait'); io?.unobserve(el); };
    const revealAll = () => waiting.forEach(reveal);
    io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) reveal(e.target); }), { threshold: 0 });
    waiting.forEach((el) => { el.classList.add('reveal-wait'); io.observe(el); });
    const timer = setTimeout(revealAll, 1500);
    window.addEventListener('beforeprint', revealAll);
    return () => { clearTimeout(timer); window.removeEventListener('beforeprint', revealAll); revealAll(); io.disconnect(); };
  }, [base]);

  if (site.template === 'floatbar') return <Floatbar content={content} />;
  if (site.template === 'sidebar') return <Sidebar content={content} />;
  if (site.template === 'bigname') return <BigName content={content} />;

  const skip = <a href="#main" className={T.skip}>Skip to content</a>;
  const body = (
    <main id="main" className={T.main}>
      {sections.map((s, i) => <Section key={i} s={s} />)}
    </main>
  );
  return (
    <TemplateContext.Provider value={T}>
      <div className={T.page}>
        {skip}
        {T.sidebar ? (
          <div className={T.shell}>
            <Header header={header} />
            <div className={T.column}>
              {body}
              <Footer footer={footer} />
            </div>
          </div>
        ) : T.container ? (
          <div className={T.container}>
            <Header header={header} />
            {body}
            <Footer footer={footer} />
          </div>
        ) : (
          <>
            <Header header={header} />
            {body}
            <Footer footer={footer} />
          </>
        )}
      </div>
    </TemplateContext.Provider>
  );
}
