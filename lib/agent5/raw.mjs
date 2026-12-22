// Layer 4 (raw fallback): turn blocks into sanitized HTML ("raw" blocks) so nothing depends on a component.
// Only text the extractor already copied is used. Nothing is written or edited here.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function blockToHtml(b) {
  switch (b.t) {
    case 'p': return `<p>${b.html}</p>`;
    case 'h': { const t = `h${Math.min(Math.max(b.level || 3, 1), 6)}`; return `<${t}${b.id ? ` id="${esc(b.id)}"` : ''}>${b.html}</${t}>`; }
    case 'link': return `<p><a href="${esc(b.href)}">${b.html}</a></p>`;
    case 'img': {
      const im = `<img src="${esc(b.src)}" alt="${esc(b.alt)}"${b.width ? ` width="${b.width}" height="${b.height}"` : ''}${b.lazy ? ' loading="lazy"' : ''}>`;
      return `<figure>${b.href ? `<a href="${esc(b.href)}">${im}</a>` : im}${b.caption ? `<figcaption>${b.caption}</figcaption>` : ''}</figure>`;
    }
    case 'list': { const t = b.ordered ? 'ol' : 'ul'; return `<${t}>${b.items.map((x) => `<li>${x}</li>`).join('')}</${t}>`; }
    case 'cards': return b.items.map((it) => `${it.title ? `<h${Math.min(Math.max(it.level || 3, 1), 6)}>${it.title}</h${Math.min(Math.max(it.level || 3, 1), 6)}>` : ''}${it.blocks.map(blockToHtml).join('')}`).join('');
    case 'items': return b.items.map((it) => it.blocks.map(blockToHtml).join('')).join('');
    case 'gallery': return b.images.map((im) => blockToHtml({ ...im, t: 'img' })).join('');
    case 'media': return [b.image, ...b.blocks].map(blockToHtml).join('');
    case 'table': return `<table>${b.caption ? `<caption>${b.caption}</caption>` : ''}<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<${c.th ? 'th' : 'td'}>${c.html}</${c.th ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'quote': return `<blockquote>${b.html}</blockquote>`;
    case 'pre': return `<pre>${esc(b.text)}</pre>`;
    case 'raw': return b.html;
    default: return '';
  }
}

// a form is never made raw: an HTML string would lose its component (borders, button, required marks)
export const hasForm = (b) => !!b && typeof b === 'object' && (b.t === 'form' || Object.values(b).some(hasForm));

// every run of other blocks becomes one raw block; forms (and blocks that contain one) stay where they are
export function rawBlocks(blocks) {
  const out = [];
  let run = [];
  const flush = () => { if (run.length) out.push(run.length === 1 && run[0].t === 'raw' ? run[0] : { t: 'raw', html: run.map(blockToHtml).join('') }); run = []; };
  for (const b of blocks) {
    if (hasForm(b)) { flush(); out.push(b); } else run.push(b);
  }
  flush();
  return out;
}

// Replace the blocks of the given section indexes (and the footer when asked) with raw blocks.
export function forceRaw(content, sectionIdx = [], footer = false) {
  const set = new Set(sectionIdx);
  content.sections.forEach((s, i) => { if (set.has(i)) s.blocks = rawBlocks(s.blocks); });
  if (footer && content.footer?.blocks?.length) content.footer.blocks = rawBlocks(content.footer.blocks);
  return content;
}

export const countRaw = (content) =>
  [...content.sections.flatMap((s) => s.blocks), ...(content.footer?.blocks || [])].filter((b) => b.t === 'raw').length;
