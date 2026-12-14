// Shared helpers so every script can run per job:
//   parseJobArgs(argv)  -> { workdir, input, rest, paths }   (--workdir <dir> | --workdir=<dir>, --input <file>)
//   StatusWriter        -> atomic status.json (temp file + rename), a no-op when there is no workdir
//   zipFolder           -> zip a folder (adm-zip), skipping node_modules/.git
// Without --workdir everything stays in the current folders (candidate/, generated/, previews/).
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";

const VALUE_FLAGS = ["--workdir", "--input"];

export function parseJobArgs(argv) {
  const out = { workdir: null, input: null, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const flag = VALUE_FLAGS.find((f) => a === f || a.startsWith(f + "="));
    if (!flag) { out.rest.push(a); continue; }
    let v = a.includes("=") ? a.slice(flag.length + 1) : argv[++i];
    if (!v || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    out[flag.slice(2)] = v;
  }
  if (out.workdir) out.workdir = path.resolve(out.workdir);
  out.paths = jobPaths(out.workdir);
  return out;
}

// Output locations: inside the workdir for a job, the old folders otherwise.
export function jobPaths(workdir) {
  const base = (d) => (workdir ? path.join(workdir, d) : path.resolve(d));
  return {
    workdir,
    original: workdir ? path.join(workdir, "original") : null,
    candidate: base("candidate"),
    generated: base("generated"),
    previews: base("previews"),
    reports: workdir ? path.join(workdir, "reports") : path.resolve("reports"),
  };
}

export function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  // atomic replace: a reader never sees a half-written file. On Windows the rename can fail for a moment
  // (EPERM/EBUSY) while a reader, antivirus or indexer has the target open, so retry briefly.
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (e) {
      if (i >= 40 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) {
        try { fs.rmSync(tmp, { force: true }); } catch {}
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

export const STEPS = ["upload", "analyze", "fix", "validate", "structure", "theme", "theme-checks"];

export class StatusWriter {
  constructor(workdir) {
    this.file = workdir ? path.join(workdir, "status.json") : null;
    this.s = {
      state: "running", step: 0, stepName: "starting",
      scoreBefore: null, scoreAfter: null, issuesFound: null, issuesFixed: null,
      attempts: null, error: null, warnings: [], updatedAt: null,
    };
  }
  set(patch = {}) {
    Object.assign(this.s, patch);
    if (patch.step && !patch.stepName) this.s.stepName = STEPS[patch.step - 1];
    this.s.updatedAt = new Date().toISOString();
    if (this.file) {
      writeJsonAtomic(this.file, this.s);
      // one line per write, so a run can be replayed step by step (reports/status-history.jsonl)
      const hist = path.join(path.dirname(this.file), "reports", "status-history.jsonl");
      fs.mkdirSync(path.dirname(hist), { recursive: true });
      fs.appendFileSync(hist, JSON.stringify(this.s) + "\n");
    }
  }
  warn(msg) {
    if (!this.s.warnings.includes(msg)) this.set({ warnings: [...this.s.warnings, msg] });
  }
  done() { this.set({ state: "done", error: null }); }
  error(message) {
    this.set({ state: "error", error: String(message).split("\n")[0].slice(0, 300) });
  }
}

export function zipFolder(srcDir, zipPath, { topDir = "" } = {}) {
  const zip = new AdmZip();
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === ".git") continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, path.posix.join(rel, e.name));
      else zip.addLocalFile(p, path.posix.join(topDir, rel));
    }
  };
  walk(srcDir, "");
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  zip.writeZip(zipPath);
  return zipPath;
}
