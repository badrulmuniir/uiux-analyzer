// Web API: upload a site zip, run the pipeline (e2e.mjs --workdir) per job, one job at a time.
// Start: npm run server   (port 3001).  SKIP_FIX=1 npm run server  -> free testing, no API calls.
import "dotenv/config"; // .env: ANTHROPIC_API_KEY (never logged, never sent to the browser)
import express from "express";
import multer from "multer";
import AdmZip from "adm-zip";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import { buildReportPdf, reportNumber } from "./report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// JOBS_DIR: a separate jobs folder, so a second (test) server never touches the real one's jobs.
const JOBS = process.env.JOBS_DIR ? path.resolve(process.env.JOBS_DIR) : path.join(ROOT, "jobs");
const PREVIEW_DIR = path.join(JOBS, "_previews");
const PREVIEW_AGE_MS = 60 * 60 * 1000;
const TEMPLATES = ["minimal", "sidebar"];
const pickTemplate = (t) => (TEMPLATES.includes(t) ? t : "minimal"); // unknown or missing: minimal
const PORT = Number(process.env.PORT) || 3001;
const ORIGIN = "http://localhost:5173";
const MAX_ZIP = 50 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_UNPACKED = 300 * 1024 * 1024; // zip-bomb guard
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ID_RE = /^[a-z0-9]{10}$/;
const ACTIVE = new Set(["queued", "running"]);
const fixEnabled = () => process.env.SKIP_FIX !== "1";
const keyConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

fs.mkdirSync(JOBS, { recursive: true });

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---- job files (every path is built from a validated id only) --------------------------------------------------
const newId = () => Array.from({ length: 10 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[randomInt(36)]).join("");
const jobDir = (id) => {
  if (typeof id !== "string" || !ID_RE.test(id)) throw new HttpError(404, "Job not found");
  return path.join(JOBS, id);
};
const readJson = (file) => {
  for (let i = 0; i < 5; i++) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) { if (e.code === "ENOENT") return null; } // a parse error can be a write in progress: retry
  }
  return null;
};
const writeJson = (file, data) => {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; }
    catch (e) {
      if (i >= 40 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); // Windows: target briefly locked
    }
  }
};
const baseStatus = () => ({
  state: "queued", step: 0, stepName: "queued", scoreBefore: null, scoreAfter: null, issuesFound: null,
  issuesFixed: null, attempts: null, error: null, warnings: [], updatedAt: new Date().toISOString(),
});
const setStatus = (id, patch) => {
  const file = path.join(JOBS, id, "status.json");
  writeJson(file, { ...(readJson(file) || baseStatus()), ...patch, updatedAt: new Date().toISOString() });
};
const readJob = (id) => {
  const dir = jobDir(id);
  const meta = readJson(path.join(dir, "meta.json"));
  if (!meta) throw new HttpError(404, "Job not found");
  return { meta, status: readJson(path.join(dir, "status.json")), result: readJson(path.join(dir, "result.json")) };
};

// ---- queue: one job at a time -------------------------------------------------------------------------------------
const queue = [];
let current = null;

function enqueue(id) {
  queue.push(id);
  next();
}

const startNext = () => next();
function next() {
  if (current || !queue.length) return;
  current = queue.shift();
  runJob(current).finally(() => { current = null; next(); });
}

function runJob(id) {
  return new Promise((resolve) => {
    const dir = path.join(JOBS, id);
    let tail = "";
    let settled = false;
    const finish = (why) => {
      if (settled) return;
      settled = true;
      try {
        const st = readJson(path.join(dir, "status.json"));
        if (!st || st.state !== "done") setStatus(id, { state: "error", error: (why || tail || "The job failed").slice(0, 300) });
      } catch (e) { console.error(`job ${id}: could not write status:`, e.message); }
      resolve();
    };
    try {
      if (fixEnabled() && !keyConfigured()) {
        throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env, or start the server with SKIP_FIX=1 to analyze without AI fixes.");
      }
      const meta = readJson(path.join(dir, "meta.json"));
      const args = ["e2e.mjs", "--workdir", dir, "--input", path.join(dir, "upload", ...meta.entry.split("/"))];
      if (!fixEnabled()) args.push("--skip-fix");
      args.push(`--template=${pickTemplate(meta.template)}`);
      setStatus(id, { state: "running", step: 0, stepName: "starting" });
      const log = fs.createWriteStream(path.join(dir, "server.log"));
      const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      const onData = (b) => {
        log.write(b);
        const lines = b.toString().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length) tail = lines.at(-1);
      };
      child.stdout.on("data", onData);
      child.stderr.on("data", onData);
      child.on("error", (e) => { log.end(); finish(`Could not start the pipeline: ${e.message}`); });
      child.on("close", (code) => { log.end(); finish(code === 0 ? "The pipeline ended without finishing" : tail); });
    } catch (e) {
      finish(e.message);
    }
  });
}

