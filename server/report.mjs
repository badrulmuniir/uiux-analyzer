// Accessibility report (PDF) for one finished job. Every value comes from jobs/<id>/meta.json, status.json,
// result.json, the job's original/ folder and fixed-site.zip, or from the installed package.json files.
// A value that was not recorded prints as "Not recorded". Nothing here is estimated or invented.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";
import { chromium } from "playwright";
import { WEIGHTS } from "../evaluate.mjs";
import { TEMPLATES, savedChoice } from "../shared/design.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const require = createRequire(import.meta.url);
const NR = "Not recorded";
const IMPACT_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const MAX_ATTEMPTS = 3; // pipeline.mjs: MAX_ATTEMPTS

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const val = (v) => (v === null || v === undefined || v === "" ? NR : esc(v));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : NR);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// AW-YYYY-NNNN: year of the job, NNNN from the job id (base 36, modulo 10000). The job id is printed as well.
export function reportNumber(id, createdAt) {
  const year = new Date(createdAt).getUTCFullYear();
  const n = parseInt(id, 36) % 10000;
  return `AW-${Number.isFinite(year) ? year : "0000"}-${String(Number.isFinite(n) ? n : 0).padStart(4, "0")}`;
}

function pkgVersion(name) {
  try { return require(`${name}/package.json`).version; } catch { return null; }
}

// ---- line diff of the original files against fixed-site.zip (what was really changed) ---------------------------
const TEXT = /\.(html?|css|js|mjs|svg|txt|json|xml)$/i;
function lineDiff(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 6_000_000) return null;
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; }
    else if (i < n && (j >= m || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push(["-", i + 1, a[i++]]);
    else out.push(["+", j + 1, b[j++]]);
  }
  return out;
}

function fileChanges(jobDir) {
  const zipFile = path.join(jobDir, "fixed-site.zip");
  const origDir = path.join(jobDir, "original");
  const changes = [];
  try {
    for (const e of new AdmZip(zipFile).getEntries()) {
      if (e.isDirectory) continue;
      const name = e.entryName.replace(/\\/g, "/");
      const orig = path.resolve(origDir, name);
      if (!orig.startsWith(origDir + path.sep) || !fs.existsSync(orig)) { changes.push({ name, kind: "added" }); continue; }
      const A = fs.readFileSync(orig), B = e.getData();
      if (A.equals(B)) continue;
      if (!TEXT.test(name)) { changes.push({ name, kind: "binary" }); continue; }
      const d = lineDiff(A.toString("utf8").replace(/\r\n/g, "\n").split("\n"), B.toString("utf8").replace(/\r\n/g, "\n").split("\n"));
      changes.push({ name, kind: d ? "text" : "toolarge", diff: d });
    }
  } catch (e) {
    return { error: e.message, changes: [] };
  }
  return { error: null, changes };
}

