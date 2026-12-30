// End-to-end journey:
//   accessibility pipeline (Agents 1-4) -> preview -> brand colour -> theme -> zip -> validation -> content preview
// Agent 5 (theme + content) consumes the pipeline's FIXED output in candidate/. If the pipeline was
// rejected or produced nothing, it falls back to the original and says so.
// Usage: node e2e.mjs [folder] [entry] [--preset] [--no-serve] [--no-playground] [--skip-fix]
//                     [--workdir <dir>] [--input <file>] [--playground]      (default: testing1/ demo-site.html)
//   --no-playground: skip the steps that need WordPress Playground (activation, rendered score, content preview)
//   --skip-fix:      analyze only; do not run the fix agents (no API calls). Agent 5 uses the original page.
//   --workdir <dir>: JOB MODE. All outputs (original/, candidate/, generated/, previews/, reports/) go inside <dir>,
//                    plus status.json (written after every step) and result.json (at the end), a theme zip and a
//                    fixed-site zip. Playground is OFF by default here (--playground turns it on) and a Playground
//                    failure is a warning, never a job error.
//   --input <file>:  the uploaded site's entry html (instead of [folder] [entry]).
//   --from-agents:   Agents 1 to 4 already ran one at a time (agent.mjs): start from their files (job mode only).
//   --no-design:     "Finish without new design": no React site (with --from-agents).
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "./pipeline.mjs";
import { evaluate, runAnalyzer } from "./evaluate.mjs";
import { screenshot } from "./preview.mjs";
import { extractBrandColors } from "./colors.mjs";
import { generateTheme, zipTheme } from "./themegen.mjs";
import { savedChoice } from "./shared/design.mjs";
import { formatReport } from "./structure.mjs";
import { generateAdaptiveTheme } from "./templategen.mjs";
import { validateAll, validateStatic, validateWordPress } from "./validate-theme.mjs";
import { previewWithContent } from "./content-import.mjs";
import { serveAll, printRows } from "./serve-all.mjs";
import { buildStaticPreview } from "./staticpreview.mjs";
import { parseJobArgs, StatusWriter, writeJsonAtomic, zipFolder } from "./jobkit.mjs";
import { reactStep, reactWarnings } from "./lib/agent5/outcome.mjs";
import { scoreSite } from "./lib/agent5/site-score.mjs";
import { issueDetail, loadState } from "./lib/agent-state.mjs";

