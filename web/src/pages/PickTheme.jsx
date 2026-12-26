import { useCallback, useEffect, useRef, useState } from "react";
import { getPreviews, retryPreviews, themePreviewUrl } from "../api.js";
import { THEMES } from "../util.js";
import Colours from "./Colours.jsx";
import { customCss } from "../../../shared/colors.mjs";

const WIDTH = 960; // the small previews show the desktop layout, scaled down
const KEYS = Object.keys(THEMES);
// the theme `step` places further on, wrapping around
const turn = (key, step) => KEYS[(KEYS.indexOf(key) + step + KEYS.length) % KEYS.length];

// Watches the server build the two previews. error is set when the build (or the server) failed; retry() builds again.
function usePreviews(jobId) {
  const [state, setState] = useState({ ready: [], error: "" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    let timer;
    const poll = async () => {
      try {
        const s = await getPreviews(jobId, ctl.signal);
        setState({ ready: s.ready || [], error: s.state === "error" ? s.error || "The preview could not be built" : "" });
        if (s.state === "building") timer = setTimeout(poll, 1500);
      } catch (e) {
        if (e.name !== "AbortError") setState((s) => ({ ...s, error: e.status === 404 ? "This upload is no longer on the server. Go back and upload it again." : e.message }));
      }
    };
    poll();
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [jobId, round]);
  const retry = useCallback(async () => {
    setState({ ready: [], error: "" });
    try { await retryPreviews(jobId); setRound((n) => n + 1); }
    catch (e) { setState({ ready: [], error: e.message }); }
  }, [jobId]);
  return { ...state, retry };
}

// Loading or error message laid over a preview. Never shows the raw server page.
function Status({ error, onRetry }) {
  return (
    <div className="pv-wait" role={error ? "alert" : "status"}>
      {error ? <><span>Preview not available. {error}</span>{onRetry && <button type="button" onClick={onRetry}>Retry</button>}</> : <span>Building a preview of your page…</span>}
    </div>
  );
}

// The chosen colours go into a preview frame as CSS, the same CSS the build writes ('' = from my site).
const sendTheme = (frame, css) => frame.current?.contentWindow.postMessage({ arcwise: "theme", css }, "*");

// A small preview that scrolls by itself. Hover or keyboard focus on its card pauses it (paused).
function Thumb({ src, paused, css }) {
  const box = useRef(null);
  const frame = useRef(null);
  const [size, setSize] = useState({ scale: 0.45, height: 600 });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const scale = e.contentRect.width / WIDTH;
      if (scale) setSize({ scale, height: e.contentRect.height / scale });
    });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const on = (e) => { if (e.source === frame.current?.contentWindow && e.data?.arcwise === "ready") setReady(true); };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  useEffect(() => { setReady(false); }, [src]);
  useEffect(() => { if (ready) frame.current?.contentWindow.postMessage({ arcwise: "play", value: !paused }, "*"); }, [ready, paused]);
  useEffect(() => { if (ready) sendTheme(frame, css); }, [ready, css]);
  return (
    <div className="pv" ref={box}>
      {src && <iframe ref={frame} src={src} title="" aria-hidden="true" sandbox="allow-scripts" tabIndex={-1} inert style={{ width: WIDTH, height: size.height, transform: `scale(${size.scale})` }} />}
    </div>
  );
}

// A card is the preview and nothing else: one button over it. The Retry button sits above that button.
function Card({ label, src, css, error, onRetry, chosen, onOpen, buttonRef }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <div className={`gcard${chosen ? " on" : ""}`} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}>
      <Thumb src={src} css={css} paused={hover || focus} />
      {chosen && (
        <span className="tick" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.2 3L13 4.5" /></svg></span>
      )}
      <button type="button" ref={buttonRef} className="gopen" aria-label={label} onClick={onOpen}
        onFocus={(e) => setFocus(e.target.matches(":focus-visible"))} onBlur={() => setFocus(false)} />
      {!src && <Status error={error} onRetry={onRetry} />}
    </div>
  );
}

const Chevron = ({ d }) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

