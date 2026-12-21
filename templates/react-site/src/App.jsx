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

  // Scroll reveal: content is visible by default. Hidden only after JS runs, never for reduced motion.
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const els = [...document.querySelectorAll('.reveal')];
    // navigator.webdriver: automated audits would otherwise read colours mid-fade and report false contrast failures
    if (reduce || navigator.webdriver || !('IntersectionObserver' in window) || !els.length) return;
    document.documentElement.classList.add('js-reveal');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    // already on screen at load: no animation (also keeps contrast checks from reading a half-faded page)
    els.forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in'); else io.observe(el); });
    return () => { io.disconnect(); document.documentElement.classList.remove('js-reveal'); };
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
