import { useState } from "react";
import { scoreColor } from "../util.js";
import { DownloadIcon, SidebarIcon } from "../icons.jsx";
import Header from "./Header.jsx";

// Pieces of the job page (design/arcwise-v3/source/Flow.dc.html), shared by its views.
// The five agents, with the board's words.
export const NAMES = ["Analyse", "Score", "Fix", "Validate", "Design"];
export const AGENTS = [
  { title: "Analysing", intro: "A real browser opens each page and runs the checks.", doneTitle: "Analysis result", doneIntro: "This is what Agent 1 found.",
    did: "Opens each page in a real browser and runs 17 accessibility checks. It only reads. Your original is not changed.", gave: "A list of problems. See Results on the right.", next: "Agent 2 turns the problems into a score from 0 to 100." },
  { title: "Scoring", intro: "Turns the problems into a score from 0 to 100.", doneTitle: "Your score", doneIntro: "This is the score before any fix.",
    did: "Takes the problems Agent 1 found with Playwright and axe-core, weighs them by how serious they are under WCAG 2.2 AA, and gives the site a score from 0 to 100.", gave: "A score, and the problems that cost the most points.", next: "Agent 3 fixes the problems with AI." },
  { title: "Fixing", intro: "Claude edits a copy of your site. Your upload stays as it is.", doneTitle: "What was fixed", doneIntro: "Open the After fix tab to see the result.",
    did: "Asks the AI to fix each problem on a copy of your site. Your original is not changed.", gave: "A fixed copy of your site and a list of what changed.", next: "Agent 4 checks that the fixes worked." },
  { title: "Validating", intro: "Checks that every fix is safe and the score went up.", doneTitle: "Validation result", doneIntro: "",
    did: "Runs the same checks on the fixed copy and scores it again. If it fails, it tries again, up to 3 times.", gave: "Pass or fail, and the new score.", next: "You pick a template and Agent 5 builds a React site, or you finish here without a new design." },
  { title: "Building the React site", intro: "Your words, links and images, in the template you picked.", doneTitle: "Your site is ready", doneIntro: "",
    did: "Puts your words, links and images into the template you picked and builds a React site.", gave: "A React site, the fixed site and an accessibility report to download.", next: "You are done. Download your files." },
];
// pipeline step (0 to 8) -> agent (1 to 5): steps 1 and 2 are Agents 1 and 2, step 3 is Agent 3, step 4 Agent 4, 5 to 8 Agent 5
export const agentAt = (step) => [1, 1, 2, 3, 4, 5, 5, 5, 5][Math.min(Math.max(step || 0, 0), 8)];
export const SKIPPED = (warnings) => (warnings || []).some((w) => w.startsWith("Fix skipped"));

export const SEV = { critical: "tag-bad", serious: "tag-warn", moderate: "tag-accent", minor: "tag-muted" };
export const SEV_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
export const TABS = [["before", "Before"], ["after", "After fix"], ["react", "React site"]];

// The problems table comes from result.issues (added in v1.1). Jobs made before that only have rule ids:
// those rows show "Not recorded" for severity, WCAG and counts instead of guessing.
export function buildRows(r) {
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
export const NR = "Not recorded";
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
export const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const wide = (px) => window.matchMedia(`(min-width:${px}px)`).matches;
export const narrowScreen = () => window.matchMedia("(max-width:760px)").matches;

// Header with the agent pills, step sidebar, preview card, results sidebar.
export function Shell({ file, pills, left, rail, children, right, foot }) {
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
            {foot && <div className="foot">{foot}</div>}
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
export const pillRow = (states, current, onPick) => (openRight) => NAMES.map((name, i) => {
  const n = i + 1;
  const [state, phase] = states[i];
  const cls = `pill ${phase}${n === current ? " pc" : ""}`;
  const text = <>{n} {name} <span>{state}</span></>;
  return onPick
    ? <button key={n} type="button" className={cls} aria-label={`${n} ${name} ${state}`.trim() + ", show the result"} onClick={() => { openRight(); onPick(n); }}>{text}</button>
    : <span key={n} className={cls}>{text}</span>;
});

export const dots = (count, current, running, selected, onPick) => Array.from({ length: count }, (_, i) => i + 1).map((k) => {
  const cls = k === current ? (running ? "run" : "cu") : k < current ? "dn" : "";
  return (
    <button key={k} type="button" className={`nb ${cls}${selected === k ? " sel" : ""}`} aria-current={(selected ?? current) === k ? "step" : undefined}
      aria-label={`${k === current ? "Current step, agent" : "Look at agent"} ${k} ${NAMES[k - 1]}`} onClick={onPick ? () => onPick(k) : undefined}>{k}</button>
  );
});

export function Head({ kicker, title, intro }) {
  return (
    <div className="fe-head">
      <span className="fe-kicker">{kicker}</span>
      <h1 className="h">{title}</h1>
      {intro && <p>{intro}</p>}
    </div>
  );
}

export function Info({ agent }) {
  return (
    <div className="fe-info">
      <div><strong>What it does</strong><span>{agent.did}</span></div>
      <div><strong>Gives you</strong><span>{agent.gave}</span></div>
      <div><strong>Next</strong><span>{agent.next}</span></div>
    </div>
  );
}

// One score as a labelled bar.
export function Bar({ label, score, extra }) {
  return (
    <div className="bar">
      <span className="bar-l">{label}</span>
      <span className="bar-t" aria-hidden="true"><i style={{ width: `${score ?? 0}%`, background: scoreColor(score) }} /></span>
      <b>{score ?? "–"}</b>
      {extra && <small>{extra}</small>}
    </div>
  );
}

// An accordion section of the results sidebar.
export function Section({ n, name, sum, open, last, onToggle, children }) {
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

export function FileCard({ kind, name, detail, href, download = true }) {
  return (
    <div className="fcard">
      <span className="fic" aria-hidden="true">{kind}</span>
      <span className="fnm"><b>{name}</b><i>{detail}</i></span>
      <a className="fdl" href={href} download={download} aria-label={`Download ${name}`}><DownloadIcon />Download</a>
    </div>
  );
}

export const Row = ({ label, children }) => <li className="li"><span>{label}</span><span>{children}</span></li>;
