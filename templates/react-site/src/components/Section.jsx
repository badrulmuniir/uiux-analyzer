import React from 'react';
import { useT } from '../theme-context.js';
import { Block, Html } from './Blocks.jsx';

// ids the source page had on wrappers around this content, so that #links still reach it
const anchors = (s) => (s.anchors || []).map((id) => <span key={id} id={id} />);

const H = { 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4', 5: 'h5', 6: 'h6' };

export default function Section({ s }) {
  const T = useT();
  const Tag = H[s.level] || 'h2';
  if (s.type === 'hero') {
    return (
      <section className={`${T.hero} ${T.reveal}`} aria-labelledby={s.id || undefined}>
        {anchors(s)}
        {s.lead?.map((b, i) => <Block key={`lead-${i}`} b={b} />)}
        <Tag id={s.id || undefined} className={T.heroTitle}><Html html={s.title} /></Tag>
        {s.blocks.map((b, i) => <Block key={i} b={b} hero />)}
        {s.cta && <a href={s.cta.href} className={T.button}><Html html={s.cta.html} inline /></a>}
      </section>
    );
  }
  return (
    <section className={`${T.section} ${T.reveal}`} id={s.id || undefined}>
      {anchors(s)}
      {s.title && <Tag className={T.h2}><Html html={s.title} inline /></Tag>}
      {s.blocks.map((b, i) => <Block key={i} b={b} />)}
    </section>
  );
}
