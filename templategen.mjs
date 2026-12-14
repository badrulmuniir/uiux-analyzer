// Adaptive theme generation (Agent 5 v2): rebuild the sections detected by structure.mjs as
// WordPress block markup in the Modern style, in the same order.
// Colours, fonts, spacing and radii come from themegen.mjs / colors.mjs (palette slugs only; no new tokens).
// CLI: node templategen.mjs <htmlPath> <themeDir>      e.g. node templategen.mjs candidate/demo-site.html generated/adaptive-demo
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectStructure, summarize } from "./structure.mjs";
import { STYLES, defaultConfig, generateTheme, zipTheme } from "./themegen.mjs";

const TOKENS = { ...defaultConfig, ...STYLES.modern }; // radii etc. from the Modern style

// ---- escaping ---------------------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// JSON inside a block comment must not contain "--", "<", ">" or "&" (same escaping WordPress uses)
const wpJson = (o) =>
  JSON.stringify(o).replace(/--/g, "\\u002d\\u002d").replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
const cssVal = (v) => String(v).replace(/^var:preset\|([^|]+)\|(.+)$/, "var(--wp--preset--$1--$2)");
const SP = (n) => `var:preset|spacing|${n}`;

// ---- block builders (saved markup matches what WordPress would serialise) ----------------------------
const block = (name, attrs, html) => {
  const a = attrs && Object.keys(attrs).length ? " " + wpJson(attrs) : "";
  return html === undefined ? `<!-- wp:${name}${a} /-->` : `<!-- wp:${name}${a} -->\n${html}\n<!-- /wp:${name} -->`;
};

function heading(text, level, { fontSize, align, textColor, html } = {}) {
  const attrs = {};
  if (align) attrs.textAlign = align;
  if (level !== 2) attrs.level = level;
  if (textColor) attrs.textColor = textColor;
  if (fontSize) attrs.fontSize = fontSize;
  const cls = ["wp-block-heading", align && `has-text-align-${align}`, textColor && `has-${textColor}-color has-text-color`, fontSize && `has-${fontSize}-font-size`].filter(Boolean).join(" ");
  return block("heading", attrs, `<h${level} class="${cls}">${html ?? esc(text)}</h${level}>`);
}

function paragraph(text, { fontSize, textColor, align, html, weight } = {}) {
  const attrs = {};
  if (align) attrs.align = align;
  if (textColor) attrs.textColor = textColor;
  if (fontSize) attrs.fontSize = fontSize;
  if (weight) attrs.style = { typography: { fontWeight: weight } };
  const cls = [align && `has-text-align-${align}`, textColor && `has-${textColor}-color has-text-color`, fontSize && `has-${fontSize}-font-size`].filter(Boolean).join(" ");
  return block("paragraph", attrs, `<p${cls ? ` class="${cls}"` : ""}${weight ? ` style="font-weight:${weight}"` : ""}>${html ?? esc(text)}</p>`);
}

function group({ tag = "div", className, anchor, align, bg, text, borderColor, borderWidth, radius, padding, margin, layout, inner }) {
  const attrs = {};
  if (tag !== "div") attrs.tagName = tag;
  if (anchor) attrs.anchor = anchor;
  if (className) attrs.className = className;
  if (align) attrs.align = align;
  if (bg) attrs.backgroundColor = bg;
  if (text) attrs.textColor = text;
  if (borderColor) attrs.borderColor = borderColor;
  const style = {};
  if (borderWidth || radius) style.border = { ...(borderWidth && { width: borderWidth }), ...(radius && { radius }) };
  if (padding || margin) style.spacing = { ...(padding && { padding }), ...(margin && { margin }) };
  if (Object.keys(style).length) attrs.style = style;
  if (layout) attrs.layout = layout;

  const css = [];
  if (radius) css.push(`border-radius:${radius}`);
  if (borderWidth) css.push(`border-width:${borderWidth}`);
  for (const [k, v] of Object.entries(margin || {})) css.push(`margin-${k}:${cssVal(v)}`);
  for (const [k, v] of Object.entries(padding || {})) css.push(`padding-${k}:${cssVal(v)}`);
  const cls = [
    "wp-block-group",
    align && `align${align}`,
    className,
    text && `has-${text}-color`,
    bg && `has-${bg}-background-color`,
    text && "has-text-color",
    bg && "has-background",
    borderColor && `has-border-color has-${borderColor}-border-color`,
  ].filter(Boolean).join(" ");
  const open = `<${tag}${anchor ? ` id="${esc(anchor)}"` : ""} class="${cls}"${css.length ? ` style="${css.join(";")}"` : ""}>`;
  return block("group", attrs, `${open}\n${inner}\n</${tag}>`);
}

