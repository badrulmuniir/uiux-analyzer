// One agent of a step-by-step job. Agent 5 and "Finish without new design" are e2e.mjs --from-agents.
// Usage: node agent.mjs <1|2|3|4> --workdir <jobDir> --input <entry html> [--skip-fix]
//   1 analyse (every page, for display; the score stays on the entry page), 2 score, 3 fix (writes candidate/),
//   4 validate (and try again, up to 3 attempts). Ends with status "waiting".
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { parseJobArgs, StatusWriter, writeJsonAtomic } from './jobkit.mjs';
import { evaluate, runAnalyzer } from './evaluate.mjs';
import { improveAll } from './improver.mjs';
import { applyEdits, judge } from './validator.mjs';
import { screenshot } from './preview.mjs';
import { listFiles, MAX_ATTEMPTS } from './pipeline.mjs';
import { ids, issueDetail, readAgent, writeAgent } from './lib/agent-state.mjs';

const MAX_OTHER_PAGES = 20; // Agent 1 looks at this many pages beside the entry page

const job = parseJobArgs(process.argv.slice(2));
const agent = Number(job.rest.find((a) => !a.startsWith('--')));
const skipFix = job.rest.includes('--skip-fix');
const { workdir } = job;
if (!workdir || !job.input || ![1, 2, 3, 4].includes(agent)) {
  console.error('Usage: node agent.mjs <1|2|3|4> --workdir <jobDir> --input <entry html> [--skip-fix]');
  process.exit(2);
}
const entry = path.basename(job.input);
const original = job.paths.original;
const candidate = job.paths.candidate;
const before = path.join(job.paths.previews, 'before.png');
const after = path.join(job.paths.previews, 'after.png');

const status = new StatusWriter(workdir);
try { Object.assign(status.s, JSON.parse(fs.readFileSync(path.join(workdir, 'status.json'), 'utf8'))); } catch {}
// line: which of the agent's three run lines is being worked on (0 to 2)
const say = (line) => status.set({ line });

