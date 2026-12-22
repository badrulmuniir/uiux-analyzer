import React, { useId } from 'react';
import { useT } from '../theme-context.js';

// html comes from the extractor: only a, strong, em, br etc. No class, style or scripts.
export function Html({ html, inline }) {
  return <span dangerouslySetInnerHTML={{ __html: html || '' }} />;
}

function linkify(html, dark) {
  return html;
}

// width and height reserve the space, so nothing jumps when the picture arrives
export function Img({ im, className }) {
  return <img src={im.src} alt={im.alt} width={im.width} height={im.height} loading={im.lazy ? 'lazy' : undefined} decoding="async" className={className} />;
}

function Cards({ b }) {
  const T = useT();
  return (
    <ul className={T.grid}>
      {b.items.map((it, i) => {
        const Tag = `h${Math.min(Math.max(it.level || 3, 1), 6)}`;
        return (
          <li key={i} className={T.card}>
            {it.title && <Tag className={T.h3}><Html html={it.title} /></Tag>}
            {it.blocks.map((x, j) => <Block key={j} b={x} />)}
          </li>
        );
      })}
    </ul>
  );
}

function Form({ b }) {
  const T = useT();
  const uid = useId(); // two forms must not share the generated ids
  return (
    <form className={T.form} method="post" onSubmit={(e) => e.preventDefault()} noValidate>
      {b.fields.map((f, i) => {
        const id = f.id || `${uid}-${i}`;
        const tick = f.type === 'checkbox' || f.type === 'radio';
        // No label in the source: show text the source already has (its placeholder, or a select's first option) as the label. Nothing is invented.
        const text = f.label || f.placeholder || (f.tag === 'select' && f.options?.[0]?.label) || '';
        const common = { id, name: f.name || undefined, required: f.required, placeholder: f.label ? f.placeholder || undefined : undefined, autoComplete: f.autocomplete, className: tick ? T.tick : T.input };
        let field;
        if (f.tag === 'textarea') field = <textarea {...common} rows={f.rows || 5} />;
        else if (f.tag === 'select') field = <select {...common}>{(f.options || []).map((o, k) => <option key={k} value={o.value}>{o.label}</option>)}</select>;
        else field = <input {...common} type={f.type || 'text'} defaultValue={f.value} defaultChecked={f.checked} />;
        const label = text ? <label htmlFor={id} className={tick ? T.tickLabel : T.label}>{text}{f.required ? <span aria-hidden="true"> *</span> : null}</label> : null;
        return tick
          ? <div key={i} className={T.tickRow}>{field}{label}</div>
          : <div key={i}>{label}{field}</div>;
      })}
      {b.submit && <button type="submit" className={T.submit}>{b.submit}</button>}
    </form>
  );
}

export function Block({ b, dark, hero }) {
  const T = useT();
  switch (b.t) {
    case 'h': {
      // headings that do not start a section (footer, aside, card): same level as in the source
      const Tag = `h${Math.min(Math.max(b.level || 3, 1), 6)}`;
      return <Tag id={b.id} className={dark ? T.footerHeading : b.level > 3 ? T.h4 : T.h3} dangerouslySetInnerHTML={{ __html: b.html }} />;
    }
    case 'p':
      return <p className={hero ? T.heroBody : dark ? 'm-0' : T.p} dangerouslySetInnerHTML={{ __html: b.html }} />;
    case 'link':
      return <p className="m-0"><a href={b.href} className={dark ? T.footerLink : T.link} dangerouslySetInnerHTML={{ __html: b.html }} /></p>;
    case 'img':
      return (
        <figure className="m-0">
          {b.href ? <a href={b.href}><Img im={b} className={T.img} /></a> : <Img im={b} className={T.img} />}
          {b.caption && <figcaption className={T.figcap} dangerouslySetInnerHTML={{ __html: b.caption }} />}
        </figure>
      );
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return <L className={`${T.list} ${b.ordered ? 'list-decimal' : 'list-disc'}`}>{b.items.map((x, i) => <li key={i} dangerouslySetInnerHTML={{ __html: x }} />)}</L>;
    }
    case 'cards': return <Cards b={b} />;
    case 'items':
      return (
        <ul className={T.items}>
          {b.items.map((it, i) => <li key={i} className={T.item}>{it.blocks.map((x, j) => <Block key={j} b={x} />)}</li>)}
        </ul>
      );
    case 'gallery':
      return <div className={T.gallery}>{b.images.map((im, i) => <Block key={i} b={{ ...im, t: 'img' }} />)}</div>;
    case 'media':
      return (
        <div className={T.media}>
          <div className={b.imageFirst ? '' : 'md:order-2'}><Block b={b.image} /></div>
          <div>{b.blocks.map((x, j) => <Block key={j} b={x} />)}</div>
        </div>
      );
    case 'table':
      return (
        <div className={T.tableWrap} tabIndex={0} role="region" aria-label={b.caption ? undefined : 'Table'}>
          <table className={T.table}>
            {b.caption && <caption className="text-left font-semibold mb-2" dangerouslySetInnerHTML={{ __html: b.caption }} />}
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>{r.map((c, j) => c.th
                  ? <th key={j} scope={i === 0 ? 'col' : 'row'} className={T.th} dangerouslySetInnerHTML={{ __html: c.html }} />
                  : <td key={j} className={T.td} dangerouslySetInnerHTML={{ __html: c.html }} />)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'form': return <Form b={b} />;
    case 'quote': return <blockquote className={T.quote} dangerouslySetInnerHTML={{ __html: b.html }} />;
    case 'pre': return <pre className={T.pre}><code>{b.text}</code></pre>;
    case 'raw': return <div className={T.p} dangerouslySetInnerHTML={{ __html: b.html }} />;
    default: return null;
  }
}