const sectionPad = { top: SP(80), bottom: SP(80) }; // 6rem = --space-2xl; never less than --space-xl

// ---- section renderers -------------------------------------------------------------------------------
function renderHeader(s) {
  const links = s.nav
    .map((n) => block("navigation-link", { label: n.label, type: "custom", url: n.url || "#", kind: "custom", isTopLevelLink: true }))
    .join("\n");
  const title = paragraph(null, { fontSize: "medium", weight: "500", html: `<a href="/">${esc(s.siteTitle || "Home")}</a>` });
  const nav = block("navigation", { fontSize: "small", overlayMenu: "mobile", layout: { type: "flex", justifyContent: "right" } }, links);
  return group({
    className: "site-header",
    align: "wide",
    layout: { type: "flex", flexWrap: "nowrap", justifyContent: "space-between" },
    padding: { top: "1rem", bottom: "1rem", left: SP(40), right: SP(40) },
    inner: `${title}\n${nav}`,
  });
}

// A row of buttons. Every button is a pill with a 2px brand-colour outline that fills on hover; the colours
// come from style.css (primary = the site's contrast-checked brand colour), so none are set here.
// onDark: the row sits on a dark cover image, so style.css uses the light colour instead.
function buttonsRow(list, onDark) {
  const btns = list.map((b) => {
    const label = esc(b.text);
    const href = b.href ? ` href="${esc(b.href)}"` : "";
    return block("button", { className: "is-style-outline", ...(b.href && { url: b.href }) },
      `<div class="wp-block-button is-style-outline"><a class="wp-block-button__link wp-element-button"${href}>${label}</a></div>`);
  });
  return block("buttons", { className: onDark ? "on-dark" : undefined, layout: { type: "flex", justifyContent: "center" } },
    `<div class="wp-block-buttons${onDark ? " on-dark" : ""}">\n${btns.join("\n")}\n</div>`);
}

// Split one long headline over 2-3 lines at natural phrase breaks (punctuation first, else balanced by words).
export function splitHeadline(text) {
  const t = String(text ?? "").trim();
  let parts = t.split(/(?<=[:;,\u2013\u2014|])\s+|\s+[\u2013\u2014|-]\s+/).map((x) => x.trim()).filter(Boolean);
  const words = t.split(/\s+/);
  if (parts.length < 2 && words.length >= 4) {
    const n = words.length >= 9 ? 3 : 2;
    const size = Math.ceil(words.length / n);
    parts = Array.from({ length: n }, (_, i) => words.slice(i * size, (i + 1) * size).join(" ")).filter(Boolean);
  }
  while (parts.length > 3) { // merge the two shortest neighbours
    let k = 0, best = Infinity;
    for (let i = 0; i < parts.length - 1; i++) { const l = parts[i].length + parts[i + 1].length; if (l < best) { best = l; k = i; } }
    parts.splice(k, 2, `${parts[k]} ${parts[k + 1]}`);
  }
  return parts.length ? parts : [t];
}

