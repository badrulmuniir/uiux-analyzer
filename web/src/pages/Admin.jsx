import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { adminBlock, adminCancelJob, adminDeleteJob, adminJobs, adminUsers, adminUnblock } from "../api.js";
import Header from "../components/Header.jsx";
import { useUser } from "../RequireSignIn.jsx";
import "../styles/admin.css";

// The Admin area: design/arcwise-v3/source/Admin.dc.html. The server answers its routes to admins only; this page
// is not what protects them.
const AGENTS = ["Analysis", "Evaluate", "Improver", "Validate", "Design"];
const VIEWS = [["jobs", "/admin", "Jobs"], ["users", "/admin/users", "Users"]];
// queued and waiting jobs are not finished: they are counted with the running ones
const FILTERS = [["all", "All", () => true], ["running", "Running", (j) => ["running", "queued", "waiting"].includes(j.state)],
  ["done", "Done", (j) => j.state === "done"], ["failed", "Failed", (j) => j.state === "error"]];
const PILL = { running: ["Running", "tag-warn"], queued: ["Queued", "tag-muted"], waiting: ["Waiting", "tag-accent"], done: ["Done", "tag-ok"], error: ["Failed", "tag-bad"] };
const active = (j) => j.state === "running" || j.state === "queued";

function stepsOf(job) {
  return AGENTS.map((name, i) => {
    const n = i + 1;
    let state = "Not started";
    if (job.state === "done" || n < job.agent || (n === job.agent && job.state === "waiting")) state = "Done";
    else if (n === job.agent) state = { running: "Running", queued: "Queued", error: "Failed" }[job.state] ?? state;
    return { name: `Agent ${n} ${name}`, state, tone: { Done: "ok", Running: "run", Queued: "idle", Failed: "bad" }[state] ?? "idle" };
  });
}

function when(iso) {
  const d = new Date(iso);
  const day = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === day.toDateString()) return `Today ${time}`;
  day.setDate(day.getDate() - 1);
  if (d.toDateString() === day.toDateString()) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const score = (j) => (j.scoreBefore == null ? "none" : j.scoreAfter == null ? String(j.scoreBefore) : `${j.scoreBefore} to ${j.scoreAfter}`);

// The list from the server, read again every 5 seconds and after each change.
function useList(load) {
  const [state, setState] = useState({ rows: null, error: "" });
  const reload = useCallback(async (signal) => {
    try { setState({ rows: await load(signal), error: "" }); }
    catch (e) { if (e.name !== "AbortError") setState((s) => ({ ...s, error: e.message })); }
  }, [load]);
  useEffect(() => {
    const ctl = new AbortController();
    reload(ctl.signal);
    const timer = setInterval(() => reload(ctl.signal), 5000);
    return () => { ctl.abort(); clearInterval(timer); };
  }, [reload]);
  return { ...state, reload };
}

// A native modal dialog: focus stays inside, Escape closes, the page behind is inert.
function Confirm({ title, text, back, ok, onBack, onOk }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="adm-dialog" role="alertdialog" aria-labelledby="adm-c-title" aria-describedby="adm-c-text" onCancel={(e) => { e.preventDefault(); onBack(); }}>
      <h2 id="adm-c-title" className="h">{title}</h2>
      <p id="adm-c-text">{text}</p>
      <div className="adm-dialog-b">
        <button type="button" className="btn" onClick={onBack} autoFocus>{back}</button>
        <button type="button" className="adm-danger" onClick={onOk}>{ok}</button>
      </div>
    </dialog>
  );
}

