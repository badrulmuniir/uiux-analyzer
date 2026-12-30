// Layer 3 (optional): the AI may only LABEL sections. It never writes or edits text.
// A label is metadata in content.json (section.label), one of a fixed list; it is never shown on the page.
// No API key, SKIP_FIX=1, or any failure: returns { used: false } and the extractor output is kept as is.
import 'dotenv/config';
const LABELS = ['hero', 'about', 'services', 'features', 'team', 'testimonials', 'pricing', 'faq', 'contact', 'gallery', 'cta', 'other'];

export async function labelSections(content, { skip = false } = {}) {
  if (skip || process.env.SKIP_FIX === '1' || process.env.ARCWISE_TEST_EDITS || !process.env.ANTHROPIC_API_KEY?.trim()) return { used: false, reason: 'no key or fix skipped' };
  try {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    const client = new Anthropic();
    const plain = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const input = content.sections.map((s, i) => ({ i, title: plain(s.title), types: [...new Set(s.blocks.map((b) => b.t))] }));
    const msg = await client.messages.create({
      model: process.env.MODEL || 'claude-sonnet-5-5',
      max_tokens: 1000,
      messages: [{ role: 'user', content: `Label each section of a web page with exactly one of: ${LABELS.join(', ')}. Return ONLY JSON like {"0":"hero","1":"about"}. Do not write any other text.\n${JSON.stringify(input)}` }],
    });
    const txt = msg.content.map((c) => c.text || '').join('');
    const map = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
    let n = 0;
    content.sections.forEach((s, i) => { if (LABELS.includes(map[i])) { s.label = map[i]; n++; } });
    return { used: n > 0, labelled: n };
  } catch (e) {
    return { used: false, reason: `AI labelling failed: ${String(e.message).slice(0, 120)}` };
  }
}
