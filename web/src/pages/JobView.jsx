import { useEffect, useRef, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { downloadUrl, getJob, previewUrl, rebuildJob } from "../api.js";
import { scoreColor, themeName, THEMES } from "../util.js";
import { ArrowIcon, BoxIcon, CheckIcon, DownloadIcon, FileIcon, ImageIcon, ListIcon } from "../icons.jsx";

const GONE_JOB = "This job does not exist (it may have been deleted after 24 hours).";
const GONE_FILES = "The files for this job are no longer available (deleted after 24 hours).";

const STEPS = [
  ["Upload received", (j) => `Zip extracted, entry page found: ${j.meta.entry}`],
  ["Analyze accessibility", (j) => `17 checks with Playwright and axe-core${j.status.issuesFound != null ? `: ${j.status.issuesFound} issue${j.status.issuesFound === 1 ? "" : "s"} found` : ""}`],
  ["Fix issues", () => "AI improver: HTML pass, then CSS pass"],
  ["Validate fixes", () => "Re-scoring the edited copy. Kept only if the score goes up."],
  ["Extract content", () => "Text, links, images and form fields, section by section"],
  ["Build React site", (j) => `Your content in a clean template (${themeName(j.meta.template)})`],
  ["Check the React site", () => "Build, accessibility score and content kept"],
  ["Check the new site", () => "Accessibility score of the built React site"],
];

const STATE_TAG = { queued: ["Queued", "tag-muted"], running: ["Running", "tag-accent"], done: ["Done", "tag-ok"], error: ["Error", "tag-bad"] };

export default function JobView() {
  const { id } = useParams();
  const { refresh } = useOutletContext();
  const [job, setJob] = useState(null);
  const [problem, setProblem] = useState(null); // { message, fatal }

  // poll every 2 s until done/error; stops on unmount, on id change and when the job ends
  useEffect(() => {
    let stop = false;
    let timer;
    const ctl = new AbortController();
    setJob(null);
    setProblem(null);
    async function tick() {
      try {
        const j = await getJob(id, ctl.signal);
        if (stop) return;
        setJob(j);
        setProblem(null);
        if (j.status?.state === "done" || j.status?.state === "error") { refresh(); return; }
      } catch (e) {
        if (stop || e.name === "AbortError") return;
        if (e.status === 404) return setProblem({ message: GONE_JOB, fatal: true });
        setProblem({ message: e.message, fatal: false }); // transient: keep polling
      }
      timer = setTimeout(tick, 2000);
    }
    tick();
    return () => { stop = true; ctl.abort(); clearTimeout(timer); };
  }, [id, refresh]);

  useEffect(() => {
    document.title = job ? `${job.meta.originalName} · ArcWise` : "Job · ArcWise";
  }, [job]);

  if (problem?.fatal) return <Failure title="Job not found" message={problem.message} />;
  if (!job) {
    return (
      <main id="main" className="page"><div className="job" aria-busy={!problem}>
        <h1 className="h" style={{ fontSize: 24 }}>Job</h1>
        {problem ? <p className="err" role="alert">{problem.message}</p> : <p className="muted" role="status">Loading…</p>}
      </div></main>
    );
  }
  const st = job.status || { state: "error", error: "No status available" };
  const [tagText, tagCls] = STATE_TAG[st.state] || STATE_TAG.error;

  if (st.state === "done") return <Done key={id} id={id} job={job} problem={problem} onJob={setJob} />;
  return (
    <main id="main" className="page">
      <div className="job">
        <div className="job-head">
          <h1 className="h">{job.meta.originalName}</h1>
          <span className={`tag ${tagCls}`}>{tagText}</span>
        </div>
        {problem && <p className="err" role="alert">{problem.message} Retrying…</p>}
        {job.filesRemovedAt && <aside className="notice"><p>{GONE_FILES}</p></aside>}
        {st.state === "queued" && <Queued />}
        {st.state === "running" && <Running job={job} />}
        {st.state === "error" && <Failed st={st} />}
      </div>
    </main>
  );
}

function Queued() {
  return (
    <section className="card pad wait" aria-live="polite">
      <span className="ic ic-spin" aria-hidden="true" />
      <p style={{ margin: 0 }}>Waiting for another job to finish</p>
    </section>
  );
}

function Running({ job }) {
  const { status: st, meta } = job;
  const cur = Math.min(Math.max(st.step || 0, 0), STEPS.length); // 1-based step in progress, 0 = starting
  const completed = Math.max(cur - 1, 0);
  const fixSkipped = (st.warnings || []).some((w) => w.startsWith("Fix skipped"));
  return (
    <>
      <div className="bubble">Improve {meta.originalName} (entry: {meta.entry}) and build a React site.</div>
      <section className="card pad run" aria-label="Progress">
        <div className="run-top">
          <div className="run-bar">
            <div className="t"><span>Task list</span><span className="muted">{completed} / {STEPS.length}</span></div>
            <div role="progressbar" aria-label="Pipeline progress" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuetext={`${completed} of ${STEPS.length} steps done`} className="progress">
              <div style={{ width: `${Math.round((completed / STEPS.length) * 100)}%` }} />
            </div>
          </div>
          {st.scoreBefore != null && (
            <div className="big"><small>Score before</small><div className="h" style={{ color: scoreColor(st.scoreBefore) }}>{st.scoreBefore}</div></div>
          )}
        </div>
        <ol className="steps" aria-live="polite" aria-label="Pipeline steps">
          {STEPS.map(([title, detail], i) => {
            const n = i + 1;
            const state = n < cur ? "done" : n === cur ? "cur" : "pend";
            const skipped = fixSkipped && (n === 3 || n === 4) && n < cur;
            return (
              <li key={title} className={state}>
                {state === "done" && (
                  <span className="ic ic-done">
                    <CheckIcon />
                  </span>
                )}
                {state === "cur" && <span className="ic ic-spin" aria-hidden="true" />}
                {state === "pend" && <span className="ic ic-pend" aria-hidden="true" />}
                <div>
                  <div className="t">{title}<span className="sr">{state === "done" ? (skipped ? " (skipped)" : " (done)") : state === "cur" ? " (in progress)" : " (waiting)"}</span></div>
                  <div className="d">{skipped ? "Skipped for this job" : detail(job)}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

const SEV = { critical: "tag-bad", serious: "tag-warn", moderate: "tag-accent", minor: "tag-muted" };
const SEV_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const TABS = [["before", "Before"], ["after", "After fix"], ["react", "React site"]];

// The problems table comes from result.issues (added in v1.1). Jobs made before that only have rule ids:
// those rows show "Not recorded" for severity, WCAG and counts instead of guessing.
function buildRows(r) {
  const fixed = new Set(r.issuesFixed || []);
  const detail = new Map((r.issues || []).map((i) => [i.id, i]));
  const ids = [...new Set([...(r.issuesFixed || []), ...(r.issuesRemaining || [])])];
  const rows = ids.map((id) => {
    const d = detail.get(id);
    return {
      id, sev: d?.impact ?? null, wcag: d?.wcag ?? null, help: d?.help ?? null,
      before: d?.nodesBefore ?? null,
      after: d ? (d.nodesAfter ?? (fixed.has(id) ? 0 : d.nodesBefore)) : null,
      fixed: fixed.has(id),
    };
  });
  return rows.sort((a, b) => (SEV_ORDER[a.sev] ?? 4) - (SEV_ORDER[b.sev] ?? 4));
}
const NR = "Not recorded";
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// result.react.sections is { hero, section, other }: the note shows their sum.
function reactNote({ react, fixedSiteIsOriginal }) {
  const n = react.sections ? Object.values(react.sections).reduce((a, b) => a + b, 0) : null;
  const parts = [n != null && count(n, "section"), react.rawCount != null && `${react.rawCount} shown as plain content`].filter(Boolean).join(", ");
  // the "every word is kept" sentence is only true when the content check passed
  const dead = react.deadLinks?.length || 0;
  const kept = react.checks?.content === "pass"
    ? dead
      ? `Every word and image description is kept. ${count(dead, "link")} with no target ${dead === 1 ? "is" : "are"} shown as plain text.`
      : "Every word, link and image description is kept."
    : "The content check did not pass: some content may be missing.";
  return `The React site built from your ${fixedSiteIsOriginal ? "original" : "fixed"} site in the ${themeName(react.template)} template. ${kept}${parts ? ` ${parts}.` : ""}`;
}

const CHECK_TAG = { pass: ["Pass", "tag-ok"], fail: ["Fail", "tag-bad"] };

// The React step failed: why, and a Retry for that step only.
function ReactFailed({ react, onRetry, retrying, error }) {
  return (
    <div className="react-fail">
      <p><strong>The React site was not made.</strong> {react.failReason || react.stopReason}</p>
      <p>Your accessibility report, site download and screenshots are not affected.</p>
      <button type="button" className="btn" onClick={onRetry} disabled={retrying} aria-busy={retrying}>{retrying ? "Retrying…" : "Retry React site"}</button>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}

function ReactChecks({ id, entry, react, source, onRebuild, rebuilding, rebuildError, gone }) {
  const c = react.checks || {};
  const boxes = [
    ["Build", c.build, c.build === "fail" && react.stopReason ? react.stopReason : "npm run build"],
    ["Accessibility", c.accessibility, react.scoreReact != null ? `Score ${react.scoreReact}, ${source} site ${react.scoreFixedSite ?? NR}` : NR],
    ["Content kept", c.content, react.contentKeptPct != null ? `${react.contentKeptPct}% of words, links, labels` : NR],
    ["Text visible", c.visibility, c.visibility === "pass" ? "All text visible after scrolling" : c.visibility === "fail" ? "Some text stays hidden" : NR],
  ];
  const scripts = (react.dropped || []).filter((d) => d.what === "script").length;
  const skipped = (react.pagesSkipped || []).length;
  const forms = (react.formsNeedServer || []).length;
  return (
    <section className="card sec" aria-labelledby="rc-h">
      <h2 className="h" id="rc-h">React site checks</h2>
      {react.checks?.build !== "pass" && !gone && <ReactFailed react={react} onRetry={() => onRebuild()} retrying={rebuilding} error={rebuildError} />}
      <div className="checks">
        {boxes.map(([name, value, detail]) => {
          const [text, cls] = CHECK_TAG[value] || ["Not run", "tag-muted"];
          return (
            <div key={name} className="chk">
              <div className="chk-n">{name}</div>
              <div className="chk-v">{detail}</div>
              <span className={`chk-s ${cls}`}>{text}</span>
            </div>
          );
        })}
      </div>
      {react.checks?.build === "pass" && (<>
      <p className="tpl-note">
        <strong>Template: {themeName(react.template)}</strong>, with its font bundled in the site.{" "}
        1 page converted ({entry}). {count(skipped, "page link")} not converted. {count(scripts, "script")} dropped and {count(forms, "form")} need{forms === 1 ? "s" : ""} a server, listed in the report.
      </p>
      {!gone && (<>
      <a className="tpl-link" href={downloadUrl(id, "report")} download>Full lists in the report</a>
      <div className="rebuild">
        {Object.keys(THEMES).filter((t) => t !== react.template).map((t) => (
          <button key={t} type="button" className="btn" onClick={() => onRebuild(t)} disabled={rebuilding} aria-busy={rebuilding}>{rebuilding ? "Rebuilding…" : `Rebuild with ${THEMES[t].name}`}</button>
        ))}
        <span className="frame-note">Uses the already fixed pages. Takes about a minute.</span>
      </div>
      {rebuilding && <p className="sr" role="status">Rebuilding the React site</p>}
      {rebuildError && <p className="err" role="alert">{rebuildError}</p>}
      </>)}
      </>)}
    </section>
  );
}

// What the analyzer still finds on the built React site, listed like the other problems.
function SiteProblems({ issues, pages }) {
  const [all, setAll] = useState(false);
  const rows = [...issues].sort((a, b) => (SEV_ORDER[a.impact] ?? 4) - (SEV_ORDER[b.impact] ?? 4));
  return (
    <section className="card sec" aria-labelledby="sp-h">
      <h2 className="h" id="sp-h">Problems in the React site</h2>
      <p className="frame-note">{count(issues.length, "problem")} found on {count(pages.length, "page")} of the new site.</p>
      <div className="tbl-scroll">
        <table className="ptable">
          <caption className="sr">Problems found in the React site</caption>
          <thead><tr><th scope="col">Problem</th><th scope="col">WCAG</th><th scope="col" className="num">Elements</th><th scope="col">Page</th></tr></thead>
          <tbody>
            {(all ? rows : rows.slice(0, 6)).map((x) => (
              <tr key={x.id}>
                <td><div style={{ fontWeight: 500 }}>{x.id}</div><span className={`tag ${SEV[x.impact] || "tag-muted"}`}>{x.impact ?? NR}</span></td>
                <td className="rule">{x.wcag ?? NR}</td>
                <td className="num" style={{ fontWeight: 600, color: "var(--bad)" }}>{x.nodes}</td>
                <td className="rule">{x.pages.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 6 && (
        <div><button type="button" className="btn btn-sm" onClick={() => setAll((a) => !a)} aria-expanded={all}>{all ? "Show fewer" : `Show all ${rows.length} React site problems`}</button></div>
      )}
    </section>
  );
}

function Done({ id, job, problem, onJob }) {
  const { status: st, result: r } = job;
  const gone = !!job.filesRemovedAt; // the record is kept, the files are not
  const [tab, setTab] = useState("before");
  const [outs, setOuts] = useState(true);
  const [all, setAll] = useState(false);
  const [broken, setBroken] = useState({});
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildError, setRebuildError] = useState("");
  const tabRefs = useRef([]);

  const hasAfter = !!r && r.fixAccepted === true && (r.issuesFound ?? 0) > 0 && !broken["after.png"];
  const react = r?.react;
  const reactFailed = !!react && react.checks?.build !== "pass";
  const hasReact = !!react && (reactFailed || !broken["react.png"]);
  const tabs = TABS.filter(([k]) => (k === "after" ? hasAfter : k === "react" ? hasReact : true));

  if (!r) return <main id="main" className="page"><p className="err" role="alert">The job finished but has no result file.</p></main>;

  const fixApplied = r.fixAccepted === true && r.scoreAfter != null && (r.issuesFound ?? 0) > 0;
  const fixedN = (r.issuesFixed || []).length;
  const remainingN = (r.issuesRemaining || []).length;
  const found = r.issuesFound ?? fixedN + remainingN;
  const attempts = r.attempts ?? 0;
  const rows = buildRows(r);
  const shown = all ? rows : rows.slice(0, 6);
  // the skip-fix banner only for a job that really skipped the fix step
  const warnings = (st.warnings || []).filter((w) => r.fixSkipped || !w.startsWith("Fix skipped"));
  const built = react?.checks?.build === "pass";
  const fromOriginal = built ? "The React site was built from your original pages." : "No React site was built for this job.";

  async function rebuild(theme) {
    setRebuilding(true);
    setRebuildError("");
    try {
      onJob(await rebuildJob(id, theme || react.template)); // Retry passes no theme: it keeps the same one
      setBroken({});
      setTab("react");
    } catch (e) {
      setRebuildError(e.message);
    } finally {
      setRebuilding(false);
    }
  }

  function onTabKey(e, i) {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    let n = i;
    if (d) n = (i + d + tabs.length) % tabs.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tabs.length - 1;
    else return;
    e.preventDefault();
    setTab(tabs[n][0]);
    tabRefs.current[n]?.focus();
  }

  const cur = tabs.some(([k]) => k === tab) ? tab : "before";
  const frameUrl = `preview / ${cur}.png`;
  const chip = cur === "before" ? [`${found} problem${found === 1 ? "" : "s"}`, "tag-bad"] : cur === "after" ? [`${remainingN} problem${remainingN === 1 ? "" : "s"}`, remainingN ? "tag-warn" : "tag-ok"] : reactFailed ? ["Not made", "tag-bad"] : [`${themeName(react.template)} template`, "tag-ok"];
  const note = cur === "before"
    ? "Your original site as it was uploaded."
    : cur === "after"
      ? "Same site after the AI fixes."
      : reactFailed ? "The React step failed. The rest of the job finished." : reactNote(r);

  return (
    <div className="done">
      <main id="main" className="page done-main">
        <div className="done-head">
          <h1 className="h title">{job.meta.originalName}</h1>
          <button type="button" className="iconb iconb-lg" onClick={() => setOuts((o) => !o)} aria-pressed={outs} aria-controls="outputs-panel"
            aria-label={outs ? "Hide outputs" : "Show outputs"} title={outs ? "Hide outputs" : "Show outputs"}><ListIcon /></button>
        </div>
        {problem && <p className="err" role="alert">{problem.message}</p>}

        <section className="card summary" aria-label="Summary">
          <div>
            {reactFailed && <span className="tag tag-warn">Done with a warning</span>}
            {fixApplied ? (
              <>
                <div className="h">Your site is ready</div>
                <p>Fixes accepted on attempt {attempts}. {fixedN} problem{fixedN === 1 ? "" : "s"} fixed, {remainingN} remaining.</p>
              </>
            ) : (
              <>
                <div className="h">{r.fixAccepted === true && r.issuesFound === 0 ? "No problems found" : "No fix was applied"}</div>
                <p>{r.fixAccepted === true && r.issuesFound === 0 ? `Nothing needed fixing. ${fromOriginal}` : r.fixSkipped
                  ? `The fix step was skipped for this job. The score is for the original site. ${fromOriginal}`
                  : `No acceptable fix was found${attempts ? ` after ${attempts} attempt${attempts === 1 ? "" : "s"}` : ""}. ${fromOriginal}`}</p>
              </>
            )}
          </div>
          <div className="scores">
            <div><small>{fixApplied ? "Score before" : "Score"}</small><div className="h" style={{ color: scoreColor(r.scoreBefore) }}>{r.scoreBefore ?? "–"}</div></div>
            {fixApplied && (
              <>
                <span style={{ color: "var(--muted)" }}><ArrowIcon /></span>
                <div><small>Score after</small><div className="h" style={{ color: scoreColor(r.scoreAfter) }}>{r.scoreAfter}</div></div>
              </>
            )}
            {r.reactScore != null && (
              <div><small>React site</small><div className="h" style={{ color: scoreColor(r.reactScore) }}>{r.reactScore}</div><small>{count(r.reactProblems, "problem")}</small></div>
            )}
            {r.reactScore === null && <p className="no-score">React site score not available</p>}
          </div>
        </section>

        {gone && <aside className="notice" aria-label="Files"><p>{GONE_FILES}</p></aside>}

        {warnings.length > 0 && (
          <aside className="notice" aria-label="Notices"><strong>Notice</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></aside>
        )}

        {!gone && <section className="card sec" aria-labelledby="pv-h">
          <div className="sec-head">
            <h2 className="h" id="pv-h">Live preview</h2>
            <div className="tabs" role="tablist" aria-label="Preview version">
              {tabs.map(([k, label], i) => (
                <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={cur === k} aria-controls="pv-panel" tabIndex={cur === k ? 0 : -1}
                  ref={(el) => (tabRefs.current[i] = el)} className="tabb" onClick={() => setTab(k)} onKeyDown={(e) => onTabKey(e, i)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="frame-box">
            <div className="frame-bar">
              <span className="dots" aria-hidden="true"><i /><i /><i /></span>
              <span className="url">{frameUrl}</span>
              <span className={`tag ${chip[1]}`}>{chip[0]}</span>
            </div>
            <div className="frame-view" id="pv-panel" role="tabpanel" aria-labelledby={`tab-${cur}`} tabIndex={0}>
              {cur === "before" && <img src={previewUrl(id, "before.png")} alt="Screenshot of the original page before any fix" onError={() => setBroken((b) => ({ ...b, "before.png": true }))} />}
              {cur === "after" && <img src={previewUrl(id, "after.png")} alt="Screenshot of the page after the accessibility fixes" onError={() => setBroken((b) => ({ ...b, "after.png": true }))} />}
              {cur === "react" && reactFailed && <ReactFailed react={react} onRetry={() => rebuild()} retrying={rebuilding} error={rebuildError} />}
              {cur === "react" && !reactFailed && <img src={`${previewUrl(id, "react.png")}?v=${react.rebuiltAt || ""}`} alt="Screenshot of the React site built from your site" onError={() => setBroken((b) => ({ ...b, "react.png": true }))} />}
            </div>
          </div>
          <p className="frame-note">{note}</p>
        </section>}

        {react && <ReactChecks id={id} entry={job.meta.entry} react={react} source={r.fixedSiteIsOriginal ? "original" : "fixed"} onRebuild={rebuild} rebuilding={rebuilding} rebuildError={rebuildError} gone={gone} />}

        {r.reactIssues?.length > 0 && <SiteProblems issues={r.reactIssues} pages={r.reactPages} />}

        <section className="card sec" aria-labelledby="pb-h">
          <h2 className="h" id="pb-h">Problems: before and after</h2>
          <div className="stats">
            <div className="stat"><small>Problems found</small><div className="h" style={{ color: found ? "var(--bad)" : undefined }}>{found}</div></div>
            <div className="stat"><small>Problems fixed</small><div className="h" style={{ color: fixedN ? "var(--ok)" : undefined }}>{fixedN}</div></div>
            <div className="stat"><small>Remaining</small><div className="h">{remainingN}</div></div>
          </div>
          {rows.length === 0 ? <p className="frame-note">No problems were found.</p> : (
            <div className="tbl-scroll">
              <table className="ptable">
                <caption className="sr">Problems found and their status</caption>
                <thead><tr><th scope="col">Problem</th><th scope="col">WCAG</th><th scope="col" className="num">Before</th><th scope="col" className="num">After</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {shown.map((x) => (
                    <tr key={x.id}>
                      <td><div style={{ fontWeight: 500 }}>{x.id}</div><span className={`tag ${SEV[x.sev] || "tag-muted"}`}>{x.sev ?? NR}</span></td>
                      <td className="rule">{x.wcag ?? NR}</td>
                      <td className="num" style={{ fontWeight: 600, color: "var(--bad)" }}>{x.before ?? "–"}</td>
                      <td className="num" style={{ fontWeight: 600, color: x.after === 0 ? "var(--ok)" : undefined }}>{r.fixSkipped ? "–" : x.after ?? "–"}</td>
                      <td><span className={`tag ${x.fixed ? "tag-ok" : "tag-warn"}`}>{x.fixed ? "Fixed" : r.fixSkipped ? "Found" : "Open"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 6 && (
            <div><button type="button" className="btn btn-sm" onClick={() => setAll((a) => !a)} aria-expanded={all}>{all ? "Show fewer" : `Show all ${rows.length} problems`}</button></div>
          )}
        </section>
      </main>

      <aside id="outputs-panel" className="outs" aria-label="Outputs" hidden={!outs}>
        <h2>Outputs</h2>
        {gone ? <p className="frame-note">{GONE_FILES}</p> : (<>
        <a className="out" href={downloadUrl(id, "report")} download>
          <span className="ico ico-pdf"><FileIcon /></span>
          <span className="tx"><b>Accessibility report</b><span>PDF</span></span><DownloadIcon />
        </a>
        {r.reactZip && (
          <a className="out" href={downloadUrl(id, "react-site")} download>
            <span className="ico ico-zip"><BoxIcon /></span>
            <span className="tx"><b>React site</b><span>{built ? "ZIP · source and dist" : "ZIP · the build or a site check failed"}</span></span><DownloadIcon />
          </a>
        )}
        <a className="out" href={downloadUrl(id, "fixed-site")} download>
          <span className="ico ico-zip"><BoxIcon /></span>
          <span className="tx"><b>{r.fixedSiteIsOriginal ? "Original site" : "Fixed site"}</b><span>ZIP{r.fixedSiteIsOriginal ? " · no fix was applied" : ""}</span></span><DownloadIcon />
        </a>
        <a className="out" href={previewUrl(id, "before.png")} download={`before-${id}.png`}>
          <span className="ico"><ImageIcon /></span>
          <span className="tx"><b>Before screenshot</b><span>PNG</span></span><DownloadIcon />
        </a>
        {hasAfter && (
          <a className="out" href={previewUrl(id, "after.png")} download={`after-${id}.png`}>
            <span className="ico"><ImageIcon /></span>
            <span className="tx"><b>After screenshot</b><span>PNG</span></span><DownloadIcon />
          </a>
        )}
        </>)}
      </aside>
    </div>
  );
}

function Failed({ st }) {
  const navigate = useNavigate();
  return (
    <section className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
      <h2 className="h" style={{ fontSize: 20 }}>This job did not finish</h2>
      <p className="err" role="alert" style={{ margin: 0 }}>{st.error || "Unknown error"}</p>
      <button type="button" className="btn btn-w" onClick={() => navigate("/app")}>Try another site</button>
    </section>
  );
}

function Failure({ title, message }) {
  const navigate = useNavigate();
  return (
    <main id="main" className="page"><div className="job">
      <h1 className="h" style={{ fontSize: 24 }}>{title}</h1>
      <p className="err" role="alert">{message}</p>
      <div><button type="button" className="btn btn-w" onClick={() => navigate("/app")}>Try another site</button></div>
    </div></main>
  );
}
