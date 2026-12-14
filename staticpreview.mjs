// Self-contained static HTML preview of a generated block theme: no WordPress / Playground needed.
// Reads theme.json (palette, font sizes, spacing), templates/front-page.html and parts/header|footer.html,
// strips the block comments, rebuilds the blocks WP renders server-side (navigation-link, site-title)
// as plain HTML, and writes ONE html file with the CSS variables, theme CSS and (embedded) fonts inlined.
// Usage: node staticpreview.mjs <themeDir> [out.html]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "");
// "var:preset|color|primary" -> "var(--wp--preset--color--primary)"
const resolveVar = (v) =>
  typeof v === "string" ? v.replace(/var:preset\|([\w-]+)\|([\w-]+)/g, "var(--wp--preset--$1--$2)") : v;

const parseAttrs = (s) => {
  if (!s) return {};
  try { return JSON.parse(s); } catch { return {}; }
};
const COMMENT = String.raw`<!--\s*wp:([a-z0-9-]+(?:\/[a-z0-9-]+)?)(?:\s+(\{[\s\S]*?\}))?\s*(\/)?-->`;

// ---- CSS variables from theme.json ----------------------------------------------------------
function themeVars(json) {
  const s = json.settings || {};
  const lines = [];
  for (const c of s.color?.palette || []) lines.push(`--wp--preset--color--${c.slug}: ${c.color};`);
  for (const f of s.typography?.fontSizes || []) lines.push(`--wp--preset--font-size--${f.slug}: ${f.size};`);
  for (const f of s.typography?.fontFamilies || []) lines.push(`--wp--preset--font-family--${f.slug}: ${f.fontFamily};`);
  for (const p of s.spacing?.spacingSizes || []) lines.push(`--wp--preset--spacing--${p.slug}: ${p.size};`);
  return lines;
}

function presetClasses(json) {
  const s = json.settings || {};
  const out = [];
  for (const c of s.color?.palette || []) {
    out.push(`.has-${c.slug}-color{color:var(--wp--preset--color--${c.slug})}`);
    out.push(`.has-${c.slug}-background-color{background-color:var(--wp--preset--color--${c.slug})}`);
  }
  for (const f of s.typography?.fontSizes || []) out.push(`.has-${f.slug}-font-size{font-size:var(--wp--preset--font-size--${f.slug})}`);
  return out;
}

function fontFaces(json, themeDir) {
  const out = [];
  for (const fam of json.settings?.typography?.fontFamilies || []) {
    for (const ff of fam.fontFace || []) {
      const src = (ff.src || []).map((u) => path.join(themeDir, u.replace(/^file:\.?\/?/, "")))[0];
      if (!src || !fs.existsSync(src)) continue;
      const b64 = fs.readFileSync(src).toString("base64");
      out.push(
        `@font-face{font-family:"${ff.fontFamily}";font-style:${ff.fontStyle || "normal"};font-weight:${ff.fontWeight || "400"};` +
          `font-display:${ff.fontDisplay || "swap"};src:url(data:font/woff2;base64,${b64}) format("woff2")}`
      );
    }
  }
  return out;
}

function globalStyles(json) {
  const st = json.styles || {};
  const body = [];
  if (st.color?.background) body.push(`background-color:${resolveVar(st.color.background)}`);
  if (st.color?.text) body.push(`color:${resolveVar(st.color.text)}`);
  if (st.typography?.fontFamily) body.push(`font-family:${resolveVar(st.typography.fontFamily)}`);
  if (st.typography?.fontSize) body.push(`font-size:${resolveVar(st.typography.fontSize)}`);
  if (st.typography?.lineHeight) body.push(`line-height:${st.typography.lineHeight}`);
  return `body{margin:0;${body.join(";")}}`;
}

// ---- layout classes (WP adds these at render time, they are not in the saved markup) ----------
const JUSTIFY = { left: "flex-start", right: "flex-end", center: "center", "space-between": "space-between", stretch: "stretch" };
const VALIGN = { top: "flex-start", center: "center", bottom: "flex-end" };