// ---- upload: validate the zip completely BEFORE anything is written ------------------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ZIP, files: 1 },
  fileFilter: (req, file, cb) =>
    path.extname(file.originalname).toLowerCase() === ".zip" ? cb(null, true) : cb(new HttpError(400, "Only .zip files are accepted")),
});

function planExtraction(buffer, base) {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) throw new HttpError(400, "The file is not a valid zip archive");
  let zip;
  try { zip = new AdmZip(buffer); } catch { throw new HttpError(400, "The file is not a valid zip archive"); }
  const files = [];
  let total = 0;
  for (const e of zip.getEntries()) {
    const name = e.entryName.replace(/\\/g, "/");
    if (name.startsWith("__MACOSX/") || path.posix.basename(name) === ".DS_Store") continue;
    if (name.startsWith("/") || /^[a-zA-Z]:/.test(name) || name.includes("\0")) throw new HttpError(400, `Unsafe path in the zip (absolute path): ${name}`);
    const target = path.resolve(base, name);
    if (target !== base && !target.startsWith(base + path.sep)) throw new HttpError(400, `Unsafe path in the zip (escapes the upload folder): ${name}`);
    if (e.isDirectory) continue;
    total += e.header.size;
    if (total > MAX_UNPACKED) throw new HttpError(400, "The zip is too large when unpacked");
    files.push({ entry: e, name, target });
    if (files.length > MAX_FILES) throw new HttpError(400, `The zip has more than ${MAX_FILES} files`);
  }
  if (!files.length) throw new HttpError(400, "The zip is empty");
  return files;
}

const isHtml = (n) => /\.html?$/i.test(n);
function pickEntry(files, requested) {
  const names = files.map((f) => f.name.replace(/^\.\//, ""));
  if (requested) {
    const want = path.posix.normalize(String(requested).replace(/\\/g, "/")).replace(/^\.\//, "");
    if (!names.includes(want) || !isHtml(want)) throw new HttpError(400, `Entry page not found in the zip: ${requested}`);
    return want;
  }
  if (names.includes("index.html")) return "index.html";
  const html = names.filter(isHtml);
  if (html.length === 1) return html[0];
  if (!html.length) throw new HttpError(400, "No HTML page found in the zip");
  throw new HttpError(400, `Several HTML pages found and no index.html; send the "entry" field (one of: ${html.slice(0, 5).join(", ")})`);
}

// ---- app ----------------------------------------------------------------------------------------------------------------------------
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (req.headers.origin === ORIGIN) {
    res.set({ "Access-Control-Allow-Origin": ORIGIN, Vary: "Origin", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.post("/api/jobs", (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) return next(err);
    let dir;
    try {
      if (!req.file) throw new HttpError(400, 'No file uploaded: send a .zip in the multipart field "file"');
      const id = newId();
      dir = path.join(JOBS, id);
      const base = path.join(dir, "upload");
      const files = planExtraction(req.file.buffer, base);
      const entry = pickEntry(files, req.body?.entry);
      for (const f of files) {
        fs.mkdirSync(path.dirname(f.target), { recursive: true });
        fs.writeFileSync(f.target, f.entry.getData());
      }
      writeJson(path.join(dir, "meta.json"), { originalName: req.file.originalname, createdAt: new Date().toISOString(), entry, template: pickTemplate(req.body?.template) });
      writeJson(path.join(dir, "status.json"), baseStatus());
      enqueue(id);
      res.status(201).json({ id });
    } catch (e) {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
      next(e);
    }
  });
});

// ---- theme previews (Pick theme step): the uploaded page built with each template, before any job exists -----
let previewChild = null;
const removeOldPreviews = (maxAge) => {
  if (!fs.existsSync(PREVIEW_DIR)) return;
  for (const d of fs.readdirSync(PREVIEW_DIR)) {
    const p = path.join(PREVIEW_DIR, d);
    try { if (Date.now() - fs.statSync(p).mtimeMs >= maxAge) fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use: next time */ }
  }
};
const previewDir = (id) => {
  if (!ID_RE.test(id)) throw new HttpError(404, "Preview not found");
  return path.join(PREVIEW_DIR, id);
};

app.post("/api/previews", (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) return next(err);
    let dir;
    try {
      if (!req.file) throw new HttpError(400, 'No file uploaded: send a .zip in the multipart field "file"');
      removeOldPreviews(PREVIEW_AGE_MS);
      const id = newId();
      dir = previewDir(id);
      const files = planExtraction(req.file.buffer, path.join(dir, "upload"));
      const entry = pickEntry(files, req.body?.entry);
      for (const f of files) {
        fs.mkdirSync(path.dirname(f.target), { recursive: true });
        fs.writeFileSync(f.target, f.entry.getData());
      }
      previewChild?.kill(); // only the newest preview is wanted
      const child = spawn(process.execPath, ["lib/agent5/preview-build.mjs", dir, entry], { cwd: ROOT, stdio: "ignore", windowsHide: true });
      previewChild = child;
      const failed = () => { if (readJson(path.join(dir, "status.json"))?.state !== "done" && fs.existsSync(dir)) writeJson(path.join(dir, "status.json"), { state: "error", ready: [], error: "The preview could not be built" }); };
      child.on("error", failed);
      child.on("close", (code) => { if (code !== 0) failed(); if (previewChild === child) previewChild = null; });
      res.status(201).json({ id });
    } catch (e) {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
      next(e);
    }
  });
});

