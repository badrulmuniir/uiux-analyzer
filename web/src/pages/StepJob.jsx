import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { finishJob, nextAgent, previewUrl, rerunJob, retryAgent } from "../api.js";
import Logo from "../components/Logo.jsx";
import { AGENTS, Bar, buildRows, cap, count, dots, Head, Info, NAMES, NR, pillRow, Row, Section, SEV, Shell } from "../components/flow.jsx";

// A job that runs one agent at a time (design/arcwise-v3/source/Flow.dc.html): after each agent it waits for the user.
const MAX_RERUNS = 3; // as the server counts them
const MAX_RETRIES = 3; // per agent
const LINES = [
  ["Reading the pages", "Running 17 checks", "Taking the first look"],
  ["Weighing each problem", "Calculating the score", "Saving the result"],
  ["Pass 1: HTML edits", "Pass 2: CSS edits", "Writing the fixed copy"],
  ["Scoring the fixed copy", "Comparing with the original", "Checking the words"],
  ["Pouring content into the template", "Building the React site", "Checking the built site"],
];
const SECTION_NAMES = ["Analysis", "Score", "Fixes", "Validation"];

// What Agents 3 and 4 had to work with: fixes turned off, nothing to fix, or a fix to judge.
const caseOf = (r) => (r?.fixSkipped ? "off" : r && r.issuesFound === 0 ? "nothing" : r?.fixAccepted === false ? "rejected" : "fixed");

// The line under the heading once agent n has finished.
function doneIntro(n, r) {
  const what = caseOf(r);
  if (n === 1) return "This is what Agent 1 found. Look at it, then start Agent 2.";
  if (n === 2) return "This is the score before any fix. Start Agent 3 to repair the site.";
  if (n === 3) {
    if (what === "off") return "Fixes are turned off for this job, so nothing was changed. Start Agent 4 to go on.";
    if (what === "nothing") return "There was nothing to fix, so nothing was changed. Start Agent 4 to go on.";
    return "Open the After fix tab to see the result. Then start Agent 4.";
  }
  const choice = "Pick a template to build a React site, or finish here without a new design.";
  if (what === "off") return `Fixes are turned off for this job, so nothing was checked. ${choice}`;
  if (what === "nothing") return `There was nothing to fix. ${choice}`;
  if (what === "rejected") return `The fix did not pass after ${r.attempts} attempt${r.attempts === 1 ? "" : "s"}, so your original is kept. ${choice}`;
  return `All checks passed. ${choice}`;
}

// Agent 4's view: both scores and what was checked. Before it finishes, every check says "Checking".
function ScoreView({ r, finished }) {
  const what = caseOf(r);
  if (what === "off" || what === "nothing") {
    return (
      <div className="fe-score">
        <Bar label="Original" score={r.scoreBefore} />
        <p className="muted">{what === "off" ? "Nothing was checked: fixes are turned off for this job." : "Nothing to check: no problems were found."}</p>
      </div>
    );
  }
  const judged = finished && r?.scoreAfter != null;
  const up = judged && r.scoreAfter > r.scoreBefore;
  const critical = /critical/i.test(r?.fixReason || "");
  const checks = [
    ["No new critical problem", judged && !critical],
    [judged ? `Score ${up ? "went up" : "did not go up"}, ${r.scoreBefore} to ${r.scoreAfter}` : "Score went up", up],
    [judged ? `${r.fixAccepted ? "Accepted" : "Not accepted"} on attempt ${r.attempts}` : "Accepted", judged && r.fixAccepted === true],
  ];
  return (
    <div className="fe-score">
      <Bar label="Original" score={r?.scoreBefore} />
      <Bar label="After fix" score={judged ? r.scoreAfter : null} />
      <ul className="checkl" aria-label="Checks">
        {checks.map(([text, pass]) => (
          <li className="li" key={text}><span>{text}</span><b className={!judged ? "muted" : pass ? "ok" : "bad"}>{!judged ? "Checking" : pass ? "Pass" : "Fail"}</b></li>
        ))}
      </ul>
    </div>
  );
}

