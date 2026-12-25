// Sidebar template: which section is the "hero", and which button and card carry the brand colour.
export const plainText = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, ' ').trim();
export const isShort = (html) => plainText(html).length <= 80;

// a single link, or a row of single links (and short words next to them, such as a link that had no target)
export function isChipBlock(b) {
  if (b.t === 'link') return true;
  return b.t === 'items' && b.items.every((it) => it.blocks.length === 1 && (it.blocks[0].t === 'link' || (it.blocks[0].t === 'p' && plainText(it.blocks[0].html).length <= 40)))
    && b.items.some((it) => it.blocks[0].t === 'link');
}

export function firstAccents(sections) {
  const heroSection = sections.find((s) => s.type === 'hero') || sections.find((s) => s.title) || null;
  const chips = heroSection ? heroSection.blocks.filter(isChipBlock).flatMap((b) => (b.t === 'link' ? [b] : b.items.map((it) => it.blocks[0]).filter((x) => x.t === 'link'))) : [];
  const firstCards = sections.flatMap((s) => s.blocks).find((b) => b.t === 'cards') || null;
  return { heroSection, firstChip: heroSection?.cta || chips[0] || null, firstCards };
}

// a paragraph or list item that is nothing but links: its links are targets of their own, not words in a sentence
export const onlyLinks = (html) => /<a\b/.test(html) && !plainText(String(html).replace(/<a\b[\s\S]*?<\/a>/g, ''));
