// npm run test:agents -> a job run one agent at a time (agent.mjs, then e2e.mjs --from-agents) ends with the same
// result as a full run. Fake fixes (ARCWISE_TEST_EDITS): no Claude API calls.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-agents-'));
let failed = 0;
const ok = (name, pass, extra = '') => { if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); };

const page = (head, body) => `<!doctype html><html>${head}<body><main>${body}</main></body></html>`;
const HEAD = '<head><title>Shop</title><meta name="viewport" content="width=device-width"></head>';
const BAD = page(HEAD, '<h1>Shop</h1><p>Fresh bread every day.</p><img src="a.png"><button></button><a href="menu.html">Menu</a>');
const MENU = page(HEAD, '<h1>Menu</h1><img src="b.png">');
const EDITS = [
  { file: 'index.html', find: '<html>', replace: '<html lang="en">' },
  { file: 'index.html', find: '<img src="a.png">', replace: '<img src="a.png" alt="Shop front">' },
  { file: 'index.html', find: '<button></button>', replace: '<button type="button">Order</button>' },
];
const GOOD = page('<head><title>Fine</title><meta name="viewport" content="width=device-width"><style>body{line-height:1.5}</style></head>', '<h1>Fine</h1><p>Nothing to fix here.</p>').replace('<html>', '<html lang="en">');

