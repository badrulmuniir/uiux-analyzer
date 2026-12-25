import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// Choice: "light" | "dark" | "system" (default). Saved in localStorage; <html data-theme> always holds the
// resolved value (light or dark). index.html sets it before first paint, so there is no flash.
const KEY = "arcwise-theme";
const Ctx = createContext(null);

const readChoice = () => {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; }
  catch { return "system"; }
};
const systemLight = () => window.matchMedia?.("(prefers-color-scheme: light)").matches;

export function ThemeProvider({ children }) {
  const [choice, setChoiceState] = useState(readChoice);
  const [sysLight, setSysLight] = useState(systemLight);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    if (!mq) return;
    const on = () => setSysLight(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const resolved = choice === "system" ? (sysLight ? "light" : "dark") : choice;
  useEffect(() => { document.documentElement.setAttribute("data-theme", resolved); }, [resolved]);

  const setChoice = useCallback((v) => {
    setChoiceState(v);
    try { if (v === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* private mode */ }
  }, []);

  const value = useMemo(() => ({ choice, resolved, setChoice }), [choice, resolved, setChoice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
