import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { downloadUrl, getJob, previewUrl, rebuildJob } from "../api.js";
import { scoreColor, themeName, THEMES } from "../util.js";
import { CheckIcon, DownloadIcon, SidebarIcon } from "../icons.jsx";
import Header from "../components/Header.jsx";
import Logo from "../components/Logo.jsx";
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
  ["Build React site", (j) => `Your content in a clean template (${themeName(j.meta.template)})`],
  ["Check the React site", () => "Build, accessibility score and content kept"],
  ["Check the new site", () => "Accessibility score of the built React site"],
];

// The five agents, with the board's words.
const NAMES = ["Analyse", "Score", "Fix", "Validate", "Design"];
const AGENTS = [
  { title: "Analysing", intro: "A real browser opens each page and runs the checks.", doneTitle: "Analysis result", doneIntro: "This is what Agent 1 found.",
    did: "Opens each page in a real browser and runs 17 accessibility checks. It only reads. Your original is not changed.", gave: "A list of problems. See Results on the right.", next: "Agent 2 turns the problems into a score from 0 to 100." },
  { title: "Scoring", intro: "Turns the problems into a score from 0 to 100.", doneTitle: "Your score", doneIntro: "This is the score before any fix.",
    did: "Takes the problems Agent 1 found with Playwright and axe-core, weighs them by how serious they are under WCAG 2.2 AA, and gives the site a score from 0 to 100.", gave: "A score, and the problems that cost the most points.", next: "Agent 3 fixes the problems with AI." },
  { title: "Fixing", intro: "Claude edits a copy of your site. Your upload stays as it is.", doneTitle: "What was fixed", doneIntro: "Open the After fix tab to see the result.",
    did: "Asks the AI to fix each problem on a copy of your site. Your original is not changed.", gave: "A fixed copy of your site and a list of what changed.", next: "Agent 4 checks that the fixes worked." },
  { title: "Validating", intro: "Checks that every fix is safe and the score went up.", doneTitle: "Validation result", doneIntro: "",
    did: "Runs the same checks on the fixed copy and scores it again. If it fails, it tries again, up to 3 times.", gave: "Pass or fail, and the new score.", next: "Agent 5 builds a React site in the template you picked." },
  { title: "Building the React site", intro: "Your words, links and images, in the template you picked.", doneTitle: "Your site is ready", doneIntro: "",
    did: "Puts your words, links and images into the template you picked and builds a React site.", gave: "A React site, the fixed site and an accessibility report to download.", next: "You are done. Download your files." },
];
// pipeline step (0 to 8) -> agent (1 to 5): steps 1 and 2 are Agents 1 and 2, step 3 is Agent 3, step 4 Agent 4, 5 to 8 Agent 5
const agentAt = (step) => [1, 1, 2, 3, 4, 5, 5, 5, 5][Math.min(Math.max(step || 0, 0), 8)];
const SKIPPED = (warnings) => (warnings || []).some((w) => w.startsWith("Fix skipped"));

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

const wide = (px) => window.matchMedia(`(min-width:${px}px)`).matches;
const narrowScreen = () => window.matchMedia("(max-width:760px)").matches;

