import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { createJob, getSettings } from "../api.js";
import Logo from "../components/Logo.jsx";
import NetworkBackground from "../components/NetworkBackground.jsx";
import "../styles/upload.css";
import { listHtmlInZip } from "../util.js";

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
  const [maxBytes, setMaxBytes] = useState(null); // the server's upload limit; until known, only the server checks it

  useEffect(() => { document.title = "New job · ArcWise"; }, []);
  useEffect(() => {
    const ctl = new AbortController();
    getSettings(ctl.signal).then((s) => setMaxBytes(s.uploadLimitBytes)).catch(() => {});
    return () => ctl.abort();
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

  // upload, then Agent 1 starts; the job page takes it from there
  async function upload() {
    if (busy) return;
    if (!file) return setError("Choose a .zip file first.");
    setError("");
    setBusy(true);
    try {
      const { id } = await createJob(file, entry);
      refresh();
      navigate(`/app/${id}`);
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  }

  return (
    <main id="main" className="page new">
      <NetworkBackground />
      <Logo size={130} className="new-logo" />
      <h1 className="h">Upload a site to begin</h1>
      <p>A static WordPress export as a .zip. Your original is never changed.</p>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); upload(); }} noValidate>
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
          <button type="submit" className="pinkb" aria-busy={busy}>{busy ? "Uploading…" : "Upload and start Agent 1"}</button>
        </div>
      </form>
    </main>
  );
}
