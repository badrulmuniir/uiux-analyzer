// Rebuild a finished job's React site with the other template. Uses the pages the job already fixed: no fix agents.
// Usage: node rebuild.mjs <jobDir> <minimal|sidebar>. The old React site is kept if the new one does not build.
import fs from "node:fs";
import path from "node:path";
import { runReact } from "./lib/agent5/react.mjs";
import { writeJsonAtomic, zipFolder } from "./jobkit.mjs";

const [, , dirArg, template] = process.argv;
const dir = path.resolve(dirArg);
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const meta = read("meta.json");
const result = read("result.json");

const original = result.fixedSiteIsOriginal ? path.join(dir, "upload", path.dirname(meta.entry)) : path.join(dir, "candidate");
const work = path.join(dir, "rebuild");
fs.rmSync(work, { recursive: true, force: true });
const { react } = await runReact({
  fixedDir: original, entry: path.basename(meta.entry), jobDir: work, template,
  skipAi: !result.react?.aiUsed, previewPath: path.join(work, "react.png"),
});
if (!fs.existsSync(path.join(work, "react-site", "dist", "index.html"))) {
  console.error(react.stopReason || "The React site did not build");
  process.exit(1);
}

fs.rmSync(path.join(dir, "react-site"), { recursive: true, force: true });
fs.renameSync(path.join(work, "react-site"), path.join(dir, "react-site"));
zipFolder(path.join(dir, "react-site"), path.join(dir, "react-site.zip"));
if (fs.existsSync(path.join(work, "react.png"))) fs.copyFileSync(path.join(work, "react.png"), path.join(dir, "previews", "react.png"));
writeJsonAtomic(path.join(dir, "result.json"), { ...result, react: { ...react, rebuiltAt: new Date().toISOString() }, reactZip: result.reactZip || "react-site.zip" });
fs.rmSync(path.join(dir, "report.pdf"), { force: true }); // cached: it names the old template
fs.rmSync(work, { recursive: true, force: true });
