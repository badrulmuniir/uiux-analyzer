import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Logo from "../components/Logo.jsx";
import Wordmark from "../components/Wordmark.jsx";
import NetworkBackground from "../components/NetworkBackground.jsx";
import "../styles/template.css";
import { getPreviews, retryPreviews, themePreviewUrl } from "../api.js";
import { THEMES } from "../util.js";
import { startLook } from "../choices.js";
import { FONT_SETS, TEMPLATES, contrastRows } from "../../../shared/design.mjs";

const WIDTH = 960; // the small previews show the desktop layout, scaled down
// the theme `step` places further on, wrapping around
const turn = (keys, key, step) => keys[(keys.indexOf(key) + step + keys.length) % keys.length];
const find = (list, key) => list.find((c) => c.key === key);
// a template's fixed text, under the name and description it is offered with
const themeOf = (choices, key) => { const t = find(choices.templates, key); return { ...THEMES[key], name: t.name, subtitle: t.description }; };

// Watches the server build the three previews. error is set when the build (or the server) failed; retry() builds again.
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
function Status({ name, error, onRetry }) {
  return (
    <div className="pv-wait" role={error ? "alert" : "status"}>
      {error ? <><strong>{name}</strong><span>Preview not available. {error}</span>{onRetry && <button type="button" onClick={onRetry}>Retry</button>}</> : <span>Building a preview of your page…</span>}
    </div>
  );
}

// A small preview that scrolls by itself. Hover or keyboard focus on its card pauses it, and so does the pause button.
function Thumb({ src, paused }) {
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
  return (
    <div className="pv" ref={box}>
      {src && <iframe ref={frame} src={src} title="" aria-hidden="true" sandbox="allow-scripts" tabIndex={-1} inert style={{ width: WIDTH, height: size.height, transform: `scale(${size.scale})` }} />}
    </div>
  );
}

// A card is the preview and one button over it. The Retry button sits above that button. A site with no preview gets a
// plain card with the template's name.
function Card({ name, label, src, error, onRetry, chosen, playing, onOpen, buttonRef }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <div className={`gcard${chosen ? " on" : ""}`} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}>
      <Thumb src={src} paused={!playing || hover || focus} />
      {chosen && (
        <span className="tick" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.2 3L13 4.5" /></svg></span>
      )}
      <button type="button" ref={buttonRef} className="gopen" aria-label={label} aria-pressed={chosen} onClick={onOpen}
        onFocus={(e) => setFocus(e.target.matches(":focus-visible"))} onBlur={() => setFocus(false)} />
      {!src && <Status name={name} error={error} onRetry={onRetry} />}
    </div>
  );
}

// Colour and font sets of the chosen template, and what the colours do for reading. Native radio buttons.
function Look({ choices, template, colours, font, onPick }) {
  const suggested = TEMPLATES[template];
  const start = startLook(choices, template);
  const asSuggested = start.colours === suggested.colours && start.font === suggested.font;
  const option = (field, value, checked, body) => (
    <label key={value} className="opt">
      <input type="radio" className="sr" name={field} value={value} checked={checked} onChange={() => onPick(field, value)} />
      {body}
    </label>
  );
  const mark = (on) => on && <span className="sug">Suggested</span>;
  return (
    <section className="look" aria-labelledby="look-h">
      <h2 id="look-h">Colours and font for {themeOf(choices, template).name}</h2>
      <p>{asSuggested ? "Suggested for this template" : "This template starts with"}: {find(choices.colours, start.colours).name} and {find(choices.fonts, start.font).name}. Your choice shows in all previews. Every mix is checked for easy reading.</p>
      <fieldset>
        <legend className="sr">Colour set</legend>
        {choices.colours.map((c) => option("colours", c.key, colours === c.key, <>
          <span className="swatch" aria-hidden="true"><i style={{ background: c.primary }} /><i style={{ background: c.secondary }} /><i style={{ background: c.third }} /></span>
          <span className="opt-line"><strong>{c.name}</strong>{mark(suggested.colours === c.key)}</span>
        </>))}
      </fieldset>
      <fieldset>
        <legend className="sr">Font</legend>
        {choices.fonts.map(({ key, name, description }) => {
          const f = FONT_SETS[key];
          return option("font", key, font === key, <>
            <span className="face" style={{ fontFamily: `'${f.heading.family}'`, fontWeight: f.hw, fontStretch: f.w, letterSpacing: f.ls }}>{name}</span>
            <span className="opt-line"><small>{description}</small>{mark(suggested.font === key)}</span>
          </>);
        })}
      </fieldset>
      <dl className="ratios">
        {contrastRows(find(choices.colours, colours)).map((r) => <div key={r.name}><dt>{r.name}</dt><dd>{r.ratio.toFixed(1)} to 1, {r.pass ? "pass" : "fail"}</dd></div>)}
      </dl>
    </section>
  );
}