// Arguments: [folder] [entry]  or a single path to the html file; flag --preset = legacy Agent 5 v1.
let job;
try {
  job = parseJobArgs(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
const argv = job.rest;
const JOB = !!job.workdir; // job mode: everything inside the workdir + status.json/result.json
const LEGACY_THEME = argv.includes("--legacy-theme"); // the old WordPress theme steps (5-8) are kept in the repo but off by default
const PRESET = argv.includes("--preset"); // default (no flag) = Agent 5 v2, adaptive
const SKIP_FIX = argv.includes("--skip-fix");
const FROM_AGENTS = JOB && argv.includes("--from-agents");
const NO_DESIGN = FROM_AGENTS && argv.includes("--no-design");
const TEMPLATE = savedChoice({ template: argv.find((a) => a.startsWith("--template="))?.slice("--template=".length) }).template; // React site template; default floatbar
// colour and font set of the new templates (shared/design.mjs); none given: the template's suggested ones
const option = (name) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const LOOK = { colours: option("colours"), font: option("font") };
// the values of a colour set an admin added are kept with the job
if (job.workdir) {
  try { LOOK.colourSet = JSON.parse(fs.readFileSync(path.join(job.workdir, "meta.json"), "utf8")).colourSet; } catch {}
}
const NO_PLAYGROUND = argv.includes("--no-playground") || (JOB && !argv.includes("--playground")); // web jobs do not wait for Playground
const positional = argv.filter((a) => !a.startsWith("--"));
let folder = positional[0] || "testing1/";
let entry = positional[1] || "demo-site.html";
if (positional[0] && !positional[1] && fs.existsSync(positional[0]) && fs.statSync(positional[0]).isFile()) {
  folder = path.dirname(positional[0]); // a single html file was given
  entry = path.basename(positional[0]);
}
if (job.input) {
  folder = path.dirname(path.resolve(job.input));
  entry = path.basename(job.input);
}
const STYLE = "modern";
const SLUG = PRESET ? "modern-brand" : "adaptive-demo";
const MODE = PRESET ? "preset (v1, --preset)" : "adaptive (v2, default)";
const OUT_DIR = job.paths.generated;
const CAND = job.paths.candidate;
const PREVIEWS = job.paths.previews;
const PW_WARNING = "Live WordPress checks skipped: Playground unavailable";

// ---- job plumbing: status.json, log, crash safety -----------------------------------------------------------
const status = new StatusWriter(job.workdir);
let finished = false;
if (JOB) {
  fs.mkdirSync(job.paths.reports, { recursive: true });
  const logFile = path.join(job.paths.reports, "e2e.log");
  fs.writeFileSync(logFile, "");
  for (const m of ["log", "error"]) {
    const orig = console[m].bind(console);
    console[m] = (...a) => {
      orig(...a);
      try { fs.appendFileSync(logFile, a.join(" ") + "\n"); } catch {}
    };
  }
  status.set({ state: "running", step: 0, stepName: "starting" });
  if (FROM_AGENTS) status.set({ agent: NO_DESIGN ? 4 : 5 });
  // Never leave status.json stale: any crash or kill ends in state "error".
  const crash = (why) => {
    if (finished) return;
    finished = true;
    try { status.error(why); } catch {}
    process.exit(1);
  };
  process.on("uncaughtException", (e) => crash(e?.message || String(e)));
  process.on("unhandledRejection", (e) => crash(e?.message || String(e)));
  process.on("SIGINT", () => crash("interrupted"));
  process.on("SIGTERM", () => crash("interrupted"));
}
const fail = (message) => {
  // a real failure (Agents 1-5 or zip creation) in job mode: error status, stop
  if (JOB && !finished) {
    finished = true;
    status.error(message);
    console.log(`\nJOB FAILED: ${message}`);
    process.exit(1);
  }
};

console.log(`Agent 5 mode: ${MODE}${PRESET ? "" : "  [structure.mjs + templategen.mjs; pass --preset for the legacy themegen.mjs template]"}`);
if (JOB) console.log(`Job mode: workdir ${job.workdir}  (playground ${NO_PLAYGROUND ? "off" : "on"}, fix ${SKIP_FIX ? "skipped" : "on"})`);

const results = {}; // summary line per step
const failures = [];
// fatal: in job mode a failure here means state "error" (the legacy run keeps going and reports at the end)
const step = async (n, title, fn, { fatal = false } = {}) => {
  console.log(`\n=== Step ${n}: ${title} ===`);
  try {
    await fn();
  } catch (e) {
    failures.push(`step ${n} (${title}): ${e.message}`);
    console.log(`  FAILED: ${e.message}`);
    if (fatal) fail(`${title}: ${e.message}`);
  }
};
// the old theme steps only run with --legacy-theme (Agent 5 now builds a React site)
const lstep = (...a) => (LEGACY_THEME ? step(...a) : Promise.resolve());
const ids = (issues) => [...new Set(issues.map((i) => i.id))];
const pngSize = (p) => {
  const b = fs.readFileSync(p);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}px`;
};
const rel = (p) => (JOB ? path.relative(job.workdir, p).split(path.sep).join("/") : p);

// Where Agent 5 reads from. Set after the pipeline: candidate/ only when THIS run's pipeline was
// accepted (candidate/ persists between runs, so an old one must never be trusted).
let pipelineAccepted = false;
let fixRejected = false; // the agents ran but no fix was acceptable (not a crash)
let validationPassed = false;
let scoreBeforeVal;
let scoreAfterVal;
let issuesFound = 0;
let fixedIds = [];
let issuesDetail = []; // per-issue record for the report (result.json "issues"); added in v1.1

let remainingIds = [];
let attemptsVal = 0;
let source = { dir: folder, entry, label: "original", fixed: false };

let brandCss = "";
let themeResult = null;
let brand = null;
let themeZipPath = null;
let fixedZipPath = null;
let staticPreviewPath = null;
let themeChecks = null;

// 1 upload --------------------------------------------------------------------
await step(1, "input", async () => {
  status.set({ step: 1 });
  const input = path.resolve(folder, entry);
  if (!fs.existsSync(input)) throw new Error(`input not found: ${input}`);
  console.log(`  input: ${input}`);
  if (JOB) {
    // the job works on its own copy of the uploaded site, so the original is never touched
    const src = path.resolve(folder);
    if (job.workdir === src || job.workdir.startsWith(src + path.sep)) throw new Error("the workdir must not be inside the uploaded site folder");
    fs.cpSync(src, job.paths.original, { recursive: true });
    folder = job.paths.original;
    source = { dir: folder, entry, label: "original", fixed: false };
    console.log(`  copied to: ${job.paths.original}`);
  }
}, { fatal: true });

// 2-4 analyze / fix / validate ----------------------------------------------------------------------------------
await step(2, SKIP_FIX ? "analyze (--skip-fix: no fix agents)" : "accessibility pipeline (Agents 1-4)", async () => {
  status.set({ step: 2 });
  const s = { issues: [], scoreBefore: 0, scoreAfter: null, accepted: false, attempts: 0 };
  if (FROM_AGENTS) {
    Object.assign(s, loadState(job.workdir, SKIP_FIX));
    status.set({ step: SKIP_FIX ? 2 : 4, scoreBefore: s.scoreBefore, issuesFound: ids(s.issues).length });
    if (SKIP_FIX) status.warn("Fix skipped (--skip-fix): the React site is built from the original site");
  } else if (SKIP_FIX) {
    const ev = evaluate(runAnalyzer(path.join(folder, entry)));
    s.issues = ev.issues;
    s.scoreBefore = ev.score;
    status.set({ step: 2, scoreBefore: ev.score, issuesFound: ids(ev.issues).length });
    status.warn("Fix skipped (--skip-fix): the React site is built from the original site");
  } else {
    // stream node by node so status.json follows the pipeline (analyze -> fix <-> validate)
    const stream = await pipeline.stream({ dir: folder, entry, candidateDir: CAND }, { streamMode: "updates" });
    for await (const upd of stream) {
      for (const [node, u] of Object.entries(upd)) {
        Object.assign(s, u);
        if (node === "analyzerNode") status.set({ step: 2 });
        if (node === "evaluatorNode") status.set({ step: 2, scoreBefore: u.scoreBefore, issuesFound: ids(u.issues).length });
        if (node === "improverNode") status.set({ step: 3, attempts: u.attempts });
        if (node === "validatorNode") status.set({ step: 4, scoreAfter: u.scoreAfter ?? null, attempts: s.attempts });
      }
    }
  }
  scoreBeforeVal = s.scoreBefore;
  scoreAfterVal = SKIP_FIX ? s.scoreBefore : s.scoreAfter ?? s.scoreBefore;
  attemptsVal = s.attempts;
  const before = ids(s.issues);
  issuesFound = before.length;
  const scoreAfter = scoreAfterVal; // equals scoreBefore when there was nothing to fix
  let remaining = [];
  let afterIssues = null; // issue objects of the fixed copy (null when there is no fixed copy)
  if (SKIP_FIX) {
    remaining = before;
  } else if (fs.existsSync(path.join(CAND, entry))) {
    afterIssues = evaluate(runAnalyzer(path.join(CAND, entry))).issues;
    remaining = ids(afterIssues);
  } else if (!s.accepted) {
    remaining = before;
  }
  const fixed = before.filter((id) => !remaining.includes(id));
  fixedIds = fixed;
  issuesDetail = issueDetail(s.issues, afterIssues);
  remainingIds = remaining;

  console.log(`  scoreBefore: ${s.scoreBefore}`);
  console.log(`  scoreAfter:  ${SKIP_FIX ? "n/a (fix skipped)" : scoreAfter}`);
  console.log(`  accepted:    ${SKIP_FIX ? "n/a (fix skipped)" : s.accepted}`);
  console.log(`  attempts:    ${s.attempts}`);
  console.log(`  issues fixed (${fixed.length}):     ${fixed.join(", ") || "none"}`);
  console.log(`  issues remaining (${remaining.length}): ${remaining.join(", ") || "none"}`);

  results.fix = SKIP_FIX
    ? `${s.scoreBefore} (analyzed only, --skip-fix)`
    : `${s.scoreBefore} -> ${scoreAfter} (${s.accepted ? "accepted" : "REJECTED"}, ${s.attempts} attempt${s.attempts === 1 ? "" : "s"})`;
  status.set({
    step: SKIP_FIX ? 2 : 4,
    scoreBefore: s.scoreBefore,
    scoreAfter: SKIP_FIX ? null : s.accepted ? scoreAfter : s.scoreAfter ?? null,
    issuesFound,
    issuesFixed: fixed.length,
    attempts: s.attempts,
  });
  if (SKIP_FIX) return; // not a failure: the user chose not to fix
  if (!s.accepted) {
    // The agents ran but found no acceptable fix: a legitimate outcome, not a crash. The job carries on with the original.
    fixRejected = true;
    status.warn("No accessibility fix was accepted; the React site is built from the original site");
    throw new Error("the pipeline did not accept a fix");
  }
  pipelineAccepted = true;
}, { fatal: false });
// (an exception inside the step above, as opposed to a rejected fix, is a real Agent 1-4 failure)
if (JOB && failures.some((f) => f.startsWith("step 2")) && !fixRejected) {
  fail(failures.find((f) => f.startsWith("step 2"))); // the analyzer or a fix agent crashed
}

// choose the source for everything Agent 5 does ----------------------------------
const candidateFile = path.resolve(CAND, entry);
if (SKIP_FIX) {
  source = { dir: folder, entry, label: "original (--skip-fix)", fixed: false };
} else if (pipelineAccepted && issuesFound > 0 && fs.existsSync(candidateFile)) {
  source = { dir: CAND, entry, label: "candidate/ (fixed)", fixed: true };
} else if (pipelineAccepted && issuesFound === 0) {
  source = { dir: folder, entry, label: "original (nothing needed fixing)", fixed: false };
} else {
  const why = !pipelineAccepted ? "the pipeline did not succeed in this run" : "the pipeline produced no candidate file";
  source = { dir: folder, entry, label: "original (FIXES NOT APPLIED)", fixed: false };
  console.log("\n  ****************************************************************");
  console.log(`  WARNING: ${why}.`);
  console.log("  The accessibility fixes were NOT applied: the brand colour, theme and");
  console.log("  content preview below use the ORIGINAL site, not a fixed version.");
  console.log("  ****************************************************************");
}
console.log(`\n  Agent 5 source: ${source.label}  (${path.join(source.dir, source.entry)})`);

// 3 ---------------------------------------------------------------------------
await step(3, "before/after preview screenshots", async () => {
  const before = path.join(PREVIEWS, "before.png");
  const after = path.join(PREVIEWS, "after.png");
  await screenshot(folder, entry, before);
  console.log(`  before: ${path.resolve(before)} (${pngSize(before)})  [original]`);
  if (!source.fixed) {
    results.preview = "before.png only (no fixed version to compare)";
    console.log("  after:  skipped, no fixed candidate from this run");
    return;
  }
  await screenshot(CAND, entry, after);
  console.log(`  after:  ${path.resolve(after)} (${pngSize(after)})  [candidate/]`);
  results.preview = "before.png, after.png";
});
if (JOB && failures.at(-1)?.startsWith("step 3")) status.warn("Before/after screenshots could not be created");

// 4 ---------------------------------------------------------------------------
await step(4, `brand colour from ${source.label}`, async () => {
  // every html/css file of the chosen source (inline <style> and style="" are in the html)
  const root = path.resolve(source.dir);
  const walk = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : /\.(html?|css)$/i.test(e.name) ? [p] : [];
    });
  const files = walk(root);
  brandCss = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  brand = extractBrandColors(brandCss);
  console.log(`  source: ${source.label}`);
  console.log(`  scanned ${files.length} file(s), ${brandCss.length} chars`);
  console.log(`  brand colour found: ${brand ?? "none (the preset palette will be used)"}`);
});

// 5 structure + theme ----------------------------------------------------------------
await lstep(5, PRESET ? `generate theme (preset ${STYLE}, brand colour)` : `generate adaptive theme (structure.mjs + templategen.mjs, brand colour)`, async () => {
  status.set({ step: 5 });
  let sectionsNote = "";
  if (PRESET) {
    themeResult = generateTheme(STYLE, { slug: SLUG, name: "Modern Brand", colorMode: "brand", brandCss }, OUT_DIR);
  } else {
    // detect the sections of the SOURCE page (fixed candidate/ when available) and rebuild them as blocks
    const htmlPath = path.join(source.dir, source.entry);
    console.log(`  detecting structure of: ${path.resolve(htmlPath)}`);
    themeResult = await generateAdaptiveTheme(htmlPath, path.join(OUT_DIR, SLUG), { brandCss });
    console.log("  detected sections:");
    for (const line of formatReport(themeResult.sections).split("\n").filter((l) => /^\s*\d+\. /.test(l))) console.log("    " + line.trim());
    console.log(`  front page: ${themeResult.frontPage}`);
    if (themeResult.notes.generatedNames.length) console.log(`  form field names generated (source had none): ${themeResult.notes.generatedNames.join("; ")}`);
    sectionsNote = `, ${themeResult.sections.length} sections`;
  }
  const pal = themeResult.colors;
  console.log("  final palette:");
  for (const [k, v] of Object.entries(pal)) console.log(`    ${k.padEnd(16)} ${v}`);
  const adjusted = brand && pal.primary !== brand;
  console.log(`  primary auto-adjusted: ${adjusted ? `yes, ${brand} -> ${pal.primary} for contrast` : "no"}`);
  console.log(`  footer link colour:    ${pal["primary-on-dark"]}${pal["primary-on-dark"] !== pal.primary ? ` (primary ${pal.primary} lightened to pass 4.5:1 on the dark footer)` : " (same as primary)"}`);
  results.brand = brand ? `${brand}${adjusted ? ` (adjusted to ${pal.primary})` : " (no adjustment needed)"}` : "none found, preset palette used";
  results.theme = `${SLUG}, ${themeResult.files.length} files${sectionsNote}`;
}, { fatal: true });

// 6 theme zip (zip first: validation check 1 reads it) -------------------------------------
let zipPath = path.join(OUT_DIR, `${SLUG}.zip`);
await lstep(6, "theme zip", async () => {
  status.set({ step: 6 });
  if (!themeResult) throw new Error("no theme was generated");
  zipPath = await zipTheme(SLUG, OUT_DIR);
  themeZipPath = zipPath;
  const size = fs.statSync(zipPath).size;
  console.log(`  ${zipPath} (${(size / 1024).toFixed(1)} KB)`);
  results.download = `${JOB ? rel(zipPath) : `generated/${SLUG}.zip`} (${Math.round(size / 1024)} KB)`;
}, { fatal: true });

// 6a fixed-site zip (job mode): the site as Agent 3-4 fixed it, or the original when nothing was fixed ----
if (JOB) {
  await step("6a", "fixed-site zip", async () => {
    fixedZipPath = path.join(job.workdir, "fixed-site.zip");
    zipFolder(source.dir, fixedZipPath);
    console.log(`  ${fixedZipPath} (${(fs.statSync(fixedZipPath).size / 1024).toFixed(1)} KB, from ${source.label})`);
  }, { fatal: true });
}

// R: Agent 5 = React site (extract -> build -> check). Replaces the WordPress theme steps. ----------------------
let reactBlock = null;
let reactZipPath = null;
if (!NO_DESIGN) {
  const reactJobDir = JOB ? job.workdir : path.resolve("generated", "react");
  fs.mkdirSync(PREVIEWS, { recursive: true });
  // Never fatal: a failed React step leaves the job "done" with a warning (the report and fixed site are delivered).
  await step("R", "React site (extract, build, check)", async () => {
    const stepNames = { extract: [5, "Extract content"], build: [6, "Build React site"], check: [7, "Check the React site"] };
    reactBlock = await reactStep(
      { fixedDir: source.dir, entry: source.entry, jobDir: reactJobDir, skipAi: SKIP_FIX, template: TEMPLATE, look: LOOK, previewPath: path.join(PREVIEWS, "react.png") },
      (n) => { const [i, name] = stepNames[n]; status.set({ step: i, stepName: name }); console.log(`  ${name}`); },
    );
    if (JOB) reactWarnings(reactBlock).forEach((w) => status.warn(w));
    const c = reactBlock.checks;
    if (reactBlock.failReason) {
      results.react = "FAILED";
      console.log(`  STOPPED: ${reactBlock.stopReason}`);
      if (!JOB) throw new Error(reactBlock.failReason);
      return;
    }
    console.log(`  checks: build ${c.build}, accessibility ${c.accessibility} (${reactBlock.scoreFixedSite} -> ${reactBlock.scoreReact}), content ${c.content} (${reactBlock.contentKeptPct}% words kept)`);
    console.log(`  sections ${JSON.stringify(reactBlock.sections)}, raw ${reactBlock.rawCount}, other content ${reactBlock.otherContentCount}, AI: ${reactBlock.aiNote}`);
    for (const line of reactBlock.improvements) console.log(`  improvement: ${line}`);
    if (reactBlock.stopReason) console.log(`  STOPPED: ${reactBlock.stopReason}`);
    reactZipPath = zipFolder(path.join(reactJobDir, "react-site"), path.join(reactJobDir, "react-site.zip"));
    results.react = `built, accessibility ${c.accessibility}, content ${c.content}`;
  });
}

// S: the "React site" score = Agent 1 + Agent 2 on the built site. Never fails the job; no site, no number.
let siteScore = { reactScore: null, reactProblems: null, reactIssues: [], reactPages: [] };
if (reactBlock && !reactBlock.failReason) {
  console.log("\n=== Step S: check the new site ===");
  status.set({ step: 8, stepName: "Check the new site" });
  const started = Date.now();
  try {
    siteScore = await scoreSite(path.join(JOB ? job.workdir : path.resolve("generated", "react"), "react-site", "dist"));
  } catch (e) {
    siteScore = { ...siteScore, reactScoreError: e.message };
  }
  const took = ((Date.now() - started) / 1000).toFixed(1);
  console.log(siteScore.reactScore === null ? `  not available (${siteScore.reactScoreError}), ${took} s` : `  React site score: ${siteScore.reactScore}, ${siteScore.reactProblems} problem(s), ${siteScore.reactPages.length} page(s), ${took} s`);
}

// 6b: self-contained static preview (no WordPress needed) ----------------------------
await lstep("6b", "static HTML preview (no WordPress)", async () => {
  if (!themeResult) throw new Error("no theme was generated");
  const r = buildStaticPreview(themeResult.dir, path.join(PREVIEWS, `${SLUG}-static.html`));
  staticPreviewPath = r.file;
  console.log(`  ${r.file} (${(r.bytes / 1024).toFixed(1)} KB, site title "${r.siteTitle}", ${r.navLinks} nav links)`);
  results.staticPreview = `${JOB ? rel(r.file) : `previews/${SLUG}-static.html`} (${Math.round(r.bytes / 1024)} KB)`;
});
if (JOB && failures.at(-1)?.startsWith("step 6b")) status.warn("Static HTML preview could not be created");

// 7 theme checks ---------------------------------------------------------------------------
await lstep(7, NO_PLAYGROUND ? "validation (5 static checks; Playground checks skipped)" : "validation (all 7 checks, live WordPress Playground)", async () => {
  status.set({ step: 7 });
  if (!themeResult) throw new Error("no theme was generated");
  const stat = await validateStatic(themeResult.dir);
  let checks = [...stat.checks];
  let skipped = 2; // the two WordPress checks (activation, rendered score)
  let wpFailed = false;
  if (!NO_PLAYGROUND) {
    if (!JOB) {
      // legacy run: a Playground failure is reported as a real failure, exactly as before
      const v = await validateAll(themeResult.dir, SLUG);
      checks = v.checks;
      skipped = 0;
    } else {
      try {
        const w = await validateWordPress(themeResult.dir, SLUG);
        if (w.passed) { checks = [...checks, ...w.checks].sort((a, b) => a.id - b.id); skipped = 0; }
        else wpFailed = true;
      } catch {
        wpFailed = true;
      }
      // tooling problem, not a job failure
      if (wpFailed) status.warn(PW_WARNING);
    }
  }
  for (const c of checks) {
    console.log(`  ${c.id} ${c.name.padEnd(17)} ${c.passed ? "PASS" : "FAIL"}  ${String(c.detail).split("\n")[0].slice(0, 160)}`);
  }
  if (skipped) console.log(`  ${skipped} Playground check(s) skipped${wpFailed ? " (Playground unavailable)" : " (--no-playground)"}`);
  const passed = checks.filter((c) => c.passed).length;
  const total = checks.length + skipped;
  const summary = `${passed}/${total} passed${skipped ? `, ${skipped} skipped` : ""}`;
  themeChecks = { summary, passed, failed: checks.length - passed, skipped, total, checks: checks.map((c) => ({ id: c.id, name: c.name, passed: c.passed, detail: String(c.detail).split("\n")[0].slice(0, 200) })) };
  results.validation = summary;
  validationPassed = checks.every((c) => c.passed) && skipped === 0;
  if (JOB && themeChecks.failed) status.warn(`Theme check(s) failed: ${checks.filter((c) => !c.passed).map((c) => c.name).join(", ")}`);
  if (!JOB && checks.some((c) => !c.passed)) throw new Error(`${checks.length - passed} validation check(s) failed`);
});

// 8 content preview (Playground) ---------------------------------------------------------
await lstep(8, `content preview from ${source.label}`, async () => {
  if (NO_PLAYGROUND) return console.log("  skipped (--no-playground)");
  if (!themeResult) throw new Error("no theme was generated");
  try {
    const htmlPath = path.join(source.dir, source.entry);
    console.log(`  importing content from: ${path.resolve(htmlPath)}`);
    const out = path.join(PREVIEWS, `${SLUG}-content.png`);
    const r = await previewWithContent(htmlPath, themeResult.dir, SLUG, out);
    const i = r.imported;
    console.log(`  site title: ${i.siteTitle}`);
    console.log(`  tagline:    ${i.tagline ?? "(none)"}`);
    console.log(`  imported:   ${i.pages} pages, ${i.posts} posts, ${i.navItems} nav items`);
    console.log(`  screenshot: ${r.png} (${pngSize(r.png)})`);
    results.content = `${i.pages} pages, ${i.posts} posts, ${i.navItems} nav items -> ${JOB ? rel(r.png) : `previews/${SLUG}-content.png`}`;
  } catch (e) {
    if (!JOB) throw e;
    console.log(`  Playground content preview failed (${e.message}); not a job failure`);
    status.warn(PW_WARNING);
  }
});

// summary ---------------------------------------------------------------------
const row = (label, value, src) =>
  console.log(`  ${(label + ":").padEnd(20)}${(value ?? "(not reached)").padEnd(66)}${src ? `[source: ${src}]` : ""}`);
console.log("\n=== Summary ===");
row("Agent 5 mode", MODE);
row("Accessibility fix", results.fix, `original -> ${source.fixed ? "candidate/" : "no fixed output"}`);
row("Preview", results.preview, source.fixed ? "original + candidate/" : "original");
if (LEGACY_THEME) row("Brand colour", results.brand, source.label);
row("React site", results.react, source.label);
if (LEGACY_THEME) row("Theme generated", results.theme, PRESET ? `preset template, colour from ${source.label}` : `sections + colour from ${source.label}`);
if (LEGACY_THEME) row("Static preview", results.staticPreview, "generated theme");
if (LEGACY_THEME && NO_PLAYGROUND) console.log("  Skipped (--no-playground): activation, rendered-score, content preview");
else if (LEGACY_THEME) row("Content preview", results.content, source.label);
if (LEGACY_THEME) row("Validation", results.validation);
if (LEGACY_THEME) row("Download ready", results.download);
if (!SKIP_FIX && ((!source.fixed && issuesFound !== 0) || !pipelineAccepted)) {
  console.log("\n  NOTE: the accessibility fixes are NOT reflected in the React site or its preview (see warning above).");
}
if (SKIP_FIX) console.log("\n  NOTE: --skip-fix: nothing was fixed; the React site and previews use the original site.");
if (failures.length) {
  console.log(`\nFAILED (${failures.length}):`);
  failures.forEach((f) => console.log("  - " + f));
} else {
  console.log("\nAll steps passed.");
}
const exitCode = failures.length ? 1 : 0;

// job mode: result.json first, then state "done" (a poller that sees "done" always finds result.json) ---------------
if (JOB) {
  const sections = themeResult?.sections
    ? formatReport(themeResult.sections).split("\n").filter((l) => /^\s*\d+\. /.test(l)).map((l) => l.replace(/^\s*\d+\.\s*/, "").trim())
    : [];
  writeJsonAtomic(path.join(job.workdir, "result.json"), {
    scoreBefore: scoreBeforeVal ?? null,
    scoreAfter: SKIP_FIX ? null : scoreAfterVal ?? null,
    fixSkipped: SKIP_FIX,
    fixAccepted: SKIP_FIX ? null : pipelineAccepted,
    attempts: attemptsVal,
    issuesFound,
    issuesFixed: fixedIds,
    issuesRemaining: remainingIds,
    issues: issuesDetail,
    fixModel: SKIP_FIX ? null : process.env.MODEL || "claude-sonnet-5-5", // same expression as improver.mjs
    themeZip: themeZipPath ? rel(themeZipPath) : null,
    fixedSiteZip: fixedZipPath ? rel(fixedZipPath) : null,
    fixedSiteIsOriginal: !source.fixed, // true when no accepted fix exists, so the zip is the uploaded site
    brandColour: brand ?? null,
    primaryColour: themeResult?.colors?.primary ?? null,
    sectionsDetected: { count: sections.length, sections },
    themeChecks,
    react: reactBlock,
    // "Finish without new design": there is no React site, so there is no score for one either
    ...(NO_DESIGN ? { noDesign: true } : siteScore),
    reactZip: reactZipPath ? rel(reactZipPath) : null,
    staticPreview: staticPreviewPath ? rel(staticPreviewPath) : null,
    warnings: status.s.warnings,
    finishedAt: new Date().toISOString(),
  });
  finished = true;
  status.set({ step: 8, stepName: "Check the new site" });
  status.done();
  console.log(`\nJob done. status.json and result.json are in ${job.workdir}`);
  process.exit(0); // job mode never starts the preview servers
}

// Validation passed: start the three live-preview servers (same as serve-all.mjs) for the theme just
// generated, and keep them running until Ctrl+C. --no-serve skips this (CI, scripts).
if (validationPassed && themeResult && !NO_PLAYGROUND && !argv.includes("--no-serve")) {
  console.log("\n=== Live preview ===");
  console.log("Validation passed, starting the preview servers (pass --no-serve to skip)...");
  let running = null;
  let stopping = false;
  const shutdown = async (code) => {
    if (stopping) return;
    stopping = true;
    console.log("\nStopping all servers...");
    await running?.stop();
    console.log("All servers stopped.");
    process.exit(code);
  };
  process.on("SIGINT", () => shutdown(exitCode));
  process.on("SIGTERM", () => shutdown(exitCode));
  try {
    running = await serveAll({
      folder,
      entry,
      themeDir: themeResult.dir,
      slug: SLUG,
      contentFile: path.join(source.dir, source.entry),
      fixedDir: CAND,
      fixedFresh: source.fixed, // only serve candidate/ when this run produced it
      scoreOriginal: scoreBeforeVal,
      scoreFixed: source.fixed ? scoreAfterVal : undefined,
    });
    printRows(running.rows);
    if (!source.fixed) console.log("\n  (no fixed page from this run, so only the original and the theme are served)");
    console.log("\nAll servers are running. Press Ctrl+C to stop them.");
    await new Promise(() => {}); // stay alive; the signal handlers end the process
  } catch (e) {
    console.error("could not start the preview servers:", e.message);
    await shutdown(1);
  }
}
process.exit(exitCode);
