// node reference/evidence-scripts/run.mjs <evidence dir> <template> [site ...]
// The whole pipeline, no AI (--skip-fix), on each site; one result line per run goes to <evidence dir>/results.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import AdmZip from 'adm-zip';

const [, , E, template, ...only] = process.argv;
const zip = (n) => ({ from: `tests/sites/${n}.zip` });
const dir = (d, entry = 'index.html') => ({ from: d, entry });
const SITES = {
  'upsi-convocation': dir('testing_convo_upsi', 'Info Graduan - Istiadat Konvokesyen UPSI.html'),
  demo: dir('testing1/demo-site.html'),
  sample: dir('sample'),
  greenleaf: zip('greenleaf'),
  'sunrise-bakery-wp': zip('sunrise-bakery-wp'),
  'anchor-nav': zip('anchor-nav'),
  'form-site': zip('form-site'),
  'gallery-site': zip('gallery-site'),
  'header-links': zip('header-links'),
  'prototype-sample': zip('prototype-sample'),
  'table-site': zip('table-site'),
  bakery: dir('tests/fixtures/v3/bakery'),
  clinic: dir('tests/fixtures/v3/clinic'),
  tiny: dir('tests/fixtures/v3/tiny'),
  uni: dir('tests/fixtures/v3/uni'),
};
const mirrors = path.join(E, 'mirrors');
for (const n of fs.existsSync(mirrors) ? fs.readdirSync(mirrors) : []) SITES[n] = dir(path.join(mirrors, n));

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const name of only.length ? only : Object.keys(SITES)) {
  const site = SITES[name];
  const job = path.join(E, 'runs', `${name}--${template}`);
  const up = path.join(job, 'upload');
  fs.rmSync(job, { recursive: true, force: true });
  fs.mkdirSync(up, { recursive: true });
  if (site.from.endsWith('.zip')) new AdmZip(site.from).extractAllTo(up, true);
  else if (site.from.endsWith('.html')) fs.copyFileSync(site.from, path.join(up, 'index.html'));
  else fs.cpSync(site.from, up, { recursive: true });
  const pages = walk(up).filter((f) => /\.html?$/i.test(f)).map((f) => path.relative(up, f));
  const entry = site.entry || pages.filter((p) => path.basename(p) === 'index.html').sort((a, b) => a.length - b.length)[0];
  const began = Date.now();
  const r = spawnSync(process.execPath, ['e2e.mjs', '--workdir', job, '--input', path.join(up, entry), `--template=${template}`, '--skip-fix'],
    { encoding: 'utf8', maxBuffer: 64e6, timeout: 540000, env: { ...process.env, SKIP_FIX: '1', ANTHROPIC_API_KEY: '' } });
  const seconds = Math.round((Date.now() - began) / 1000);
  let res = null;
  try { res = JSON.parse(fs.readFileSync(path.join(job, 'result.json'), 'utf8')); } catch {}
  const row = {
    site: name, template, pages: pages.length, converted: res?.reactPages?.length ?? 0, entry,
    before: res?.scoreBefore ?? null, react: res?.reactScore ?? null, left: res?.reactProblems ?? null,
    rules: (res?.reactIssues || []).map((i) => `${i.id} x${i.nodes}`), beforeRules: res?.issuesRemaining || [],
    kept: res?.react?.contentKeptPct ?? null, checks: res?.react?.checks ?? null, seconds,
    error: res ? res.react?.failReason || (res.react?.checks?.content === 'fail' || res.react?.checks?.accessibility === 'fail' ? res.react.stopReason || 'a React site check failed' : null) : `no result: ${`${r.stdout}${r.stderr}`.trim().split('\n').slice(-3).join(' ').slice(0, 300)}`,
    stopReason: res?.react?.stopReason ?? null,
    misses: (res?.react?.contentFailures || []).slice(0, 5).map((f) => `${f.kind} "${f.text}": ${f.why}`),
  };
  fs.appendFileSync(path.join(E, 'results.jsonl'), `${JSON.stringify(row)}\n`);
  console.log(`${name} [${template}] before ${row.before} react ${row.react} left ${row.left} kept ${row.kept}% ${seconds}s ${row.error ? `ERROR ${row.error.slice(0, 160)}` : ''}`);
}
