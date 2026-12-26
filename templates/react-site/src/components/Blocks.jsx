import React, { useId } from 'react';
import { useT } from '../theme-context.js';
import { onlyLinks, plainText } from '../accents.js';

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
        const photo = T.photoCard && it.blocks.some((x) => x.t === 'img');
        const shape = photo ? T.photoCard : T.card;
        return (
          <li key={i} className={T.cardFirst ? `${shape} ${i === 0 && b === T.firstCards ? T.cardFirst : T.cardIdle}` : shape}>
            {it.title && <Tag className={T.h3}><Html html={it.title} /></Tag>}
            {it.blocks.map((x, j) => (photo && x.t === 'p' && plainText(x.html).length <= 24
              ? <p key={j} className={T.tag} dangerouslySetInnerHTML={{ __html: x.html }} />
              : <Block key={j} b={x} />))}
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
        const common = { id, name: f.name || undefined, required: f.required, placeholder: f.label ? f.placeholder || undefined : undefined, autoComplete: f.autocomplete, className: tick ? T.tick : (f.tag === 'textarea' && T.textarea) || T.input };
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
      {b.buttons?.map((x, i) => <button key={i} type="button" className={T.submit}>{x.label}</button>)}
    </form>
  );
}

// scrolls sideways inside its own box on a small screen, so the page does not
function Table({ b }) {
  const T = useT();
  const id = useId();
  const head = b.head || 0, end = b.rows.length - (b.foot || 0);
  const rows = (list, inHead) => list.map((r, i) => (
    <tr key={i}>{r.map((c, j) => {
      const Cell = c.th ? 'th' : 'td';
      // scope as in the source; only a header without one gets the usual default
      const scope = c.th ? c.scope || (inHead || r.every((x) => x.th) ? 'col' : 'row') : undefined;
      return <Cell key={j} scope={scope} colSpan={c.colSpan} rowSpan={c.rowSpan} className={c.th ? (scope === 'row' ? T.rowTh : T.th) : T.td} dangerouslySetInnerHTML={{ __html: c.html }} />;
    })}</tr>
  ));
  return (
    <div className={T.tableWrap} tabIndex={0} role="region" aria-labelledby={b.caption ? id : undefined} aria-label={b.caption ? undefined : 'Table'}>
      <table className={T.table}>
        {b.caption && <caption id={id} className={T.caption || 'text-left font-semibold mb-2'} dangerouslySetInnerHTML={{ __html: b.caption }} />}
        {head > 0 && <thead>{rows(b.rows.slice(0, head), true)}</thead>}
        <tbody>{rows(b.rows.slice(head, end), false)}</tbody>
        {end < b.rows.length && <tfoot>{rows(b.rows.slice(end), false)}</tfoot>}
      </table>
    </div>
  );
}

export function Block({ b, dark, hero }) {
  const T = useT();
  const line = (html, cls) => (T.linkLine && onlyLinks(html) ? `${cls} ${T.linkLine}` : cls);
  switch (b.t) {
    case 'h': {
      // headings that do not start a section (footer, aside, card): same level as in the source
      const Tag = `h${Math.min(Math.max(b.level || 3, 1), 6)}`;
      return <Tag id={b.id} className={dark ? T.footerHeading : b.level > 3 ? T.h4 : T.h3} dangerouslySetInnerHTML={{ __html: b.html }} />;
    }
    case 'p':
      return <p className={line(b.html, hero ? T.heroBody : dark ? 'm-0' : T.p)} dangerouslySetInnerHTML={{ __html: b.html }} />;
    case 'link':
      return <p className={T.linkLine ? `m-0 ${T.linkLine}` : 'm-0'}><a href={b.href} className={dark ? T.footerLink : T.link} dangerouslySetInnerHTML={{ __html: b.html }} /></p>;
    case 'img':
      return (
        <figure className="m-0">
          {b.href ? <a href={b.href}><Img im={b} className={T.img} /></a> : <Img im={b} className={T.img} />}
          {b.caption && <figcaption className={T.figcap} dangerouslySetInnerHTML={{ __html: b.caption }} />}
        </figure>
      );
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return <L className={`${T.list} ${b.ordered ? 'list-decimal' : 'list-disc'}`}>{b.items.map((x, i) => <li key={i} className={line(x, '') || undefined} dangerouslySetInnerHTML={{ __html: x }} />)}</L>;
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
    case 'table': return <Table b={b} />;
    case 'dl':
      return (
        <dl className={T.dl}>
          {b.items.map((x, i) => x.tag === 'dt'
            ? <dt key={i} className={T.dt} dangerouslySetInnerHTML={{ __html: x.html }} />
            : <dd key={i} className={T.dd} dangerouslySetInnerHTML={{ __html: x.html }} />)}
        </dl>
      );
    case 'form': return <Form b={b} />;
    case 'quote': return <blockquote className={T.quote} dangerouslySetInnerHTML={{ __html: b.html }} />;
    case 'pre': return <pre className={T.pre}><code>{b.text}</code></pre>;
    case 'raw': return <div className={T.p} dangerouslySetInnerHTML={{ __html: b.html }} />;
    default: return null;
  }
}