// Full-screen preview: a modal <dialog>, so focus stays inside, Escape closes and the page behind is inert.
function FullPreview({ shown, chosen, src, css, previews, onSwitch, onChoose, onClose }) {
  const dialog = useRef(null);
  const frame = useRef(null);
  const theme = THEMES[shown];
  const [prev, next] = [turn(shown, -1), turn(shown, 1)];
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  useEffect(() => { sendTheme(frame, css); }, [css]);
  // the preview is ready for the colours; Escape pressed while the focus is inside it
  useEffect(() => {
    const on = (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.arcwise === "ready") sendTheme(frame, css);
      if (e.data?.arcwise === "escape") onClose();
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onClose, css]);
  return (
    <dialog ref={dialog} className="fp" role="dialog" aria-modal="true" aria-label={`${theme.name} theme, full preview`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="fp-top">
        <span className="h">ArcWise</span>
        <button type="button" className="btn" aria-label="Close preview" onClick={onClose} autoFocus>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg>Close
        </button>
      </div>
      <div className="fp-body">
        <div className="fp-view">
          {src(shown)
            ? <iframe key={shown} ref={frame} src={`${src(shown)}?full`} title={`${theme.name} theme, full preview. Scroll to see the whole site.`} sandbox="allow-scripts" />
            : <Status error={previews.error} onRetry={previews.retry} />}
          <button type="button" className="fp-arrow prev" aria-label={`Show the previous theme: ${THEMES[prev].name}`} onClick={() => onSwitch(prev)}><Chevron d="M10 3L5 8l5 5" /></button>
          <button type="button" className="fp-arrow next" aria-label={`Show the next theme: ${THEMES[next].name}`} onClick={() => onSwitch(next)}><Chevron d="M6 3l5 5-5 5" /></button>
        </div>
        <div className="fp-side">
          <div><h2 className="h">{theme.name}</h2><div className="fp-sub">{theme.subtitle}</div></div>
          <button type="button" className="pinkb" aria-pressed={chosen === shown} onClick={() => onChoose(shown)}>{chosen === shown ? "Chosen" : "Choose this theme"}</button>
          <p className="fp-about">{theme.about}</p>
          <ul className="fp-points">{theme.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <div className="fp-other">
            Other themes
            {[next, prev].map((alt) => (
              <Card key={alt} label={`Open ${THEMES[alt].name} theme full preview`} src={src(alt)} css={css} error={previews.error} onOpen={() => onSwitch(alt)} />
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default function PickTheme({ file, jobId, pages, template, onTemplate, colours, onColours, custom, onBack, onStart, busy, error }) {
  const previews = usePreviews(jobId);
  const css = custom ? customCss(custom.colors, custom.shine) : "";
  const [open, setOpen] = useState(null); // theme shown full screen
  const [returnTo, setReturnTo] = useState(null); // card that gets the focus back
  const heading = useRef(null);
  const cards = useRef({});
  useEffect(() => { document.title = "Pick theme · ArcWise"; heading.current?.focus(); }, []);
  // after the dialog is gone
  useEffect(() => { if (!open && returnTo) { cards.current[returnTo]?.focus(); setReturnTo(null); } }, [open, returnTo]);

  const src = (key) => (previews.ready.includes(key) ? themePreviewUrl(jobId, key) : null);
  const openFrom = useRef(null);
  const close = useCallback(() => { setOpen(null); setReturnTo(openFrom.current); }, []);
  const choose = (key) => { onTemplate(key); setOpen(null); setReturnTo(key); };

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
        <p>Your words, links and images are kept. Nothing is added that was not on your page. Open a preview to scroll the whole site, then choose. You can rebuild with another theme later.</p>
      </div>
      <div className="pick-body">
        <div className="filerow"><span>File</span><strong>{file.name}{pages > 0 && ` · ${pages} page${pages === 1 ? "" : "s"} found`}</strong></div>
        <div className="gallery" role="group" aria-label="Themes">
          {KEYS.map((key) => (
            <Card key={key} chosen={template === key} src={src(key)} css={css} error={previews.error} onRetry={previews.retry}
              buttonRef={(el) => (cards.current[key] = el)}
              label={`${THEMES[key].name} theme${template === key ? ", chosen" : ""}. Open full preview.`}
              onOpen={() => { openFrom.current = key; setOpen(key); }} />
          ))}
        </div>
        <p className="pick-note">Open a preview to see the whole site. The pink tick marks your chosen theme. Previews show your page as uploaded, before any fix.</p>
        <Colours value={colours} onChange={onColours} />
        {error && <p className="err" role="alert">{error}</p>}
      </div>
      <div className="pick-foot">
        <button type="button" className="btn" onClick={onBack}>Back</button>
        <button type="button" className="pinkb" onClick={onStart} aria-busy={busy}>{busy ? "Starting…" : "Start analysis"}</button>
      </div>
      {open && <FullPreview shown={open} chosen={template} src={src} css={css} previews={previews} onSwitch={setOpen} onChoose={choose} onClose={close} />}
    </main>
  );
}
