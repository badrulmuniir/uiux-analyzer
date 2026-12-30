// Web API: upload a site zip, run the pipeline (e2e.mjs --workdir) per job, one job at a time.
// Start: npm run server   (port 3001).  SKIP_FIX=1 npm run server  -> free testing, no API calls.
import { shellAuth, shellAdmins } from "../lib/shell-env.mjs"; // before dotenv
import "dotenv/config"; // .env: ANTHROPIC_API_KEY (never logged, never sent to the browser)
import express from "express";
import { reactWarnings } from "../lib/agent5/outcome.mjs";
import multer from "multer";
import AdmZip from "adm-zip";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import { buildReportPdf, reportNumber } from "./report.mjs";
import { TEMPLATES, parseChoice, savedChoice, drawnBy } from "../shared/design.mjs";
import { openPool } from "../lib/db/connect.mjs";
import { jobStore } from "../lib/db/jobs.mjs";
import { createAuth } from "../lib/auth/index.mjs";
import { unlinkModules } from "../lib/agent5/build.mjs";
import { adminEmails, adminRouter, syncRoles } from "../lib/admin/index.mjs";
import { loadCatalog } from "../lib/admin/choices.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// JOBS_DIR: a separate jobs folder, so a second (test) server never touches the real one's jobs.
const JOBS = process.env.JOBS_DIR ? path.resolve(process.env.JOBS_DIR) : path.join(ROOT, "jobs");
const PREVIEW_TEMPLATES = Object.keys(TEMPLATES);
const PORT = Number(process.env.PORT) || 3001;
// upload limits, from the environment: a whole number above 0, or the default when not set (MB means MiB)
const setting = (name, fallback) => {
  const asked = process.env[name]?.trim();
  if (!asked) return fallback;
  if (/^[1-9]\d*$/.test(asked)) return Number(asked);
  console.error(`WARNING: ${name} must be a whole number above 0. Using ${fallback}.`);
  return fallback;
};
const MAX_UPLOAD_MB = setting("MAX_UPLOAD_MB", 50);
const MAX_ZIP = MAX_UPLOAD_MB * 1024 * 1024;
const MAX_FILES = setting("MAX_ZIP_FILES", 500);
const MAX_UNPACKED = setting("MAX_UNPACKED_MB", 300) * 1024 * 1024; // zip-bomb guard
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ID_RE = /^[a-z0-9]{10}$/;
const ACTIVE = new Set(["queued", "running"]);
// a step-by-step job may run Agent 2 again this many times
const MAX_RERUNS = 3;
// and each of its agents may be retried this many times after failing
const MAX_RETRIES = 3;
const fixEnabled = () => process.env.SKIP_FIX !== "1";
// a test server with fake fixes (improver.mjs) needs no key
const keyConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ARCWISE_TEST_EDITS);

fs.mkdirSync(JOBS, { recursive: true });

