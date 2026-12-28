import { createContext, useContext, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { getMe, SIGNED_OUT } from "./api.js";

const UserContext = createContext(null);
export const useUser = () => useContext(UserContext); // null when the server has sign-in off

// The app asks who is signed in before it shows anything. Only a 401 sends to /login, now or on any later request:
// a server with sign-in off answers 404, and an unreachable one is reported by the app itself.
export default function RequireSignIn({ children }) {
  const [state, setState] = useState({ status: "asking", user: null }); // "asking" | "in" | "out"

  useEffect(() => {
    const ctl = new AbortController();
    const out = () => setState({ status: "out", user: null });
    window.addEventListener(SIGNED_OUT, out);
    getMe(ctl.signal)
      .then((user) => setState({ status: "in", user }))
      .catch((e) => { if (e.name !== "AbortError") setState({ status: e.status === 401 ? "out" : "in", user: null }); });
    return () => { ctl.abort(); window.removeEventListener(SIGNED_OUT, out); };
  }, []);

  if (state.status === "asking") return null;
  if (state.status === "out") return <Navigate to="/login" replace />;
  return <UserContext.Provider value={state.user}>{children}</UserContext.Provider>;
}
