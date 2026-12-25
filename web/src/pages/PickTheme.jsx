import { useEffect, useRef, useState } from "react";
import { createPreview, getPreview, themePreviewUrl } from "../api.js";
import { THEMES } from "../util.js";

const WIDTH = 1280; // previews are the desktop layout, scaled down
const HEIGHT = 290;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// Builds both previews from the chosen zip. Returns { id, ready: [templates], error }.
function usePreviews(file, entry) {
  const [state, setState] = useState({ id: null, ready: [], error: "" });
  useEffect(() => {
    const ctl = new AbortController();
    let timer;
    setState({ id: null, ready: [], error: "" });
    (async () => {
      try {
        const { id } = await createPreview(file, entry, ctl.signal);
        const poll = async () => {
          const s = await getPreview(id, ctl.signal);
          setState({ id, ready: s.ready || [], error: s.state === "error" ? s.error : "" });
          if (s.state === "building") timer = setTimeout(() => poll().catch(fail), 1500);
        };
        await poll();
      } catch (e) { fail(e); }
    })();
    function fail(e) { if (e.name !== "AbortError") setState((s) => ({ ...s, error: e.message })); }
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [file, entry]);
  return state;
}

// One theme card. The preview scrolls once by itself. It is paused by mouse hover, by keyboard focus on the
// card's radio, or by a tap; once it has finished, the same three actions replay it.
function ThemeCard({ id, theme, selected, src, error, onSelect }) {
  const box = useRef(null);
  const frame = useRef(null);
  const ended = useRef(false);
  const pointer = useRef("mouse");
  const [scale, setScale] = useState(0.35);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [ready, setReady] = useState(false);
  const still = reducedMotion();
  const playing = !still && !hover && !focus && !tapped;
  const send = (message) => frame.current?.contentWindow.postMessage(message, "*");

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / WIDTH));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const on = (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.arcwise === "ready") setReady(true);
      if (e.data?.arcwise === "ended") ended.current = true;
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  useEffect(() => { setReady(false); ended.current = false; }, [src]);
  useEffect(() => { if (ready) send({ arcwise: "play", value: playing }); }, [ready, playing]);

  // after the end, the action replays instead of pausing
  function replayed() {
    if (!ended.current) return false;
    ended.current = false;
    setHover(false); setFocus(false); setTapped(false);
    send({ arcwise: "replay" });
    send({ arcwise: "play", value: !still });
    return true;
  }

  return (
    <div className={`tcard${selected ? " on" : ""}`}
      onPointerEnter={(e) => { if (e.pointerType === "mouse" && !replayed()) setHover(true); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(false); }}>
      <label className="tcard-h">
        <input type="radio" name="template" value={id} checked={selected} onChange={onSelect}
          onFocus={(e) => { if (e.target.matches(":focus-visible") && !replayed()) setFocus(true); }}
          onBlur={() => setFocus(false)} />
        <span className="tx"><b>{theme.name}</b><small>{theme.about}</small></span>
        <span className="sel" aria-hidden="true">{selected ? "Selected" : ""}</span>
      </label>
      <div className="pv" ref={box}
        onPointerDown={(e) => { pointer.current = e.pointerType; }}
        onClick={() => { onSelect(); if (pointer.current !== "mouse" && !replayed()) setTapped((t) => !t); }}>
        {src && (
          <iframe ref={frame} src={src} title={`${theme.name} theme preview of your page`} sandbox="allow-scripts" tabIndex={-1} inert
            style={{ width: WIDTH, height: HEIGHT / scale, transform: `scale(${scale})` }} />
        )}
        {!ready && (
          <div className="pv-wait" role="status">
            <span>{error ? `Preview not available: ${error}` : "Building a preview of your page…"}</span>
            <i style={{ height: 40, width: "60%" }} aria-hidden="true" /><i style={{ height: 18, width: "80%" }} aria-hidden="true" /><i style={{ flex: 1 }} aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
}

export default function PickTheme({ file, entry, pages, template, onTemplate, onBack, onStart, busy, error }) {
  const previews = usePreviews(file, entry);
  const heading = useRef(null);
  useEffect(() => { document.title = "Pick theme · ArcWise"; heading.current?.focus(); }, []);

  return (
    <main id="main" className="page pick">
      <ol className="stepbar" aria-label="Steps">
        <li className="done-s">1 Upload, done</li>
        <li aria-current="step">2 Pick theme</li>
        <li>3 Analyze</li>
        <li>4 Fix and validate</li>
        <li>5 Done</li>
      </ol>
      <div className="pick-head">
        <h1 className="h" ref={heading} tabIndex={-1}>Pick a theme for your new site</h1>
        <p>Your words, links and images are kept. Nothing is added that was not on your page. Each preview scrolls through a whole page once. Hover or tap it to pause, and hover again at the end to replay it. You can rebuild with the other theme later.</p>
      </div>
      <form className="card pick-card" onSubmit={(e) => { e.preventDefault(); onStart(); }}>
        <div className="filerow"><span>File</span><strong>{file.name}{pages > 0 && ` · ${pages} page${pages === 1 ? "" : "s"} found`}</strong></div>
        <fieldset className="themes">
          <legend>Theme</legend>
          <div className="themes-grid">
            {Object.entries(THEMES).map(([key, t]) => (
              <ThemeCard key={key} id={key} theme={t} selected={template === key} onSelect={() => onTemplate(key)}
                src={previews.ready.includes(key) ? themePreviewUrl(previews.id, key) : null} error={previews.error} />
            ))}
          </div>
        </fieldset>
        <p className="pick-note">Both themes fade blocks in once while you scroll, work on phones, and keep your brand colour readable. The previews show your page as uploaded, before any fix.</p>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="pick-foot">
          <button type="button" className="btn" onClick={onBack}>Back</button>
          <button type="submit" className="pinkb" aria-busy={busy}>{busy ? "Uploading…" : "Start analysis"}</button>
        </div>
      </form>
    </main>
  );
}