const Chevron = ({ d }) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

// Full-screen preview: a modal <dialog>, so focus stays inside, Escape closes and the page behind is inert.
function FullPreview({ choices, shown, chosen, playing, font, src, fullSrc, previews, onSwitch, onChoose, onClose }) {
  const dialog = useRef(null);
  const frame = useRef(null);
  const theme = themeOf(choices, shown);
  const keys = choices.templates.map((t) => t.key);
  const [prev, next] = [turn(keys, shown, -1), turn(keys, shown, 1)];
  const others = [...new Set([next, prev])].filter((k) => k !== shown); // none when only one template is offered
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  // Escape pressed while the focus is inside the preview frame
  useEffect(() => {
    const on = (e) => { if (e.source === frame.current?.contentWindow && e.data?.arcwise === "escape") onClose(); };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onClose]);
  return (
    <dialog ref={dialog} className="fp" role="dialog" aria-modal="true" aria-label={`${theme.name} template, full preview`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="fp-top">
        <span className="h">ArcWise</span>
        <div className="fp-btns">
          {others.length > 0 && <>
            <button type="button" className="btn fp-arrow" aria-label={`Show the previous template: ${themeOf(choices, prev).name}`} onClick={() => onSwitch(prev)}><Chevron d="M10 3L5 8l5 5" /></button>
            <button type="button" className="btn fp-arrow" aria-label={`Show the next template: ${themeOf(choices, next).name}`} onClick={() => onSwitch(next)}><Chevron d="M6 3l5 5-5 5" /></button>
          </>}
          <button type="button" className="btn" aria-label="Close preview" onClick={onClose} autoFocus>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg>Close
          </button>
        </div>
      </div>
      <div className="fp-body">
        <div className="fp-view">
          {src(shown)
            ? <iframe key={shown} ref={frame} src={fullSrc(shown)} title={`${theme.name} template, full preview. Scroll to see the whole site.`} sandbox="allow-scripts" />
            : <Status name={theme.name} error={previews.error} onRetry={previews.retry} />}
        </div>
        <div className="fp-side">
          <div><h2 className="h">{theme.name}</h2><div className="fp-sub">{theme.subtitle}</div></div>
          <button type="button" className="pinkb" aria-pressed={chosen === shown} onClick={() => onChoose(shown)}>{chosen === shown ? "Chosen" : "Choose this template"}</button>
          <p className="fp-about">{theme.about}</p>
          <ul className="fp-points">{[...theme.points, `${find(choices.fonts, font || startLook(choices, shown).font).name} font, bundled offline`, "Your words, links and images are kept"].map((p) => <li key={p}>{p}</li>)}</ul>
          {others.length > 0 && <div className="fp-other">
            Other templates
            {others.map((alt) => (
              <Card key={alt} name={themeOf(choices, alt).name} label={`Open ${themeOf(choices, alt).name} template full preview`} src={src(alt)} error={previews.error} playing={playing} onOpen={() => onSwitch(alt)} />
            ))}
          </div>}
        </div>
      </div>
    </dialog>
  );
}

export default function PickTheme({ choices, file, jobId, pages, template, picked, playing, onPlaying, onTemplate, onPick, onStart, busy, error }) {
  const previews = usePreviews(jobId);
  const [open, setOpen] = useState(null); // theme shown full screen
  const [returnTo, setReturnTo] = useState(null); // card that gets the focus back
  const heading = useRef(null);
  const cards = useRef({});
  useEffect(() => { document.title = "Pick template · ArcWise"; heading.current?.focus(); }, []);
  // after the dialog is gone
  useEffect(() => { if (!open && returnTo) { cards.current[returnTo]?.focus(); setReturnTo(null); } }, [open, returnTo]);

  // each preview has its own suggested look until the user picks a colour set or a font: the pick shows in all of them
  // a suggested set or font that is not offered is replaced in the preview too
  const look = (key) => {
    const start = startLook(choices, key);
    const changed = Object.entries(start).filter(([field, value]) => value !== TEMPLATES[key][field]);
    return new URLSearchParams({ ...Object.fromEntries(changed), ...picked }).toString();
  };
  const url = (key, query) => (previews.ready.includes(key) ? themePreviewUrl(jobId, key) + (query && `?${query}`) : null);
  const src = (key) => url(key, look(key));
  const fullSrc = (key) => url(key, look(key) ? `full&${look(key)}` : "full");
  const openFrom = useRef(null);
  const close = useCallback(() => { setOpen(null); setReturnTo(openFrom.current); }, []);
  const choose = (key) => { onTemplate(key); setOpen(null); setReturnTo(key); };

  return (
    <main id="main" className="page pick">
      <NetworkBackground />
      <Link to="/app" className="pick-home" aria-label="ArcWise home">
        <Logo small size={42} style={{ margin: -6 }} /><Wordmark />
      </Link>
      <div className="pick-head">
        <h1 className="h" ref={heading} tabIndex={-1}>Pick a template for your new site</h1>
        <p>Your words, links and images are kept. Nothing is added that was not on your page. Each template comes with a colour set and font that suit it. Change them if you like. You can rebuild with another template later.</p>
      </div>
      <div className="pick-body">
        <div className="filerow"><span>File</span><strong>{file.name}{pages > 0 && ` · ${pages} page${pages === 1 ? "" : "s"}`}</strong></div>
        {!(previews.error && previews.ready.length === 0) && (
          <button type="button" className="btn pv-play" onClick={() => onPlaying(!playing)}>{playing ? "Pause previews" : "Play previews"}</button>
        )}
        <div className="gallery" role="group" aria-label="Templates">
          {choices.templates.map(({ key, name, description }) => (
            <div className="tcard" key={key}>
              <Card name={name} chosen={template === key} src={src(key)} error={previews.error} onRetry={previews.retry}
                buttonRef={(el) => (cards.current[key] = el)} playing={playing}
                label={`${name}: ${description}. See the whole site.`}
                onOpen={() => { onTemplate(key); openFrom.current = key; setOpen(key); }} />
              <strong>{name}</strong>
              <span>{description}</span>
            </div>
          ))}
        </div>
        <Look choices={choices} template={template} {...startLook(choices, template)} {...picked} onPick={onPick} />
        <p className="pick-note">Click a template to see the whole site. The pink tick marks the one you chose. Previews show your page as uploaded, before any fix.</p>
        {error && <p className="err" role="alert">{error}</p>}
      </div>
      <div className="pick-foot">
        <button type="button" className="pinkb" onClick={onStart} aria-busy={busy}>{busy ? "Starting…" : "Build React site"}</button>
      </div>
      {open && <FullPreview choices={choices} shown={open} chosen={template} playing={playing} font={picked.font} src={src} fullSrc={fullSrc} previews={previews} onSwitch={setOpen} onChoose={choose} onClose={close} />}
    </main>
  );
}