function makeJob(name, html) {
  const workdir = path.join(TMP, name);
  const upload = path.join(workdir, 'upload');
  fs.mkdirSync(upload, { recursive: true });
  fs.writeFileSync(path.join(upload, 'index.html'), html);
  fs.writeFileSync(path.join(upload, 'menu.html'), MENU);
  return { workdir, input: path.join(upload, 'index.html') };
}
const fake = (name, data) => {
  const file = path.join(TMP, `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(data));
  return file;
};
const run = (job, edits, script, ...args) => {
  const r = spawnSync(process.execPath, [script, ...args, '--workdir', job.workdir, '--input', job.input], {
    encoding: 'utf8', env: { ...process.env, ANTHROPIC_API_KEY: '', ARCWISE_TEST_EDITS: edits }, timeout: 600000,
  });
  if (r.status !== 0) throw new Error(`${script} ${args.join(' ')}: ${(r.stderr || r.stdout).slice(-600)}`);
  return r;
};
const read = (job, f) => JSON.parse(fs.readFileSync(path.join(job.workdir, f), 'utf8'));
const has = (job, f) => fs.existsSync(path.join(job.workdir, f));
// what may differ between two runs of the same site: times, and the folder the React build was made in
const comparable = (r) => {
  const { finishedAt, react, staticPreview, ...rest } = r;
  return { ...rest, react: react && { template: react.template, checks: react.checks, sections: react.sections, contentKeptPct: react.contentKeptPct, scoreReact: react.scoreReact, scoreFixedSite: react.scoreFixedSite } };
};
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join();

// Agents 1 to 4, checking what each leaves, then Agent 5
function steps(job, edits, extra = [], each = () => {}) {
  for (const n of [1, 2, 3, 4]) {
    run(job, edits, 'agent.mjs', String(n), ...extra);
    const st = read(job, 'status.json');
    ok(`agent ${n}: ends waiting`, st.state === 'waiting' && st.agent === n, `${st.state} ${st.agent}`);
    each(n);
  }
}

try {
  // ---- a fix that is accepted
  const edits = fake('good', { edits: EDITS });
  const full = makeJob('full', BAD);
  run(full, edits, 'e2e.mjs');
  const one = makeJob('steps', BAD);
  steps(one, edits, [], (n) => {
    if (n === 1) {
      const a = read(one, 'agents/1.json');
      ok('agent 1: every page is looked at, the entry first', a.pages.map((p) => p.name).join() === 'index.html,menu.html' && a.pages.every((p) => p.problems > 0) && a.issues.every((i) => !i.page), a.pages.map((p) => `${p.name}:${p.problems}`).join());
      ok('agent 1: the original is pictured, the problems are listed, nothing is scored yet', has(one, 'previews/before.png') && read(one, 'result.json').scoreBefore === null && read(one, 'result.json').issues.length > 0 && !has(one, 'candidate'));
    }
    if (n === 2) ok('agent 2: a partial result with the score', read(one, 'result.json').partial === true && read(one, 'result.json').scoreBefore < 100 && read(one, 'result.json').scoreAfter === null);
    if (n === 3) ok('agent 3: a fixed copy and its picture, not judged yet', has(one, 'candidate/index.html') && has(one, 'previews/after.png') && read(one, 'result.json').fixAccepted === null);
    if (n === 4) ok('agent 4: accepted on attempt 1', read(one, 'agents/4.json').accepted === true && read(one, 'result.json').fixAccepted === true && read(one, 'result.json').attempts === 1);
  });
  run(one, edits, 'e2e.mjs', '--from-agents');
  const [a, b] = [comparable(read(full, 'result.json')), comparable(read(one, 'result.json'))];
  ok('Agent 5: the same result as a full run', JSON.stringify(a) === JSON.stringify(b), diff(a, b));
  ok('Agent 5: done, with the React site', read(one, 'status.json').state === 'done' && has(one, 'react-site.zip') && has(one, 'fixed-site.zip') && !read(one, 'result.json').partial);

  // ---- "Finish without new design"
  const plain = makeJob('finish', BAD);
  steps(plain, edits);
  run(plain, edits, 'e2e.mjs', '--from-agents', '--no-design');
  const p = read(plain, 'result.json');
  ok('finish: done, fixed site, no React site', read(plain, 'status.json').state === 'done' && read(plain, 'status.json').agent === 4 && p.react === null && p.reactZip === null && p.noDesign === true && !('reactScore' in p) && has(plain, 'fixed-site.zip') && !has(plain, 'react-site') && p.fixAccepted === true);

  // ---- no fix is good enough: three attempts inside Agent 4
  const rejected = makeJob('rejected', BAD);
  const empty = fake('none', { edits: [] });
  steps(rejected, empty);
  const four = read(rejected, 'agents/4.json');
  ok('rejected: three attempts, not accepted', four.accepted === false && four.attempts === 3 && four.log.length === 3, `${four.attempts}`);
  ok('rejected: no "After fix" picture, and a warning', !has(rejected, 'previews/after.png') && read(rejected, 'status.json').warnings.some((w) => w.startsWith('No accessibility fix was accepted')));
  run(rejected, empty, 'e2e.mjs', '--from-agents');
  const rj = read(rejected, 'result.json');
  ok('rejected: Agent 5 builds from the original', rj.fixAccepted === false && rj.fixedSiteIsOriginal === true && rj.attempts === 3 && !!rj.react && rj.warnings.some((w) => w.startsWith('No accessibility fix was accepted')));

  // ---- a second attempt that works
  const second = makeJob('second', BAD);
  const two = fake('second', { attempts: [[], EDITS] });
  steps(second, two);
  ok('second attempt: accepted on attempt 2, with its picture', read(second, 'agents/4.json').accepted === true && read(second, 'agents/4.json').attempts === 2 && has(second, 'previews/after.png'));

  // ---- nothing to fix
  const fine = makeJob('fine', GOOD);
  steps(fine, edits);
  ok('nothing to fix: Agents 3 and 4 say so', read(fine, 'agents/3.json').skipped === 'nothing' && read(fine, 'agents/4.json').skipped === 'nothing' && !has(fine, 'candidate'));
  run(fine, edits, 'e2e.mjs', '--from-agents', '--no-design');
  ok('nothing to fix: finishes', read(fine, 'result.json').fixAccepted === true && read(fine, 'result.json').issuesFound === 0 && read(fine, 'result.json').scoreBefore === 100);

  // ---- fixes off
  const off = makeJob('off', BAD);
  steps(off, edits, ['--skip-fix']);
  ok('fixes off: Agents 3 and 4 are skipped', read(off, 'agents/3.json').skipped === 'off' && !has(off, 'candidate'));
  run(off, edits, 'e2e.mjs', '--from-agents', '--skip-fix');
  ok('fixes off: React site from the original', read(off, 'result.json').fixSkipped === true && read(off, 'result.json').scoreAfter === null && !!read(off, 'result.json').react);
} catch (e) {
  ok('test run', false, e.message.slice(0, 700));
}
fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