// Job records: in the database when DATABASE_URL is set, otherwise in the job folders only. A server with its own
// JOBS_DIR (a test server) must also set ARCWISE_DB=1, so the DATABASE_URL in .env is never touched by a test.
const useDb = Boolean(process.env.DATABASE_URL?.trim()) && (!process.env.JOBS_DIR || process.env.ARCWISE_DB === "1");
let db = null;
let pool = null;
if (useDb) {
  pool = openPool(process.env.DATABASE_URL);
  // names what the newest migration added, so a database that is behind is refused at start, not at the first request
  try {
    await pool.query("SELECT ai_runs FROM jobs LIMIT 0");
    for (const table of ["choices", "admin_log"]) await pool.query(`SELECT 1 FROM ${table} LIMIT 0`);
  }
  catch (e) {
    console.error(`Cannot use the database: ${e.message}. Check DATABASE_URL, then run: npm run db:migrate`);
    process.exit(1);
  }
  db = jobStore(pool);
}
// Sign-in: on only with ARCWISE_AUTH=1. A server with its own JOBS_DIR takes it from the shell, never from .env.
const authOn = (process.env.JOBS_DIR ? shellAuth : process.env.ARCWISE_AUTH) === "1";
// Admins: the emails in ADMIN_EMAILS. A server with its own JOBS_DIR takes them from the shell, never from .env.
const admins = adminEmails(process.env.JOBS_DIR ? shellAdmins : process.env.ADMIN_EMAILS);
let auth = null;
if (authOn) {
  try {
    if (!db) throw new Error("it needs the database (DATABASE_URL)");
    await pool.query("SELECT 1 FROM sessions LIMIT 1");
    auth = createAuth({ pool, admins });
    await syncRoles(pool, admins);
  } catch (e) {
    console.error(`Cannot turn on sign-in: ${e.message}. Check .env, then run: npm run db:migrate`);
    process.exit(1);
  }
  if (!auth.googleReady) console.error("WARNING: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not set, so nobody can sign in with Google.");
}
const ORIGIN = auth?.frontendOrigin ?? "http://localhost:5173";
// what users can pick: the built-ins, with what an admin changed (lib/admin/choices.mjs). Read again after a change.
let catalog = await loadCatalog(pool);
const shownAdded = () => Object.fromEntries(catalog.colours.filter((c) => !c.builtIn && c.shown).map((c) => [c.key, { primary: c.primary, secondary: c.secondary, third: c.third, onThird: c.onThird }]));
// A request's choice, limited to what is offered now. saved: what the job holds. keep: the job's own value stays usable
// even when it is no longer offered (a rebuild). A field not asked for falls back to something that is offered.
function chooseLook(body = {}, saved = null, keep = false) {
  const added = Object.fromEntries(catalog.colours.filter((c) => !c.builtIn).map((c) => [c.key, { primary: c.primary, secondary: c.secondary, third: c.third, onThird: c.onThird }]));
  const asked = (field) => body[field] !== undefined && body[field] !== null && body[field] !== "";
  const offered = { template: catalog.templates, colours: catalog.colours, font: catalog.fonts };
  let request = { ...body };
  let choice = parseChoice(request, saved, added);
  for (const field of ["template", "colours", "font"]) {
    if (choice.error) return choice;
    const shown = offered[field].filter((c) => c.shown);
    if (shown.some((c) => c.key === choice[field]) || (keep && saved?.[field] === choice[field])) continue;
    if (asked(field)) return { error: `This ${field === "colours" ? "colour set" : field} is not offered any more` };
    request = { ...request, template: choice.template, [field]: shown[0].key };
    choice = parseChoice(request, saved, added);
  }
  const renamed = catalog.templates.find((t) => t.key === choice.template);
  // undefined entries leave meta.json: they clear what an earlier choice wrote
  return { colourSet: undefined, ...choice, templateName: renamed && renamed.name !== TEMPLATES[choice.template].name ? renamed.name : undefined };
}
// copies a job's folder into its record; a database problem never stops a job
const saveRecord = async (id) => {
  try { await db?.save(id, path.join(JOBS, id)); }
  catch (e) { console.error(`job ${id}: could not save the record:`, e.message); }
};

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
const readJobFiles = (id) => {
  const dir = jobDir(id);
  const meta = readJson(path.join(dir, "meta.json"));
  if (!meta) throw new HttpError(404, "Job not found");
  return { meta, status: readJson(path.join(dir, "status.json")), result: readJson(path.join(dir, "result.json")) };
};

// With a database, the record is the source. A draft has no record yet, and a running job is copied first.
const readJob = async (id) => {
  const dir = jobDir(id);
  if (!db || readJson(path.join(dir, "status.json"))?.state === "draft") return readJobFiles(id);
  if (id === current || queue.includes(id)) await saveRecord(id);
  const job = await db.get(id);
  if (!job) throw new HttpError(404, "Job not found");
  return job;
};
const filesGone = (job) => {
  if (job.filesRemovedAt) throw new HttpError(404, "The files for this job are no longer available (deleted after 24 hours).");
};

// ---- queue: one job at a time -------------------------------------------------------------------------------------
const queue = [];
let current = null;
// The next run of a step-by-step job: { agent } (1 to 5), noDesign for "Finish without new design". None: a full run.
const tasks = new Map();

function enqueue(id, task) {
  if (task) tasks.set(id, task);
  queue.push(id);
  next();
}

// the pipeline process of the current job, so an admin can stop it. A rebuild holds "current" without one.
let running = null; // { id, child, ended }
const stopped = new Set(); // ids an admin is stopping
// the process and everything it started (builds, browsers)
function killTree(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === "win32") return void spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
  try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
}

const startNext = () => next();
function next() {
  if (current || !queue.length) return;
  current = queue.shift();
  running = { id: current, child: null, ended: null };
  running.ended = runJob(current).finally(() => { stopped.delete(current); running = null; current = null; next(); });
}

