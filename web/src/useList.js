import { useCallback, useEffect, useState } from "react";

// A list from the server, read again every 5 seconds and after each change.
export function useList(load) {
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
