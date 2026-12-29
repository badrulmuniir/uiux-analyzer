import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { createDraft, deleteDraft, getSettings, startJob } from "../api.js";
import PickTheme from "./PickTheme.jsx";
import Logo from "../components/Logo.jsx";
import NetworkBackground from "../components/NetworkBackground.jsx";
import "../styles/upload.css";
import { listHtmlInZip } from "../util.js";
import { TEMPLATES } from "../../../shared/design.mjs";

export default function NewJob() {
  const navigate = useNavigate();
  const { refresh } = useOutletContext();
  const inputRef = useRef(null);
  const uid = useId();
  const [file, setFile] = useState(null);
  const [htmlFiles, setHtmlFiles] = useState([]);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [step, setStep] = useState("upload"); // "upload" then "theme" (the Pick template screen)
  const [template, setTemplate] = useState("floatbar");
  const [picked, setPicked] = useState({}); // colours and font the user chose; missing = the template's suggested one
  // the card previews scroll by themselves; with reduced motion they wait for "Play previews"
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [draft, setDraft] = useState(null); // { id, file, entry }: the uploaded copy that has the previews
  const [maxBytes, setMaxBytes] = useState(null); // the server's upload limit; until known, only the server checks it

  useEffect(() => { document.title = "New job · ArcWise"; }, []);
  useEffect(() => {
    const ctl = new AbortController();
    getSettings(ctl.signal).then((s) => setMaxBytes(s.uploadLimitBytes)).catch(() => {});
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => { if (mq.matches) setPlaying(false); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // checks run before anything is uploaded
  async function pick(f) {
    setError("");
    setEntry("");
    setHtmlFiles([]);
    if (!f) return setFile(null);
    if (!/\.zip$/i.test(f.name)) { setFile(null); return setError("Only .zip files are accepted. Zip your site folder and try again."); }
    if (maxBytes && f.size > maxBytes) { setFile(null); return setError(`That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is ${Math.round(maxBytes / 1048576)} MB.`); }
    setFile(f);
    setHtmlFiles(await listHtmlInZip(f));
  }

  // "Next": upload once per file and entry page; the server then builds the three previews
  async function toTheme() {
    if (busy) return;
    if (!file) return setError("Choose a .zip file first.");
    setError("");
    if (!draft || draft.file !== file || draft.entry !== entry) {
      setBusy(true);
      try {
        if (draft) deleteDraft(draft.id).catch(() => {}); // cleaned up after 24 h anyway
        setDraft({ id: (await createDraft(file, entry)).id, file, entry });
      } catch (e) {
        setDraft(null);
        return setError(e.message);
      } finally {
        setBusy(false);
      }
    }
    setStep("theme");
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { colours, font } = TEMPLATES[template];
      await startJob(draft.id, { template, colours, font, ...picked });
      refresh();
      navigate(`/app/${draft.id}`);
    } catch (e) {
      setBusy(false);
      if (e.status === 404) { setDraft(null); setStep("upload"); return setError("That upload is no longer on the server. Press Next to upload it again."); }
      setError(e.message);
    }
  }

  if (step === "theme") {
    return (
      <PickTheme file={file} jobId={draft.id} pages={htmlFiles.length} template={template} picked={picked} playing={playing} onPlaying={setPlaying}
        onTemplate={(key) => { if (key !== template) { setTemplate(key); setPicked({}); } }}
        onPick={(field, value) => setPicked((p) => ({ ...p, [field]: value }))}
        onBack={() => { setError(""); setStep("upload"); }} onStart={start} busy={busy} error={error} />
    );
  }

  return (
    <main id="main" className="page new">
      <NetworkBackground />
      <Logo size={130} className="new-logo" />
      <h1 className="h">Upload a site to begin</h1>
      <p>A static WordPress export as a .zip. Your original is never changed.</p>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); toTheme(); }} noValidate>
        <div
          className={`drop${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
        >
          <strong>Drop your .zip here</strong>
          <small>With index.html, CSS and images. {maxBytes ? `Up to ${Math.round(maxBytes / 1048576)} MB.` : "The size limit is set by the server."}</small>
          <input ref={inputRef} id={`${uid}zip`} className="sr" type="file" accept=".zip,application/zip" onChange={(e) => pick(e.target.files?.[0])} aria-describedby={error ? `${uid}err` : undefined} />
          <label htmlFor={`${uid}zip`} className="btn">{file ? "Choose a different file" : "Choose a file"}</label>
          {file && <div className="picked" aria-live="polite">{file.name} ({(file.size / 1048576).toFixed(1)} MB)</div>}
        </div>
        {error && <p className="err" id={`${uid}err`} role="alert">{error}</p>}
        <div className="form-row">
          <div className="field">
            <label htmlFor={`${uid}entry`}>Entry page</label>
            <select id={`${uid}entry`} value={entry} onChange={(e) => setEntry(e.target.value)}>
              <option value="">Auto-detect (index.html)</option>
              {htmlFiles.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <button type="submit" className="pinkb" aria-busy={busy}>{busy ? "Uploading…" : "Next: pick template"}</button>
        </div>
      </form>
    </main>
  );
}
