import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { downloadUrl, getJob, previewUrl, rebuildJob } from "../api.js";
import { jobTemplateName, useChoices } from "../choices.js";
import { CheckIcon } from "../icons.jsx";
import Header from "../components/Header.jsx";
import Logo from "../components/Logo.jsx";
import StepJob from "./StepJob.jsx";
import { AGENTS, agentAt, Bar, buildRows, cap, count, dots, FileCard, Head, Info, NAMES, NR, pillRow, Row, Section, SEV, SEV_ORDER, Shell, SKIPPED, TABS } from "../components/flow.jsx";
import "../styles/flow.css";

// Job page (design/arcwise-v3/source/Flow.dc.html and FlowBuild.dc.html).
const GONE_JOB = "This job does not exist (it may have been deleted after 24 hours).";
const GONE_FILES = "The files for this job are no longer available (deleted after 24 hours).";

const STEPS = [
  ["Upload received", (j) => `Zip extracted, entry page found: ${j.meta.entry}`],
  ["Analyze accessibility", (j) => `17 checks with Playwright and axe-core${j.status.issuesFound != null ? `: ${j.status.issuesFound} issue${j.status.issuesFound === 1 ? "" : "s"} found` : ""}`],
  ["Fix issues", () => "AI improver: HTML pass, then CSS pass"],
  ["Validate fixes", () => "Re-scoring the edited copy. Kept only if the score goes up."],
  ["Extract content", () => "Text, links, images and form fields, section by section"],
  ["Build React site", (j) => `Your content in a clean template (${jobTemplateName(j.meta, j.meta.template)})`],
  ["Check the React site", () => "Build, accessibility score and content kept"],
  ["Check the new site", () => "Accessibility score of the built React site"],
];