// Simple outline icons (24x24, stroke = currentColor) picked from the card's own words.
const ICONS = [
  [/web|code|develop|software|app dev|engineer|api/i, '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'],
  [/mobile|phone|ios|android|\bapps?\b/i, '<rect x="7" y="2" width="10" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18.01"/>'],
  [/cloud|hosting|infrastructure|server|devops/i, '<path d="M18 10h-1.3A6 6 0 1 0 5 16h13a3 3 0 0 0 0-6z"/>'],
  [/data|analytic|report|metric|chart|insight|growth|seo/i, '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'],
  [/secur|privacy|safe|protect|compliance|access/i, '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'],
  [/mail|contact|support|message|newsletter/i, '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>'],
  [/team|people|community|client|customer|about|consult/i, '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'],
  [/design|brand|creative|ui|ux|art/i, '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'],
  [/price|cost|pay|billing|plan|offer/i, '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'],
];
const DEFAULT_ICON = '<circle cx="12" cy="12" r="10"/><polyline points="8 12.5 11 15.5 16 9"/>';
export const iconFor = (item) => (ICONS.find(([re]) => re.test(`${item.title} ${item.text ?? ""}`)) ?? [, DEFAULT_ICON])[1];
const badge = (item) =>
  block("html", {}, `<div class="card-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">${iconFor(item)}</svg></div>`);

// Thin brand-colour gradient line between major sections.
const divider = () => block("separator", { className: "section-divider" }, `<hr class="wp-block-separator has-alpha-channel-opacity section-divider"/>`);

function imageBlock(image, img) {
  const url = img(image.src);
  const r = TOKENS.cardRadius;
  return block("image", { sizeSlug: "large", linkDestination: "none", style: { border: { radius: r } } },
    `<figure class="wp-block-image size-large has-custom-border"><img src="${url}" alt="${esc(image.alt)}" style="border-radius:${r}"/></figure>`);
}

function renderHero(s, img) {
  const cover = !!s.image;
  const onImg = cover ? "base" : undefined; // text sits on a dark overlay when there is an image
  const lines = splitHeadline(s.heading);
  const parts = [heading(s.heading, 1, { align: "center", fontSize: "xx-large", textColor: onImg, html: lines.map(esc).join("<br>") })];
  if (s.subheading) parts.push(paragraph(s.subheading, { align: "center", textColor: onImg || "secondary", fontSize: "large" }));
  if (s.buttons?.length) parts.push(buttonsRow(s.buttons, cover));
  if (cover) {
    // wp:cover with the page's hero image behind a dark overlay
    const url = img(s.image.src);
    const pad = { top: SP(80), bottom: SP(80), left: SP(40), right: SP(40) };
    const attrs = { url, dimRatio: 60, overlayColor: "contrast", isUserOverlayColor: true, align: "full", style: { spacing: { padding: pad } }, layout: { type: "constrained" } };
    const padCss = Object.entries(pad).map(([k, v]) => `padding-${k}:${cssVal(v)}`).join(";");
    return block("cover", attrs,
      `<div class="wp-block-cover alignfull" style="${padCss}"><span aria-hidden="true" class="wp-block-cover__background has-contrast-background-color has-background-dim-60 has-background-dim"></span>` +
      `<img class="wp-block-cover__image-background" alt="${esc(s.image.alt)}" src="${url}" data-object-fit="cover"/>` +
      `<div class="wp-block-cover__inner-container">\n${parts.join("\n")}\n</div></div>`);
  }
  return group({
    tag: "section",
    align: "full",
    bg: "accent",
    padding: { top: SP(80), bottom: SP(80), left: SP(40), right: SP(40) },
    layout: { type: "constrained" },
    inner: parts.join("\n"),
  });
}

function renderCards(s, anchor, img) {
  const parts = [];
  if (s.heading) parts.push(heading(s.heading, 2));
  if (s.intro) parts.push(paragraph(s.intro, { textColor: "secondary" }));
  const cards = s.items.map((item) =>
    group({
      className: "adaptive-card",
      bg: "accent",
      radius: TOKENS.cardRadius,
      padding: { top: SP(40), bottom: SP(40), left: SP(40), right: SP(40) },
      layout: { type: "constrained" },
      inner: [item.image ? imageBlock(item.image, img) : badge(item), heading(item.title, 3, { fontSize: "large" }), item.text ? paragraph(item.text, { fontSize: "small", textColor: "secondary" }) : null].filter(Boolean).join("\n"),
    })
  );
  // 1 column on mobile; 2-3 on desktop depending on the card count (style.css reads cols-N)
  const cols = s.items.length <= 1 ? 1 : s.items.length === 2 || s.items.length === 4 ? 2 : 3;
  parts.push(group({ className: `adaptive-cards cols-${cols}`, align: "wide", layout: { type: "grid", columnCount: cols, minimumColumnWidth: "16rem" }, inner: cards.join("\n") }));
  return group({ tag: "section", anchor, align: "wide", padding: sectionPad, layout: { type: "constrained" }, inner: parts.join("\n") });
}

