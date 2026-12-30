// Make a finished job's React site again: another theme, or Retry after a failed step. Uses the pages the job
// already fixed: no fix agents. Usage: node rebuild.mjs <jobDir> <floatbar|sidebar|bigname> [colours] [font]. A working site is never
// replaced by a failed one.
import fs from "node:fs";
import path from "node:path";
import { reactStep } from "./lib/agent5/outcome.mjs";
import { writeJsonAtomic, zipFolder } from "./jobkit.mjs";
import { scoreSite } from "./lib/agent5/site-score.mjs";

const [, , dirArg, template, colours, font, colourSet] = process.argv;
const dir = path.resolve(dirArg);
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const meta = read("meta.json");
const result = read("result.json");
const hadFailed = result.react?.checks?.build !== "pass";

const original = result.fixedSiteIsOriginal ? path.join(dir, "upload", path.dirname(meta.entry)) : path.join(dir, "candidate");
const work = path.join(dir, "rebuild");
fs.rmSync(work, { recursive: true, force: true });
const react = await reactStep({
  fixedDir: original, entry: path.basename(meta.entry), jobDir: work, template, look: { colours, font, colourSet: colourSet && JSON.parse(colourSet) },
  skipAi: result.react?.failReason ? result.fixSkipped : !result.react?.aiUsed, previewPath: path.join(work, "react.png"),
});
if (react.failReason && !hadFailed) {
  console.error(react.failReason);
  process.exit(1);
}

let reactZip = null;
if (!react.failReason) {
  fs.rmSync(path.join(dir, "react-site"), { recursive: true, force: true });
  fs.renameSync(path.join(work, "react-site"), path.join(dir, "react-site"));
  zipFolder(path.join(dir, "react-site"), path.join(dir, "react-site.zip"));
  reactZip = "react-site.zip";
  if (fs.existsSync(path.join(work, "react.png"))) fs.copyFileSync(path.join(work, "react.png"), path.join(dir, "previews", "react.png"));
}
// the "React site" score belongs to the site: a new site is checked again, no site has no number
const siteScore = react.failReason ? { reactScore: null, reactProblems: null, reactIssues: [], reactPages: [] } : await scoreSite(path.join(dir, "react-site", "dist"));
const { reactScoreError, ...kept } = result;
writeJsonAtomic(path.join(dir, "result.json"), { ...kept, ...siteScore, react: { ...react, rebuiltAt: new Date().toISOString() }, reactZip });
fs.rmSync(path.join(dir, "report.pdf"), { force: true }); // cached: it names the old result
fs.rmSync(work, { recursive: true, force: true });
