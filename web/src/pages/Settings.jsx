import { useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { deleteAllJobs, getSettings } from "../api.js";
import { useTheme } from "../theme.jsx";

const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];

export default function Settings() {
  const { refresh } = useOutletContext();
  const { choice, setChoice } = useTheme();
  const [srv, setSrv] = useState(null);
  const [srvErr, setSrvErr] = useState("");
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [busy, setBusy] = useState(false);
  const dlg = useRef(null);
  const radios = useRef([]);

  useEffect(() => { document.title = "Settings · ArcWise"; }, []);
  useEffect(() => {
    const ctl = new AbortController();
    getSettings(ctl.signal).then(setSrv).catch((e) => { if (e.name !== "AbortError") setSrvErr(e.message); });
    return () => ctl.abort();
  }, []);

  // radiogroup: arrow keys move the selection (and focus), only the selected radio is in the tab order
  function onKey(e, i) {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (i + d + THEMES.length) % THEMES.length;
    setChoice(THEMES[n][0]);
    radios.current[n]?.focus();
  }

  async function confirmDelete() {
    setBusy(true);
    try {
      const r = await deleteAllJobs();
      setMsg({ bad: false, text: `Deleted ${r.deleted} job${r.deleted === 1 ? "" : "s"}.${r.kept ? ` ${r.kept} running job${r.kept === 1 ? " was" : "s were"} kept.` : ""}` });
      refresh();
    } catch (e) {
      setMsg({ bad: true, text: e.message });
    } finally {
      setBusy(false);
      dlg.current?.close();
    }
  }

  const row = (label, value, cls = "sv") => <div className="srow"><div className="sl">{label}</div><span className={cls}>{value}</span></div>;

  return (
    <main id="main" className="page">
      <div className="set">
        <div className="set-head">
          <Link to="/app" className="iconb iconb-lg" aria-label="Back to home" title="Back to home">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></svg>
          </Link>
          <h1 className="h">Settings</h1>
        </div>

        <section aria-labelledby="set-app">
          <h2 id="set-app">Appearance</h2>
          <div className="card2"><div className="srow">
            <div><div className="sl" id="theme-l">Theme</div><div className="sd">System follows your device setting.</div></div>
            <div className="seg" role="radiogroup" aria-labelledby="theme-l">
              {THEMES.map(([v, label], i) => (
                <button key={v} type="button" role="radio" aria-checked={choice === v} tabIndex={choice === v ? 0 : -1}
                  ref={(el) => (radios.current[i] = el)} className="segb" onClick={() => setChoice(v)} onKeyDown={(e) => onKey(e, i)}>{label}</button>
              ))}
            </div>
          </div></div>
        </section>

        <section aria-labelledby="set-sv">
          <h2 id="set-sv">Server</h2>
          <div className="card2" aria-live="polite">
            {srvErr && <div className="srow"><span className="err" role="alert">{srvErr}</span></div>}
            {!srv && !srvErr && <div className="srow"><span className="sv">Loading…</span></div>}
            {srv && (
              <>
                {row("Fix agents", srv.fixAgents ? "On" : "Off", srv.fixAgents ? "sv sv-ok" : "sv")}
                {row("AI key", srv.aiKeyConfigured ? "Configured" : "Not configured", srv.aiKeyConfigured ? "sv sv-ok" : srv.fixAgents ? "sv sv-bad" : "sv")}
                {row("Upload limit", `${Math.round(srv.uploadLimitBytes / 1048576)} MB`)}
                {row("Queue", srv.queue.concurrency === 1 ? "One job at a time" : `${srv.queue.concurrency} jobs at a time`)}
                {row("Results kept", `${srv.resultsKeptHours} hours`)}
              </>
            )}
          </div>
          <p className="set-note">These are set on the server and cannot be changed here.</p>
        </section>

        <section aria-labelledby="set-dt">
          <h2 id="set-dt">Data</h2>
          <div className="card2"><div className="srow">
            <div><div className="sl">Delete all jobs</div><div className="sd">Removes every uploaded site and result from the server. This cannot be undone.</div></div>
            <button type="button" className="dangerb" onClick={() => dlg.current?.showModal()}>Delete all</button>
          </div></div>
          <p className={msg.bad ? "err set-note" : "set-note"} role="status">{msg.text}</p>
        </section>

        <p className="sd" style={{ margin: "0 2px 8px" }}>ArcWise v1.1 · WCAG 2.2 Level AA · axe-core and 17 project checks</p>
      </div>

      <dialog ref={dlg} className="dlg" aria-labelledby="dlg-t" aria-describedby="dlg-d">
        <h2 id="dlg-t" className="h">Delete all jobs?</h2>
        <p id="dlg-d">Every uploaded site, result and download will be removed from the server. A job that is still running is kept. This cannot be undone.</p>
        <div className="dlg-act">
          <button type="button" className="btn btn-sm" onClick={() => dlg.current?.close()} autoFocus>Cancel</button>
          <button type="button" className="dangerb dangerb-solid" onClick={confirmDelete} disabled={busy}>{busy ? "Deleting…" : "Delete all"}</button>
        </div>
      </dialog>
    </main>
  );
}
