import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// "Pause motion". Saved in localStorage; with nothing saved it follows prefers-reduced-motion.
// <html data-motion> holds "on" or "off"; index.html sets it before first paint.
const KEY = "arcwise-motion";
const Ctx = createContext(null);
const REDUCE = "(prefers-reduced-motion: reduce)";

const saved = () => {
  try { const v = localStorage.getItem(KEY); return v === "on" || v === "off" ? v : null; }
  catch { return null; }
};

export function MotionProvider({ children }) {
  const [choice, setChoice] = useState(saved);
  const [reduced, setReduced] = useState(() => !!window.matchMedia?.(REDUCE).matches);

  useEffect(() => {
    const mq = window.matchMedia?.(REDUCE);
    if (!mq) return;
    const change = () => setReduced(mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);

  const on = choice ? choice === "on" : !reduced;
  useEffect(() => { document.documentElement.setAttribute("data-motion", on ? "on" : "off"); }, [on]);

  const setOn = useCallback((v) => {
    const next = v ? "on" : "off";
    setChoice(next);
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
  }, []);

  const value = useMemo(() => ({ on, setOn }), [on, setOn]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useMotion = () => useContext(Ctx);
