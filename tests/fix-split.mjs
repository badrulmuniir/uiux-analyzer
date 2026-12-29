// npm run test:fix -> Agent 3 (apply the fixes) and Agent 4 (judge them) as separate halves, and a full job with
// fake fixes. No Claude API calls: ARCWISE_TEST_EDITS stands in for the model and no key is passed on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyEdits, judge, validate } from '../validator.mjs';
import { improveAll } from '../improver.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-fix-'));
let failed = 0;
const ok = (name, pass, extra = '') => { if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); };

const HTML = '<!doctype html><html><head><title>Shop</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Shop</h1><img src="a.png"><button></button></main></body></html>';
const EDITS = [
  { file: 'index.html', find: '<html>', replace: '<html lang="en">' },
  { file: 'index.html', find: '<img src="a.png">', replace: '<img src="a.png" alt="Shop front">' },
  { file: 'index.html', find: '<button></button>', replace: '<button type="button">Order</button>' },
  { file: 'index.html', find: 'not in the page', replace: 'x' },
];
const make = (name, html = HTML) => {
  const dir = path.join(TMP, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  return dir;
};

try {
  const src = make('src');
  const cand = path.join(TMP, 'cand');
  const results = applyEdits(EDITS, src, cand);
  ok('apply: the good edits are applied, the bad one is rejected', results.filter((r) => r.applied).length === 3 && results.at(-1).applied === false);
  ok('apply: the copy is changed, the original is not', /alt="Shop front"/.test(fs.readFileSync(path.join(cand, 'index.html'), 'utf8')) && fs.readFileSync(path.join(src, 'index.html'), 'utf8') === HTML);
  const j = judge(src, 'index.html', cand);
  ok('judge: the score went up and the fix is accepted', j.accepted && j.scoreAfter > j.scoreBefore, `${j.scoreBefore} -> ${j.scoreAfter}`);
  const v = validate(EDITS, src, 'index.html', path.join(TMP, 'cand2'));
  ok('validate() gives the same answer as the two halves', v.accepted === j.accepted && v.scoreBefore === j.scoreBefore && v.scoreAfter === j.scoreAfter && v.editResults.length === 4);
  const none = validate([], src, 'index.html', path.join(TMP, 'cand3'));
  ok('no edits: rejected', !none.accepted && /did not improve/.test(none.reason), none.reason);

  const fake = path.join(TMP, 'edits.json');
  fs.writeFileSync(fake, JSON.stringify({ attempts: [[], EDITS] }));
  process.env.ARCWISE_TEST_EDITS = fake;
  delete process.env.ANTHROPIC_API_KEY;
  const first = await improveAll([], {});
  const second = await improveAll([], {});
  const third = await improveAll([], {});
  ok('fake fixes: one list per attempt, the last repeats', first.edits.length === 0 && second.edits.length === 4 && third.edits.length === 4);

  // a whole job with the fix agents on, as the server runs it
  fs.writeFileSync(fake, JSON.stringify({ edits: EDITS }));
  const job = make('job/upload');
  const workdir = path.dirname(job);
  const r = spawnSync(process.execPath, ['e2e.mjs', '--workdir', workdir, '--input', path.join(job, 'index.html')], {
    encoding: 'utf8', env: { ...process.env, ANTHROPIC_API_KEY: '', ARCWISE_TEST_EDITS: fake }, timeout: 600000,
  });
  ok('job ends', r.status === 0, (r.stderr || r.stdout).slice(-200));
  const result = JSON.parse(fs.readFileSync(path.join(workdir, 'result.json'), 'utf8'));
  ok('job: the fix is accepted on attempt 1', result.fixAccepted === true && result.attempts === 1 && result.scoreAfter > result.scoreBefore && result.fixedSiteIsOriginal === false, `${result.scoreBefore} -> ${result.scoreAfter}`);
  ok('job: there is an "After fix" picture', fs.existsSync(path.join(workdir, 'previews', 'after.png')));
  ok('no API call was made', !/api\.anthropic|authentication_error/i.test(r.stdout + r.stderr) && /TEST: fixes come from/.test(r.stdout + r.stderr));
} catch (e) {
  ok('test run', false, e.stack.slice(0, 500));
}
fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
