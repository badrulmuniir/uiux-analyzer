import { useEffect, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { downloadUrl, getJob, previewUrl } from "../api.js";
import { scoreColor } from "../util.js";

const STEPS = [
  ["Upload received", (j) => `Zip extracted, entry page found: ${j.meta.entry}`],
  ["Analyze accessibility", (j) => `17 checks with Playwright and axe-core${j.status.issuesFound != null ? `: ${j.status.issuesFound} issue${j.status.issuesFound === 1 ? "" : "s"} found` : ""}`],
  ["Fix issues", () => "AI improver: HTML pass, then CSS pass"],
  ["Validate fixes", () => "Re-scoring the edited copy. Kept only if the score goes up."],
  ["Detect page structure", () => "Header, hero, cards, form and footer"],
  ["Generate WordPress theme", () => "Block theme from your page and your brand colour"],
  ["Run theme checks", () => "Structure, theme.json and colour contrast"],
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
        if (e.status === 404) return setProblem({ message: "This job does not exist (it may have been deleted after 24 hours).", fatal: true });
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
      <main id="main" className="job" aria-busy={!problem}>
        <h1 className="h" style={{ fontSize: 24 }}>Job</h1>
        {problem ? <p className="err" role="alert">{problem.message}</p> : <p className="muted" role="status">Loading…</p>}
      </main>
    );
  }
  const st = job.status || { state: "error", error: "No status available" };
  const [tagText, tagCls] = STATE_TAG[st.state] || STATE_TAG.error;

  return (
    <main id="main" className="job">
      <div className="job-head">
        <h1 className="h">{job.meta.originalName}</h1>
        <span className={`tag ${tagCls}`}>{tagText}</span>
      </div>
      {problem && <p className="err" role="alert">{problem.message} Retrying…</p>}
      {st.state === "queued" && <Queued />}
      {st.state === "running" && <Running job={job} />}
      {st.state === "done" && <Done id={id} job={job} />}
      {st.state === "error" && <Failed st={st} />}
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
  const cur = Math.min(Math.max(st.step || 0, 0), 7); // 1-based step in progress, 0 = starting
  const completed = Math.max(cur - 1, 0);
  const fixSkipped = (st.warnings || []).some((w) => w.startsWith("Fix skipped"));
  return (
    <>
      <div className="bubble">Improve {meta.originalName} (entry: {meta.entry}) and build a theme.</div>
      <section className="card pad run" aria-label="Progress">
        <div className="run-top">
          <div className="run-bar">
            <div className="t"><span>Task list</span><span className="muted">{completed} / 7</span></div>
            <div role="progressbar" aria-label="Pipeline progress" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={7} aria-valuetext={`${completed} of 7 steps done`} className="progress">
              <div style={{ width: `${Math.round((completed / 7) * 100)}%` }} />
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
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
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

function Done({ id, job }) {
  const { status: st, result: r } = job;
  const [afterBroken, setAfterBroken] = useState(false);
  if (!r) return <p className="err" role="alert">The job finished but has no result file.</p>;

  const fixApplied = !r.fixSkipped && r.scoreAfter != null;
  const fixed = r.issuesFixed || [];
  const remaining = r.issuesRemaining || [];
  const attempts = r.attempts ?? 0;
  const warnings = st.warnings || [];

  return (
    <>
      <section className="card summary" aria-label="Summary">
        <div>
          {fixApplied ? (
            <>
              <h2 className="h">Your site is ready</h2>
              <p>Fixes accepted on attempt {attempts}. {fixed.length} issue{fixed.length === 1 ? "" : "s"} fixed, {remaining.length} remaining.</p>
            </>
          ) : (
            <>
              <h2 className="h">No fix was applied</h2>
              <p>{r.fixSkipped
                ? "The fix step was skipped for this job. The score below is the original site, and the theme was built from your original pages."
                : `No acceptable fix was found${attempts ? ` after ${attempts} attempt${attempts === 1 ? "" : "s"}` : ""}. The theme was built from your original pages.`}</p>
            </>
          )}
        </div>
        <div className="scores">
          <div><small>{fixApplied ? "Before" : "Score"}</small><div className="h" style={{ color: scoreColor(r.scoreBefore) }}>{r.scoreBefore ?? "–"}</div></div>
          {fixApplied && (
            <>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
              <div><small>After</small><div className="h" style={{ color: scoreColor(r.scoreAfter) }}>{r.scoreAfter}</div></div>
            </>
          )}
        </div>
      </section>

      {warnings.length > 0 && (
        <aside className="notice" aria-label="Notices">
          <strong>Notice</strong>
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </aside>
      )}

      <div className="cols">
        <div className="col-a card">
          <h2 className="h">{fixed.length > 0 ? "Issues fixed" : "Issues found"}</h2>
          {fixed.length > 0 && <div className="chips">{fixed.map((x) => <span className="chip" key={x}>{x}</span>)}</div>}
          {fixed.length === 0 && remaining.length > 0 && <div className="chips">{remaining.map((x) => <span className="chip" key={x}>{x}</span>)}</div>}
          {fixed.length === 0 && remaining.length === 0 && <p className="facts">No issues were found.</p>}
          {fixed.length > 0 && remaining.length > 0 && (
            <>
              <h3 className="h" style={{ fontSize: 15 }}>Still open</h3>
              <div className="chips">{remaining.map((x) => <span className="chip" key={x}>{x}</span>)}</div>
            </>
          )}
          <h3 className="h" style={{ fontSize: 15 }}>{fixApplied ? "Before and after" : "Original page"}</h3>
          <div className="shots">
            <figure className="shot">
              <img src={previewUrl(id, "before.png")} alt="Screenshot of the original page" loading="lazy" />
              <figcaption>Before</figcaption>
            </figure>
            {fixApplied && !afterBroken && (
              <figure className="shot">
                <img src={previewUrl(id, "after.png")} alt="Screenshot of the page after the fixes" loading="lazy" onError={() => setAfterBroken(true)} />
                <figcaption>After</figcaption>
              </figure>
            )}
          </div>
        </div>

        <div className="col-b card">
          <h2 className="h">WordPress theme</h2>
          <iframe className="frame" sandbox="" title="Preview of the generated WordPress theme" src={previewUrl(id, "theme.html")} />
          <p className="facts">
            {r.sectionsDetected?.count ?? 0} section{r.sectionsDetected?.count === 1 ? "" : "s"} detected.{" "}
            {r.brandColour ? `Brand colour ${r.brandColour}.` : "No brand colour found, a default palette was used."}
            {r.themeChecks && <><br />Theme checks: {r.themeChecks.summary}.</>}
          </p>
          <div className="dl">
            <a className="btn btn-w" href={downloadUrl(id, "theme")} download>Download theme (.zip)</a>
            <a className="btn" href={downloadUrl(id, "fixed-site")} download>{r.fixedSiteIsOriginal ? "Original site (.zip)" : "Download fixed site (.zip)"}</a>
          </div>
        </div>
      </div>
    </>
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
    <main id="main" className="job">
      <h1 className="h" style={{ fontSize: 24 }}>{title}</h1>
      <p className="err" role="alert">{message}</p>
      <div><button type="button" className="btn btn-w" onClick={() => navigate("/app")}>Try another site</button></div>
    </main>
  );
}