function renderProse(s, anchor) {
  const parts = [];
  if (s.heading) parts.push(heading(s.heading, 2));
  for (const p of s.paragraphs) parts.push(paragraph(p));
  if (!parts.length) return "";
  return group({ tag: "section", anchor, align: "wide", padding: sectionPad, layout: { type: "constrained" }, inner: parts.join("\n") });
}

const renderNote = (s) => paragraph(s.text, { fontSize: "small", textColor: "secondary" });

function renderCallout(s) {
  return group({
    className: "adaptive-callout",
    bg: "accent",
    borderColor: "primary",
    borderWidth: "1px",
    radius: TOKENS.cardRadius,
    padding: { top: SP(30), bottom: SP(30), left: SP(40), right: SP(40) },
    layout: { type: "constrained" },
    inner: paragraph(s.text),
  });
}

// Field names: keep the detected name attribute; when it is missing, derive one from the label/type.
function fieldNames(fields) {
  const used = new Set();
  return fields.map((f) => {
    let name = f.name;
    if (!name) {
      if (f.type === "email") name = "email";
      else if (f.type === "tel") name = "phone";
      else {
        name = (f.label || f.type)
          .toLowerCase()
          .replace(/^(your|select an?|choose an?|enter your|enter)\s+/, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "") || f.type;
      }
    }
    let unique = name;
    for (let n = 2; used.has(unique); n++) unique = `${name}_${n}`;
    used.add(unique);
    return { ...f, name: unique, generatedName: !f.name };
  });
}

