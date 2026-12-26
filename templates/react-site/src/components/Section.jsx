import React from 'react';
import { useT } from '../theme-context.js';
import { Block, Html } from './Blocks.jsx';
import { isChipBlock, isShort } from '../accents.js';

// ids the source page had on wrappers around this content, so that #links still reach it
const anchors = (s) => (s.anchors || []).map((id) => <span key={id} id={id} />);

const H = { 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4', 5: 'h5', 6: 'h6' };

// Sidebar template, first section: a short first paragraph is set large and grey, links become a row of chips.
// Tags and order stay as in the source; only the classes differ.
function HeroBlocks({ s }) {
  const T = useT();
  const chip = (link, key) => <a key={key} data-chip="" href={link.href} className={link === T.firstChip ? `${T.chipFirst} arc-btn` : T.chip} dangerouslySetInnerHTML={{ __html: link.html }} />;
  const out = [];
  let row = s.cta ? [chip(s.cta, 'cta')] : [];
  const flush = () => { if (row.length) out.push(<div key={`row-${out.length}`} className={T.chipRow}>{row}</div>); row = []; };
  s.blocks.forEach((b, i) => {
    if (i === 0 && b.t === 'p' && isShort(b.html)) { out.push(<p key={i} className={T.lead} dangerouslySetInnerHTML={{ __html: b.html }} />); return; }
    // Pill: a wide picture in the first section is the big 16:7 picture (a small one is never stretched or cropped)
    if (T.heroPicture && b.t === 'img' && b.width >= 800) { flush(); out.push(<div key={i} className={T.heroPicture}><Block b={b} /></div>); return; }
    if (!isChipBlock(b)) { flush(); out.push(<Block key={i} b={b} hero />); return; }
    const parts = b.t === 'link' ? [b] : b.items.map((it) => it.blocks[0]);
    parts.forEach((x, j) => row.push(x.t === 'link' ? chip(x, `${i}-${j}`) : <p key={`${i}-${j}`} className={T.chipText} dangerouslySetInnerHTML={{ __html: x.html }} />));
  });
  flush();
  return out;
}

export default function Section({ s }) {
  const T = useT();
  const Tag = H[s.level] || 'h2';
  if (s === T.heroSection) {
    return (
      <section className={T.hero} id={s.type === 'hero' ? undefined : s.id || undefined} aria-labelledby={s.type === 'hero' ? s.id || undefined : undefined}>
        {anchors(s)}
        {s.lead?.map((b, i) => (T.heroPicture && b.t === 'img' && b.width >= 800
          ? <div key={`lead-${i}`} className={`${T.heroPicture} !mt-0 mb-10`}><Block b={b} /></div>
          : <Block key={`lead-${i}`} b={b} />))}
        {s.title && <Tag id={s.type === 'hero' ? s.id || undefined : undefined} className={T.heroTitle}><Html html={s.title} /></Tag>}
        <HeroBlocks s={s} />
      </section>
    );
  }
  if (s.type === 'hero') {
    return (
      <section className={`${T.hero} ${T.reveal}`} aria-labelledby={s.id || undefined}>
        {anchors(s)}
        {s.lead?.map((b, i) => <Block key={`lead-${i}`} b={b} />)}
        <Tag id={s.id || undefined} className={T.heroTitle}><Html html={s.title} /></Tag>
        {s.blocks.map((b, i) => <Block key={i} b={b} hero />)}
        {s.cta && <a href={s.cta.href} className={`${T.button} arc-btn`}><Html html={s.cta.html} inline /></a>}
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
