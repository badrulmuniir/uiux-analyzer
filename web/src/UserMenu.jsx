import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { signOut } from "./api.js";

// The signed-in user at the foot of the sidebar: a button that opens the email and "Sign out".
export default function UserMenu({ user }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState("");
  const root = useRef(null);
  const trigger = useRef(null);
  const first = useRef(null);
  const name = user.name || user.email;

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const outside = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKey(e) {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    setOpen(false);
    trigger.current?.focus();
  }

  async function leave() {
    setError("");
    try {
      await signOut();
      navigate("/login");
    } catch {
      setError("Could not sign out. Try again.");
    }
  }

  return (
    <div className="user" ref={root} onKeyDown={onKey} onBlur={(e) => { if (e.relatedTarget && !root.current.contains(e.relatedTarget)) setOpen(false); }}>
      {open && (
        <div className="user-menu card" id="user-menu">
          <span className="user-email muted">{user.email}</span>
          <button type="button" ref={first} className="side-row user-out" onClick={leave}>Sign out</button>
          {error && <p className="err" role="alert">{error}</p>}
        </div>
      )}
      <button type="button" ref={trigger} className="user-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={open ? "user-menu" : undefined}>
        {user.avatar_url && !broken
          ? <img className="avatar" src={user.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
          : <span className="avatar" aria-hidden="true">{name[0].toUpperCase()}</span>}
        <span className="user-name">{name}</span>
      </button>
    </div>
  );
}
