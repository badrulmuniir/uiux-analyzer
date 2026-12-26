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

// ---- choices ----------------------------------------------------------------------------------------------------------
const OLD_KEYS = { pill: 'floatbar', minimal: 'bigname' }; // saved jobs from before v3; 'sidebar' stays
const templateKey = (k) => (Object.hasOwn(TEMPLATES, k) ? k : Object.hasOwn(OLD_KEYS, k) ? OLD_KEYS[k] : null);
const blank = (v) => v === undefined || v === null || v === '';

// The choice a saved job holds (meta.json). Never fails: what is missing or unknown becomes the suggested value.
// Old custom colours (colors, shine) are not read.
export function savedChoice(meta = {}) {
  const template = templateKey(meta.template) || DEFAULT_TEMPLATE;
  const t = TEMPLATES[template];
  return {
    template,
    colours: Object.hasOwn(COLOUR_SETS, meta.colours) ? meta.colours : t.colours,
    font: Object.hasOwn(FONT_SETS, meta.font) ? meta.font : t.font,
  };
}

// A request's choice: { template, colours, font }, or { error }. Unknown values are rejected. A missing colour set or
// font is the one the job already has for this template (saved), else the template's suggested one.
// The old template keys are still accepted: the web app sends them until its picker is replaced.
export function parseChoice(body = {}, saved = null) {
  const bad = (field, keys) => ({ error: `${field} must be one of: ${Object.keys(keys).join(', ')}` });
  let template = saved?.template || DEFAULT_TEMPLATE;
  if (!blank(body.template)) {
    template = typeof body.template === 'string' ? templateKey(body.template) : null;
    if (!template) return bad('template', TEMPLATES);
  }
  const fallback = saved?.template === template ? saved : TEMPLATES[template];
  const out = { template };
  for (const [field, keys] of [['colours', COLOUR_SETS], ['font', FONT_SETS]]) {
    const v = blank(body[field]) ? fallback[field] : body[field];
    if (typeof v !== 'string' || !Object.hasOwn(keys, v)) return bad(field, keys);
    out[field] = v;
  }
  return out;
}

// Until phase 2b: Sidebar and Big name are not built yet, so those keys are drawn by the old template they replace.
export const drawnBy = (template) => ({ floatbar: 'floatbar', sidebar: 'sidebar', bigname: 'minimal' })[savedChoice({ template }).template];
