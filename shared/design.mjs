// The three choices of design direction v3 (reference/design-direction-v3.md): template, colour set, font set.
// ONE file for the server, the build and (Phase 4) the web app. No imports: it runs in the browser and in Node.

export const TEMPLATES = {
  floatbar: { name: 'Floatbar', colours: 'moonlight', font: 'strong' },
  sidebar: { name: 'Sidebar', colours: 'garden', font: 'friendly' },
  bigname: { name: 'Big name', colours: 'fiesta', font: 'classic' },
};
export const DEFAULT_TEMPLATE = 'floatbar';

export const INK = '#1F1E1D'; // body text
export const COLOUR_SETS = {
  moonlight: { primary: '#2B2D42', secondary: '#EDF2F4', third: '#D90429', onThird: '#FFFFFF' },
  garden: { primary: '#0B6547', secondary: '#EAF6F2', third: '#FFD400', onThird: INK },
  fiesta: { primary: '#813405', secondary: '#F8DDA4', third: '#F9A03F', onThird: INK },
};

// Bundled from npm, all OFL-1.1. css = the file of the package to import. Headings use the "wdth" files: the
// templates change letter width.
const face = (pkg, css, family) => ({ pkg: `@fontsource-variable/${pkg}`, css, family });
const instrument = face('instrument-sans', 'index.css', 'Instrument Sans Variable');
// hw weight, w width, n narrow width, ls letter spacing, z heading size: html[data-f] in reference styles.css
const shape = (hw, w, n, ls, z) => ({ hw, w, n, ls, z });
export const FONT_SETS = {
  strong: { ...shape(760, '118%', '62%', '-.035em', 1), heading: face('archivo', 'wdth.css', 'Archivo Variable'), body: face('archivo', 'wdth.css', 'Archivo Variable') },
  friendly: { ...shape(750, '100%', '75%', '-.012em', 1), heading: face('bricolage-grotesque', 'wdth.css', 'Bricolage Grotesque Variable'), body: instrument },
  classic: { ...shape(560, '92%', '60%', '-.022em', 0.92), heading: face('roboto-serif', 'wdth.css', 'Roboto Serif Variable'), body: instrument },
};

// A colour set an admin added: it is not in the list above, so a job that uses one holds its values (colourSet).
export const CUSTOM_COLOURS = /^c-[a-z0-9]{8}$/;
export const isColourSet = (s) => Boolean(s) && ['primary', 'secondary', 'third', 'onThird'].every((k) => typeof s[k] === 'string' && /^#[0-9a-fA-F]{6}$/.test(s[k]));

// The CSS variables of one colour set and font set (look.css of a built site, and the previews).
export function lookVars(colours, font, colourSet = null) {
  const c = Object.hasOwn(COLOUR_SETS, colours) ? COLOUR_SETS[colours] : colourSet, f = FONT_SETS[font];
  return { p: c.primary, s: c.secondary, t: c.third, tt: c.onThird, ink: INK, fh: `'${f.heading.family}'`, fb: `'${f.body.family}'`, hw: f.hw, w: f.w, n: f.n, ls: f.ls, z: f.z };
}

// WCAG contrast of two #RRGGBB colours, and the four text pairs a colour set is used for.
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a, b) {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export const textOn = (ground) => (contrast('#FFFFFF', ground) >= contrast(INK, ground) ? '#FFFFFF' : INK);
export function contrastRows(colours) {
  const c = typeof colours === 'string' ? COLOUR_SETS[colours] : colours;
  return [['White text on the main colour', '#FFFFFF', c.primary], ['Dark text on the page', INK, c.secondary],
    ['Headings on the page', c.primary, c.secondary], ['Button text', c.onThird, c.third]]
    .map(([name, text, ground]) => { const ratio = contrast(text, ground); return { name, text, ground, ratio, pass: ratio >= 4.5 }; });
}

// ---- choices ----------------------------------------------------------------------------------------------------------
const OLD_KEYS = { pill: 'floatbar', minimal: 'bigname' }; // saved jobs from before v3; 'sidebar' stays
const templateKey = (k) => (Object.hasOwn(TEMPLATES, k) ? k : Object.hasOwn(OLD_KEYS, k) ? OLD_KEYS[k] : null);
const blank = (v) => v === undefined || v === null || v === '';

// The choice a saved job holds (meta.json). Never fails: what is missing or unknown becomes the suggested value.
// Old custom colours (colors, shine) are not read.
export function savedChoice(meta = {}) {
  const template = templateKey(meta.template) || DEFAULT_TEMPLATE;
  const t = TEMPLATES[template];
  const custom = CUSTOM_COLOURS.test(meta.colours) && isColourSet(meta.colourSet);
  return {
    template,
    colours: custom || Object.hasOwn(COLOUR_SETS, meta.colours) ? meta.colours : t.colours,
    font: Object.hasOwn(FONT_SETS, meta.font) ? meta.font : t.font,
    ...(custom && { colourSet: meta.colourSet }),
  };
}

// A request's choice: { template, colours, font }, or { error }. Unknown values are rejected. A missing colour set or
// font is the one the job already has for this template (saved), else the template's suggested one.
// The old template keys are still accepted: the web app sends them until its picker is replaced.
// custom: { key: colour set } of the sets an admin added.
export function parseChoice(body = {}, saved = null, custom = {}) {
  const colourSets = { ...COLOUR_SETS, ...custom, ...(saved?.colourSet && { [saved.colours]: saved.colourSet }) };
  const bad = (field, keys) => ({ error: `${field} must be one of: ${Object.keys(keys).join(', ')}` });
  let template = saved?.template || DEFAULT_TEMPLATE;
  if (!blank(body.template)) {
    template = typeof body.template === 'string' ? templateKey(body.template) : null;
    if (!template) return bad('template', TEMPLATES);
  }
  const fallback = saved?.template === template ? saved : TEMPLATES[template];
  const out = { template };
  for (const [field, keys] of [['colours', colourSets], ['font', FONT_SETS]]) {
    const v = blank(body[field]) ? fallback[field] : body[field];
    if (typeof v !== 'string' || !Object.hasOwn(keys, v)) return bad(field, keys);
    out[field] = v;
  }
  if (!Object.hasOwn(COLOUR_SETS, out.colours)) out.colourSet = colourSets[out.colours];
  return out;
}

// The template that draws each choice: the three of design v3. Old keys are mapped (see savedChoice).
export const drawnBy = (template) => savedChoice({ template }).template;