function runJob(id) {
  return new Promise((resolve) => {
    const dir = path.join(JOBS, id);
    let tail = "";
    let settled = false;
    const task = tasks.get(id);
    tasks.delete(id);
    const oneAgent = task && task.agent < 5 && !task.noDesign; // agent.mjs; ends "waiting". Everything else ends "done".
    const finish = (why) => {
      if (settled) return;
      settled = true;
      try {
        const st = readJson(path.join(dir, "status.json"));
        if (stopped.has(id) && st && ACTIVE.has(st.state)) setStatus(id, { state: "error", error: STOPPED });
        // queued again: the next agent was asked for while this one's process was still ending
        // a step job whose process wrote its own error keeps it: the last line of the log is only part of a stack trace
        else if (!queue.includes(id) && !(task && st?.state === "error" && st.error) && (!st || st.state !== (oneAgent ? "waiting" : "done"))) setStatus(id, { state: "error", error: (why || tail || "The job failed").slice(0, 300) });
      } catch (e) { console.error(`job ${id}: could not write status:`, e.message); }
      saveRecord(id).finally(resolve);
    };
    try {
      const meta = readJson(path.join(dir, "meta.json"));
      // a step-by-step job keeps the setting it started with: its later agents read what the earlier ones did
      const skipFix = meta.mode === "steps" ? meta.skipFix : !fixEnabled();
      const needsKey = !task || task.agent === 3 || task.agent === 4;
      if (!skipFix && needsKey && !keyConfigured()) {
        throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env, or start the server with SKIP_FIX=1 to analyze without AI fixes.");
      }
      const args = oneAgent ? ["agent.mjs", String(task.agent)] : ["e2e.mjs"];
      args.push("--workdir", dir, "--input", path.join(dir, "upload", ...meta.entry.split("/")));
      if (skipFix) args.push("--skip-fix");
      if (!oneAgent) {
        if (task) args.push("--from-agents");
        if (task?.noDesign) args.push("--no-design");
        args.push(`--template=${drawnBy(meta.template)}`);
        if (meta.colours) args.push(`--colours=${meta.colours}`);
        if (meta.font) args.push(`--font=${meta.font}`);
      }
      setStatus(id, { state: "running", step: 0, stepName: "starting" });
      const log = fs.createWriteStream(path.join(dir, "server.log"), { flags: meta.mode === "steps" ? "a" : "w" }); // every agent
      const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, ARCWISE_AI_LOG: path.join(dir, "ai-runs.log") }, detached: process.platform !== "win32" });
      if (running?.id === id) running.child = child;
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

// ---- what an admin may do with any job (the routes and who may call them: lib/admin) -----------------------------
const STOPPED = "Stopped by admin";
const isActive = (id) => queue.includes(id) || (current === id && ACTIVE.has(readJson(path.join(jobDir(id), "status.json"))?.state));
// a queued job leaves the queue, a running one is killed with its whole process tree. false: it was neither.
async function cancelJob(id) {
  const at = queue.indexOf(id);
  if (at >= 0) {
    queue.splice(at, 1);
    tasks.delete(id);
  }
  const run = current === id && running?.id === id && ACTIVE.has(readJson(path.join(jobDir(id), "status.json"))?.state) ? running : null;
  if (run) {
    stopped.add(id);
    killTree(run.child);
    await run.ended;
  } else if (at >= 0) {
    setStatus(id, { state: "error", error: STOPPED });
    await saveRecord(id);
  } else return false;
  unlinkAllModules(jobDir(id)); // a build killed midway leaves its link to the template's node_modules
  return true;
}
// removes those links (never what they point to), so deleting a job folder cannot reach the shared node_modules
function unlinkAllModules(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === "node_modules") unlinkModules(dir);
    else if (e.isDirectory()) unlinkAllModules(path.join(dir, e.name));
  }
}
// the files and the record of a job that is not active. false: it is queued, running or being rebuilt.
async function removeJob(id) {
  if (isActive(id)) return false;
  if (running?.id === id) await running.ended; // its process is still ending
  if (current === id || queue.includes(id)) return false;
  if (previewRun?.id === id) killTree(previewRun.child);
  const dir = jobDir(id);
  unlinkAllModules(dir);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  await db.remove([id]);
  return true;
}
const adminJobs = {
  async list(id = null) {
    for (const busy of [current, ...queue]) if (busy) await saveRecord(busy);
    return db.adminList(id);
  },
  // stops what a user has queued or running; the ids of the jobs stopped
  async stopAllOf(userId) {
    const done = [];
    for (const id of await db.idsOf(userId)) if (await cancelJob(id)) done.push(id);
    return done;
  },
  cancel: cancelJob,
  remove: removeJob,
  errorRoots: [JOBS, ROOT],
};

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
    if (auth) res.set("Access-Control-Allow-Credentials", "true");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ---- sign-in and private jobs -----------------------------------------------------------------------------------