function renderForm(s, anchor) {
  const r = TOKENS.borderRadius;
  const control =
    `display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;` +
    `color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);` +
    `border:1px solid var(--wp--preset--color--secondary);border-radius:${r}`;
  const fields = fieldNames(s.fields);
  const rows = fields.map((f, i) => {
    const id = `field-${f.name.replace(/_/g, "-")}`;
    const label = `<label for="${id}" style="display:block;margin-bottom:0.375rem;font-weight:500">${esc(f.label || f.name)}</label>`;
    let input;
    if (f.type === "textarea") {
      input = `<textarea id="${id}" name="${esc(f.name)}" rows="4" style="${control}"></textarea>`;
    } else if (f.type === "select") {
      const placeholder = f.labelSource === "first-option" ? `<option value="">${esc(f.label)}</option>` : `<option value="">Choose...</option>`;
      const opts = (f.options || []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("");
      input = `<select id="${id}" name="${esc(f.name)}" style="${control}">${placeholder}${opts}</select>`;
    } else {
      input = `<input id="${id}" name="${esc(f.name)}" type="${esc(f.type)}" style="${control}">`;
    }
    return `<div class="field field-${f.type}" style="margin-bottom:1.25rem">${label}${input}</div>`;
  });
  const submit = esc(s.submitLabel || "Send");
  const form = `<form class="adaptive-form${fields.length >= 4 ? " two-col" : ""}" action="#" method="post">\n${rows.join("\n")}\n<button type="submit" class="wp-element-button">${submit}</button>\n</form>`;
  const parts = [];
  if (s.heading) parts.push(heading(s.heading, 2));
  if (s.intro) parts.push(paragraph(s.intro, { textColor: "secondary" }));
  parts.push(block("html", {}, form));
  return {
    markup: group({ tag: "section", anchor, align: "wide", padding: sectionPad, layout: { type: "constrained" }, inner: parts.join("\n") }),
    generatedNames: fields.filter((f) => f.generatedName).map((f) => `${f.label || f.type} -> ${f.name}`),
  };
}

// ---- design system (style.css, theme.json, functions.php) ---------------------------------------------
// Only the adaptive flow uses this; themegen.mjs (and --preset) keep their original files. Colours are only
// ever the palette slugs, i.e. the site's own extracted, contrast-checked brand colour (colors.mjs, unchanged):
//   primary = brand (>= 4.5:1 on base and accent), base = page colour. Outline button text = primary on base,
//   hover = base on primary, badge icon = base on primary: all the same pair, so all pass.
const FONT_SIZES = [
  // [slug, name, min, preferred, max]  (~1.25 ratio steps on desktop, 1.2 on mobile)
  ["small", "Small", "0.875rem", "0.84rem + 0.12vw", "0.9375rem"],
  ["medium", "Medium", "1rem", "0.95rem + 0.2vw", "1.125rem"],
  ["large", "Large", "1.25rem", "1.1rem + 0.5vw", "1.5rem"],
  ["x-large", "Extra Large", "1.563rem", "1.2rem + 1.2vw", "2.25rem"],
  ["xx-large", "Extra Extra Large", "2.25rem", "1.2rem + 3.4vw", "4rem"],
];

const DESIGN_CSS = `
/* ---- tokens ---------------------------------------------------------------------------------------- */
:root {
  --space-xs: 8px;
  --space-sm: 16px;
  --space-md: 24px;
  --space-lg: 40px;
  --space-xl: 64px;
  --space-2xl: 96px;
  --brand: var(--wp--preset--color--primary);
  --on-brand: var(--wp--preset--color--base);
  --radius-card: ${TOKENS.cardRadius};
  --fs-small: clamp(0.875rem, 0.84rem + 0.12vw, 0.9375rem);
  --fs-body: clamp(1rem, 0.95rem + 0.2vw, 1.125rem);
  --fs-h3: clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem);
  --fs-h2: clamp(1.563rem, 1.2rem + 1.2vw, 2.25rem);
  --fs-h1: clamp(2.25rem, 1.2rem + 3.4vw, 4rem);
}

/* ---- header ---------------------------------------------------------------------------------------- */
.site-header { border-bottom: 1px solid color-mix(in srgb, var(--wp--preset--color--contrast) 12%, transparent); }
.wp-block-navigation-item__content, .site-header a { display: inline-flex; align-items: center; min-height: 44px; }

/* ---- hero ------------------------------------------------------------------------------------------ */
h1.wp-block-heading { font-size: var(--fs-h1); line-height: 1.08; text-wrap: balance; }
.wp-block-cover h1, .wp-block-group h1 { margin-bottom: var(--space-md); }
.wp-block-cover .wp-block-cover__inner-container > p { margin-bottom: var(--space-lg); }

/* ---- section dividers: 3px brand gradient fading out -------------------------------------------------- */
hr.section-divider {
  height: 3px; border: 0; margin: 0 auto; opacity: 0.55;
  width: min(calc(100% - 2 * var(--space-lg)), ${TOKENS.wideSize ?? "1200px"});
  background: linear-gradient(90deg, var(--brand), transparent);
}

/* ---- cards ----------------------------------------------------------------------------------------- */
.wp-block-group.adaptive-cards.adaptive-cards { display: grid; grid-template-columns: 1fr; gap: var(--space-md); }
@media (min-width: 782px) {
  .wp-block-group.adaptive-cards.adaptive-cards.cols-2, .wp-block-group.adaptive-cards.adaptive-cards.cols-3 { grid-template-columns: repeat(2, 1fr); }
}
@media (min-width: 1000px) {
  .wp-block-group.adaptive-cards.adaptive-cards.cols-3 { grid-template-columns: repeat(3, 1fr); }
}
.adaptive-card {
  border: 1px solid color-mix(in srgb, var(--wp--preset--color--contrast) 10%, transparent);
  border-radius: var(--radius-card);
  padding: var(--space-lg);
}
.adaptive-card h3 { font-size: var(--fs-h3); margin-top: 0; }
.card-badge {
  display: inline-flex; align-items: center; justify-content: center;
  width: 56px; height: 56px; border-radius: 14px;
  background: var(--brand); color: var(--on-brand);
  margin-bottom: var(--space-sm);
}

/* ---- buttons: pill, outline, fills on hover --------------------------------------------------------- */
.wp-block-button .wp-block-button__link, .wp-element-button, .adaptive-form button[type="submit"] {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 44px; min-width: 44px; box-sizing: border-box;
  padding: 0.7rem 1.75rem; border-radius: 999px;
  border: 2px solid var(--brand); background: transparent; color: var(--brand);
  font-weight: 600; text-decoration: none; cursor: pointer;
}
.wp-block-button .wp-block-button__link:hover, .wp-element-button:hover, .adaptive-form button[type="submit"]:hover {
  background: var(--brand); color: var(--on-brand);
}
.wp-block-buttons.on-dark .wp-block-button__link { border-color: var(--on-brand); color: var(--on-brand); }
.wp-block-buttons.on-dark .wp-block-button__link:hover { background: var(--on-brand); color: var(--wp--preset--color--contrast); }
.wp-block-buttons { gap: var(--space-sm); }

:where(a, button, input, select, textarea, .wp-element-button):focus-visible {
  outline: 3px solid var(--brand); outline-offset: 3px; border-radius: inherit;
}
.wp-block-buttons.on-dark .wp-block-button__link:focus-visible { outline-color: var(--on-brand); }

/* ---- form ------------------------------------------------------------------------------------------ */
.adaptive-form input, .adaptive-form select, .adaptive-form textarea { min-height: 44px; }
.adaptive-form.two-col { display: grid; grid-template-columns: 1fr; column-gap: var(--space-md); }
@media (min-width: 782px) {
  .adaptive-form.two-col { grid-template-columns: 1fr 1fr; }
  .adaptive-form.two-col .field-textarea, .adaptive-form.two-col button[type="submit"] { grid-column: 1 / -1; }
  .adaptive-form.two-col button[type="submit"] { justify-self: start; }
}

/* ---- footer: dark band, light text; columns on desktop, stacked on mobile ---------------------------- */
.site-footer .wp-block-group.alignwide { gap: var(--space-md); }
@media (max-width: 781px) { .site-footer .wp-block-group.alignwide { flex-direction: column; align-items: flex-start; } }

/* ---- motion: only for people who have not asked for less --------------------------------------------- */
@media (prefers-reduced-motion: no-preference) {
  .adaptive-card { transition: transform 200ms ease, box-shadow 200ms ease; }
  .adaptive-card:hover { transform: translateY(-4px); box-shadow: 0 12px 28px color-mix(in srgb, var(--wp--preset--color--contrast) 10%, transparent); }
  .wp-block-button .wp-block-button__link, .wp-element-button { transition: background-color 180ms ease, color 180ms ease; }
}

/* ---- breakpoints: 782px (single column below) and 1000px ---------------------------------------------- */
@media (min-width: 1000px) {
  .wp-block-cover .wp-block-cover__inner-container { max-width: 900px; margin-inline: auto; }
}
`;

function applyDesignSystem(themeRoot, themeName) {
  // style.css: keep the generated header comment, replace the body
  const stylePath = path.join(themeRoot, "style.css");
  const header = fs.readFileSync(stylePath, "utf8").match(/^\/\*[\s\S]*?\*\//)[0];
  fs.writeFileSync(stylePath, `${header}\n${DESIGN_CSS}`);

  // theme.json: fluid clamp() type scale, 8/16/24/40/64/96 spacing aliases, pill/outline button element
  const tjPath = path.join(themeRoot, "theme.json");
  const tj = JSON.parse(fs.readFileSync(tjPath, "utf8"));
  tj.settings.typography.fluid = false;
  tj.settings.typography.fontSizes = FONT_SIZES.map(([slug, name, min, mid, max]) => ({ slug, name, size: `clamp(${min}, ${mid}, ${max})`, fluid: false }));
  tj.settings.custom = { space: { xs: "8px", sm: "16px", md: "24px", lg: "40px", xl: "64px", "2xl": "96px" } };
  const el = tj.styles.elements;
  el.button = {
    color: { background: "transparent", text: "var(--wp--preset--color--primary)" },
    border: { radius: "999px", width: "2px", style: "solid", color: "var(--wp--preset--color--primary)" },
    spacing: { padding: { top: "0.7rem", bottom: "0.7rem", left: "1.75rem", right: "1.75rem" } },
    typography: { fontWeight: "600" },
    ":hover": { color: { background: "var(--wp--preset--color--primary)", text: "var(--wp--preset--color--base)" } },
    ":focus": { color: { background: "var(--wp--preset--color--primary)", text: "var(--wp--preset--color--base)" } },
  };
  tj.styles.spacing.blockGap = "1.75rem";
  fs.writeFileSync(tjPath, JSON.stringify(tj, null, 2) + "\n");

  // Block themes do not load style.css on their own: enqueue it (front end and editor).
  fs.writeFileSync(
    path.join(themeRoot, "functions.php"),
    `<?php\n/** ${themeName}: load style.css (design system) on the front end and in the editor. */\nadd_action( 'wp_enqueue_scripts', function () {\n\twp_enqueue_style( 'theme-design', get_stylesheet_uri(), array(), wp_get_theme()->get( 'Version' ) );\n} );\nadd_action( 'after_setup_theme', function () {\n\tadd_editor_style( 'style.css' );\n} );\n`
  );
}

// ---- front-page ----------------------------------------------------------------------------------------
// opts.img(src) maps an image path written in the source HTML to the URL used in the markup.
export function generateFrontPage(sections, { img = (src) => src } = {}) {
  const notes = { generatedNames: [], skipped: [] };

  // "#contact" style nav links point at a section: give the matching section that id
  const anchors = (sections.find((s) => s.kind === "header")?.nav ?? [])
    .map((n) => (n.url || "").match(/^#([\w-]+)$/)?.[1])
    .filter(Boolean);
  const anchorFor = (s) => {
    const text = `${s.heading ?? ""} ${s.kind}`.toLowerCase();
    return anchors.find((a) => text.includes(a.toLowerCase()));
  };

  const body = [];
  let header = "";
  const MAJOR = new Set(["hero", "cards", "prose", "form", "callout"]);
  let lastMajor = false;
  for (const s of sections) {
    if (MAJOR.has(s.kind) && lastMajor && !(s.kind === "prose" && !(s.heading || s.paragraphs?.length))) body.push(divider());
    if (MAJOR.has(s.kind)) lastMajor = true;
    switch (s.kind) {
      case "header": header = renderHeader(s); break;
      case "hero": body.push(renderHero(s, img)); break;
      case "buttons": body.push(buttonsRow(s.buttons, false)); break;
      case "cards": body.push(renderCards(s, anchorFor(s), img)); break;
      case "prose": { const m = renderProse(s, anchorFor(s)); if (m) body.push(m); break; }
      case "note": body.push(renderNote(s)); break;
      case "callout": body.push(renderCallout(s)); break;
      case "form": {
        const f = renderForm(s, anchorFor(s));
        notes.generatedNames.push(...f.generatedNames);
        body.push(f.markup);
        break;
      }
      case "footer": break; // always the theme's own footer part, below
      default: notes.skipped.push(s.kind);
    }
  }
  const main = group({ tag: "main", layout: { type: "constrained" }, inner: body.join("\n") });
  const footer = block("template-part", { slug: "footer", tagName: "div" });
  return { markup: [header, main, footer].filter(Boolean).join("\n") + "\n", notes };
}

// ---- whole theme -----------------------------------------------------------------------------------------
export async function generateAdaptiveTheme(htmlPath, themeDir, { style = "modern", brandCss } = {}) {
  const slug = path.basename(path.resolve(themeDir));
  const outDir = path.dirname(path.resolve(themeDir));
  const sections = await detectStructure(htmlPath);

  // brand colour from the source page's own CSS (same approach as the fixed-template flow)
  const dir = path.dirname(path.resolve(htmlPath));
  const css =
    brandCss ??
    [htmlPath, ...fs.readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => path.join(dir, f))]
      .map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const name = slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

  // everything except the front page (theme.json, style.css, parts, other templates, fonts) comes from themegen
  const base = generateTheme(style, { slug, name, colorMode: "brand", brandCss: css }, outDir);

  applyDesignSystem(base.dir, name);

  // Images: copy every file the page references into assets/images/ so the theme is self-contained.
  // Templates (.html) cannot compute a theme URL, so when images are used the page content lives in
  // patterns/front-page.php (get_theme_file_uri) and templates/front-page.html just includes it.
  const srcDir = dir;
  const assetsDir = path.join(base.dir, "assets", "images");
  fs.rmSync(path.join(base.dir, "assets"), { recursive: true, force: true });
  fs.rmSync(path.join(base.dir, "patterns"), { recursive: true, force: true });
  const copied = new Map(); // src as written -> token
  const taken = new Map(); // theme file name -> source file
  const images = { copied: [], missing: [] };
  const img = (src) => {
    if (copied.has(src)) return copied.get(src);
    const rel = decodeURIComponent(src.split(/[?#]/)[0]);
    let out = src;
    if (!/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(rel)) {
      const from = path.resolve(srcDir, rel);
      if (fs.existsSync(from) && fs.statSync(from).isFile()) {
        const clean = path.basename(from).replace(/[^A-Za-z0-9._-]+/g, "-");
        let name = clean;
        for (let n = 2; taken.has(name) && taken.get(name) !== from; n++) name = clean.replace(/(\.[^.]*)?$/, `-${n}$1`);
        if (!taken.has(name)) {
          fs.mkdirSync(assetsDir, { recursive: true });
          fs.copyFileSync(from, path.join(assetsDir, name));
          taken.set(name, from);
          images.copied.push(`${src} -> assets/images/${name}`);
        }
        out = `@@THEME_IMG:assets/images/${name}@@`;
      } else images.missing.push(src);
    } else images.missing.push(`${src} (remote, left as is)`);
    copied.set(src, out);
    return out;
  };

  const { markup: raw, notes } = generateFrontPage(sections, { img });
  notes.images = images;
  let markup = raw;
  if (raw.includes("@@THEME_IMG:")) {
    const cut = raw.lastIndexOf("<!-- wp:template-part");
    const content = raw.slice(0, cut).replace(/@@THEME_IMG:([^@]+)@@/g, "<?php echo esc_url( get_theme_file_uri( '$1' ) ); ?>");
    fs.mkdirSync(path.join(base.dir, "patterns"), { recursive: true });
    fs.writeFileSync(
      path.join(base.dir, "patterns", "front-page.php"),
      `<?php\n/**\n * Title: Front page\n * Slug: ${slug}/front-page\n * Inserter: no\n */\n?>\n${content}`
    );
    markup = `<!-- wp:pattern {"slug":"${slug}/front-page"} /-->\n${raw.slice(cut)}`;
  }
  fs.writeFileSync(path.join(base.dir, "templates", "front-page.html"), markup);
  const zip = await zipTheme(slug, outDir);
  return { ...base, zip, sections, notes, frontPage: path.join(base.dir, "templates", "front-page.html") };
}

// ---- CLI ---------------------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [htmlPath, themeDir] = process.argv.slice(2);
  if (!htmlPath || !themeDir) {
    console.error("Usage: node templategen.mjs <htmlPath> <themeDir>   (e.g. candidate/demo-site.html generated/adaptive-demo)");
    process.exit(1);
  }
  try {
    const r = await generateAdaptiveTheme(htmlPath, themeDir);
    console.log(`Detected: ${summarize(r.sections)}`);
    console.log(`Theme dir:  ${r.dir}`);
    console.log(`Front page: ${r.frontPage} (${fs.statSync(r.frontPage).size} bytes)`);
    console.log(`Zip:        ${r.zip}`);
    if (r.notes.generatedNames.length) console.log(`Form field names generated (the source had none): ${r.notes.generatedNames.join("; ")}`);
    if (r.notes.images.copied.length) console.log(`Images copied into the theme:\n  ${r.notes.images.copied.join("\n  ")}`);
    if (r.notes.images.missing.length) console.log(`Images NOT copied (missing file or remote): ${r.notes.images.missing.join("; ")}`);
    if (r.notes.skipped.length) console.log(`Skipped section kinds: ${r.notes.skipped.join(", ")}`);
  } catch (e) {
    console.error("templategen failed:", e.message);
    process.exit(1);
  }
}
