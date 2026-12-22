// Layer 4 (raw fallback): turn blocks into sanitized HTML ("raw" blocks) so nothing depends on a component.
// Only text the extractor already copied is used. Nothing is written or edited here.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function blockToHtml(b) {
  switch (b.t) {
    case 'p': return `<p>${b.html}</p>`;
    case 'h': { const t = `h${Math.min(Math.max(b.level || 3, 1), 6)}`; return `<${t}${b.id ? ` id="${esc(b.id)}"` : ''}>${b.html}</${t}>`; }
    case 'link': return `<p><a href="${esc(b.href)}">${b.html}</a></p>`;
    case 'img': {
      const im = `<img src="${esc(b.src)}" alt="${esc(b.alt)}">`;
      return `<figure>${b.href ? `<a href="${esc(b.href)}">${im}</a>` : im}${b.caption ? `<figcaption>${b.caption}</figcaption>` : ''}</figure>`;
    }
    case 'list': { const t = b.ordered ? 'ol' : 'ul'; return `<${t}>${b.items.map((x) => `<li>${x}</li>`).join('')}</${t}>`; }
    case 'cards': return b.items.map((it) => `${it.title ? `<h${Math.min(Math.max(it.level || 3, 1), 6)}>${it.title}</h${Math.min(Math.max(it.level || 3, 1), 6)}>` : ''}${it.blocks.map(blockToHtml).join('')}`).join('');
    case 'items': return b.items.map((it) => it.blocks.map(blockToHtml).join('')).join('');
    case 'gallery': return b.images.map(blockToHtml).join('');
    case 'table': return `<table>${b.caption ? `<caption>${b.caption}</caption>` : ''}<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<${c.th ? 'th' : 'td'}>${c.html}</${c.th ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'form': return `<form onsubmit="return false">${b.fields.map((f, i) => {
      const id = f.id || `rf-${i}`;
      const lab = `<label for="${esc(id)}">${esc(f.label)}</label>`;
      let fld;
      if (f.tag === 'textarea') fld = `<textarea id="${esc(id)}" name="${esc(f.name)}"></textarea>`;
      else if (f.tag === 'select') fld = `<select id="${esc(id)}" name="${esc(f.name)}">${(f.options || []).map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>`;
      else fld = `<input id="${esc(id)}" name="${esc(f.name)}" type="${esc(f.type || 'text')}" placeholder="${esc(f.placeholder)}">`;
      return `<div>${lab}${fld}</div>`;
    }).join('')}${b.submit ? `<button type="submit">${esc(b.submit)}</button>` : ''}</form>`;
    case 'quote': return `<blockquote>${b.html}</blockquote>`;
    case 'pre': return `<pre>${esc(b.text)}</pre>`;
    case 'raw': return b.html;
    default: return '';
  }
}

// Replace the blocks of the given section indexes (and the footer when asked) with raw blocks.
export function forceRaw(content, sectionIdx = [], footer = false) {
  const set = new Set(sectionIdx);
  content.sections.forEach((s, i) => {
    if (!set.has(i) || s.blocks.every((b) => b.t === 'raw')) return;
    s.blocks = [{ t: 'raw', html: s.blocks.map(blockToHtml).join('') }];
  });
  if (footer && content.footer?.blocks?.length && !content.footer.blocks.every((b) => b.t === 'raw')) {
    content.footer.blocks = [{ t: 'raw', html: content.footer.blocks.map(blockToHtml).join('') }];
  }
  return content;
}

export const countRaw = (content) =>
  [...content.sections.flatMap((s) => s.blocks), ...(content.footer?.blocks || [])].filter((b) => b.t === 'raw').length;
