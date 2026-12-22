// npm run test:sites -> loops tests/sites/*.zip, runs the React-site step on each (no AI), prints one row per site.
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { runReact } from '../lib/agent5/react.mjs';

const SITES = path.resolve('tests/sites');
const OUT = path.resolve('tests/.out');
fs.rmSync(OUT, { recursive: true, force: true });
const zips = fs.readdirSync(SITES).filter((f) => f.endsWith('.zip')).sort((a, b) => (a.startsWith('prototype') ? -1 : b.startsWith('prototype') ? 1 : a.localeCompare(b)));
const rows = [];
const clicks = [];
for (const z of zips) {
  const name = z.replace(/\.zip$/, '');
  const dir = path.join(OUT, name);
  const upload = path.join(dir, 'upload');
  new AdmZip(path.join(SITES, z)).extractAllTo(upload, true);
  const html = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.html?$/i.test(e.name) && html.push(path.relative(upload, path.join(d, e.name)))));
  walk(upload);
  const entry = html.includes('index.html') ? 'index.html' : html.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length)[0];
  process.stderr.write(`running ${name} ...\n`);
  try {
    const { react: r, ok } = await runReact({ fixedDir: upload, entry, jobDir: dir, skipAi: true, previewPath: path.join(dir, 'react.png') });
    const s = r.sections;
    if (r.stopReason) process.stderr.write(`  ${name}: ${r.stopReason}\n`);
    for (const c of r.navClicks) clicks.push({ site: name, ...c });
    for (const d of r.deadLinks) clicks.push({ site: name, where: d.where, label: d.label, href: d.href, target: 'plain text', happened: d.reason });
    rows.push({ site: name, template: r.template, sections: `${s.hero + s.section + s.other} (${s.hero}h/${s.section}s/${s.other}o)`, raw: r.rawCount, other: r.otherContentCount, score: `${r.scoreFixedSite} -> ${r.scoreReact}`, kept: r.contentKeptPct == null ? '-' : `${r.contentKeptPct}%`, visible: r.checks.visibility || '-', links: r.checks.links || '-', nav: r.checks.activeNav || '-', forms: r.checks.forms || '-', markup: r.checks.markup || '-', result: ok ? 'PASS' : `FAIL (build ${r.checks.build}, a11y ${r.checks.accessibility}, content ${r.checks.content})` });
  } catch (e) {
    rows.push({ site: name, template: '-', sections: '-', raw: '-', other: '-', score: '-', kept: '-', result: `FAIL (${String(e.message).slice(0, 80)})` });
  }
}
const cols = [['site', 'site'], ['template', 'template'], ['sections', 'sections'], ['raw', 'rawCount'], ['other', 'otherContent'], ['score', 'score before->after'], ['kept', 'content kept'], ['visible', 'text visible'], ['links', 'links'], ['nav', 'active link'], ['forms', 'forms'], ['markup', 'images/tables'], ['result', 'result']];
const w = cols.map(([k, h]) => Math.max(h.length, ...rows.map((r) => String(r[k]).length)));
const line = (cells) => cells.map((c, i) => String(c).padEnd(w[i])).join(' | ');
console.log(line(cols.map((c) => c[1])));
console.log(w.map((n) => '-'.repeat(n)).join('-|-'));
rows.forEach((r) => console.log(line(cols.map(([k]) => r[k]))));
console.log('\nClick list (header links clicked in dist; "plain text" = was dead, no longer a link)');
for (const c of clicks) console.log(`${c.site} | ${c.where} | ${c.label || '(image)'} | href ${c.href || '(empty)'} | target ${c.target} | ${c.happened}`);
const formsOk = await (await import('./forms-raw.mjs')).run(path.join(OUT, 'form-site'));
process.exit(rows.every((r) => r.result === 'PASS') && formsOk ? 0 : 1);