// result.react.sections is { hero, section, other }: the note shows their sum.
function reactNote({ react, fixedSiteIsOriginal }, meta) {
  const n = react.sections ? Object.values(react.sections).reduce((a, b) => a + b, 0) : null;
  const parts = [n != null && count(n, "section"), react.rawCount != null && `${react.rawCount} shown as plain content`].filter(Boolean).join(", ");
  // the "every word is kept" sentence is only true when the content check passed
  const dead = react.deadLinks?.length || 0;
  const kept = react.checks?.content === "pass"
    ? dead
      ? `Every word and image description is kept. ${count(dead, "link")} with no target ${dead === 1 ? "is" : "are"} shown as plain text.`
      : "Every word, link and image description is kept."
    : "The content check did not pass: some content may be missing.";
  return `The React site built from your ${fixedSiteIsOriginal ? "original" : "fixed"} site in the ${jobTemplateName(meta, react.template)} template. ${kept}${parts ? ` ${parts}.` : ""}`;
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

function ReactChecks({ id, meta, react, source, onRebuild, rebuilding, rebuildError, gone }) {
  const c = react.checks || {};
  const entry = meta.entry;
  const { templates } = useChoices();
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
        <strong>Template: {jobTemplateName(meta, react.template)}</strong>, with its font bundled in the site.{" "}
        1 page converted ({entry}). {count(skipped, "page link")} not converted. {count(scripts, "script")} dropped and {count(forms, "form")} need{forms === 1 ? "s" : ""} a server, listed in the report.
      </p>
      {!gone && (<>
      <a className="tpl-link" href={downloadUrl(id, "report")} download>Full lists in the report</a>
      <div className="rebuild">
        {templates.filter((t) => t.key !== react.template).map((t) => (
          <button key={t.key} type="button" className="btn" onClick={() => onRebuild(t.key)} disabled={rebuilding} aria-busy={rebuilding}>{rebuilding ? "Rebuilding…" : `Rebuild with ${t.name}`}</button>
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
      <div className="tbl-scroll" role="group" aria-label="Table" tabIndex={0}>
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

export default function JobView() {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [problem, setProblem] = useState(null); // { message, fatal }
  const [round, setRound] = useState(0); // goes up when the user starts something: poll again

  useEffect(() => { setJob(null); setProblem(null); }, [id]);
  // poll every 2 s; stops on unmount, on id change and when the job ends or waits for the user
  useEffect(() => {
    let stop = false;
    let timer;
    const ctl = new AbortController();
    async function tick() {
      try {
        const j = await getJob(id, ctl.signal);
        if (stop) return;
        setJob(j);
        setProblem(null);
        if (["done", "error", "waiting"].includes(j.status?.state)) return;
      } catch (e) {
        if (stop || e.name === "AbortError") return;
        if (e.status === 404) return setProblem({ message: GONE_JOB, fatal: true });
        setProblem({ message: e.message, fatal: false }); // transient: keep polling
      }
      timer = setTimeout(tick, 2000);
    }
    tick();
    return () => { stop = true; ctl.abort(); clearTimeout(timer); };
  }, [id, round]);

  useEffect(() => {
    document.title = job ? `${job.meta.originalName} · ArcWise` : "Job · ArcWise";
  }, [job]);

  if (problem?.fatal) return <Plain title="Job not found" error={problem.message} />;
  if (!job) return <Plain title="Job" error={problem?.message} busy={!problem} />;
  const st = job.status || { state: "error", error: "No status available" };
  if (st.state === "done") return <Done key={id} id={id} job={job} problem={problem} onJob={setJob} />;
  if (job.meta.mode === "steps" && !job.filesRemovedAt) return <StepJob key={id} id={id} job={job} problem={problem} onChange={() => setRound((r) => r + 1)} />;
  if (st.state === "error") return <Plain title="This job did not finish" error={st.error || "Unknown error"} file={job.meta.originalName} />;
  return <Running key={id} id={id} job={job} problem={problem} />;
}

// Loading, not found, failed: the header and one message.
function Plain({ title, error, busy, file }) {
  const navigate = useNavigate();
  return (
    <div className="fe">
      <Header>{file && <span className="fe-file">{file}</span>}</Header>
      <main id="main" className="fe-plain" aria-busy={busy}>
        <h1 className="h">{title}</h1>
        {busy && <p className="muted" role="status">Loading…</p>}
        {error && <p className="err" role="alert">{error}</p>}
        {!busy && <button type="button" className="pinkb" onClick={() => navigate("/app")}>Try another site</button>}
      </main>
    </div>
  );
}

function Running({ id, job, problem }) {
  const { status: st, meta } = job;
  const queued = st.state === "queued";
  const cur = Math.min(Math.max(st.step || 0, 0), STEPS.length); // 1-based step in progress, 0 = starting
  const completed = Math.max(cur - 1, 0);
  const n = agentAt(cur);
  const agent = AGENTS[n - 1];
  const fixSkipped = SKIPPED(st.warnings);
  const [shot, setShot] = useState(null); // the step for which the original's screenshot loaded
  const states = NAMES.map((_, i) => {
    const k = i + 1;
    if (queued || k > n) return ["", ""];
    if (k === n) return ["running", "run"];
    return fixSkipped && (k === 3 || k === 4) ? ["skipped", "done"] : ["", "done"];
  });

  return (
    <Shell file={meta.originalName} pills={pillRow(states, queued ? 0 : n)} rail={queued ? null : dots(n, n, true)} right={null}
      left={<>
        {queued
          ? <><Head kicker="Queued" title={meta.originalName} /><p className="muted" aria-live="polite">Waiting for another job to finish</p></>
          : <><Head kicker={`Agent ${n} of 5`} title={agent.title} intro={agent.intro} /><Info agent={agent} /></>}
        {problem && <p className="err" role="alert">{problem.message} Retrying…</p>}
        {!queued && st.scoreBefore != null && <div className="run-score"><Bar label="Original" score={st.scoreBefore} /></div>}
        {!queued && (
          <>
            <p className="fe-job">Improve {meta.originalName} (entry: {meta.entry}) and build a React site.</p>
            <div className="run-top">
              <div className="t"><span>Task list</span><span className="muted">{completed} / {STEPS.length}</span></div>
              <div role="progressbar" aria-label="Pipeline progress" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuetext={`${completed} of ${STEPS.length} steps done`} className="progress">
                <div style={{ width: `${Math.round((completed / STEPS.length) * 100)}%` }} />
              </div>
            </div>
            <ol className="steps" aria-live="polite" aria-label="Pipeline steps">
              {STEPS.map(([title, detail], i) => {
                const k = i + 1;
                const state = k < cur ? "done" : k === cur ? "cur" : "pend";
                const skipped = fixSkipped && (k === 3 || k === 4) && k < cur;
                return (
                  <li key={title} className={state}>
                    {state === "done" && <span className="ic ic-done"><CheckIcon /></span>}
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
            <div className="fe-wait">Agent {n} is working...</div>
          </>
        )}
      </>}>
      <main id="main" className="fe-main">
        <div className="card fe-card">
          <div className="fe-view">
            {queued && <p className="fe-empty">Your site appears here after upload, and stays here until the end.</p>}
            {/* asked again at each step until it exists */}
            {!queued && <img key={shot ?? cur} src={previewUrl(id, "before.png")} alt="Screenshot of the original page before any fix" hidden={shot === null} onLoad={() => setShot(shot ?? cur)} />}
            {!queued && (
              <div className="fe-run" role="status" aria-live="polite">
                <Logo n={n} light={false} size={200} />
                <div>{agent.title}</div>
              </div>
            )}
          </div>
        </div>
      </main>
    </Shell>
  );
}

function Done({ id, job, problem, onJob }) {
  const { status: st, result: r } = job;
  const navigate = useNavigate();
  const gone = !!job.filesRemovedAt; // the record is kept, the files are not
  const react = r?.react;
  const reactFailed = !!react && react.checks?.build !== "pass";
  const [tab, setTab] = useState("before");
  const [open, setOpen] = useState(() => new Set(reactFailed ? [4, 5] : [5]));
  const [last, setLast] = useState(5);
  const [look, setLook] = useState(null); // an agent picked in the step sidebar
  const [full, setFull] = useState(false);
  const [all, setAll] = useState(false);
  const [broken, setBroken] = useState({});
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildError, setRebuildError] = useState("");
  const tabRefs = useRef([]);
  const confirm = useRef(null);

  useEffect(() => {
    if (!full) return undefined;
    const esc = (e) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);

  if (!r) return <Plain title={job.meta.originalName} error="The job finished but has no result file." />;

  const hasAfter = r.fixAccepted === true && (r.issuesFound ?? 0) > 0 && !broken["after.png"];
  const hasReact = !!react && (reactFailed || !broken["react.png"]);
  const tabs = TABS.filter(([k]) => (k === "after" ? hasAfter : k === "react" ? hasReact : true));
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
  const fromOriginal = built ? "The React site was built from your original pages." : r.noDesign ? "You finished without a new design." : "No React site was built for this job.";
  const nothing = r.fixAccepted === true && r.issuesFound === 0;
  const plainFinish = !!r.noDesign; // "Finish without new design"
  const title = plainFinish && fixApplied ? "Your fixed site is ready" : fixApplied ? "Your site is ready" : nothing ? "No problems found" : "No fix was applied";
  const summary = fixApplied
    ? `Fixes accepted on attempt ${attempts}. ${fixedN} problem${fixedN === 1 ? "" : "s"} fixed, ${remainingN} remaining.`
    : nothing ? `Nothing needed fixing. ${fromOriginal}` : r.fixSkipped
      ? `The fix step was skipped for this job. The score is for the original site. ${fromOriginal}`
      : `No acceptable fix was found${attempts ? ` after ${attempts} attempt${attempts === 1 ? "" : "s"}` : ""}. ${fromOriginal}`;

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

  const toggle = (n) => {
    setOpen((s) => { const next = new Set(s); if (!next.delete(n)) next.add(n); return next; });
    setLast(n);
  };
  const show = (n) => { setOpen((s) => new Set(s).add(n)); setLast(n); };
  const section = (n) => ({ n, open: open.has(n), last, onToggle: toggle });
  const states = [["", "done"], ["", "done"], r.fixSkipped ? ["skipped", "done"] : ["", "done"], r.fixSkipped ? ["skipped", "done"] : ["", "done"], !react ? ["skipped", "done"] : reactFailed ? ["failed", "done"] : ["", "done"]];

  const cur = tabs.some(([k]) => k === tab) ? tab : "before";
  const chip = cur === "before" ? [`${found} problem${found === 1 ? "" : "s"}`, "tag-bad"] : cur === "after" ? [`${remainingN} problem${remainingN === 1 ? "" : "s"}`, remainingN ? "tag-warn" : "tag-ok"] : reactFailed ? ["Not made", "tag-bad"] : [`${jobTemplateName(job.meta, react.template)} template`, "tag-ok"];
  const note = cur === "before"
    ? "Your original site as it was uploaded."
    : cur === "after"
      ? "Same site after the AI fixes."
      : reactFailed ? "The React step failed. The rest of the job finished." : reactNote(r, job.meta);

  const bySev = ["critical", "serious", "moderate", "minor"].map((s) => [s, rows.filter((x) => x.sev === s).length]).filter(([, c]) => c);
  const fixedRows = rows.filter((x) => x.fixed);
  const fixedName = r.fixedSiteIsOriginal ? "Original site" : "Fixed site";
  const fixedCard = !gone && <FileCard kind="ZIP" name={fixedName} detail={r.fixedSiteIsOriginal ? "ZIP · no fix was applied" : "ZIP"} href={downloadUrl(id, "fixed-site")} />;
  const reportCard = !gone && <FileCard kind="PDF" name="Accessibility report" detail="PDF" href={downloadUrl(id, "report")} />;
  const agent = look && AGENTS[look - 1];

  const results = <>
    <Section {...section(1)} name="Analysis" sum={count(found, "problem")}>
      {rows.length === 0 ? <p className="muted">No problems were found.</p> : (
        <ul className="plist">
          {rows.map((x) => (
            <li key={x.id}><span className={`tag ${SEV[x.sev] || "tag-muted"}`}>{x.sev ?? NR}</span><span>{x.id}</span><span className="muted">{x.before ?? ""}</span></li>
          ))}
        </ul>
      )}
    </Section>
    <Section {...section(2)} name="Score" sum={r.scoreBefore ?? "–"}>
      <ul className="lis">
        {bySev.map(([s, c]) => <Row key={s} label={`${cap(s)} problems`}>{c} found</Row>)}
        <Row label="Score, 0 to 100"><b>{r.scoreBefore ?? "–"}</b></Row>
      </ul>
    </Section>
    <Section {...section(3)} name="Fixes" sum={r.fixSkipped ? "Skipped" : `${fixedN} fixed`}>
      {fixedRows.length > 0 && <ul className="lis">{fixedRows.map((x) => <Row key={x.id} label={x.id}>{x.before ?? ""}</Row>)}</ul>}
      {!fixApplied && <p className="muted">No fix was applied</p>}
      {fixedCard}
    </Section>
    <Section {...section(4)} name="Validation" sum={r.fixSkipped ? "Skipped" : fixApplied || nothing ? "Pass" : "No fix"}>
      {fixApplied && <ul className="lis"><Row label="Result"><b className="ok">Pass</b></Row><Row label="Accepted on attempt">{attempts} of 3</Row></ul>}
      {reportCard}
      {react && <ReactChecks id={id} meta={job.meta} react={react} source={r.fixedSiteIsOriginal ? "original" : "fixed"} onRebuild={rebuild} rebuilding={rebuilding} rebuildError={rebuildError} gone={gone} />}
    </Section>
    <Section {...section(5)} name="Downloads" sum={gone ? "Deleted" : "Ready"}>
      {gone ? <p className="muted">{GONE_FILES}</p> : (<>
        {r.reactZip && <FileCard kind="ZIP" name="React site" detail={built ? "ZIP · source and dist" : "ZIP · the build or a site check failed"} href={downloadUrl(id, "react-site")} />}
        {fixedCard}
        {reportCard}
        <FileCard kind="PNG" name="Before screenshot" detail="PNG" href={previewUrl(id, "before.png")} download={`before-${id}.png`} />
        {hasAfter && <FileCard kind="PNG" name="After screenshot" detail="PNG" href={previewUrl(id, "after.png")} download={`after-${id}.png`} />}
      </>)}
      {react?.contentKeptPct != null && <ul className="lis"><Row label="Content kept"><span className={react.checks?.content === "pass" ? "ok" : "bad"}>{react.contentKeptPct}% {react.checks?.content === "pass" ? "pass" : "fail"}</span></Row></ul>}
      <button type="button" className="skipb" onClick={() => confirm.current.showModal()}>Done</button>
    </Section>
  </>;

  return (
    <Shell file={job.meta.originalName} pills={pillRow(states, look ?? 5, show)} rail={dots(r.noDesign ? 4 : 5, r.noDesign ? 4 : 5, false, look, (k) => setLook(k === (r.noDesign ? 4 : 5) ? null : k))} right={results}
      left={<>
        {agent ? (
          <>
            <Head kicker={`Agent ${look} of 5, finished`} title={agent.doneTitle} intro={agent.doneIntro} />
            <Info agent={agent} />
          </>
        ) : (
          <>
            <Head kicker="Finished" title={title} intro={summary} />
            {reactFailed && <span className="tag tag-warn">Done with a warning</span>}
            {plainFinish && !gone && <p className="fe-job">{hasAfter ? "Compare Original and After fix in the preview, then download." : "Download your files."}</p>}
            {built && !gone && <p className="fe-job">Compare {hasAfter ? "Original, After fix and React site" : "Original and React site"} in the preview, then download.</p>}
          </>
        )}
        <div className="scores">
          <Bar label="Original" score={r.scoreBefore} />
          {fixApplied && <Bar label="After fix" score={r.scoreAfter} />}
          {r.reactScore != null && <Bar label="React site" score={r.reactScore} extra={count(r.reactProblems, "problem")} />}
          {r.reactScore === null && <p className="no-score">React site score not available</p>}
        </div>
        {problem && <p className="err" role="alert">{problem.message}</p>}
        {gone && <aside className="notice" aria-label="Files"><p>{GONE_FILES}</p></aside>}
        {warnings.length > 0 && (
          <aside className="notice" aria-label="Notices"><strong>Notice</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></aside>
        )}
      </>}>
      <main id="main" className="fe-main">
        {!gone && (
          <div className={`card fe-card${full ? " full" : ""}`}>
            {tabs.length > 1 && (
              <div className="fe-tabs">
                <div className="seg" role="tablist" aria-label="Preview of">
                  {tabs.map(([k, label], i) => (
                    <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={cur === k} aria-controls="pv-panel" tabIndex={cur === k ? 0 : -1}
                      ref={(el) => (tabRefs.current[i] = el)} className="tabb" onClick={() => setTab(k)} onKeyDown={(e) => onTabKey(e, i)}>{k === "before" ? "Original" : label}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="fe-view">
              <div className="fe-scroll" id="pv-panel" role={tabs.length > 1 ? "tabpanel" : "region"} aria-label={tabs.length > 1 ? undefined : "Preview"} aria-labelledby={tabs.length > 1 ? `tab-${cur}` : undefined} tabIndex={0}>
                {cur === "before" && <img src={previewUrl(id, "before.png")} alt="Screenshot of the original page before any fix" onError={() => setBroken((b) => ({ ...b, "before.png": true }))} />}
                {cur === "after" && <img src={previewUrl(id, "after.png")} alt="Screenshot of the page after the accessibility fixes" onError={() => setBroken((b) => ({ ...b, "after.png": true }))} />}
                {cur === "react" && reactFailed && <ReactFailed react={react} onRetry={() => rebuild()} retrying={rebuilding} error={rebuildError} />}
                {cur === "react" && !reactFailed && <img src={`${previewUrl(id, "react.png")}?v=${react.rebuiltAt || ""}`} alt="Screenshot of the React site built from your site" onError={() => setBroken((b) => ({ ...b, "react.png": true }))} />}
              </div>
              <button type="button" className="fsb" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} aria-pressed={full} onClick={() => setFull((f) => !f)}>
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={full ? "M6 2v4H2M10 14v-4h4M14 6h-4V2M2 10h4v4" : "M2 6V2h4M14 10v4h-4M10 2h4v4M6 14H2v-4"} /></svg>
              </button>
            </div>
            <p className="fe-note"><span className={`tag ${chip[1]}`}>{chip[0]}</span> {note}</p>
          </div>
        )}

        {r.reactIssues?.length > 0 && <SiteProblems issues={r.reactIssues} pages={r.reactPages} />}

        <section className="card sec" aria-labelledby="pb-h">
          <h2 className="h" id="pb-h">Problems: before and after</h2>
          <div className="stats">
            <div className="stat"><small>Problems found</small><div className="h" style={{ color: found ? "var(--bad)" : undefined }}>{found}</div></div>
            <div className="stat"><small>Problems fixed</small><div className="h" style={{ color: fixedN ? "var(--ok)" : undefined }}>{fixedN}</div></div>
            <div className="stat"><small>Remaining</small><div className="h">{remainingN}</div></div>
          </div>
          {rows.length === 0 ? <p className="frame-note">No problems were found.</p> : (
            <div className="tbl-scroll" role="group" aria-label="Table" tabIndex={0}>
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

      <dialog ref={confirm} className="dlg" role="alertdialog" aria-labelledby="fin-h" aria-describedby="fin-p">
        <h2 className="h" id="fin-h">Finish this job?</h2>
        <p id="fin-p">Make sure you have downloaded your files.</p>
        <div className="dlg-act">
          <button type="button" className="skipb" onClick={() => confirm.current.close()}>Cancel</button>
          <button type="button" className="pinkb" onClick={() => navigate("/app")}>Yes, I am done</button>
        </div>
      </dialog>
    </Shell>
  );
}
