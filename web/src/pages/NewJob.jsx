import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { createJob } from "../api.js";
import PickTheme from "./PickTheme.jsx";
import { MAX_BYTES, listHtmlInZip } from "../util.js";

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
  const [step, setStep] = useState("upload"); // "upload" then "theme"
  const [template, setTemplate] = useState("minimal");

  useEffect(() => { document.title = "New job · ArcWise"; }, []);

  // checks run before anything is uploaded
  async function pick(f) {
    setError("");
    setEntry("");
    setHtmlFiles([]);
    if (!f) return setFile(null);
    if (!/\.zip$/i.test(f.name)) { setFile(null); return setError("Only .zip files are accepted. Zip your site folder and try again."); }
    if (f.size > MAX_BYTES) { setFile(null); return setError(`That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is 50 MB.`); }
    setFile(f);
    setHtmlFiles(await listHtmlInZip(f));
  }

  function toTheme() {
    if (!file) return setError("Choose a .zip file first.");
    setError("");
    setStep("theme");
  }

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { id } = await createJob(file, entry, template);
      refresh();
      navigate(`/app/${id}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  if (step === "theme") {
    return (
      <PickTheme file={file} entry={entry} pages={htmlFiles.length} template={template} onTemplate={setTemplate}
        onBack={() => { setError(""); setStep("upload"); }} onStart={start} busy={busy} error={error} />
    );
  }

  return (
    <main id="main" className="page new">
      <img src="/logo-pink.png" alt="" />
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
          <small>With index.html, CSS and images. Up to 50 MB.</small>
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
          <button type="submit" className="pinkb">Next: pick theme</button>
        </div>
      </form>
    </main>
  );
}