app.get("/api/previews/:id", (req, res) => {
  const dir = previewDir(req.params.id);
  if (!fs.existsSync(dir)) throw new HttpError(404, "Preview not found");
  res.json(readJson(path.join(dir, "status.json")) || { state: "building", ready: [] });
});

// The preview renders HTML from the upload, so it is sandboxed (opaque origin) and may load only its own files.
app.use("/api/previews/:id/:template", (req, res, next) => {
  const { id, template } = req.params;
  if (!TEMPLATES.includes(template)) return next(new HttpError(404, "Preview not found"));
  res.set({
    "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; form-action 'none'",
    "Access-Control-Allow-Origin": "*", // a sandboxed page loads its own scripts and fonts as a cross-origin request
    "X-Content-Type-Options": "nosniff",
  });
  express.static(path.join(previewDir(id), template, "dist"))(req, res, next);
});

// ---- rebuild a finished job with the other template -----------------------------------------------------------
app.post("/api/jobs/:id/rebuild", express.json(), (req, res, next) => {
  const { id } = req.params;
  const { meta, status, result } = readJob(id);
  if (status?.state !== "done" || !result?.react) throw new HttpError(409, "Only a finished job with a React site can be rebuilt");
  if (current || queue.length) throw new HttpError(409, "Another job is running. Try again when it has finished.");
  const template = pickTemplate(req.body?.template);
  const dir = jobDir(id);
  current = id; // holds the queue: one build at a time
  let tail = "";
  const child = spawn(process.execPath, ["rebuild.mjs", dir, template], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  child.stderr.on("data", (b) => { tail = (tail + b).slice(-600); });
  child.on("error", (e) => { tail = e.message; });
  child.on("close", (code) => {
    current = null;
    startNext();
    if (code !== 0) { console.error(`rebuild ${id} failed:`, tail); return next(new HttpError(500, "The rebuild failed. The previous React site is kept.")); }
    writeJson(path.join(dir, "meta.json"), { ...meta, template });
    setStatus(id, { warnings: (status.warnings || []).filter((w) => !w.startsWith("React site:")) });
    res.json(readJob(id));
  });
});

app.get("/api/jobs", (req, res) => {
  const out = [];
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    const meta = readJson(path.join(JOBS, d.name, "meta.json"));
    if (!meta) continue; // not a server job (e.g. a manual test run)
    const st = readJson(path.join(JOBS, d.name, "status.json"));
    out.push({ id: d.name, name: meta.originalName, state: st?.state ?? "error", scoreBefore: st?.scoreBefore ?? null, scoreAfter: st?.scoreAfter ?? null, createdAt: meta.createdAt });
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(out);
});

// Read-only server settings for the Settings page. Never includes the key itself.
app.get("/api/settings", (req, res) => {
  res.json({
    fixAgents: fixEnabled(),
    aiKeyConfigured: keyConfigured(),
    uploadLimitBytes: MAX_ZIP,
    queue: { concurrency: 1, running: current !== null, waiting: queue.length },
    resultsKeptHours: MAX_AGE_MS / 3600000,
  });
});

// Delete every finished job. Localhost only (loopback peer and, when the browser sends one, the app's own origin).
// A queued or running job is never deleted.
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
app.delete("/api/jobs", (req, res) => {
  const origin = req.headers.origin;
  if (!LOOPBACK.has(req.socket.remoteAddress) || (origin && origin !== ORIGIN)) throw new HttpError(403, "Deleting jobs is only allowed from localhost");
  let deleted = 0, kept = 0;
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    const dir = path.join(JOBS, d.name);
    if (!fs.existsSync(path.join(dir, "meta.json"))) continue; // not a server job (e.g. a manual test run)
    const st = readJson(path.join(dir, "status.json"));
    if (d.name === current || queue.includes(d.name) || (st && ACTIVE.has(st.state))) { kept++; continue; }
    fs.rmSync(dir, { recursive: true, force: true });
    deleted++;
  }
  previewChild?.kill();
  removeOldPreviews(0);
  console.log(`delete all jobs: removed ${deleted}, kept ${kept} active`);
  res.json({ deleted, kept });
});