// Everything under /api/jobs and /api/drafts needs a session, and a job answers only its owner.
if (auth) {
  // another page on this computer is "same site" to the cookie: changes are taken only from the app itself
  app.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) && req.headers.origin && req.headers.origin !== ORIGIN) return res.status(403).json({ error: "Not allowed from this page" });
    next();
  });
  app.use(auth.router);
  // a preview with its signed address (see below); everything else needs the cookie
  app.use("/api/jobs/:id/preview/:template/k/:key", (req, res, next) => {
    const { id, template, key } = req.params;
    if (!PREVIEW_TEMPLATES.includes(template) || !auth.previewKeyValid(id, key)) return next(new HttpError(404, "Job not found"));
    servePreview(req, res, id, template);
  });
  app.use(["/api/jobs", "/api/drafts"], auth.requireUser);
  app.use("/api/admin", auth.requireUser, adminRouter({ pool, admins, jobs: adminJobs, choices: { reload: async () => { catalog = await loadCatalog(pool); } } }));
  app.use("/api/choices", auth.requireUser);
  app.use("/api/jobs/:id", async (req, res, next) => {
    if (await ownerOf(req.params.id) !== req.user.id) throw new HttpError(404, "Job not found");
    next();
  });
}
// the record's owner; a draft has no record yet, so its folder says
async function ownerOf(id) {
  const dir = jobDir(id);
  const owner = await db.owner(id);
  return owner !== undefined ? owner : readJson(path.join(dir, "meta.json"))?.userId ?? null;
}

// Validate the zip, write the job folder, return its id. Nothing is left behind on failure.
function createUpload(req, state = {}, extra = {}) {
  if (!req.file) throw new HttpError(400, 'No file uploaded: send a .zip in the multipart field "file"');
  const choice = chooseLook(req.body); // template, colours, font
  if (choice.error) throw new HttpError(400, choice.error);
  const id = newId();
  const dir = path.join(JOBS, id);
  try {
    const files = planExtraction(req.file.buffer, path.join(dir, "upload"));
    const entry = pickEntry(files, req.body?.entry);
    for (const f of files) {
      fs.mkdirSync(path.dirname(f.target), { recursive: true });
      fs.writeFileSync(f.target, f.entry.getData());
    }
    writeJson(path.join(dir, "meta.json"), { originalName: req.file.originalname, createdAt: new Date().toISOString(), entry, ...choice, ...extra, ...(req.user && { userId: req.user.id }) });
    writeJson(path.join(dir, "status.json"), { ...baseStatus(), ...state });
    fs.writeFileSync(path.join(dir, "ai-runs.log"), ""); // Agent 3's calls are counted here (improver.mjs)
    return { id, entry };
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

app.post("/api/jobs", (req, res, next) => {
  upload.single("file")(req, res, async (err) => {
    if (err) return next(err);
    try {
      // mode "steps": Agent 1 runs, then the job waits for POST /next. Without it all agents run, one after another.
      const mode = req.body?.mode || "";
      if (mode && mode !== "steps") throw new HttpError(400, 'mode must be "steps" or left out');
      const steps = mode === "steps";
      const { id } = createUpload(req, steps ? { agent: 1 } : {}, steps ? { mode, skipFix: !fixEnabled(), reruns: 0, task: { agent: 1 }, lastActionAt: new Date().toISOString() } : {});
      await saveRecord(id);
      enqueue(id, steps ? { agent: 1 } : null);
      res.status(201).json({ id });
    } catch (e) { next(e); }
  });
});

// ---- theme previews (Pick theme step): the uploaded page built with each template, cached in jobs/<id>/preview/ ----
// One build at a time. Served sandboxed: it renders HTML from the upload, so it may run and load only its own files.
let previewRun = null; // { id, child }
const previewStatusFile = (id) => path.join(jobDir(id), "preview", "status.json");
const previewStatus = (id) => {
  const st = readJson(previewStatusFile(id)) || { state: "building", ready: [] };
  if (st.state === "building" && previewRun?.id !== id) return { state: "error", ready: st.ready, error: "The preview build was interrupted" };
  // a draft from before the old templates were removed: its previews show those templates, so build them again
  if (st.state === "done" && !PREVIEW_TEMPLATES.every((t) => st.ready.includes(t))) return { state: "error", ready: [], error: "These previews were made by an older version" };
  if (st.state === "done" && !Object.keys(shownAdded()).every((k) => st.colours?.includes(k))) return { state: "error", ready: [], error: "Colour sets have been added since these previews were made" };
  return st;
};
function buildPreviews(id, entry) {
  if (previewRun?.id === id) return;
  previewRun?.child.kill(); // only the newest preview is wanted
  const file = previewStatusFile(id);
  writeJson((fs.mkdirSync(path.dirname(file), { recursive: true }), file), { state: "building", ready: [] });
  writeJson(path.join(path.dirname(file), "looks.json"), shownAdded()); // the added colour sets the previews can show
  const child = spawn(process.execPath, ["lib/agent5/preview-build.mjs", jobDir(id), entry], { cwd: ROOT, stdio: "ignore", windowsHide: true, detached: process.platform !== "win32" });
  const run = (previewRun = { id, child });
  const end = (code) => {
    if (previewRun === run) previewRun = null;
    if (code !== 0 && fs.existsSync(file) && readJson(file)?.state === "building") writeJson(file, { state: "error", ready: [], error: "The preview could not be built" });
  };
  child.on("error", () => end(1));
  child.on("close", end);
}

// Upload without analysing: a "draft" job that only has previews. POST /api/jobs/:id/start runs it.
app.post("/api/drafts", (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) return next(err);
    try {
      const { id, entry } = createUpload(req, { state: "draft", stepName: "pick theme" });
      buildPreviews(id, entry);
      res.status(201).json({ id });
    } catch (e) { next(e); }
  });
});

