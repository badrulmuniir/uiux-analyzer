// Custom colour rules and theme CSS (reference/fe16). ONE file for the web app (swatches, preview) and the
// server (validation, make-theme.mjs). No imports: it runs in the browser and in Node.
// Roles: primary = nav bar and table header, secondary = body, third = accent (buttons).

export const INK = '#1F1E1D';
const WHITE = '#FFFFFF';
export const FLAT_YELLOWS = ['#FFD400', '#FFE500', '#FFC800']; // the only colours allowed with a hue of 28-105

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
export const mix = (a, b, t) => { const y = rgb(b); return toHex(rgb(a).map((v, i) => v + (y[i] - v) * t)); };
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export function hsl(h, s, l) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

const spread = (c) => Math.max(...rgb(c)) - Math.min(...rgb(c));
function hueOf(c) { // null: grey
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d < 0.08) return null;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
function hueGap(a, b) { // null: one of the two is grey
  const x = hueOf(a), y = hueOf(b);
  if (x === null || y === null) return null;
  const d = Math.abs(x - y) % 360;
  return d > 180 ? 360 - d : d;
}
export const textOn = (c) => (ratio(c, WHITE) >= ratio(c, INK) ? WHITE : INK);

// Why `c` cannot have this role ('' = it can). role: 0 primary, 1 secondary, 2 third.
export function roleProblem(role, c, primary) {
  if (role === 0) return ratio(c, WHITE) >= 7 ? '' : 'too light: white text on it needs at least 7:1';
  if (role === 1) {
    if (ratio(c, INK) < 12) return `too dark: ${INK} text on it needs at least 12:1`;
    const gap = hueGap(c, primary);
    return gap === null || gap <= 45 ? '' : 'its hue must be within 45 degrees of the primary colour, or neutral';
  }
  const hue = hueOf(c);
  if (hue !== null && hue >= 28 && hue <= 105 && !FLAT_YELLOWS.includes(c.toUpperCase())) return `in the yellow range only ${FLAT_YELLOWS.join(', ')} are allowed`;
  if (spread(c) < 90) return 'too dull: the accent must be a bright colour';
  if (ratio(c, textOn(c)) < 4.5) return 'neither white nor dark button text reaches 4.5:1 on it';
  if (ratio(c, primary) < 1.5) return 'too close to the primary colour: it needs at least 1.5:1 against the nav bar';
  const gap = hueGap(c, primary);
  return gap === null || gap >= 110 ? '' : 'its hue must be at least 110 degrees from the primary colour';
}

// ---- swatches ------------------------------------------------------------------------------------------------------
const ALL = (() => {
  const out = ['#111111', '#2B2B2B', '#444444', '#5E5E5E', '#767676', '#A6A6A6', '#D1D1D1', '#EDEDED', '#F6F6F6'];
  for (const h of [225, 245, 265, 285, 310, 335, 355, 0, 20, 38, 50, 75, 120, 160, 185, 200]) {
    for (let l = 10; l <= 96; l += 6) out.push(hsl(h, h === 50 || h === 38 ? 90 : 80, l));
    for (const l of [90, 94, 97]) out.push(hsl(h, 40, l));
  }
  out.push(...FLAT_YELLOWS, '#FF7A1A', '#22D3EE', '#FF3D9A');
  return [...new Set(out)];
})();
export const swatches = (role, primary) => ALL.filter((c) => !roleProblem(role, c, primary));

const nearest = (c, list) => {
  const a = rgb(c);
  const far = (x) => rgb(x).reduce((sum, v, i) => sum + (v - a[i]) ** 2, 0);
  return list.reduce((best, x) => (far(x) < far(best) ? x : best), list[0]);
};
// a colour that passes is kept; one that does not moves to the nearest passing swatch
export function snap({ primary, secondary, third }) {
  const p = roleProblem(0, primary) ? nearest(primary, swatches(0)) : primary;
  const keep = (role, c) => (roleProblem(role, c, p) ? nearest(c, swatches(role, p)) : c);
  return { primary: p, secondary: keep(1, secondary), third: keep(2, third) };
}

export const PRESETS = [
  { name: 'Garden', colors: { primary: '#0B6547', secondary: '#EAF6F2', third: '#E76423' } },
  { name: 'Harbour', colors: { primary: '#0B2265', secondary: '#EAEDF6', third: '#FFD400' } },
  { name: 'Plum', colors: { primary: '#4F0B65', secondary: '#F3EAF6', third: '#14B881' } },
  { name: 'Coast', colors: { primary: '#0B4765', secondary: '#EAF2F6', third: '#E76423' } },
];
export const DEFAULT_COLORS = PRESETS[0].colors;