const siteFiles = () => {
  const root = path.resolve(original);
  return Object.fromEntries(listFiles(root).map((f) => [path.relative(root, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')]));
};
const shot = async (dir, file, warning) => {
  try { await screenshot(dir, entry, file); }
  catch (e) { console.log(`screenshot failed: ${e.message}`); status.warn(warning); }
};
const pagesOf = (dir, at = '') => fs.readdirSync(path.join(dir, at), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? pagesOf(dir, `${at}${e.name}/`) : /\.html?$/i.test(e.name) ? [at + e.name] : []))
  .sort();
const elements = (issues) => issues.reduce((n, i) => n + (i.nodes?.length ?? 0), 0);

// result.json so far: the same names as the finished one, with "partial": true. e2e.mjs writes the whole file later.
function partial() {
  const one = readAgent(workdir, 1);
  const two = readAgent(workdir, 2) ?? (one && { issues: evaluate(one.issues).issues, score: null }); // after Agent 1: no score yet
  if (!two) return;
  const four = readAgent(workdir, 4);
  const fixedCopy = !skipFix && readAgent(workdir, 3) && !readAgent(workdir, 3).skipped && fs.existsSync(path.join(candidate, entry));
  const afterIssues = fixedCopy ? evaluate(runAnalyzer(path.join(candidate, entry))).issues : null;
  const found = ids(two.issues);
  const left = afterIssues ? ids(afterIssues) : found;
  writeJsonAtomic(path.join(workdir, 'result.json'), {
    partial: true,
    pageCount: one.pages.length + one.pagesNotChecked,
    scoreBefore: two.score,
    scoreAfter: four && !four.skipped ? four.scoreAfter : null,
    fixSkipped: skipFix,
    fixAccepted: four ? (four.skipped === 'nothing' ? true : four.skipped ? null : four.accepted) : null,
    attempts: four?.attempts ?? (fixedCopy ? 1 : 0),
    issuesFound: found.length,
    issuesFixed: found.filter((id) => !left.includes(id)),
    issuesRemaining: left,
    issues: issueDetail(two.issues, afterIssues),
    fixedSiteIsOriginal: !(four?.accepted === true),
    fixReason: four?.accepted === false ? four.reason : null, // why Agent 4 said no
    warnings: status.s.warnings,
  });
}

const run = {
  async 1() {
    say(0);
    const src = path.dirname(path.resolve(job.input));
    if (workdir === src || workdir.startsWith(src + path.sep)) throw new Error('the workdir must not be inside the uploaded site folder');
    fs.cpSync(src, original, { recursive: true });
    say(1);
    const issues = runAnalyzer(path.join(original, entry));
    const pages = [{ name: entry, problems: elements(issues), issues }];
    const others = pagesOf(original).filter((p) => p !== entry);
    for (const name of others.slice(0, MAX_OTHER_PAGES)) {
      try {
        const found = runAnalyzer(path.join(original, ...name.split('/')));
        pages.push({ name, problems: elements(found), issues: found });
      } catch (e) { // another page never fails the job: it has no number
        console.log(`could not check ${name}: ${e.message}`);
        pages.push({ name, problems: null, issues: null });
      }
    }
    say(2);
    await shot(original, before, 'Before/after screenshots could not be created');
    writeAgent(workdir, 1, { entry, issues, pages, pagesNotChecked: Math.max(others.length - MAX_OTHER_PAGES, 0) });
    status.set({ issuesFound: ids(issues).length });
    partial();
  },

  async 2() {
    say(0);
    const one = readAgent(workdir, 1);
    say(1);
    const { score, issues } = evaluate(one.issues);
    say(2);
    writeAgent(workdir, 2, { score, issues });
    status.set({ scoreBefore: score, issuesFound: ids(issues).length });
    if (skipFix) status.warn('Fix skipped (--skip-fix): the React site is built from the original site');
    partial();
  },

  async 3() {
    const { issues } = readAgent(workdir, 2);
    fs.rmSync(candidate, { recursive: true, force: true });
    fs.rmSync(after, { force: true });
    const skipped = skipFix ? 'off' : issues.length === 0 ? 'nothing' : null;
    if (skipped) { writeAgent(workdir, 3, { skipped }); partial(); return; }
    say(0);
    const { edits } = await improveAll(issues, siteFiles(), '');
    say(2);
    const editResults = applyEdits(edits, original, candidate);
    await shot(candidate, after, 'Before/after screenshots could not be created');
    writeAgent(workdir, 3, { edits, editResults });
    status.set({ attempts: 1 });
    partial();
  },

  async 4() {
    const { issues } = readAgent(workdir, 2);
    const three = readAgent(workdir, 3);
    if (three.skipped) { writeAgent(workdir, 4, { skipped: three.skipped }); partial(); return; }
    say(0);
    let r = judge(original, entry, candidate);
    let attempts = 1;
    const log = [{ attempt: attempts, accepted: r.accepted, scoreAfter: r.scoreAfter, reason: r.reason }];
    while (!r.accepted && attempts < MAX_ATTEMPTS) {
      say(1);
      const { edits } = await improveAll(issues, siteFiles(), r.reason);
      attempts++;
      applyEdits(edits, original, candidate);
      r = judge(original, entry, candidate);
      log.push({ attempt: attempts, accepted: r.accepted, scoreAfter: r.scoreAfter, reason: r.reason });
    }
    say(2);
    if (r.accepted) await shot(candidate, after, 'Before/after screenshots could not be created');
    else {
      fs.rmSync(after, { force: true }); // a rejected copy is not shown as "After fix"
      status.warn('No accessibility fix was accepted; the React site is built from the original site');
    }
    writeAgent(workdir, 4, { accepted: r.accepted, scoreBefore: r.scoreBefore, scoreAfter: r.scoreAfter, reason: r.reason, attempts, log });
    status.set({ scoreAfter: r.scoreAfter, attempts });
    partial();
  },
};

const STEP = { 1: 2, 2: 2, 3: 3, 4: 4 }; // the step numbers of a full run, so progress reads the same
try {
  status.set({ state: 'running', agent, line: 0, step: STEP[agent], stepName: `agent ${agent}`, error: null });
  await run[agent]();
  status.set({ state: 'waiting', line: null });
} catch (e) {
  console.error(e.stack || e.message);
  status.error(e.message);
  process.exit(1);
}