app.get("/api/jobs/:id/previews", async (req, res) => { await readJob(req.params.id); res.json(previewStatus(req.params.id)); });
app.post("/api/jobs/:id/previews", async (req, res) => { // retry
  const job = await readJob(req.params.id);
  filesGone(job);
  const { meta } = job;
  if (meta.mode === "steps") touch(req.params.id);
  buildPreviews(req.params.id, meta.entry);
  res.status(202).json(previewStatus(req.params.id));
});

// /api/jobs/:id/preview/floatbar/, .../sidebar/ and .../bigname/ (before.png and friends fall through to the screenshot route)
app.use("/api/jobs/:id/preview/:template", async (req, res, next) => {
  const { id, template } = req.params;
  if (!PREVIEW_TEMPLATES.includes(template)) return next();
  await readJob(id);
  if (auth) return res.redirect(`/api/jobs/${id}/preview/${template}/k/${auth.previewKey(id)}${req.url}`);
  servePreview(req, res, id, template);
});
function servePreview(req, res, id, template) {
  res.set({
    "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; form-action 'none'",
    "Access-Control-Allow-Origin": "*", // a sandboxed page loads its own scripts and fonts as a cross-origin request
    "X-Content-Type-Options": "nosniff",
  });
  express.static(path.join(jobDir(id), "preview", template))(req, res, () => {
    const failed = previewStatus(id).state === "error";
    res.status(failed ? 500 : 503).type("html").send(`<!doctype html><html lang="en"><title>Preview</title><p>${failed ? "The preview could not be built." : "The preview is still being built."}</p>`);
  });
}

app.post("/api/jobs/:id/start", express.json(), async (req, res) => {
  const { id } = req.params;
  const { meta, status } = await readJob(id);
  if (status?.state !== "draft") throw new HttpError(409, "This job has already been started");
  const choice = chooseLook(req.body, savedChoice(meta));
  if (choice.error) throw new HttpError(400, choice.error);
  writeJson(path.join(jobDir(id), "meta.json"), { ...meta, createdAt: new Date().toISOString(), ...choice });
  writeJson(path.join(jobDir(id), "status.json"), baseStatus());
  await saveRecord(id);
  enqueue(id);
  res.json({ id });
});

// ---- step by step: after each agent the job is "waiting" for one of these -------------------------------------------
// A step-by-step job in the state asked for. The queue check that follows the last await makes a double click harmless:
// the second request finds the job already queued.
async function stepJob(id, state, what) {
  const job = await readJob(id);
  filesGone(job);
  if (job.meta.mode !== "steps") throw new HttpError(409, "This job does not run step by step");
  const now = readJson(path.join(jobDir(id), "status.json"));
  if (queue.includes(id) || now?.state !== state) throw new HttpError(409, what);
  return { meta: readJson(path.join(jobDir(id), "meta.json")), status: now };
}
// The job, if it waits after one of the agents allowed.
async function waitingJob(id, after) {
  const job = await stepJob(id, "waiting", "This job is not waiting for the next step");
  if (!after.includes(job.status.agent)) throw new HttpError(409, `Not possible after Agent ${job.status.agent}`);
  return job;
}
// something the user did: the 24 hours a step-by-step job is kept start again
function touch(id, more = {}) {
  const file = path.join(jobDir(id), "meta.json");
  writeJson(file, { ...readJson(file), ...more, lastActionAt: new Date().toISOString() });
}
async function start(id, task, more = {}) {
  touch(id, { ...more, task }); // task is kept so that a failed agent can be run again
  setStatus(id, { state: "queued", step: 0, stepName: "queued", agent: task.noDesign ? 4 : task.agent, line: null, error: null });
  enqueue(id, task);
  await saveRecord(id);
}

