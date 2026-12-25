// Agent 5 only: structure.mjs (detect) -> templategen.mjs (build theme) -> validate-theme.mjs (check).
// No Claude API calls and no Agents 1-4: it reads an already-fixed page (e.g. candidate/ from a full run).
// Usage: node agent5-only.mjs <candidateFolder> <entryFile> [--full] [--slug=name] [--preview] [--original=<folder>]
//   --preview: afterwards serve 3 live URLs (original site, candidate/fixed site, generated theme) until Ctrl+C,
//   the same way e2e.mjs does (serve-all.mjs). --original defaults to testing1/ (falls back to the candidate
//   folder, with a note, if the original page is not there). Scores are computed by the local analyzer, no API.
//   default validation = the offline checks (structure, name, index, theme.json, palette contrast);
//   --full adds the live WordPress Playground checks (activation + rendered score), which need network.
import fs from "node:fs";
import path from "node:path";
import { formatReport } from "./structure.mjs";
import { generateAdaptiveTheme } from "./templategen.mjs";
import { validateStatic, validateAll } from "./validate-theme.mjs";
import { serveAll, printRows } from "./serve-all.mjs";
import { parseJobArgs } from "./jobkit.mjs";

// --workdir <dir>: the theme (and zip) go to <dir>/generated;  --input <file>: the page to build from
const job = parseJobArgs(process.argv.slice(2));
const args = job.rest;
const full = args.includes("--full");
const preview = args.includes("--preview");
const slug = args.find((a) => a.startsWith("--slug="))?.slice(7) || "adaptive-demo";
let [folder = job.paths.candidate, entry] = args.filter((a) => !a.startsWith("--"));
if (job.input) { folder = path.dirname(path.resolve(job.input)); entry = path.basename(job.input); }
let originalDir = args.find((a) => a.startsWith("--original="))?.slice(11) || "testing1/";
const file = path.resolve(folder, entry || fs.readdirSync(folder).find((f) => f.endsWith(".html")) || "");
if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
  console.error("Usage: node agent5-only.mjs <candidateFolder> <entryFile> [--full] [--slug=name] [--workdir <dir>] [--input <file>]\nnot found: " + file);
  process.exit(1);
}
const outDir = job.paths.generated;

console.log(`Agent 5 only (no API calls, no Agents 1-4)\ninput: ${file}\n`);
const t = await generateAdaptiveTheme(file, path.join(outDir, slug));
console.log("\n" + formatReport(t.sections));
console.log(`\nTheme dir:  ${t.dir}\nstyle.css:  ${path.join(t.dir, "style.css")}\nfront-page: ${t.frontPage}\nZip:        ${t.zip}`);
if (t.notes.generatedNames.length) console.log(`Generated form field names: ${t.notes.generatedNames.join("; ")}`);
if (t.notes.images.missing.length) console.log(`Images not copied: ${t.notes.images.missing.join("; ")}`);

console.log(`\nValidation (${full ? "all 7 checks, live Playground" : "offline checks; --full adds Playground"}):`);
const v = full ? await validateAll(t.dir, slug) : await validateStatic(t.dir);
for (const c of v.checks) console.log(`  ${c.id} ${c.name.padEnd(17)} ${c.passed ? "PASS" : "FAIL"}  ${String(c.detail).split("\n")[0].slice(0, 160)}`);
console.log(v.passed ? "\nAll checks passed." : "\nSome checks FAILED.");
const code = v.passed ? 0 : 1;
if (!preview) process.exit(code);

// ---- --preview: original + candidate (fixed) + generated theme, live until Ctrl+C --------------------
const entryName = path.basename(file);
if (!fs.existsSync(path.join(originalDir, entryName))) {
  console.log(`\n(original page not found at ${path.join(originalDir, entryName)}; showing the candidate as "Original" too. Pass --original=<folder>.)`);
  originalDir = path.dirname(file);
}
let running = null, stopping = false;
const shutdown = async (c) => {
  if (stopping) return;
  stopping = true;
  console.log("\nStopping all servers...");
  await running?.stop();
  console.log("All servers stopped.");
  process.exit(c);
};
process.on("SIGINT", () => shutdown(code));
process.on("SIGTERM", () => shutdown(code));
try {
  if (!v.passed) console.log("\nNote: validation failed (see above); serving the theme anyway.");
  running = await serveAll({ folder: originalDir, entry: entryName, themeDir: t.dir, slug, contentFile: file, fixedDir: path.dirname(file), fixedFresh: true });
  printRows(running.rows);
  console.log("\nAll servers are running. Press Ctrl+C to stop them.");
  await new Promise(() => {});
} catch (e) {
  console.error("could not start the preview servers:", e.message);
  // "fetch failed" hides the real reason in error.cause (DNS ENOTFOUND, TLS cert, ETIMEDOUT, ECONNREFUSED...).
  // Walk the whole cause chain (AggregateError.errors included) and print code/syscall/hostname/address/port.
  const seen = new Set();
  const describe = (err, depth = 0) => {
    if (!err || seen.has(err) || depth > 6) return;
    seen.add(err);
    const pad = "  ".repeat(depth + 1);
    const bits = ["name", "code", "errno", "syscall", "hostname", "address", "port"]
      .filter((k) => err[k] !== undefined).map((k) => `${k}=${err[k]}`);
    console.error(`${pad}${depth ? "caused by: " : "cause chain: "}${err.message ?? err}${bits.length ? `  [${bits.join(", ")}]` : ""}`);
    if (err.cause !== undefined) describe(err.cause, depth + 1);
    for (const sub of err.errors ?? []) describe(sub, depth + 1);
  };
  if (e?.cause === undefined && !e?.errors) console.error("  (no error.cause attached; stack follows)\n" + e?.stack);
  else describe(e);
  await shutdown(1);
}