// Header with the agent pills, step sidebar, preview card, results sidebar.
function Shell({ file, pills, left, rail, children, right }) {
  const [leftOpen, setLeftOpen] = useState(() => narrowScreen() || wide(901));
  const [rightOpen, setRightOpen] = useState(() => narrowScreen() || wide(1101));
  return (
    <div className="fe">
      <a className="skip" href="#main">Skip to content</a>
      <Header>
        {file && <span className="fe-file">{file}</span>}
        {pills && <nav className="fe-pills" aria-label="Agents">{pills(() => setRightOpen(true))}</nav>}
      </Header>
      <div className="fe-body">
        <aside className={`asd${leftOpen ? "" : " cl"}`} aria-label="Agent step">
          <div className="lp">
            <div className="tgrow">
              <button type="button" className="tgl" aria-label="Toggle step sidebar" aria-expanded={leftOpen} onClick={() => setLeftOpen((o) => !o)}><SidebarIcon size={18} /></button>
              {rail && <div className="dots2">{rail}</div>}
            </div>
            {!leftOpen && rail && <div className="dots">{rail}</div>}
            <div className="ex" role="group" aria-label="Step details" tabIndex={0}>{left}</div>
          </div>
        </aside>
        {children}
        {right !== undefined && (
          <aside className={`asd2${rightOpen ? "" : " cl"}`} aria-label="Results">
            <div className="rp">
              <div className="rp-top">
                <span className="rl">Results</span>
                <button type="button" className="tgl" aria-label="Toggle results sidebar" aria-expanded={rightOpen} onClick={() => setRightOpen((o) => !o)}><SidebarIcon size={18} /></button>
              </div>
              <div className="rx" role="group" aria-label="Agent results" tabIndex={0}>{right || <p className="rx-none">Results appear here as each agent finishes. Open or close each one.</p>}</div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

// state per pill: "", "running", "skipped" or "failed"; onPick(n) only when that agent has a result to show
const pillRow = (states, current, onPick) => (openRight) => NAMES.map((name, i) => {
  const n = i + 1;
  const [state, phase] = states[i];
  const cls = `pill ${phase}${n === current ? " pc" : ""}`;
  const text = <>{n} {name} <span>{state}</span></>;
  return onPick
    ? <button key={n} type="button" className={cls} aria-label={`Show the result of Agent ${n}${state ? `, ${state}` : ""}`} onClick={() => { openRight(); onPick(n); }}>{text}</button>
    : <span key={n} className={cls}>{text}</span>;
});

const dots = (count, current, running, selected, onPick) => Array.from({ length: count }, (_, i) => i + 1).map((k) => {
  const cls = k === current ? (running ? "run" : "cu") : k < current ? "dn" : "";
  return (
    <button key={k} type="button" className={`nb ${cls}${selected === k ? " sel" : ""}`} aria-current={(selected ?? current) === k ? "step" : undefined}
      aria-label={`${k === current ? "Current step, agent" : "Look at agent"} ${k} ${NAMES[k - 1]}`} onClick={onPick ? () => onPick(k) : undefined}>{k}</button>
  );
});

function Head({ kicker, title, intro }) {
  return (
    <div className="fe-head">
      <span className="fe-kicker">{kicker}</span>
      <h1 className="h">{title}</h1>
      {intro && <p>{intro}</p>}
    </div>
  );
}

function Info({ agent }) {
  return (
    <div className="fe-info">
      <div><strong>What it does</strong><span>{agent.did}</span></div>
      <div><strong>Gives you</strong><span>{agent.gave}</span></div>
      <div><strong>Next</strong><span>{agent.next}</span></div>
    </div>
  );
}

// One score as a labelled bar.
function Bar({ label, score, extra }) {
  return (
    <div className="bar">
      <span className="bar-l">{label}</span>
      <span className="bar-t" aria-hidden="true"><i style={{ width: `${score ?? 0}%`, background: scoreColor(score) }} /></span>
      <b>{score ?? "–"}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

export default function JobView() {
  const { id } = useParams();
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
        if (j.status?.state === "done" || j.status?.state === "error") return;
      } catch (e) {
        if (stop || e.name === "AbortError") return;
        if (e.status === 404) return setProblem({ message: GONE_JOB, fatal: true });
        setProblem({ message: e.message, fatal: false }); // transient: keep polling
      }
      timer = setTimeout(tick, 2000);
    }
    tick();
    return () => { stop = true; ctl.abort(); clearTimeout(timer); };
  }, [id]);

  useEffect(() => {
    document.title = job ? `${job.meta.originalName} · ArcWise` : "Job · ArcWise";
  }, [job]);

  if (problem?.fatal) return <Plain title="Job not found" error={problem.message} />;
  if (!job) return <Plain title="Job" error={problem?.message} busy={!problem} />;
  const st = job.status || { state: "error", error: "No status available" };
  if (st.state === "done") return <Done key={id} id={id} job={job} problem={problem} onJob={setJob} />;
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

// An accordion section of the results sidebar.
function Section({ n, name, sum, open, last, onToggle, children }) {
  return (
    <div className="card sect">
      <button type="button" className={`sh${open && last === n ? " cur" : ""}`} aria-expanded={open} aria-controls={`sect-${n}`} onClick={() => onToggle(n)}>
        <span>{n} {name}</span>
        <span className="sh-sum">{sum}<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={open ? "M3 10l5-5 5 5" : "M3 6l5 5 5-5"} /></svg></span>
      </button>
      <div id={`sect-${n}`} className="sect-body" hidden={!open}>{children}</div>
    </div>
  );
}

function FileCard({ kind, name, detail, href, download = true }) {
  return (
    <div className="fcard">
      <span className="fic" aria-hidden="true">{kind}</span>
      <span className="fnm"><b>{name}</b><i>{detail}</i></span>
      <a className="fdl" href={href} download={download} aria-label={`Download ${name}`}><DownloadIcon />Download</a>
    </div>
  );
}

const Row = ({ label, children }) => <li className="li"><span>{label}</span><span>{children}</span></li>;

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
  const fromOriginal = built ? "The React site was built from your original pages." : "No React site was built for this job.";
  const nothing = r.fixAccepted === true && r.issuesFound === 0;
  const title = fixApplied ? "Your site is ready" : nothing ? "No problems found" : "No fix was applied";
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
  const chip = cur === "before" ? [`${found} problem${found === 1 ? "" : "s"}`, "tag-bad"] : cur === "after" ? [`${remainingN} problem${remainingN === 1 ? "" : "s"}`, remainingN ? "tag-warn" : "tag-ok"] : reactFailed ? ["Not made", "tag-bad"] : [`${themeName(react.template)} template`, "tag-ok"];
  const note = cur === "before"
    ? "Your original site as it was uploaded."
    : cur === "after"
      ? "Same site after the AI fixes."
      : reactFailed ? "The React step failed. The rest of the job finished." : reactNote(r);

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
      {react && <ReactChecks id={id} entry={job.meta.entry} react={react} source={r.fixedSiteIsOriginal ? "original" : "fixed"} onRebuild={rebuild} rebuilding={rebuilding} rebuildError={rebuildError} gone={gone} />}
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
    <Shell file={job.meta.originalName} pills={pillRow(states, look ?? 5, show)} rail={dots(5, 5, false, look, (k) => setLook(k === 5 ? null : k))} right={results}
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