// ---- server side check ---------------------------------------------------------------------------------------------
const NAMES = ['primary', 'secondary', 'third'];
// Returns { colors, shine } or { error }. No colors: "from my site" mode (colors null; shine has no effect).
export function parseChoice(colors, shine) {
  if (shine !== undefined && typeof shine !== 'boolean') return { error: 'shine must be true or false' };
  if (colors === undefined || colors === null) return { colors: null, shine: false };
  if (typeof colors !== 'object' || Array.isArray(colors)) return { error: 'colors must be an object: { primary, secondary, third }' };
  const out = {};
  for (const [role, name] of NAMES.entries()) {
    const c = colors[name];
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return { error: `colors.${name} must be a hex colour like #0B6547` };
    out[name] = c.toUpperCase();
    const why = roleProblem(role, out[name], out.primary);
    if (why) return { error: `colors.${name} ${out[name]}: ${why}` };
  }
  return { colors: out, shine: shine === true };
}

// ---- theme ---------------------------------------------------------------------------------------------------------
export function palette({ primary, secondary, third }) {
  let link = third;
  for (let k = 0.02; ratio(link, secondary) < 4.5 && k <= 1.001; k += 0.02) link = mix(third, '#000000', Math.min(k, 1));
  const buttonText = textOn(third);
  return {
    nav: primary, navItem: mix(primary, '#000000', 0.35), body: secondary, accent: third, buttonText, link,
    surface: mix(secondary, WHITE, 0.6), edge: mix(third, '#000000', 0.35),
    checks: [
      ['White text on nav bar', ratio(primary, WHITE)],
      ['Dark text on body', ratio(secondary, INK)],
      ['Button text on accent', ratio(third, buttonText)],
      ['Link on body', ratio(link, secondary)],
    ],
  };
}

// CSS for the three React templates. #root outranks every Tailwind class of a template.
export function customCss(colors, shine = false) {
  const p = palette(colors);
  const fill = shine ? `linear-gradient(180deg,${mix(p.accent, WHITE, 0.45)} 0%,${p.accent} 52%,${mix(p.accent, '#000000', 0.08)} 100%)` : p.accent;
  const glow = shine ? `inset 0 1px 0 rgba(255,255,255,.75),0 0 16px ${p.accent}87` : 'none';
  return [
    `:root{--nav-item:${p.navItem}}`,
    `html,body,#root>div{background-color:${p.body}}`,
    // greys that only reach 4.5:1 on white
    `#root [class*="text-[#6E6E6E]"]{color:#3C3C3C}`,
    // panels and cards
    `#root [class*="bg-[#EFEFEF]"]:where(:not([class*="[&_img]"])),#root ul.bg-neutral-100{background-color:${p.surface}}`,
    `#root .arc-card{background-color:${p.surface}!important}`,
    `#root .arc-card.border-t{padding:16px;border-radius:0 0 16px 16px}`,
    `#root [data-chip]:not(.arc-btn){border:1px solid #767676}`,
    // links
    `#root main a:not(.arc-btn):not([data-chip]),#root footer a:not(.arc-btn){color:${p.link};text-decoration-color:${p.link}}`,
    `#root :is(main,footer) :is(p,li,td,dd,figcaption,blockquote) a:not(.arc-btn):not([data-chip]){text-decoration-line:underline}`, // not by colour alone
    // table header
    `#root thead th,#root th[scope="col"]{background-color:${p.nav};color:#FFFFFF}`,
    `#root thead th a,#root th[scope="col"] a{color:#FFFFFF!important}`,
    // nav bar: header, sidebar or pill. The current and the hovered item are darker than the bar (never lighter:
    // white text must stay readable); the current one also has a white line that follows the pill's corners
    `#root .arc-nav{background-color:${p.nav};border-color:${p.nav}}`,
    `#root .arc-nav ul#mobile-nav.absolute{background-color:${p.nav}}`,
    `#root .arc-nav ul{border-color:rgba(255,255,255,.3)}`,
    `#root .arc-nav :is(a,span){color:#FFFFFF}`,
    `#root .arc-nav a:not(.arc-btn):hover,#root .arc-nav a[aria-current]{background-color:var(--nav-item);color:#FFFFFF}`,
    `#root .arc-nav a[aria-current]{font-weight:600;box-shadow:inset 0 -2px 0 #FFFFFF}`,
    `#root .arc-nav button{background-color:#FFFFFF;color:${p.nav}}`,
    `#root .arc-nav button span{color:${p.nav}}`,
    `#root .arc-nav :focus-visible{outline-color:#FFFFFF}`,
    `#root .arc-nav img{background-color:#FFFFFF;border-radius:6px;padding:2px}`, // a dark logo stays visible
    // buttons
    `#root .arc-btn.arc-btn{background:${fill};color:${p.buttonText};border:1px solid ${p.edge};box-shadow:${glow};filter:none}`,
  ].join('\n') + '\n';
}