// ---- HTML ---------------------------------------------------------------------------------------------------------
export function buildHtml({ id, meta, status, result: r, jobDir }) {
  const fixSkipped = !!r.fixSkipped;
  const accepted = r.fixAccepted === true;
  const issues = Array.isArray(r.issues) ? [...r.issues].sort((a, b) => (IMPACT_ORDER[a.impact] ?? 4) - (IMPACT_ORDER[b.impact] ?? 4)) : null;
  const fixedIds = new Set(r.issuesFixed || []);
  const remainingIds = r.issuesRemaining || [];
  const found = r.issuesFound ?? null;
  const no = reportNumber(id, meta.createdAt);
  const date = new Date(r.finishedAt || meta.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const sumBefore = issues ? issues.reduce((s, i) => s + (i.nodesBefore ?? 0), 0) : null;
  const sumAfter = issues && accepted ? (issues.every((i) => i.nodesAfter !== null && i.nodesAfter !== undefined) ? issues.reduce((s, i) => s + i.nodesAfter, 0) : null) : null;
  const afterCell = (i) => (fixSkipped ? "n/a" : !accepted ? "n/a" : i.nodesAfter ?? NR);
  const statusOf = (id2) => (fixedIds.has(id2) ? "Resolved" : fixSkipped ? "Not remediated (fix skipped)" : !accepted ? "Not remediated" : "Open");

  const logo = "data:image/png;base64," + fs.readFileSync(path.join(HERE, "report", "logo.png")).toString("base64");
  const css = fs.readFileSync(path.join(HERE, "report", "report.css"), "utf8");

  // 1 executive summary
  let summary;
  if (found === 0) summary = `Testing found no failing rules. The accessibility score is ${val(r.scoreBefore)}.`;
  else if (fixSkipped) summary = `Testing found ${plural(found ?? 0, "failing rule")}${sumBefore !== null ? ` affecting ${plural(sumBefore, "element")}` : ""}. The fix step was skipped for this job, so the site was not remediated. The accessibility score of the original site is ${val(r.scoreBefore)}.`;
  else if (accepted) summary = `Testing found ${plural(found ?? 0, "failing rule")}${sumBefore !== null ? ` affecting ${plural(sumBefore, "element")}` : ""}. The site was remediated and re-tested. After remediation, ${plural(remainingIds.length, "failing rule")} remain${remainingIds.length === 1 ? "s" : ""} and the accessibility score changed from ${val(r.scoreBefore)} to ${val(r.scoreAfter)}. The remediation was accepted on attempt ${val(r.attempts)} of a maximum of ${MAX_ATTEMPTS}.`;
  else summary = `Testing found ${plural(found ?? 0, "failing rule")}${sumBefore !== null ? ` affecting ${plural(sumBefore, "element")}` : ""}. Remediation was attempted ${plural(r.attempts ?? 0, "time")} but no fix met the acceptance rule, so the site was not remediated. The accessibility score of the original site is ${val(r.scoreBefore)}.`;

  const afterScore = fixSkipped || !accepted ? "n/a" : val(r.scoreAfter);
  const afterRules = fixSkipped || !accepted ? "n/a" : remainingIds.length;
  const afterEls = fixSkipped || !accepted ? "n/a" : found === 0 ? 0 : sumAfter ?? NR;

  // 5 results
  let resultRows;
  if (issues) {
    resultRows = issues.map((i, k) => `<tr><td>${k + 1}</td><td><code>${esc(i.id)}</code></td><td>${val(i.wcag)}${i.help ? `<br><span class="small">${esc(i.help)}</span>` : ""}</td><td>${cap(i.impact)}</td><td class="r">${i.nodesBefore ?? NR}</td><td class="r">${afterCell(i)}</td><td>${statusOf(i.id)}</td></tr>`).join("");
  } else {
    const ids = [...new Set([...(r.issuesFixed || []), ...remainingIds])];
    resultRows = ids.map((x, k) => `<tr><td>${k + 1}</td><td><code>${esc(x)}</code></td><td>${NR}</td><td>${NR}</td><td class="r">${NR}</td><td class="r">${NR}</td><td>${statusOf(x)}</td></tr>`).join("");
  }
  const resultsTable = resultRows
    ? `<table class="grid sans"><thead><tr><th>No.</th><th>Rule</th><th>WCAG criterion</th><th>Impact</th><th class="r">Before</th><th class="r">After</th><th>Status</th></tr></thead><tbody>${resultRows}</tbody></table>
<p class="small" style="margin-top:4px">Before and After give the number of elements that failed each rule. Impact follows the axe-core classification. WCAG criterion numbers are those recorded by the analyzer.</p>`
    : `<p>No failing rules were recorded.</p>`;

  // 6 remediation detail
  let detail = "";
  if (issues && issues.length) {
    detail = issues.slice(0, 15).map((i, k) => {
      const b = i.samplesBefore?.[0];
      const a = i.samplesAfter?.[0];
      const afterBlock = fixSkipped ? "Not remediated (fix skipped)" : !accepted ? "Not remediated" : fixedIds.has(i.id) ? `${NR} (the element no longer fails; see Appendix A for the file changes)` : a ? esc(a.html) : NR;
      return `<div class="item"><div class="t">6.${k + 1} <code>${esc(i.id)}</code> <span>(WCAG ${val(i.wcag)})</span></div>
<p style="margin:1px 0 2px">${i.help ? esc(i.help) + "." : NR}${b?.detail ? ` <span class="small">Analyzer note: ${esc(b.detail)}</span>` : ""}</p>
<div class="cmp"><div><b>Before</b><pre>${b ? esc(b.html) : NR}</pre></div><div><b>After</b><pre>${afterBlock}</pre></div></div></div>`;
    }).join("");
    if (issues.length > 15) detail += `<p class="small">${issues.length - 15} further rule(s) are listed in Section 5 only.</p>`;
  } else {
    detail = `<p>${NR}. This job was created before per-issue detail was stored.</p>`;
  }

  // 7 React site checks, with the full lists the web app links to
  const re = r.react;
  let reactSection = r.noDesign ? "<p>No React site was built: the job was finished without a new design.</p>" : `<p>${NR}.</p>`;
  if (re) {
    const result = (v) => (v === "pass" ? "Passed" : v === "fail" ? "Failed" : "Not run");
    const list = (title, items) => `<p style="margin:6px 0 2px"><b>${title} (${items.length})</b></p>` + (items.length ? `<ul>${items.map((t) => `<li class="small">${esc(t)}</li>`).join("")}</ul>` : `<p class="small">None.</p>`);
    const dropped = re.dropped || [];
    const EMBED = ["iframe", "video", "audio", "embed", "object", "map"];
    reactSection = `${re.failReason ? `<p><b>No React site was delivered.</b> ${esc(re.failReason)}</p>` : ""}<table class="grid sans"><thead><tr><th>Check</th><th>Result</th><th>Detail as recorded</th></tr></thead><tbody>
<tr><td>Build (npm run build)</td><td>${result(re.checks?.build)}</td><td class="small">${esc(re.stopReason || "npm run build")}</td></tr>
<tr><td>Accessibility score</td><td>${result(re.checks?.accessibility)}</td><td class="small">React site ${val(re.scoreReact)}, ${r.fixedSiteIsOriginal ? "original" : "fixed"} site ${val(re.scoreFixedSite)}</td></tr>
<tr><td>Content kept</td><td>${result(re.checks?.content)}</td><td class="small">${val(re.contentKeptPct)}% of words, links and labels</td></tr>
</tbody></table>
<p class="small" style="margin-top:4px">Template: ${val(re.template && (meta.templateName || TEMPLATES[savedChoice(re).template].name))}. The React site was built from ${r.fixedSiteIsOriginal ? "the original site" : "the fixed site"}.</p>
${list("Improvements", re.improvements || [])}
${list("Table warnings", re.tableWarnings || [])}
${re.missingPages ? list("Links to pages not in this upload", re.missingPages.map((m) => `${m.label || "(image)"} -> ${m.href} (${m.where}): ${m.reason}`)) : list("Page links skipped", re.pagesSkipped || [])}
${list("Scripts dropped", dropped.filter((d) => d.what === "script").map((d) => d.src || "inline"))}
${list("Videos, maps and frames dropped (they are not in the React site)", dropped.filter((d) => EMBED.includes(d.what)).map((d) => [d.what === "iframe" ? "frame" : d.what, d.title, d.src].filter(Boolean).join(": ")))}
${list("Other content dropped", dropped.filter((d) => d.what !== "script" && !EMBED.includes(d.what)).map((d) => [d.what, d.src || d.name || d.label || d.title || d.alt || d.tag].filter(Boolean).join(": ")))}
${list("Content check failures", (re.contentFailures || []).map((f) => `${f.kind} "${f.text}": ${f.why}`))}
${list("Links shown as plain text", (re.deadLinks || []).map((d) => `${d.label || "(image)"} -> ${d.href || "(empty)"} (${d.where}): ${d.reason}`))}
${list("Forms that need a server", (re.formsNeedServer || []).map((f) => `${f.method.toUpperCase()} ${f.action || "(no action)"}`))}`;
  }

  // Appendix A
  let appendix;
  if (fixSkipped || !accepted || r.fixedSiteIsOriginal) {
    appendix = `<p>No changes were applied. ${fixSkipped ? "The fix step was skipped for this job." : "No fix met the acceptance rule."} The fixed-site archive contains the original files.</p>`;
  } else {
    const fixedRows = (issues || []).filter((i) => fixedIds.has(i.id));
    const tbl = fixedRows.length
      ? `<table class="grid sans"><thead><tr><th>No.</th><th>Rule</th><th class="r">Elements before</th><th class="r">Elements after</th></tr></thead><tbody>${fixedRows.map((i, k) => `<tr><td>${k + 1}</td><td><code>${esc(i.id)}</code></td><td class="r">${i.nodesBefore ?? NR}</td><td class="r">${i.nodesAfter ?? NR}</td></tr>`).join("")}</tbody></table>
<p class="small" style="margin-top:4px">The file in which each rule was fixed is not recorded (the analyzer does not store it). The line changes of every file are listed below.</p>`
      : `<p>${NR}: the list of fixed rules is ${NR.toLowerCase()} for this job.</p>`;
    const fc = fileChanges(jobDir);
    let files;
    if (fc.error) files = `<p>${NR}: the fixed-site archive could not be read (${esc(fc.error)}).</p>`;
    else if (!fc.changes.length) files = `<p>No file differs between the original and the fixed-site archive.</p>`;
    else files = fc.changes.map((c) => {
      if (c.kind !== "text") return `<div class="item"><div class="t"><code>${esc(c.name)}</code> <span>(${c.kind === "added" ? "new file" : c.kind === "binary" ? "binary file changed" : "too large to compare"})</span></div></div>`;
      const lines = c.diff.slice(0, 80).map(([s, n, text]) => `${s} ${String(n).padStart(4)}  ${esc(text.slice(0, 160))}`).join("\n");
      return `<div class="item diff"><div class="t"><code>${esc(c.name)}</code> <span>(${c.diff.filter((d) => d[0] === "-").length} lines removed, ${c.diff.filter((d) => d[0] === "+").length} lines added${c.diff.length > 80 ? "; first 80 changes shown" : ""})</span></div><pre>${lines || "(no line changes)"}</pre></div>`;
    }).join("");
    appendix = tbl + `<h2 style="margin-top:10px">Line changes</h2><p class="small">"-" lines were removed from the original, "+" lines were added. Numbers are line numbers in the original (-) or the fixed file (+).</p>` + files;
  }

  const axe = pkgVersion("axe-core"), pw = pkgVersion("playwright");
  const checkCount = Object.keys(WEIGHTS).length;
  const model = fixSkipped ? "Not used (fix step skipped)" : r.fixModel ?? NR;

  const body = `
<div class="head">
 <div><div class="org"><img src="${logo}" alt="">ARCWISE</div>
 <h1 style="margin-top:10px">Accessibility Assessment Report</h1></div>
 <div class="doc">Report no. ${esc(no)}<br>Version 1.0</div>
</div>
<table class="info">
<tr><td>Site assessed</td><td>${val(meta.originalName)} (entry page: ${val(meta.entry)})</td></tr>
<tr><td>Date of assessment</td><td>${esc(date)}</td></tr>
<tr><td>Standard</td><td>Web Content Accessibility Guidelines (WCAG) 2.2, Level AA</td></tr>
<tr><td>Assessment type</td><td>${fixSkipped ? "Automated assessment (remediation skipped)" : "Automated assessment with automated remediation"}</td></tr>
<tr><td>Job reference</td><td>${esc(id)}</td></tr>
</table>

<h2>1. Executive summary</h2>
<p>This report describes the results of an automated accessibility assessment of the site named above against WCAG 2.2 Level AA. ${summary}</p>
<p>The results are based on the assessment carried out on the date shown above. The site may have changed since that time. This report does not state that the site conforms to WCAG 2.2; see Section 8.</p>
<table class="grid sans" style="margin-top:4px"><thead><tr><th>Measure</th><th class="r">Before</th><th class="r">After</th></tr></thead><tbody>
<tr><td>Accessibility score (0 to 100)</td><td class="r">${val(r.scoreBefore)}</td><td class="r">${afterScore}</td></tr>
<tr><td>Failing rules</td><td class="r">${val(found)}</td><td class="r">${afterRules}</td></tr>
<tr><td>Affected elements</td><td class="r">${sumBefore ?? NR}</td><td class="r">${afterEls}</td></tr>
${r.reactScore === undefined ? "" : `<tr><td>React site: accessibility score (0 to 100)</td><td class="r">n/a</td><td class="r">${r.reactScore === null ? "Not available" : esc(r.reactScore)}</td></tr>
`}</tbody></table>

<h2>2. Scope</h2>
<table class="info">
<tr><td>Website</td><td>Static WordPress export supplied as ${val(meta.originalName)}</td></tr>
<tr><td>Pages assessed</td><td>1 (${val(meta.entry)})</td></tr>
<tr><td>Viewport</td><td>${NR}</td></tr>
<tr><td>Not assessed</td><td>Other pages in the archive, dynamic content, content behind a login, third-party content</td></tr>
</table>

<h2>3. Reviewer and tools</h2>
<p>The assessment was carried out by the ArcWise system without human review. No assistive technology testing was performed.</p>
<table class="grid sans"><thead><tr><th>Tool</th><th>Version or value</th></tr></thead><tbody>
<tr><td>axe-core</td><td>${val(axe)}</td></tr>
<tr><td>Playwright (headless browser)</td><td>${val(pw)}</td></tr>
<tr><td>Project checks (rules scored)</td><td>${checkCount}</td></tr>
<tr><td>AI model used for fixes</td><td>${esc(model)}</td></tr>
</tbody></table>
<p class="small" style="margin-top:4px">Tool versions are those installed on the server when this report was generated.</p>

<h2>4. Review process</h2>
<ol>
<li>The page was loaded in a headless browser and analysed, and each rule failure was recorded with the elements affected.</li>
<li>A weighted score was calculated from the failures.</li>
<li>${fixSkipped ? "The fix step was skipped for this job." : "Fixes were applied to a copy of the HTML and CSS. The original files were not changed."}</li>
<li>${fixSkipped ? "No re-test was run." : `The page was tested again. A fix is accepted only if the score increases and no new critical failure appears. Up to ${MAX_ATTEMPTS} attempts are allowed; ${r.attempts ?? NR} ${r.attempts === 1 ? "was" : "were"} used.`}</li>
${r.noDesign ? "" : `<li>A static React site was built from the ${r.fixedSiteIsOriginal ? "original" : "fixed"} site and checked (Section 7).</li>`}
</ol>

<div class="pb"></div>
<h2 style="margin-top:0">5. Results</h2>
${resultsTable}

<h2>6. Remediation detail</h2>
<p>Each failing rule is shown with the first affected element as recorded by the analyzer. The full list of file changes is in Appendix A.</p>
${detail}

<h2>7. React site checks</h2>
${reactSection}

<h2>8. Limitations and recommended actions</h2>
<p>Automated testing detects only a portion of possible accessibility barriers. A high score indicates that few automated failures were detected; it does not establish conformance with WCAG 2.2. The following actions are recommended before any statement of conformance is made:</p>
<ol>
<li>Test keyboard operation and focus order on all pages.</li>
<li>Test with a screen reader and review the wording of text alternatives.</li>
<li>Provide captions and transcripts for audio and video content.</li>
<li>Assess every page of the site, not only the entry page.</li>
<li>Repeat the assessment after every content change.</li>
</ol>

<h2>9. References</h2>
<ol>
<li>W3C. Web Content Accessibility Guidelines (WCAG) 2.2. https://www.w3.org/TR/WCAG22/</li>
<li>W3C. WCAG Evaluation Methodology (WCAG-EM) 2.0. https://www.w3.org/TR/wcag-em-2/</li>
<li>W3C. Template for Accessibility Evaluation Reports. https://www.w3.org/WAI/test-evaluate/report-template/</li>
<li>Deque Systems. axe-core. https://github.com/dequelabs/axe-core</li>
</ol>

<div class="pb"></div>
<h2 style="margin-top:0">Appendix A. Changes applied</h2>
${appendix}
`;
  return { html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Accessibility Assessment Report ${esc(no)}</title><style>${css}\n.item.diff{page-break-inside:auto}</style></head><body>${body}</body></html>`, no };
}

export async function buildReportPdf(job) {
  const { html, no } = buildHtml(job);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const footer = `<div style="width:100%;padding:0 20mm;font:8pt 'Liberation Serif','Times New Roman',serif;color:#333;display:flex;justify-content:space-between"><span>Report no. ${esc(no)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
    return await page.pdf({
      format: "A4", printBackground: true, displayHeaderFooter: true,
      headerTemplate: "<span></span>", footerTemplate: footer,
      margin: { top: "20mm", bottom: "22mm", left: "20mm", right: "20mm" },
    });
  } finally {
    await browser.close();
  }
}