export default function StepJob({ id, job, problem, onChange }) {
  const { status: st, meta, result: r } = job;
  const navigate = useNavigate();
  const failed = st.state === "error";
  const waiting = st.state === "waiting";
  const queued = st.state === "queued";
  const running = st.state === "running";
  const finishing = !waiting && !failed && !!meta.task?.noDesign;
  const n = st.agent || 1; // running, failed or last finished
  const finished = waiting || finishing ? n : n - 1; // how many agents have a result
  const sections = Math.min(finished, 4);
  const agent = AGENTS[n - 1];
  const rerunsLeft = Math.max(MAX_RERUNS - (meta.reruns || 0), 0);
  const retriesLeft = Math.max(MAX_RETRIES - (meta.retries?.[meta.task?.agent ?? n] || 0), 0);

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(sections);
  const [look, setLook] = useState(null); // an earlier agent picked in the step sidebar
  const [picked, setPicked] = useState(null); // the preview tab the user picked
  const [full, setFull] = useState(false);
  const [broken, setBroken] = useState({});
  const tabRefs = useRef([]);

  // a new step: show its result and its preview
  useEffect(() => { setOpen(sections); setLook(null); setPicked(null); setError(""); setBusy(""); setBroken({}); }, [st.state, n, sections]);
  useEffect(() => {
    if (!full) return undefined;
    const esc = (e) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);

  async function act(name, call) {
    if (busy) return;
    setBusy(name);
    setError("");
    try {
      await call();
    } catch (e) {
      setBusy("");
      setError(e.message);
    }
    onChange(); // also after a refusal: the job may have moved on in another tab
  }

  const states = NAMES.map((_, i) => {
    const k = i + 1;
    if (k <= finished) return [caseOf(r) === "off" && (k === 3 || k === 4) ? "skipped" : "", "done"];
    if (k !== n || queued) return ["", ""];
    return failed ? ["failed", ""] : ["running", "run"];
  });

  const hasAfter = finished >= 3 && caseOf(r) === "fixed" && !broken["after.png"];
  const scoreView = n === 4 && !finishing && !failed && !queued;
  const tabs = [["before", "Original"], ...(hasAfter ? [["after", "After fix"]] : [])];
  const tab = picked && tabs.some(([k]) => k === picked) ? picked : n === 3 && hasAfter ? "after" : "before";
  const shot = finished >= 1 && !broken["before.png"];
  const onTabKey = (e, i) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    let k = i;
    if (d) k = (i + d + tabs.length) % tabs.length;
    else if (e.key === "Home") k = 0;
    else if (e.key === "End") k = tabs.length - 1;
    else return;
    e.preventDefault();
    setPicked(tabs[k][0]);
    tabRefs.current[k]?.focus();
  };

  // Agent 5 reports the pipeline's own steps (5 to 8), the others say which line they are on
  const line = st.line ?? (n === 5 ? (st.step >= 7 ? 2 : st.step === 6 ? 1 : 0) : 0);
  const rows = r ? buildRows(r) : [];
  const bySev = ["critical", "serious", "moderate", "minor"].map((s) => [s, rows.filter((x) => x.sev === s).length]).filter(([, c]) => c);
  const what = caseOf(r);
  const fixedRows = rows.filter((x) => x.fixed);
  const sectionOf = (k) => ({ n: k, name: SECTION_NAMES[k - 1], open: open === k, last: open, onToggle: (v) => setOpen((o) => (o === v ? 0 : v)) });

  const results = running || queued ? <></> : sections === 0 ? null : <>
    <Section {...sectionOf(1)} sum={count(r?.issuesFound ?? rows.length, "problem")}>
      {rows.length === 0 ? <p className="muted">No problems were found.</p> : (
        <ul className="plist">
          {rows.map((x) => <li key={x.id}><span className={`tag ${SEV[x.sev] || "tag-muted"}`}>{x.sev ?? NR}</span><span>{x.id}</span><span className="muted">{x.before ?? ""}</span></li>)}
        </ul>
      )}
    </Section>
    {sections >= 2 && (
      <Section {...sectionOf(2)} sum={r?.scoreBefore ?? "–"}>
        <ul className="lis">
          {bySev.map(([s, c]) => <Row key={s} label={`${cap(s)} problems`}>{c} found</Row>)}
          <Row label="Score, 0 to 100"><b>{r?.scoreBefore ?? "–"}</b></Row>
        </ul>
      </Section>
    )}
    {sections >= 3 && (
      <Section {...sectionOf(3)} sum={what === "off" ? "Skipped" : what === "nothing" ? "Nothing to fix" : `${fixedRows.length} fixed`}>
        {what === "off" && <p className="muted">Fixes are turned off for this job.</p>}
        {what === "nothing" && <p className="muted">No problems were found, so nothing was changed.</p>}
        {fixedRows.length > 0 && what !== "rejected" && <ul className="lis">{fixedRows.map((x) => <Row key={x.id} label={x.id}>{x.before ?? ""}</Row>)}</ul>}
        {what === "rejected" && <p className="muted">No fix was applied.</p>}
      </Section>
    )}
    {sections >= 4 && (
      <Section {...sectionOf(4)} sum={what === "off" ? "Skipped" : what === "rejected" ? "No fix" : "Pass"}>
        <ul className="lis">
          <Row label="Result">{what === "off" ? "Not run" : <b className={what === "rejected" ? "bad" : "ok"}>{what === "rejected" ? "Fail" : "Pass"}</b>}</Row>
          {what === "fixed" && <Row label="Accepted on attempt">{r.attempts} of 3</Row>}
          {what === "rejected" && <Row label="Attempts">{r.attempts} of 3</Row>}
          {what === "rejected" && r.fixReason && <Row label="Reason">{r.fixReason}</Row>}
        </ul>
      </Section>
    )}
  </>;

  const seen = look && AGENTS[look - 1];
  const left = seen ? (
    <>
      <Head kicker={`Agent ${look} of 5, finished`} title={seen.doneTitle} intro={seen.doneIntro} />
      <Info agent={seen} />
    </>
  ) : (
    <>
      {queued && <Head kicker="Queued" title={meta.originalName} intro="Waiting for another job to finish." />}
      {running && !finishing && <Head kicker={`Agent ${n} of 5`} title={agent.title} intro={agent.intro} />}
      {running && finishing && <Head kicker="Finishing" title="Preparing your files" intro="The fixed site and the accessibility report are being made." />}
      {waiting && <Head kicker={`Agent ${n} of 5, finished`} title={agent.doneTitle} intro={doneIntro(n, r)} />}
      {failed && <Head kicker={`Agent ${n} of 5, stopped`} title={`Agent ${n} could not finish`} intro="The earlier results are kept. You do not need to upload again." />}
      {failed && <p className="err" role="alert">{st.error || "Unknown error"}</p>}
      {!queued && !finishing && <Info agent={agent} />}
      {running && !finishing && (
        <ul className="lis run-lines">
          {LINES[n - 1].map((text, i) => {
            const state = i < line ? "done" : i === line ? "working" : "waiting";
            return <li className="li" key={text}><span>{text}</span><span className={state}>{state}</span></li>;
          })}
        </ul>
      )}
      {(waiting || failed) && (st.warnings || []).length > 0 && (
        <aside className="notice" aria-label="Notices"><strong>Notice</strong><ul>{st.warnings.map((w) => <li key={w}>{w}</li>)}</ul></aside>
      )}
    </>
  );

  const button = (label, mini, name, call) => (
    <button type="button" className="pinkb" data-mini={mini} aria-label={label} aria-busy={busy === name} disabled={!!busy} onClick={() => act(name, call)}>{busy === name ? "Starting…" : label}</button>
  );
  const foot = (
    <>
      {running && <div className="fe-wait" role="status">{finishing ? "Finishing..." : `Agent ${n} is working...`}</div>}
      {waiting && n < 4 && button(`Start Agent ${n + 1}`, n + 1, "next", () => nextAgent(id, n + 1))}
      {waiting && n === 4 && (
        <>
          <Link className="pinkb" to={`/app/${id}/template`} data-mini="→" aria-label="Pick a template">Pick a template</Link>
          {rerunsLeft > 0
            ? <button type="button" className="skipb" disabled={!!busy} onClick={() => act("rerun", () => rerunJob(id))}>Run again from Agent 2</button>
            : <p className="muted">Agent 2 has been run again {MAX_RERUNS} times, the most for one job.</p>}
          <button type="button" className="skipb" disabled={!!busy} onClick={() => act("finish", () => finishJob(id))}>Finish without new design</button>
        </>
      )}
      {failed && (retriesLeft > 0
        ? button("Retry this agent", "↻", "retry", () => retryAgent(id))
        : <p className="muted" role="status">This agent has been retried {MAX_RETRIES} times, the most for one job. Upload the site again to start over.</p>)}
      {failed && <button type="button" className="skipb" onClick={() => navigate("/app")}>Try another site</button>}
      {error && <p className="err" role="alert">{error}</p>}
      {problem && <p className="err" role="alert">{problem.message}</p>}
    </>
  );

  return (
    <Shell file={r?.pageCount > 1 ? `${meta.originalName}, ${r.pageCount} pages` : meta.originalName} pills={pillRow(states, queued ? 0 : n, (k) => k <= sections && setOpen(k))}
      rail={queued ? null : dots(n, n, running, look, (k) => setLook(k === n ? null : k))} right={results} left={left} foot={foot}>
      <main id="main" className="fe-main">
        <div className={`card fe-card${full ? " full" : ""}`}>
          {!scoreView && tabs.length > 1 && (
            <div className="fe-tabs">
              <div className="seg" role="tablist" aria-label="Preview of">
                {tabs.map(([k, label], i) => (
                  <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls="pv-panel" tabIndex={tab === k ? 0 : -1}
                    ref={(el) => (tabRefs.current[i] = el)} className="tabb" onClick={() => setPicked(k)} onKeyDown={(e) => onTabKey(e, i)}>{label}</button>
                ))}
              </div>
            </div>
          )}
          <div className="fe-view">
            {scoreView ? <ScoreView r={r} finished={waiting} /> : shot ? (
              <div className="fe-scroll" id="pv-panel" role={tabs.length > 1 ? "tabpanel" : "region"} aria-label={tabs.length > 1 ? undefined : "Preview"} aria-labelledby={tabs.length > 1 ? `tab-${tab}` : undefined} tabIndex={0}>
                <img key={`${tab}-${meta.reruns || 0}`} src={`${previewUrl(id, `${tab}.png`)}?r=${meta.reruns || 0}`} alt={tab === "before" ? "Screenshot of the original page before any fix" : "Screenshot of the page after the accessibility fixes"}
                  onError={() => setBroken((b) => ({ ...b, [`${tab}.png`]: true }))} />
              </div>
            ) : <p className="fe-empty">Your site appears here after Agent 1, and stays here until the end.</p>}
            {running && (
              <div className="fe-run" role="status" aria-live="polite">
                <Logo n={n} light={false} size={200} />
                <div>{finishing ? "Preparing your files" : agent.title}</div>
              </div>
            )}
            {!scoreView && shot && (
              <button type="button" className="fsb" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} aria-pressed={full} onClick={() => setFull((f) => !f)}>
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={full ? "M6 2v4H2M10 14v-4h4M14 6h-4V2M2 10h4v4" : "M2 6V2h4M14 10v4h-4M10 2h4v4M6 14H2v-4"} /></svg>
              </button>
            )}
          </div>
        </div>
      </main>
    </Shell>
  );
}