function layoutPatch(attrs) {
  const l = attrs.layout;
  const linkColor = resolveVar(attrs.style?.elements?.link?.color?.text);
  const link = linkColor ? `--preview-link:${linkColor}` : "";
  if (!l) return link ? { cls: "", style: link } : null;
  if (l.type === "flex") {
    const st = ["display:flex", `flex-wrap:${l.flexWrap || "wrap"}`];
    if (l.orientation === "vertical") st.push("flex-direction:column", `align-items:${JUSTIFY[l.justifyContent] || "flex-start"}`);
    else {
      if (l.justifyContent) st.push(`justify-content:${JUSTIFY[l.justifyContent] || l.justifyContent}`);
      st.push(`align-items:${VALIGN[l.verticalAlignment] || "center"}`);
    }
    st.push("gap:var(--wp--preset--spacing--30,1.5rem)");
    if (link) st.push(link);
    return { cls: "is-layout-flex", style: st.join(";") };
  }
  if (l.type === "constrained") return { cls: "is-layout-constrained", style: link };
  return null;
}

// Add class/style to the opening tag that follows a block comment.
function patchNextTag(html, re, patchFor) {
  return html.replace(re, (m, attrStr, tail) => {
    const p = patchFor(parseAttrs(attrStr));
    if (!p) return m;
    const patched = tail.replace(/^(\s*<[a-z0-9]+)([^>]*)>/i, (tm, open, rest) => {
      let r = rest;
      if (p.cls) r = /class="/.test(r) ? r.replace(/class="/, `class="${p.cls} `) : ` class="${p.cls}"` + r;
      if (p.style) r = /style="/.test(r) ? r.replace(/style="/, `style="${p.style};`) : r + ` style="${p.style}"`;
      return `${open}${r}>`;
    });
    return m.slice(0, m.length - tail.length) + patched;
  });
}

// ---- WP blocks that render server-side ---------------------------------------------------------
function siteTitleHtml(attrs, title) {
  const cls = ["wp-block-site-title"];
  if (attrs.fontSize) cls.push(`has-${attrs.fontSize}-font-size`);
  const st = [];
  const ty = attrs.style?.typography || {};
  if (ty.fontWeight) st.push(`font-weight:${ty.fontWeight}`);
  st.push("margin:0");
  const level = attrs.level === 0 || attrs.level === undefined ? "p" : `h${attrs.level}`;
  return `<${level} class="${cls.join(" ")}" style="${st.join(";")}"><a href="/" style="text-decoration:none;color:inherit">${esc(title)}</a></${level}>`;
}

const navHtml = (attrs, links) => {
  const cls = ["wp-block-navigation"];
  if (attrs.fontSize) cls.push(`has-${attrs.fontSize}-font-size`);
  const justify = JUSTIFY[attrs.layout?.justifyContent] || "flex-end";
  return (
    `<nav class="${cls.join(" ")}" aria-label="Main" style="display:flex;flex-wrap:wrap;gap:var(--wp--preset--spacing--30,1.5rem);justify-content:${justify}">` +
    links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join("") +
    `</nav>`
  );
};

const linkRe = new RegExp(String.raw`<!--\s*wp:navigation-link\s+(\{[\s\S]*?\})\s*\/-->`, "g");
const navLinks = (html) =>
  [...html.matchAll(linkRe)].map((m) => parseAttrs(m[1])).filter((a) => a.label).map((a) => ({ label: a.label, url: a.url || "#" }));

