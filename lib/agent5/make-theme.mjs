// brand colour -> CSS variables for the templates, with contrast guards.
//   minimal / business: --brand, --brand-dark, --brand-tint
//   sidebar: --chip-bg + --chip-text (first button) and --card-tint (first card); tints of the brand hue,
//   as in reference/theme2/Colours.dc.html. All text on them is at least 4.5:1.
import { customCss, parseChoice } from '../../shared/colors.mjs';

const DEFAULT = '#1e4fa3';
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i + 1, i + 3), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = (c) => {
  const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function toHsl([r, g, b]) {
  const [x, y, z] = [r, g, b].map((v) => v / 255);
  const max = Math.max(x, y, z), min = Math.min(x, y, z), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, Math.min(s, 1), l];
}
function fromHsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
  return toHex([r, g, b].map((v) => (v + m) * 255));
}

export function sidebarColours(hexIn) {
  const hex = /^#[0-9a-f]{6}$/i.test(hexIn || '') ? hexIn : DEFAULT;
  const [h, s] = toHsl(rgb(hex));
  const grey = s < 0.08; // a grey brand stays grey
  const chipBg = fromHsl(h, grey ? 0 : Math.min(Math.max(s, 0.36), 0.52), 0.895);
  let l = 0.26;
  let chipText = fromHsl(h, grey ? 0 : Math.min(Math.max(s, 0.22), 0.62), l);
  while (contrast(chipText, chipBg) < 4.5 && l > 0) chipText = fromHsl(h, grey ? 0 : 0.4, (l -= 0.02));
  let cl = 0.65;
  let cardTint = fromHsl(h, grey ? 0 : Math.min(s * 0.5, 0.16), cl);
  // black title and #1B1B18 body text sit on the card
  while (contrast('#1b1b18', cardTint) < 4.5 && cl < 1) cardTint = fromHsl(h, grey ? 0 : Math.min(s * 0.5, 0.16), (cl += 0.02));
  return { chipBg, chipText, cardTint };
}

// custom = { colors, shine } from the Pick theme step, or null: colours from the site only.
export function makeTheme(hexIn, custom = null) {
  const hex = /^#[0-9a-f]{6}$/i.test(hexIn || '') ? hexIn : DEFAULT;
  const base = rgb(hex);
  const cw = (c) => 1.05 / (lum(c) + 0.05);
  let dark = base, n = 0;
  while (cw(dark) < 7 && n++ < 40) dark = mix(dark, [0, 0, 0], 0.08);
  let brand = base; n = 0;
  while (cw(brand) < 4.5 && n++ < 40) brand = mix(brand, [0, 0, 0], 0.08);
  const tint = mix(base, [255, 255, 255], 0.92);
  const s = sidebarColours(hex);
  for (const [what, fg, bg] of [['chip', s.chipText, s.chipBg], ['card title', '#000000', s.cardTint], ['card text', '#1b1b18', s.cardTint]]) {
    if (contrast(fg, bg) < 4.5) throw new Error(`make-theme: ${what} ${fg} on ${bg} is below 4.5:1 for brand ${hex}`);
  }
  const choice = parseChoice(custom?.colors, custom?.shine);
  if (choice.error) throw new Error(`make-theme: ${choice.error}`);
  const own = choice.colors ? customCss(choice.colors, choice.shine) : '';
  return `:root{--brand:${toHex(brand)};--brand-dark:${toHex(dark)};--brand-tint:${toHex(tint)};--chip-bg:${s.chipBg};--chip-text:${s.chipText};--card-tint:${s.cardTint};}\n${own}`;
}
