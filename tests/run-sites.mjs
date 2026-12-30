// npm run test:sites -> every tests/sites/*.zip with every template (React-site step only, no AI).
// Screenshots: tests/.out/<site>/<template>.png and <template>-phone.png. Header link clicks: tests/.out/clicks.txt
// One site or template only: node tests/run-sites.mjs greenleaf sidebar
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { runReact } from '../lib/agent5/react.mjs';

const TEMPLATES = ['floatbar', 'sidebar', 'bigname'];
const SITES = path.resolve('tests/sites');
const OUT = path.resolve('tests/.out');
const only = process.argv.slice(2);
const pick = (all) => (all.some((x) => only.includes(x)) ? all.filter((x) => only.includes(x)) : all);
const sites = pick(fs.readdirSync(SITES).filter((f) => f.endsWith('.zip')).map((f) => f.slice(0, -4)).sort());
const templates = pick(TEMPLATES);
if (!only.length) fs.rmSync(OUT, { recursive: true, force: true });

const rows = [], clicks = [], reasons = [];
for (const name of sites) {
  const upload = path.join(OUT, name, 'upload');
  fs.rmSync(upload, { recursive: true, force: true });
  new AdmZip(path.join(SITES, `${name}.zip`)).extractAllTo(upload, true);
  const html = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.html?$/i.test(e.name) && html.push(path.relative(upload, path.join(d, e.name)))));
  walk(upload);
  const entry = html.includes('index.html') ? 'index.html' : html.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length)[0];
  for (const template of templates) {
    process.stderr.write(`running ${name} (${template}) ...\n`);
    try {
      const { react: r, ok } = await runReact({ fixedDir: upload, entry, template, jobDir: path.join(OUT, name, template), skipAi: true, previewPath: path.join(OUT, name, `${template}.png`), phonePreviewPath: path.join(OUT, name, `${template}-phone.png`) });
      for (const c of r.navClicks) clicks.push(`${name} | ${template} | ${c.where} | ${c.label} | ${c.href} | ${c.happened}`);
      if (!ok) reasons.push(`${name} (${template}): ${r.stopReason || `accessibility ${r.scoreFixedSite} -> ${r.scoreReact}`}`);
      rows.push([name, template, `${r.scoreFixedSite} -> ${r.scoreReact}`, r.contentKeptPct == null ? '-' : `${r.contentKeptPct}%`, ok ? 'PASS' : 'FAIL']);
    } catch (e) {
      reasons.push(`${name} (${template}): ${String(e.message).slice(0, 200)}`);
      rows.push([name, template, '-', '-', 'FAIL']);
    }
  }
}
fs.writeFileSync(path.join(OUT, 'clicks.txt'), clicks.join('\n') + '\n');
const head = ['site', 'template', 'score before->after', 'content kept', 'result'];
const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
const line = (cells) => cells.map((c, i) => c.padEnd(w[i])).join(' | ');
console.log(line(head));
console.log(w.map((n) => '-'.repeat(n)).join('-|-'));
rows.forEach((r) => console.log(line(r)));
reasons.forEach((r) => console.log(`  ${r}`));

let formsOk = true;
if (sites.includes('form-site')) {
  const raw = (await import('./forms-raw.mjs')).run;
  for (const template of templates) formsOk = (await raw(path.join(OUT, 'form-site', template), path.join(OUT, 'form-site', 'upload'), template)) && formsOk;
}
process.exit(rows.every((r) => r[4] === 'PASS') && formsOk ? 0 : 1);
