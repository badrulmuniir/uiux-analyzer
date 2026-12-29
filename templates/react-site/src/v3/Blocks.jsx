// Every block the extractor can give, as plain readable content. The templates lay out some of them their own way;
// what they do not lay out comes here, so nothing is left out.
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import Rich from './Rich.jsx';
import { safeUrl } from './url.js';

export const plain = (html) => String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, ' ').trim();
const level = (n, fallback = 3) => `h${Math.min(Math.max(n || fallback, 1), 6)}`;
// a long heading is set smaller: up to 30 letters full size, up to 55 at 72%, longer at 52%
const scale = (html) => { const n = plain(html).length; return n <= 30 ? 1 : n <= 55 ? 0.72 : 0.52; };

export function Heading({ n, html, id, className }) {
  const Tag = level(n, 2);
  return <Tag id={id} className={className} style={{ '--q': scale(html) }}><Rich html={html} /></Tag>;
}

// A picture whose file is not in the upload draws no box: screen readers keep its description, which is also
// written out as text.
export function Img({ im, className }) {
  const src = safeUrl(im.src, { image: true });
  if (im.missing || !src) {
    return <>{<img className="gone" src={src} alt={im.alt || ''} />}{im.alt ? <span className="alt" aria-hidden="true">{im.alt}</span> : null}</>;
  }
  return <img className={className} src={src} alt={im.alt} width={im.width} height={im.height} loading={im.lazy ? 'lazy' : undefined} decoding="async" />;
}

export function Linked({ href, children }) {
  const to = safeUrl(href);
  return to === undefined ? children : <a href={to}>{children}</a>;
}

function Figure({ im }) {
  // a missing picture without a caption has nothing to show: no figure around it
  if (im.missing && !im.caption) return <Linked href={im.href}><Img im={im} /></Linked>;
  return (
    <figure>
      <Linked href={im.href}><Img im={im} /></Linked>
      {im.caption && <figcaption><Rich html={im.caption} /></figcaption>}
    </figure>
  );
}

const NUMBER = /^\s*(?:[$€£¥]|RM|MYR|USD)?\s*[-+]?\d[\d.,:]*\s*(?:%|[ap]\.?m\.?)?\s*$/i;
export const columns = (b) => Math.max(0, ...b.rows.map((r) => r.reduce((n, c) => n + (c.colSpan || 1), 0)));

export function Table({ b, label }) {
  const id = useId();
  const head = b.head || 0, end = b.rows.length - (b.foot || 0);
  const wide = columns(b) > 3;
  const body = b.rows.slice(head, end);
  // the column each cell stands in, spans counted
  const taken = new Set();
  const column = new Map();
  b.rows.forEach((r, y) => {
    let x = 0;
    for (const c of r) {
      while (taken.has(`${y}:${x}`)) x++;
      column.set(c, x);
      for (let dy = 0; dy < (c.rowSpan || 1); dy++) for (let dx = 0; dx < (c.colSpan || 1); dx++) taken.add(`${y + dy}:${x + dx}`);
      x += c.colSpan || 1;
    }
  });
  // one alignment for a whole column, header included: right when most of its cells are numbers
  const right = new Set(Array.from({ length: columns(b) }, (_, i) => i).filter((i) => {
    const cells = body.flatMap((r) => r.filter((c) => column.get(c) === i && !c.th && plain(c.html)));
    return cells.filter((c) => NUMBER.test(plain(c.html))).length * 2 > cells.length;
  }));
  const rows = (list, inHead) => list.map((r, i) => (
    <tr key={i}>{r.map((c, j) => {
      const Cell = c.th ? 'th' : 'td';
      // scope as in the source; only a header without one gets the usual default
      const scope = c.th ? c.scope || (inHead || r.every((x) => x.th) ? 'col' : 'row') : undefined;
      const cls = [right.has(column.get(c)) && 'r', !c.th && NUMBER.test(plain(c.html)) && 'num'].filter(Boolean).join(' ') || undefined;
      return <Cell key={j} scope={scope} colSpan={c.colSpan} rowSpan={c.rowSpan} className={cls}><Rich html={c.html} /></Cell>;
    })}</tr>
  ));
  const table = (
    <table className={wide ? 'wd' : undefined}>
      {b.caption && <caption id={id}><Rich html={b.caption} /></caption>}
      {head > 0 && <thead>{rows(b.rows.slice(0, head), true)}</thead>}
      <tbody>{rows(body, false)}</tbody>
      {end < b.rows.length && <tfoot>{rows(b.rows.slice(end), false)}</tfoot>}
    </table>
  );
  return <ScrollBox wide={wide} name={b.caption ? { 'aria-labelledby': id } : { 'aria-label': label || 'Table' }}>{table}</ScrollBox>;
}

