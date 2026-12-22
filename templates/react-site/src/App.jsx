import React, { useEffect } from 'react';
import business from './templates/business.js';
import minimal from './templates/minimal.js';
import { TemplateContext } from './theme-context.js';
import { Header, Footer } from './components/Chrome.jsx';
import Section from './components/Section.jsx';

const TEMPLATES = { business, minimal };

export default function App({ content }) {
  const { site = {}, header = { nav: [] }, sections = [], footer = { blocks: [] } } = content;
  const T = TEMPLATES[site.template] || minimal;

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
  }, [T]);

  return (
    <TemplateContext.Provider value={T}>
      <div className={T.page}>
        <a href="#main" className={T.skip}>Skip to content</a>
        <Header header={header} />
        <main id="main" className={T.main}>
          {sections.map((s, i) => <Section key={i} s={s} />)}
        </main>
        <Footer footer={footer} />
      </div>
    </TemplateContext.Provider>
  );
}
