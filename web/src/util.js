export const MAX_BYTES = 50 * 1024 * 1024;

// Fixed text per theme, from reference/fe15 (PickTheme board). It describes the templates, not the user's site.
const SHARED = ["Blocks fade in once as you scroll", "Your words, links and images are kept"];
export const THEMES = {
  minimal: {
    name: "Light minimal", font: "Inter", subtitle: "Floating pill menu on top",
    about: "A floating pill menu sits on top and stays in view. Content is one centred column with thin rules, easy to read on any screen.",
    points: ["Menu on top, one centred column", "Thin rules, photos with soft corners", "Inter font, bundled offline", ...SHARED],
  },
  sidebar: {
    name: "Sidebar", font: "DM Sans", subtitle: "Floating menu on the left",
    about: "A rounded menu floats on the left and stays in view while you scroll. Content sits in big rounded cards, the first one tinted with your brand colour.",
    points: ["Menu on the left, becomes a top bar on phones", "Big rounded cards and photos", "DM Sans font, bundled offline", ...SHARED],
  },
  pill: {
    name: "Floatbar", font: "Archivo", subtitle: "Small floating menu, full-screen sections",
    about: "A small menu bar floats on top of full-screen sections, each on its own colour, with large headings and a footer on the main colour.",
    points: ["Floating menu, with a More button for links that do not fit", "Full-screen sections, photos large", "Archivo font, bundled offline", ...SHARED],
  },
};
// until the new picker: a job saved with a v3 key is shown under the old template that draws it
const DRAWN_BY = { floatbar: "pill", bigname: "minimal" };
export const themeName = (t) => (THEMES[t] || THEMES[DRAWN_BY[t]])?.name || t;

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