// A table that does not fit scrolls sideways as a whole, in a box that takes keyboard focus, has a name and shows an
// edge while there is more to the right. A table with more than 3 columns is such a box from the start.
function ScrollBox({ wide, name, children }) {
  const box = useRef(null);
  const [state, setState] = useState({ over: false, more: false });
  useLayoutEffect(() => {
    const el = box.current;
    const check = () => {
      const over = el.scrollWidth > el.clientWidth + 1;
      const more = over && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setState((s) => (s.over === over && s.more === more ? s : { over, more }));
    };
    check();
    const sizes = new ResizeObserver(check);
    sizes.observe(el);
    sizes.observe(el.firstElementChild);
    el.addEventListener('scroll', check, { passive: true });
    return () => { sizes.disconnect(); el.removeEventListener('scroll', check); };
  }, []);
  const region = wide || state.over ? { role: 'region', tabIndex: 0, ...name } : {};
  return (
    <div className={['tbox', state.over && 'over', state.more && 'more'].filter(Boolean).join(' ')}>
      <div className="tw" ref={box} {...region}>{children}</div>
    </div>
  );
}

export function Form({ b }) {
  const uid = useId(); // two forms must not share the generated ids
  return (
    <form method="post" onSubmit={(e) => e.preventDefault()} noValidate>
      {b.fields.map((f, i) => {
        const id = f.id || `${uid}-${i}`;
        const tick = f.type === 'checkbox' || f.type === 'radio';
        // No label in the source: show text the source already has (placeholder, first option). Nothing is invented.
        const text = f.label || f.placeholder || (f.tag === 'select' && f.options?.[0]?.label) || '';
        const common = { id, name: f.name || undefined, required: f.required, placeholder: f.label ? f.placeholder || undefined : undefined, autoComplete: f.autocomplete, className: tick ? 'tick' : undefined };
        let field;
        if (f.tag === 'textarea') field = <textarea {...common} rows={f.rows || 4} />;
        else if (f.tag === 'select') field = <select {...common}>{(f.options || []).map((o, k) => <option key={k} value={o.value}>{o.label}</option>)}</select>;
        else field = <input {...common} type={f.type || 'text'} defaultValue={f.value} defaultChecked={f.checked} />;
        const label = text ? <label htmlFor={id}>{text}{f.required ? <span aria-hidden="true"> *</span> : null}</label> : null;
        return tick ? <div key={i} className="tickrow">{field}{label}</div> : <div key={i} className="field">{label}{field}</div>;
      })}
      {b.submit && <button type="submit">{b.submit}</button>}
      {b.buttons?.map((x, i) => <button key={i} type="button">{x.label}</button>)}
    </form>
  );
}

export function Block({ b, label }) {
  switch (b.t) {
    case 'p': return <p className={b.address ? 'addr' : undefined}><Rich html={b.html} /></p>;
    case 'h': { const Tag = level(b.level); return <Tag id={b.id} className="sub"><Rich html={b.html} /></Tag>; }
    case 'link': return <p><Linked href={b.href}><Rich html={b.html} /></Linked></p>;
    case 'img': return <Figure im={b} />;
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return <L>{b.items.map((x, i) => <li key={i}><Rich html={x} /></li>)}</L>;
    }
    case 'cards': return (
      <div className="stack">{b.items.map((it, i) => {
        const Tag = level(it.level);
        return <article key={i}>{it.title && <Tag className="sub"><Rich html={it.title} /></Tag>}<Blocks blocks={it.blocks} label={label} /></article>;
      })}</div>
    );
    case 'items': { // list: the source's own list (it keeps its bullets or numbers); else repeated boxes
      const L = b.ordered ? 'ol' : 'ul';
      return <L className={b.list ? undefined : 'items'}>{b.items.map((it, i) => <li key={i}><Blocks blocks={it.blocks} label={label} /></li>)}</L>;
    }
    case 'gallery': { // figure: the source wrapped its pictures in one figure of their own
      const Box = b.figure ? 'figure' : 'div';
      return <Box className="gal">{b.images.map((im, i) => <Figure key={i} im={im} />)}{b.caption && <figcaption style={{ gridColumn: '1 / -1' }}><Rich html={b.caption} /></figcaption>}</Box>;
    }
    case 'media': return (
      <div className="media">
        <div className={b.imageFirst ? undefined : 'last'}><Block b={b.image} /></div>
        <div className="stack"><Blocks blocks={b.blocks} label={label} /></div>
      </div>
    );
    case 'table': return <Table b={b} label={label} />;
    case 'dl': return <dl>{b.items.map((x, i) => (x.tag === 'dt' ? <dt key={i}><Rich html={x.html} /></dt> : <dd key={i}><Rich html={x.html} /></dd>))}</dl>;
    case 'form': return <Form b={b} />;
    case 'quote': return <blockquote><Rich html={b.html} /></blockquote>;
    case 'pre': return <pre><code>{b.text}</code></pre>;
    default: return b.html ? <div className="stack"><Rich html={b.html} /></div> : b.text ? <p>{b.text}</p> : null;
  }
}

export const Blocks = ({ blocks = [], label }) => blocks.map((b, i) => <Block key={i} b={b} label={label} />);
