// What users can pick: the built-in templates, colour sets and fonts (shared/design.mjs) with an admin's changes from
// the choices table on top. An empty table, or no database, gives exactly the built-ins.
import { randomInt } from 'node:crypto';
import { TEMPLATES, COLOUR_SETS, FONT_SETS, contrastRows, textOn } from '../../shared/design.mjs';

const ABOUT = {
  floatbar: ['Menu floats on top', 'A small menu bar floats on top of full-screen sections, each on its own colour, with large headings and a footer on the main colour.'],
  sidebar: ['Menu in a side panel', 'A panel with your name, menu and address stays on the left while you scroll. On a phone it becomes a bar on top.'],
  bigname: ['Your name fills the top', 'A menu bar stays on top, with your site name under it as wide as the screen. A name over 20 letters is shown at normal size.'],
};
const COLOUR_NAMES = { moonlight: 'Moonlight', garden: 'Garden', fiesta: 'Fiesta' };
const FONT_NAMES = { strong: ['Strong', 'Wide and heavy'], friendly: ['Friendly', 'Soft and rounded'], classic: ['Classic', 'Like a book'] };
const MAX_SETS = 30;
export const KINDS = ['template', 'colours', 'font'];

export async function loadCatalog(db) {
  const rows = db ? (await db.query('SELECT kind, key, name, description, data, shown, removed_at FROM choices ORDER BY created_at, key')).rows : [];
  const change = new Map(rows.map((r) => [`${r.kind} ${r.key}`, r]));
  const list = (kind, keys, make) => keys.filter((key) => !change.get(`${kind} ${key}`)?.removed_at)
    .map((key) => ({ key, ...make(key, change.get(`${kind} ${key}`)), shown: change.get(`${kind} ${key}`)?.shown ?? true }));
  const added = rows.filter((r) => r.kind === 'colours' && !Object.hasOwn(COLOUR_SETS, r.key)).map((r) => r.key);
  return {
    templates: list('template', Object.keys(TEMPLATES), (key, row) => ({
      name: row?.name ?? TEMPLATES[key].name, description: row?.description ?? ABOUT[key][0], long: ABOUT[key][1], colours: TEMPLATES[key].colours, font: TEMPLATES[key].font,
    })),
    colours: list('colours', [...Object.keys(COLOUR_SETS), ...added], (key, row) => {
      const builtIn = Object.hasOwn(COLOUR_SETS, key);
      const { primary, secondary, third, onThird } = builtIn ? COLOUR_SETS[key] : row.data;
      return { name: builtIn ? COLOUR_NAMES[key] : row.name, primary, secondary, third, onThird, builtIn };
    }),
    fonts: list('font', Object.keys(FONT_SETS), (key) => ({ name: FONT_NAMES[key][0], description: FONT_NAMES[key][1] })),
  };
}

export const listOf = (catalog, kind) => catalog[{ template: 'templates', colours: 'colours', font: 'fonts' }[kind]];
// true: hiding or removing this one would leave users nothing of its kind to pick
export const lastShown = (list, key) => list.every((c) => c.key === key || !c.shown);

export const newColourKey = () => `c-${Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[randomInt(36)]).join('')}`;

// The new set { name, data }, or { error }. Every text pair it is used for must reach 4.5 to 1.
export function checkColourSet(body = {}, existing) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 40) return { error: 'Enter a name of up to 40 letters.' };
  if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: 'A colour set with this name exists.' };
  if (existing.filter((c) => !c.builtIn).length >= MAX_SETS) return { error: `There can be ${MAX_SETS} added colour sets.` };
  const data = {};
  for (const field of ['primary', 'secondary', 'third']) {
    if (typeof body[field] !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(body[field])) return { error: 'Give each colour as #RRGGBB.' };
    data[field] = body[field].toUpperCase();
  }
  data.onThird = textOn(data.third);
  const weak = contrastRows(data).filter((r) => !r.pass);
  if (weak.length) return { error: `Too hard to read: ${weak.map((r) => `${r.name.toLowerCase()} is ${(Math.floor(r.ratio * 10) / 10).toFixed(1)} to 1`).join(', ')}. Each needs 4.5 to 1.` };
  return { name, data };
}
