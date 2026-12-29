import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { listJobs } from "../api.js";
import { timeAgo } from "../util.js";
import { PlusIcon, SidebarIcon } from "../icons.jsx";
import Logo from "../components/Logo.jsx";
import PauseMotion from "../components/PauseMotion.jsx";
import Wordmark from "../components/Wordmark.jsx";
import { useUser } from "../RequireSignIn.jsx";
import UserMenu from "../UserMenu.jsx";

export default function AppLayout() {
  const user = useUser();
  const [jobs, setJobs] = useState(null); // null = loading
  const [offline, setOffline] = useState(false);
  const narrow = () => window.matchMedia("(max-width:640px)").matches;
  const [sideOpen, setSideOpen] = useState(() => !narrow()); // narrow screens: closed, opens over the page
  const { pathname } = useLocation();
  useEffect(() => { if (narrow()) setSideOpen(false); }, [pathname]);
  useEffect(() => {
    const mq = window.matchMedia("(max-width:640px)");
    const on = () => setSideOpen(!mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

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

  const label = sideOpen ? "Close sidebar" : "Open sidebar";
  const toggle = (
    <button type="button" className="iconb" onClick={() => setSideOpen((o) => !o)} aria-expanded={sideOpen} aria-controls="sidebar" aria-label={label} title={label}>
      <SidebarIcon />
    </button>
  );

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <PauseMotion floating />
      {!sideOpen && <div className="rail">{toggle}</div>}
      <aside id="sidebar" className="side" aria-label="Sidebar" hidden={!sideOpen}>
        <div className="side-top">
          <Link to="/" className="brand" aria-label="ArcWise home">
            <Logo small size={42} style={{ margin: -6 }} /><Wordmark size={19} />
          </Link>
          {sideOpen && toggle}
        </div>
        <div className="side-group">
          <span className="side-label" id="jobs-label">JOBS</span>
          <NavLink to="/app" end className="newb"><PlusIcon />New job</NavLink>
        </div>
        <nav className="jobs" aria-labelledby="jobs-label">
          {offline && <p className="side-empty" role="alert">Could not reach the server on port 3001.</p>}
          {!offline && jobs && jobs.length === 0 && <p className="side-empty">No jobs yet.</p>}
          {jobs && jobs.length > 0 && (
            <ul>
              {jobs.map((j) => (
                <li key={j.id}>
                  <NavLink to={`/app/${j.id}`} className="side-row">
                    <span className="n">{j.name}</span>
                    <span className="w">{timeAgo(j.createdAt)}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <div className="side-foot">
          <NavLink to="/app/settings" className="side-row">Settings</NavLink>
          {user ? <UserMenu user={user} /> : <div className="guest"><span aria-hidden="true">G</span>Guest session</div>}
        </div>
      </aside>
      <div className="content">
        <Outlet context={{ refresh }} />
      </div>
    </div>
  );
}
