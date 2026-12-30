import { useEffect } from "react";
import Header from "../components/Header.jsx";
import Logo from "../components/Logo.jsx";
import Wordmark from "../components/Wordmark.jsx";
import NetworkBackground from "../components/NetworkBackground.jsx";
import { useMotion } from "../motion.jsx";
import { useTheme } from "../theme.jsx";

// Temporary test page for the Phase 1 parts, only in the dev server. Removed in Phase 3.
const TOKENS = ["bg", "panel", "panel2", "line", "line2", "text", "muted", "accent", "accent-bg", "ok", "warn", "bad", "ok-bg", "bad-bg", "warn-bg"];
const row = { display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" };
const cell = { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 };

export default function DevKit() {
  const { choice, setChoice } = useTheme();
  const { on } = useMotion();
  useEffect(() => { document.title = "Dev kit · ArcWise"; }, []);
  return (
    <>
      <Header home="/dev-kit" end={["dark", "light", "system"].map((v) => <button key={v} type="button" className="btn" aria-pressed={choice === v} onClick={() => setChoice(v)}>{v}</button>)}>
        <span className="muted">Phase 1 parts. Motion is {on ? "on" : "off"}.</span>
      </Header>
      <main style={{ padding: 24, display: "flex", flexDirection: "column", gap: 28 }}>
        <section className="card pad" style={row} aria-label="Logo">
          <div style={cell}><Logo size={200} /><span>loop</span></div>
          <div style={cell}><Logo size={130} /><span>loop, Upload size</span></div>
          {[1, 3, 5].map((n) => <div key={n} style={cell}><Logo n={n} size={200} /><span>running, {n}</span></div>)}
          <div style={cell}><Logo small size={58} /><span>small</span></div>
        </section>
        <section className="card pad" style={row} aria-label="Wordmark and fonts">
          <Wordmark size={42} />
          <span className="h" style={{ fontSize: 30 }}>Source Serif 4 heading</span>
          <span>Inter body text, <span className="muted">muted text</span></span>
        </section>
        <section className="card pad" style={row} aria-label="Buttons">
          <button type="button" className="pinkb">White button</button>
          <button type="button" className="btn">Outline button</button>
          <button type="button" className="btn btn-w">Text button</button>
          <button type="button" className="iconb" aria-label="Icon button">≡</button>
        </section>
        <section className="card pad" style={row} aria-label="Colour tokens">
          {TOKENS.map((t) => <div key={t} style={cell}><span style={{ width: 56, height: 40, borderRadius: 8, border: "1px solid var(--line2)", background: `var(--${t})` }} /><span>--{t}</span></div>)}
        </section>
        <section className="card" style={{ position: "relative", height: 420, overflow: "hidden" }} aria-label="Network background">
          <NetworkBackground />
        </section>
      </main>
    </>
  );
}