function Jobs({ ask, act }) {
  const { rows, error, reload } = useList(adminJobs);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);
  const shown = (rows ?? []).filter(FILTERS.find(([k]) => k === filter)[2]);

  const stop = (j) => ask({ title: "Cancel this job?", text: `The run for ${j.file} stops now. The user can upload it again.`, back: "Keep running", ok: "Cancel job" },
    () => act(() => adminCancelJob(j.id), "Job cancelled.", reload));
  const remove = (j) => ask({ title: "Delete this job?", text: `${j.file} and all its files are removed. This cannot be undone.`, back: "Cancel", ok: "Delete" },
    () => act(() => adminDeleteJob(j.id), "Job deleted.", reload));

  return (
    <>
      <div className="adm-head">
        <div><h1 className="h" tabIndex={-1}>Jobs</h1><p className="muted">Every upload from every user.</p></div>
        <div className="adm-seg" role="group" aria-label="Filter jobs">
          {FILTERS.map(([k, label, test]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} {(rows ?? []).filter(test).length}</button>)}
        </div>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {rows === null && !error && <p role="status">Loading…</p>}
      {rows !== null && shown.length === 0 && <p className="adm-empty">No jobs here.</p>}
      {shown.length > 0 && (
        <div className="adm-scroll" role="region" aria-label="Jobs table" tabIndex={0}>
          <table className="adm-table">
            <thead><tr><th scope="col">File</th><th scope="col">User</th><th scope="col">Status</th><th scope="col">Agents 1 to 5</th><th scope="col">Score</th><th scope="col">Started</th><th scope="col"><span className="sr">Action</span></th></tr></thead>
            {shown.map((j) => {
              const steps = stepsOf(j);
              const isOpen = open === j.id;
              return (
                <tbody key={j.id}>
                  <tr className={isOpen ? "open" : ""}>
                    <th scope="row">
                      <button type="button" className="adm-file" aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} details of ${j.file}`} onClick={() => setOpen(isOpen ? null : j.id)}>{j.file}</button>
                      {j.state === "error" && <div className="adm-note">Failed at Agent {j.agent}</div>}
                    </th>
                    <td className="adm-cut muted">{j.user ?? "No owner"}</td>
                    <td><span className={`tag ${PILL[j.state]?.[1] ?? "tag-muted"}`}>{PILL[j.state]?.[0] ?? j.state}</span></td>
                    <td><span className="adm-dots" role="img" aria-label={steps.map((s) => `${s.name} ${s.state.toLowerCase()}`).join(", ")}>{steps.map((s) => <i key={s.name} className={s.tone} />)}</span></td>
                    <td>{score(j)}</td>
                    <td className="muted">{when(j.createdAt)}</td>
                    <td>
                      <button type="button" className="btn btn-sm adm-red" aria-label={`${active(j) ? "Cancel" : "Delete"} job ${j.file}`} onClick={() => (active(j) ? stop(j) : remove(j))}>{active(j) ? "Cancel" : "Delete"}</button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="adm-more">
                      <td colSpan={7}>
                        <div>
                          <ul>{steps.map((s) => <li key={s.name}><i className={s.tone} aria-hidden="true" /><span>{s.name}</span><span className={`adm-t-${s.tone}`}>{s.state}</span></li>)}</ul>
                          <div>
                            <p><span className="muted">Agent 3 runs (Claude API): </span>{j.aiRuns ?? "–"}</p>
                            {j.error && <p><span className="muted">Why it stopped: </span>{j.error}</p>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </>
  );
}

function Users({ ask, act }) {
  const { rows, error, reload } = useList(adminUsers);
  const block = (u) => ask({ title: `Block ${u.name || u.email}?`, text: "They are signed out, their queued and running jobs stop, and they cannot sign in again until you unblock them.", back: "Cancel", ok: "Block" },
    () => act(() => adminBlock(u.id), "User blocked.", reload));

  return (
    <>
      <div className="adm-head">
        <div>
          <h1 className="h" tabIndex={-1}>Users</h1>
          <p className="muted">People who signed in with Google. AI runs counts how often Agent 3 called the Claude API for them. A blocked user is signed out and cannot sign in again.</p>
        </div>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {rows === null && !error && <p role="status">Loading…</p>}
      {rows !== null && (
        <div className="adm-scroll" role="region" aria-label="Users table" tabIndex={0}>
          <table className="adm-table adm-users">
            <thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Jobs</th><th scope="col">AI runs</th><th scope="col">Status</th><th scope="col"><span className="sr">Action</span></th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <th scope="row" className="adm-cut">
                    <div>{u.name || u.email}{u.you && <span className="muted"> (you)</span>}</div>
                    <div className="muted adm-cut">{u.email}</div>
                  </th>
                  <td>{u.role === "admin" ? "Admin" : "User"}</td>
                  <td>{u.jobs}</td>
                  <td>{u.aiRuns}</td>
                  <td><span className={`tag ${u.blocked ? "tag-bad" : "tag-ok"}`}>{u.blocked ? "Blocked" : "Active"}</span></td>
                  <td>
                    {u.role !== "admin" && (
                      <button type="button" className="btn btn-sm" aria-label={`${u.blocked ? "Unblock" : "Block"} ${u.name || u.email}, ${u.email}`}
                        onClick={() => (u.blocked ? act(() => adminUnblock(u.id), `${u.name || u.email} can sign in again.`, reload) : block(u))}>{u.blocked ? "Unblock" : "Block"}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function Admin() {
  const user = useUser();
  const view = useParams().view ?? "jobs";
  const [confirm, setConfirm] = useState(null);
  const [message, setMessage] = useState(null); // { text, bad }
  const from = useRef(null); // the button that opened the dialog gets the focus back
  const main = useRef(null);

  useEffect(() => { document.title = `${view === "users" ? "Users" : "Jobs"} · ArcWise admin`; }, [view]);
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  if (!user?.admin) return <Navigate to="/app" replace />;
  if (!VIEWS.some(([k]) => k === view)) return <Navigate to="/admin" replace />;

  // back to the button; when its row is gone, to the page's heading
  const giveBack = () => setTimeout(() => (from.current?.isConnected ? from.current : main.current?.querySelector("h1"))?.focus(), 0);
  const ask = (words, run) => { from.current = document.activeElement; setConfirm({ ...words, run }); };
  const close = () => { setConfirm(null); giveBack(); };
  async function act(call, done, reload) {
    try {
      await call();
      setMessage({ text: done });
    } catch (e) {
      setMessage({ text: e.message, bad: true });
    }
    await reload();
    giveBack();
  }

  return (
    <div className="adm">
      <a className="skip" href="#main">Skip to content</a>
      <Header home="/app" end={[<span key="n" className="muted">{user.name || user.email}</span>, <Link key="a" className="btn btn-sm" to="/app">Open the app</Link>]}>
        <span className="adm-tag">Admin</span>
      </Header>
      <div className="adm-body">
        <nav className="adm-nav" aria-label="Admin sections">
          {VIEWS.map(([k, to, label]) => <NavLink key={k} to={to} end>{label}</NavLink>)}
        </nav>
        <main id="main" className="adm-main" ref={main}>
          {view === "users" ? <Users ask={ask} act={act} /> : <Jobs ask={ask} act={act} />}
        </main>
      </div>
      <div className="adm-toast" role="status">{message && <span className={message.bad ? "bad" : ""}>{message.text}</span>}</div>
      {confirm && <Confirm {...confirm} onBack={close} onOk={() => { setConfirm(null); confirm.run(); }} />}
    </div>
  );
}
