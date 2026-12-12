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

function heading(text, level, { fontSize, align, textColor } = {}) {
  const attrs = {};
  if (align) attrs.textAlign = align;
  if (level !== 2) attrs.level = level;
  if (textColor) attrs.textColor = textColor;
  if (fontSize) attrs.fontSize = fontSize;
  const cls = ["wp-block-heading", align && `has-text-align-${align}`, textColor && `has-${textColor}-color has-text-color`, fontSize && `has-${fontSize}-font-size`].filter(Boolean).join(" ");
  return block("heading", attrs, `<h${level} class="${cls}">${esc(text)}</h${level}>`);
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

const sectionPad = { top: SP(60), bottom: SP(60) };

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

// A row of buttons: first one filled, the rest outlined. onDark: outline text uses the light colour.
function buttonsRow(list, onDark) {
  const r = TOKENS.borderRadius;
  const btns = list.map((b, i) => {
    const label = esc(b.text);
    const href = b.href ? ` href="${esc(b.href)}"` : "";
    return i === 0
      ? block("button", { backgroundColor: "primary", textColor: "base", style: { border: { radius: r } }, ...(b.href && { url: b.href }) },
          `<div class="wp-block-button"><a class="wp-block-button__link has-base-color has-primary-background-color has-text-color has-background wp-element-button"${href} style="border-radius:${r}">${label}</a></div>`)
      : block("button", { className: "is-style-outline", ...(onDark && { textColor: "base" }), style: { border: { radius: r } }, ...(b.href && { url: b.href }) },
          `<div class="wp-block-button is-style-outline"><a class="wp-block-button__link${onDark ? " has-base-color has-text-color" : ""} wp-element-button"${href} style="border-radius:${r}">${label}</a></div>`);
  });
  return block("buttons", { layout: { type: "flex", justifyContent: "center" } }, `<div class="wp-block-buttons">\n${btns.join("\n")}\n</div>`);
}

function imageBlock(image, img) {
  const url = img(image.src);
  const r = TOKENS.cardRadius;
  return block("image", { sizeSlug: "large", linkDestination: "none", style: { border: { radius: r } } },
    `<figure class="wp-block-image size-large has-custom-border"><img src="${url}" alt="${esc(image.alt)}" style="border-radius:${r}"/></figure>`);
}

function renderHero(s, img) {
  const cover = !!s.image;
  const onImg = cover ? "base" : undefined; // text sits on a dark overlay when there is an image
  const parts = [heading(s.heading, 1, { align: "center", fontSize: "xx-large", textColor: onImg })];
  if (s.subheading) parts.push(paragraph(s.subheading, { align: "center", textColor: onImg || "secondary", fontSize: "large" }));
  if (s.buttons?.length) parts.push(buttonsRow(s.buttons, cover));
  if (cover) {
    // wp:cover with the page's hero image behind a dark overlay
    const url = img(s.image.src);
    const pad = { top: SP(70), bottom: SP(70), left: SP(40), right: SP(40) };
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
    padding: { top: SP(70), bottom: SP(70), left: SP(40), right: SP(40) },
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
      padding: { top: SP(30), bottom: SP(30), left: SP(30), right: SP(30) },
      layout: { type: "constrained" },
      inner: [item.image ? imageBlock(item.image, img) : null, heading(item.title, 3, { fontSize: "large" }), item.text ? paragraph(item.text, { fontSize: "small", textColor: "secondary" }) : null].filter(Boolean).join("\n"),
    })
  );
  parts.push(group({ align: "wide", layout: { type: "grid", columnCount: 3, minimumColumnWidth: "16rem" }, inner: cards.join("\n") }));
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
    return `<div style="margin-bottom:1.25rem">${label}${input}</div>`;
  });
  const submit = esc(s.submitLabel || "Send");
  const form = `<form class="adaptive-form" action="#" method="post">\n${rows.join("\n")}\n<button type="submit" class="wp-element-button">${submit}</button>\n</form>`;
  const parts = [];
  if (s.heading) parts.push(heading(s.heading, 2));
  if (s.intro) parts.push(paragraph(s.intro, { textColor: "secondary" }));
  parts.push(block("html", {}, form));
  return {
    markup: group({ tag: "section", anchor, align: "wide", padding: sectionPad, layout: { type: "constrained" }, inner: parts.join("\n") }),
    generatedNames: fields.filter((f) => f.generatedName).map((f) => `${f.label || f.type} -> ${f.name}`),
  };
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
  for (const s of sections) {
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
