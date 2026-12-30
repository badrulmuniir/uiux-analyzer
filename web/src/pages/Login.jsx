import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { getMe } from "../api.js";
import Logo from "../components/Logo.jsx";
import Wordmark from "../components/Wordmark.jsx";
import "../styles/login.css";

// The port of design/arcwise-v3/source/Login.dc.html.
const ERRORS = {
  not_allowed: "This Google account is not approved yet. Ask the owner to add it.",
  blocked: "This account is blocked. Ask the owner.",
};
const FAILED = "Sign-in did not work. Try again.";

// Google's mark, in Google's four colours
const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.62z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" />
    <path fill="#FBBC05" d="M3.96 10.71A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z" />
    <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58A9 9 0 0 0 9 0 9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
  </svg>
);

export default function Login() {
  const [params] = useSearchParams();
  const error = params.get("error");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => { document.title = "Sign in to ArcWise"; }, []);
  useEffect(() => {
    const ctl = new AbortController();
    getMe(ctl.signal).then(() => setSignedIn(true)).catch(() => {}); // not signed in: stay here
    return () => ctl.abort();
  }, []);

  if (signedIn) return <Navigate to="/app" replace />;
  return (
    <div className="login">
      <div className="login-bg" aria-hidden="true"><Logo size="min(820px,105vmin)" /></div>
      <main className="login-card">
        <Link to="/" className="login-home" aria-label="ArcWise home">
          <Logo small size={58} style={{ margin: -7 }} />
          <Wordmark size={28} />
        </Link>
        <div>
          <h1 className="h">Sign in to ArcWise</h1>
          <p className="login-lead">Use your Google account to upload a site and see your jobs.</p>
        </div>
        {error !== null && <p className="err" role="alert">{Object.hasOwn(ERRORS, error) ? ERRORS[error] : FAILED}</p>}
        {/* a full page load: the server sends the browser on to Google */}
        <a className="gbtn" href="/auth/google"><span className="gmark"><GoogleG /></span>Continue with Google</a>
        <p className="login-note">Only approved Google accounts can sign in while ArcWise is in testing.</p>
        <p className="login-note">The owner of ArcWise can see your email address and the names, states and scores of your jobs.</p>
      </main>
    </div>
  );
}