// ---- main ----------------------------------------------------------------------------------------
export function buildStaticPreview(themeDir, outFile) {
  const dir = path.resolve(themeDir);
  const json = JSON.parse(read(path.join(dir, "theme.json")) || "{}");
  const front = read(path.join(dir, "templates", "front-page.html"));
  if (!front) throw new Error(`no templates/front-page.html in ${dir}`);
  const parts = { header: read(path.join(dir, "parts", "header.html")), footer: read(path.join(dir, "parts", "footer.html")) };

  // site title: the title link in the page's own header, else the theme name
  const themeName = /Theme Name:\s*(.+)/.exec(read(path.join(dir, "style.css")))?.[1]?.trim();
  const headerTitle = /site-header[\s\S]*?<a href="\/">([^<]+)<\/a>/.exec(front)?.[1];
  const siteTitle = headerTitle || themeName || path.basename(dir);

  // nav links wherever the theme has them (header.html itself holds an empty navigation block; WP fills it from the menu)
  const links = navLinks(front + parts.header + parts.footer);

  // 1. template-part references -> the part's markup (inlined, raw: comments are stripped afterwards)
  let html = front.replace(/<!--\s*wp:template-part\s+(\{[\s\S]*?\})\s*\/-->/g, (m, a) => parts[parseAttrs(a).slug] ?? "");

  // 2. navigation (with or without children) and site-title -> plain html
  html = html.replace(/<!--\s*wp:navigation(?:\s+(\{[\s\S]*?\}))?\s*-->[\s\S]*?<!--\s*\/wp:navigation\s*-->/g, (m, a) => navHtml(parseAttrs(a), navLinks(m)));
  html = html.replace(/<!--\s*wp:navigation(?:\s+(\{[\s\S]*?\}))?\s*\/-->/g, (m, a) => navHtml(parseAttrs(a), links));
  html = html.replace(/<!--\s*wp:site-title(?:\s+(\{[\s\S]*?\}))?\s*\/-->/g, (m, a) => siteTitleHtml(parseAttrs(a), siteTitle));

  // 3. layout classes onto the tag after each group/columns comment, then strip every remaining block comment
  html = patchNextTag(html, /<!--\s*wp:(?:group|columns|column)\s+(\{[\s\S]*?\})\s*-->(\s*<[^>]*>)/g, layoutPatch);
  html = html.replace(/<!--\s*\/?wp:[\s\S]*?-->/g, "").replace(/\n{3,}/g, "\n\n").trim();

  const wide = json.settings?.layout?.wideSize || "1200px";
  const content = json.settings?.layout?.contentSize || "720px";
  const css = [
    ...fontFaces(json, dir),
    `:root{${themeVars(json).join("")}--content-size:${content};--wide-size:${wide}}`,
    "*{box-sizing:border-box}",
    globalStyles(json),
    "img{max-width:100%;height:auto}",
    `a{color:${resolveVar(json.styles?.elements?.link?.color?.text) || "inherit"}}`,
    ".has-link-color a{color:var(--preview-link,inherit)}",
    ".wp-block-navigation a{text-decoration:none;color:inherit}",
    ".is-layout-constrained>*{max-width:var(--content-size);margin-left:auto;margin-right:auto}",
    ".is-layout-constrained>*+*{margin-block-start:var(--wp--preset--spacing--30,1.5rem)}",
    ".is-layout-constrained>.alignwide,.alignwide{max-width:var(--wide-size);margin-left:auto;margin-right:auto}",
    ".is-layout-constrained>.alignfull,.alignfull{max-width:none;width:100%}",
    ".has-text-align-center{text-align:center}.has-text-align-right{text-align:right}",
    ".wp-block-separator{border:0;border-top:1px solid currentColor;opacity:.25}",
    ...presetClasses(json),
    // the theme's own stylesheet (tokens, components), minus the WP header comment
    read(path.join(dir, "style.css")).replace(/^\s*\/\*[\s\S]*?\*\//, ""),
  ].join("\n");

  const out = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(siteTitle)} (static preview)</title>
<style>
${css}
</style>
</head>
<body>
${html}
</body>
</html>
`;
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(outFile, out);
  return { file: path.resolve(outFile), bytes: Buffer.byteLength(out), siteTitle, navLinks: links.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [themeDir, out] = process.argv.slice(2);
  if (!themeDir) { console.error("Usage: node staticpreview.mjs <themeDir> [out.html]"); process.exit(1); }
  const r = buildStaticPreview(themeDir, out || path.join("previews", `${path.basename(path.resolve(themeDir))}-static.html`));
  console.log(`${r.file} (${(r.bytes / 1024).toFixed(1)} KB, title "${r.siteTitle}", ${r.navLinks} nav links)`);
}