// body: { agent: the one to start (2 to 5) }, and for Agent 5 also { template, colours, font }
app.post("/api/jobs/:id/next", express.json(), async (req, res) => {
  const { id } = req.params;
  const { meta, status } = await waitingJob(id, [1, 2, 3, 4]);
  if (req.body?.agent !== status.agent + 1) throw new HttpError(409, `The next agent is ${status.agent + 1}`);
  if (status.agent === 4) {
    if (!req.body.template) throw new HttpError(400, "Pick a template first: send template");
    const choice = chooseLook(req.body, savedChoice(meta));
    if (choice.error) throw new HttpError(400, choice.error);
    writeJson(path.join(jobDir(id), "meta.json"), { ...meta, ...choice });
  }
  await start(id, { agent: status.agent + 1 });
  res.status(202).json({ id });
});

// "Run again from Agent 2": what Agents 2 to 4 made is thrown away. Offered after Agent 4, ${MAX_RERUNS} times per job.
app.post("/api/jobs/:id/rerun", async (req, res) => {
  const { id } = req.params;
  const { meta } = await waitingJob(id, [4]);
  const reruns = meta.reruns ?? 0;
  if (reruns >= MAX_RERUNS) throw new HttpError(409, `"Run again from Agent 2" can be used ${MAX_RERUNS} times for one job`);
  const dir = jobDir(id);
  for (const f of ["agents/2.json", "agents/3.json", "agents/4.json", "candidate", "previews/after.png", "result.json", "report.pdf"]) {
    fs.rmSync(path.join(dir, ...f.split("/")), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  writeJson(path.join(dir, "meta.json"), { ...meta, reruns: reruns + 1 });
  writeJson(path.join(dir, "status.json"), { ...baseStatus(), agent: 2 });
  await start(id, { agent: 2 });
  res.status(202).json({ id, rerunsLeft: MAX_RERUNS - reruns - 1 });
});

// "Finish without new design": the report and the fixed site, no React site
app.post("/api/jobs/:id/finish", async (req, res) => {
  const { id } = req.params;
  await waitingJob(id, [4]);
  await start(id, { agent: 5, noDesign: true });
  res.status(202).json({ id });
});

// "Retry this agent": the agent that failed runs again, on what the earlier ones saved. No new upload.
app.post("/api/jobs/:id/retry", async (req, res) => {
  const { id } = req.params;
  const { meta, status } = await stepJob(id, "error", "Only a failed agent can be retried");
  const task = meta.task ?? { agent: status.agent };
  const used = meta.retries?.[task.agent] ?? 0; // counted per agent; "Finish without new design" counts as Agent 5
  if (used >= MAX_RETRIES) throw new HttpError(409, `This agent has been retried ${MAX_RETRIES} times, the most for one job. Upload the site again to start over.`);
  await start(id, task, { retries: { ...meta.retries, [task.agent]: used + 1 } });
  res.status(202).json({ id, agent: task.noDesign ? 4 : task.agent, retriesLeft: MAX_RETRIES - used - 1 });
});

// Only a draft (never analysed) can be deleted one at a time; used when another file is chosen.
app.delete("/api/jobs/:id", async (req, res) => {
  requireLocal(req);
  const { status } = await readJob(req.params.id);
  if (status?.state !== "draft") throw new HttpError(409, "Only an upload that has not been analysed can be deleted");
  if (previewRun?.id === req.params.id) previewRun.child.kill();
  fs.rmSync(jobDir(req.params.id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  res.json({ deleted: 1 });
});

// ---- rebuild a finished job with the other template -----------------------------------------------------------
app.post("/api/jobs/:id/rebuild", express.json(), async (req, res, next) => {
  const { id } = req.params;
  const job = await readJob(id);
  filesGone(job);
  const { meta, status, result } = job;
  if (status?.state !== "done" || !result?.react) throw new HttpError(409, "Only a finished job with a React site can be rebuilt");
  if (current || queue.length) throw new HttpError(409, "Another job is running. Try again when it has finished.");
  const choice = chooseLook(req.body, savedChoice(meta), true);
  if (choice.error) throw new HttpError(400, choice.error);
  const dir = jobDir(id);
  current = id; // holds the queue: one build at a time
  let tail = "";
  const child = spawn(process.execPath, ["rebuild.mjs", dir, drawnBy(choice.template), choice.colours, choice.font, ...(choice.colourSet ? [JSON.stringify(choice.colourSet)] : [])], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  child.stderr.on("data", (b) => { tail = (tail + b).slice(-600); });
  child.on("error", (e) => { tail = e.message; });
  child.on("close", async (code) => {
    current = null;
    startNext();
    if (code !== 0) { console.error(`rebuild ${id} failed:`, tail); return next(new HttpError(500, "The rebuild failed. The previous React site is kept.")); }
    writeJson(path.join(dir, "meta.json"), { ...meta, ...choice });
    try {
      setStatus(id, { warnings: [...(status.warnings || []).filter((w) => !w.startsWith("React site:")), ...reactWarnings(readJobFiles(id).result.react)] });
      await saveRecord(id);
      res.json(await readJob(id));
    } catch (e) { next(e); }
  });
});

app.get("/api/jobs", async (req, res) => {
  if (db) {
    for (const id of [current, ...queue]) if (id) await saveRecord(id);
    return res.json(await db.list(req.user?.id));
  }
  const out = [];
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    const meta = readJson(path.join(JOBS, d.name, "meta.json"));
    if (!meta) continue; // not a server job (e.g. a manual test run)
    const st = readJson(path.join(JOBS, d.name, "status.json"));
    if (st?.state === "draft") continue; // uploaded, theme not chosen yet: not a job to list
    out.push({ id: d.name, name: meta.originalName, state: st?.state ?? "error", scoreBefore: st?.scoreBefore ?? null, scoreAfter: st?.scoreAfter ?? null, createdAt: meta.createdAt });
  }
  out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(out);
});

// what the template page offers: only what is shown
app.get("/api/choices", (req, res) => {
  const shown = (list, fields) => list.filter((c) => c.shown).map((c) => Object.fromEntries(fields.map((f) => [f, c[f]])));
  res.json({
    templates: shown(catalog.templates, ["key", "name", "description", "colours", "font"]),
    colours: shown(catalog.colours, ["key", "name", "primary", "secondary", "third", "onThird"]),
    fonts: shown(catalog.fonts, ["key", "name", "description"]),
  });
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
function requireLocal(req) {
  const origin = req.headers.origin;
  if (!LOOPBACK.has(req.socket.remoteAddress) || (origin && origin !== ORIGIN)) throw new HttpError(403, "Deleting jobs is only allowed from localhost");
}
app.delete("/api/jobs", async (req, res) => {
  if (!auth) requireLocal(req); // signed in: the session and the origin check above decide
  // a job that has just finished: its process is still ending, and that must not count as running
  while (running && !isActive(running.id)) await running.ended;
  // signed in: only this user's jobs, both the records and the drafts that have only a folder
  let mine = null;
  if (auth) {
    mine = new Set(await db.idsOf(req.user.id));
    for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
      if (d.isDirectory() && ID_RE.test(d.name) && await ownerOf(d.name) === req.user.id) mine.add(d.name);
    }
  }
  if (previewRun && (!mine || mine.has(previewRun.id))) previewRun.child.kill();
  let deleted = 0, kept = 0;
  const removed = new Set(), active = [];
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    const dir = path.join(JOBS, d.name);
    if (!fs.existsSync(path.join(dir, "meta.json"))) continue; // not a server job (e.g. a manual test run)
    if (mine && !mine.has(d.name)) continue;
    const st = readJson(path.join(dir, "status.json"));
    if (d.name === current || queue.includes(d.name) || (st && ACTIVE.has(st.state))) { kept++; active.push(d.name); continue; }
    fs.rmSync(dir, { recursive: true, force: true });
    removed.add(d.name);
    deleted++;
  }
  if (db) {
    if (mine) {
      const gone = [...mine].filter((id) => !active.includes(id));
      await db.remove(gone);
      for (const id of gone) removed.add(id);
    } else for (const id of await db.removeAll(active)) removed.add(id); // records whose files were already gone, too
    deleted = removed.size;
  }
  console.log(`delete all jobs: removed ${deleted}, kept ${kept} active`);
  res.json({ deleted, kept });
});

app.get("/api/jobs/:id", async (req, res) => res.json(await readJob(req.params.id)));

// Accessibility report (PDF), built from the job's own result.json. Cached in the job folder once built.
const reportBuilds = new Map();
app.get("/api/jobs/:id/download/report", async (req, res) => {
  const { id } = req.params;
  const job = await readJob(id);
  filesGone(job);
  const { meta, status, result } = job;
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
app.get("/api/jobs/:id/download/:what", async (req, res) => {
  const job = await readJob(req.params.id);
  filesGone(job);
  const { status } = job;
  if (req.params.what === "theme") throw new HttpError(404, `${GONE}: use /download/react-site`);
  const d = Object.hasOwn(DOWNLOADS, req.params.what) ? DOWNLOADS[req.params.what] : null;
  if (!d) throw new HttpError(404, "Unknown download (use react-site or fixed-site)");
  if (status?.state !== "done") throw new HttpError(409, `The job is not done yet (state: ${status?.state ?? "unknown"})`);
  const file = path.join(jobDir(req.params.id), ...d[0].split("/"));
  if (!fs.existsSync(file)) throw new HttpError(404, "File not found");
  res.download(file, d[1]);
});

const PREVIEWS = { "before.png": "before.png", "after.png": "after.png", "react.png": "react.png" };
app.get("/api/jobs/:id/preview/:name", async (req, res) => {
  filesGone(await readJob(req.params.id));
  if (req.params.name === "theme.html") throw new HttpError(404, `${GONE}: use /preview/react.png`);
  const f = Object.hasOwn(PREVIEWS, req.params.name) ? PREVIEWS[req.params.name] : null;
  if (!f) throw new HttpError(404, "Unknown preview (use before.png, after.png or react.png)");
  const file = path.join(jobDir(req.params.id), "previews", f);
  if (!fs.existsSync(file)) throw new HttpError(404, "Preview not available");
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(file);
});

// multer stops reading at the limit, so the size comes from the request length (the file plus a few hundred bytes)
const tooLarge = (req) => {
  const bytes = Number(req.headers["content-length"]);
  const size = bytes > MAX_ZIP ? `That file is ${(bytes / 1048576).toFixed(1)} MB.` : "That file is too large.";
  return `${size} The limit is ${MAX_UPLOAD_MB} MB.`;
};
app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof multer.MulterError) {
    return err.code === "LIMIT_FILE_SIZE"
      ? res.status(413).json({ error: tooLarge(req) })
      : res.status(400).json({ error: `Upload error: ${err.message}. Send one .zip in the field "file"` });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

// ---- start-up: fix interrupted jobs, clean old ones ---------------------------------------------------------------------------
async function recoverJobs() {
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name) || !fs.existsSync(path.join(JOBS, d.name, "meta.json"))) continue;
    const st = readJson(path.join(JOBS, d.name, "status.json"));
    if (!st || ACTIVE.has(st.state)) {
      setStatus(d.name, { state: "error", error: "Server restarted" });
      await saveRecord(d.name);
    }
  }
}
// records whose folder is gone, however it went: keep them, and say when the files went
async function recordRemovedFiles() {
  if (!db) return;
  for (const row of await db.withFiles()) {
    if (row.id === current || queue.includes(row.id) || fs.existsSync(path.join(JOBS, row.id))) continue;
    if (ACTIVE.has(row.status)) await db.interrupted(row.id, row.progress);
    else if (row.status === "waiting") await db.interrupted(row.id, row.progress, "The files were deleted before the job was finished");
    await db.markFilesRemoved(row.id);
  }
}
async function cleanup() {
  for (const d of fs.readdirSync(JOBS, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID_RE.test(d.name) || d.name === current || queue.includes(d.name)) continue;
    const dir = path.join(JOBS, d.name);
    const st = readJson(path.join(dir, "status.json"));
    if (st && ACTIVE.has(st.state)) continue;
    // 24 hours after upload; a step-by-step job, 24 hours after its last action (an agent ending, or the user asking)
    const meta = readJson(path.join(dir, "meta.json"));
    let since = Date.parse(meta?.createdAt) || fs.statSync(dir).mtimeMs;
    if (meta?.mode === "steps") since = Math.max(since, Date.parse(meta.lastActionAt) || 0, Date.parse(st?.updatedAt) || 0);
    if (Date.now() - since > MAX_AGE_MS) {
      await saveRecord(d.name); // the record stays after the files
      fs.rmSync(dir, { recursive: true, force: true });
      console.log(`cleanup: removed job ${d.name} (older than 24 h)`);
    }
  }
  try { await recordRemovedFiles(); }
  catch (e) { console.error("cleanup: could not update the records:", e.message); }
  try { await auth?.removeExpired(); }
  catch (e) { console.error("cleanup: could not remove expired sessions:", e.message); }
}
await recoverJobs();
await cleanup();
fs.rmSync(path.join(JOBS, "_previews"), { recursive: true, force: true }); // left by an earlier version
setInterval(() => cleanup().catch((e) => console.error("cleanup failed:", e.message)), 60 * 60 * 1000).unref();

if (fixEnabled() && !keyConfigured()) {
  console.error("WARNING: fix agents are ON but ANTHROPIC_API_KEY is not set. Jobs will fail until you add it to .env or start with SKIP_FIX=1.");
}
app.listen(PORT, () => console.log(`Accessibility API on http://localhost:${PORT}  (jobs in ${JOBS}${process.env.SKIP_FIX === "1" ? ", SKIP_FIX=1: no fix agents" : ""}${db ? ", job records in the database" : ""}${auth ? ", sign-in on" : ""})`));
