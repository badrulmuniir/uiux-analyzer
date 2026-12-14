import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { listJobs } from "../api.js";
import { jobMeta, timeAgo } from "../util.js";

export default function AppLayout() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState(null); // null = loading
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async (signal) => {
    try {
      setJobs(await listJobs(signal));
      setOffline(false);
    } catch (e) {
      if (e.name !== "AbortError") setOffline(true);
    }
  }, []);

  // refresh every 5 seconds; stops when the app is left
  useEffect(() => {
    const ctl = new AbortController();
    refresh(ctl.signal);
    const t = setInterval(() => refresh(ctl.signal), 5000);
    return () => { ctl.abort(); clearInterval(t); };
  }, [refresh]);

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side" aria-label="Jobs">
        <Link to="/" className="brand h" aria-label="ArcWise home">
          <img src="/logo-pink.png" alt="" /><span className="wordmark">ArcWise</span>
        </Link>
        <div className="side-head">
          <span>JOBS</span>
          <button type="button" className="btn btn-w" onClick={() => navigate("/app")}>+ New</button>
        </div>
        <nav className="jobs" aria-label="Your jobs">
          {offline && <p className="side-empty" role="alert">Could not reach the server on port 3001.</p>}
          {!offline && jobs && jobs.length === 0 && <p className="side-empty">No jobs yet. Upload a site to start.</p>}
          {jobs && jobs.length > 0 && (
            <ul>
              {jobs.map((j) => {
                const m = jobMeta(j);
                return (
                  <li key={j.id}>
                    <NavLink to={`/app/${j.id}`} className="side-row">
                      <span className="n"><span>{j.name}</span><span className={`m m-${m.tone}`}>{m.text}</span></span>
                      <span className="w">{timeAgo(j.createdAt)}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
        <div className="guest"><span aria-hidden="true">G</span>Guest session</div>
      </aside>
      <div className="content">
        <Outlet context={{ refresh }} />
      </div>
    </div>
  );
}
