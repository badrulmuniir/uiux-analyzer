import { TEMPLATES, savedChoice } from "../../shared/design.mjs";

export const MAX_BYTES = 50 * 1024 * 1024;

// Fixed text per template, in the order of the cards. It describes the templates, not the user's site.
const KEPT = "Your words, links and images are kept";
const card = (key, font, subtitle, about, points) => ({ name: TEMPLATES[key].name, font, subtitle, about, points: [...points, `${font} headings, bundled offline`, KEPT] });
export const THEMES = {
  bigname: card("bigname", "Roboto Serif", "Your site name as wide as the screen",
    "A menu bar stays on top, with your site name under it as wide as the screen. A name over 20 letters is shown at normal size.",
    ["Menu on top, with a More button for links that do not fit", "Large headings, each photo beside its words"]),
  sidebar: card("sidebar", "Bricolage Grotesque", "Full-height menu on the left",
    "A panel with your name, menu and address stays on the left while you scroll. On a phone it becomes a bar on top.",
    ["Menu on the left, becomes a top bar on phones", "Photo items in rows of two or three"]),
  floatbar: card("floatbar", "Archivo", "Small floating menu, full-screen sections",
    "A small menu bar floats on top of full-screen sections, each on its own colour, with large headings and a footer on the main colour.",
    ["Floating menu, with a More button for links that do not fit", "Full-screen sections, photos large"]),
};
// a job saved under an old template name is shown under the new one (the Phase 1 mapping)
export const themeName = (t) => TEMPLATES[savedChoice({ template: t }).template].name;

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export const scoreColor = (n) => (n >= 80 ? "var(--ok)" : n >= 50 ? "var(--warn)" : "var(--bad)");

// One-line job meta for the sidebar: state and the real score(s).
export function jobMeta(j) {
  if (j.state === "queued") return { text: "Queued", tone: "muted" };
  if (j.state === "running") return { text: j.scoreBefore != null ? `Running · score ${j.scoreBefore}` : "Running", tone: "accent" };
  if (j.state === "error") return { text: "Error", tone: "bad" };
  if (j.scoreBefore == null) return { text: "Done", tone: "ok" };
  return j.scoreAfter != null
    ? { text: `Score ${j.scoreBefore} to ${j.scoreAfter}`, tone: "ok" }
    : { text: `Score ${j.scoreBefore} · no fix applied`, tone: "muted" };
}

// Read the .html file names from a zip's central directory in the browser (no library).
// Returns [] when anything looks odd: the caller then just offers auto-detect.
export async function listHtmlInZip(file) {
  try {
    const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer());
    let eocd = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return [];
    const count = tail.getUint16(eocd + 10, true);
    const size = tail.getUint32(eocd + 12, true);
    const offset = tail.getUint32(eocd + 16, true);
    const cd = new DataView(await file.slice(offset, offset + size).arrayBuffer());
    const names = [];
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const nameLen = cd.getUint16(p + 28, true), extra = cd.getUint16(p + 30, true), comment = cd.getUint16(p + 32, true);
      const name = new TextDecoder().decode(new Uint8Array(cd.buffer, p + 46, nameLen));
      if (/\.html?$/i.test(name) && !name.startsWith("__MACOSX/")) names.push(name);
      p += 46 + nameLen + extra + comment;
    }
    return names.slice(0, 50);
  } catch {
    return [];
  }
}