app.get("/api/jobs/:id", (req, res) => res.json(readJob(req.params.id)));

// Accessibility report (PDF), built from the job's own result.json. Cached in the job folder once built.
const reportBuilds = new Map();
app.get("/api/jobs/:id/download/report", async (req, res) => {
  const { id } = req.params;
  const { meta, status, result } = readJob(id);
  if (status?.state !== "done" || !result) throw new HttpError(409, `The job is not done yet (state: ${status?.state ?? "unknown"})`);
  const dir = jobDir(id);
  const file = path.join(dir, "report.pdf");
  if (!fs.existsSync(file)) {
    if (!reportBuilds.has(id)) {
      const p = buildReportPdf({ id, meta, status, result, jobDir: dir })
        .then((pdf) => fs.writeFileSync(file, pdf))
        .finally(() => reportBuilds.delete(id));
      reportBuilds.set(id, p);
    }
    try { await reportBuilds.get(id); }
    catch (e) { console.error(`report for job ${id} failed:`, e); throw new HttpError(500, "Could not create the report"); }
  }
  res.download(file, `arcwise-report-${reportNumber(id, meta.createdAt)}.pdf`);
});

const DOWNLOADS = { "react-site": ["react-site.zip", "react-site.zip"], "fixed-site": ["fixed-site.zip", "fixed-site.zip"] };
const GONE = "The WordPress theme is no longer built. Agent 5 now produces a React site";
app.get("/api/jobs/:id/download/:what", (req, res) => {
  const { meta, status } = readJob(req.params.id);
  if (req.params.what === "theme") throw new HttpError(404, `${GONE}: use /download/react-site`);
  const d = Object.hasOwn(DOWNLOADS, req.params.what) ? DOWNLOADS[req.params.what] : null;
  if (!d) throw new HttpError(404, "Unknown download (use react-site or fixed-site)");
  if (status?.state !== "done") throw new HttpError(409, `The job is not done yet (state: ${status?.state ?? "unknown"})`);
  const file = path.join(jobDir(req.params.id), ...d[0].split("/"));
  if (!fs.existsSync(file)) throw new HttpError(404, "File not found");
  res.download(file, d[1]);
});

const PREVIEWS = { "before.png": "before.png", "after.png": "after.png", "react.png": "react.png" };
app.get("/api/jobs/:id/preview/:name", (req, res) => {
  readJob(req.params.id);
  if (req.params.name === "theme.html") throw new HttpError(404, `${GONE}: use /preview/react.png`);
  const f = Object.hasOwn(PREVIEWS, req.params.name) ? PREVIEWS[req.params.name] : null;
  if (!f) throw new HttpError(404, "Unknown preview (use before.png, after.png or react.png)");
  const file = path.join(jobDir(req.params.id), "previews", f);
  if (!fs.existsSync(file)) throw new HttpError(404, "Preview not available");
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(file);
});

app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) {
    return err.code === "LIMIT_FILE_SIZE"
      ? res.status(413).json({ error: "The file is larger than 50 MB" })
      : res.status(400).json({ error: `Upload error: ${err.message}. Send one .zip in the field "file"` });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

// ---- start-up: fix interrupted jobs, clean old ones ---------------------------------------------------------------------------
function recoverJobs() {
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name) || !fs.existsSync(path.join(JOBS, d.name, "meta.json"))) continue;
    const st = readJson(path.join(JOBS, d.name, "status.json"));
    if (!st || ACTIVE.has(st.state)) setStatus(d.name, { state: "error", error: "Server restarted" });
  }
}
function cleanup() {
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name) || d.name === current || queue.includes(d.name)) continue;
    const dir = path.join(JOBS, d.name);
    const st = readJson(path.join(dir, "status.json"));
    if (st && ACTIVE.has(st.state)) continue;
    const created = Date.parse(readJson(path.join(dir, "meta.json"))?.createdAt) || fs.statSync(dir).mtimeMs;
    if (Date.now() - created > MAX_AGE_MS) {
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`cleanup: removed job ${d.name} (older than 24 h)`);
    }
  }
}
recoverJobs();
cleanup();
removeOldPreviews(PREVIEW_AGE_MS);
setInterval(cleanup, 60 * 60 * 1000).unref();

if (fixEnabled() && !keyConfigured()) {
  console.error("WARNING: fix agents are ON but ANTHROPIC_API_KEY is not set. Jobs will fail until you add it to .env or start with SKIP_FIX=1.");
}
app.listen(PORT, () => console.log(`Accessibility API on http://localhost:${PORT}  (jobs in ${JOBS}${process.env.SKIP_FIX === "1" ? ", SKIP_FIX=1: no fix agents" : ""})`));
