import { createContext, useContext, useEffect, useMemo, useState } from "react";

// Motion follows prefers-reduced-motion. <html data-motion> holds "on" or "off"; index.html sets it before first paint.
const Ctx = createContext(null);
const REDUCE = "(prefers-reduced-motion: reduce)";

export function MotionProvider({ children }) {
  const [reduced, setReduced] = useState(() => !!window.matchMedia?.(REDUCE).matches);

  useEffect(() => {
    const mq = window.matchMedia?.(REDUCE);
    if (!mq) return;
    const change = () => setReduced(mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);

  const on = !reduced;
  useEffect(() => { document.documentElement.setAttribute("data-motion", on ? "on" : "off"); }, [on]);

  const value = useMemo(() => ({ on }), [on]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useMotion = () => useContext(Ctx);
