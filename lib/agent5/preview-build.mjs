// Theme previews for the "Pick theme" step: the uploaded page's own content, built with each template.
// No AI, no fixes, no checks. Usage: node lib/agent5/preview-build.mjs <jobDir> <entry>   (<jobDir>/upload holds the site)
// Output: <jobDir>/preview/<template>/ (static site) and <jobDir>/preview/status.json { state, ready, error }.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSite } from './extract.mjs';
import { COLOUR_SETS, FONT_SETS, TEMPLATES, lookVars } from '../../shared/design.mjs';
import { prepareSite, buildSite, unlinkModules } from './build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [, , jobDir, entry] = process.argv;
const out = path.join(jobDir, 'preview');
const ready = [];
// what ?colours= and ?font= stand for: put in front of the driver, which cannot import anything
const vars = (keys, pick) => Object.fromEntries(keys.map((k) => [k, pick(k)]));
const only = (all, names) => Object.fromEntries(names.map((n) => [n, all[n]]));
// the colour sets an admin added, as the server wrote them for this job
let custom = {};
try { custom = JSON.parse(fs.readFileSync(path.join(out, 'looks.json'), 'utf8')); } catch {}
const LOOKS = {
  colours: vars([...Object.keys(COLOUR_SETS), ...Object.keys(custom)], (k) => only(lookVars(k, 'strong', custom[k]), ['p', 's', 't', 'tt'])),
  font: vars(Object.keys(FONT_SETS), (k) => only(lookVars('moonlight', k), ['fh', 'fb', 'hw', 'w', 'n', 'ls', 'z'])),
};
const added = Object.keys(custom).length ? Object.keys(custom) : undefined;
const status = (state, error) => fs.writeFileSync(path.join(out, 'status.json'), JSON.stringify({ state, ready, error, colours: added }));

fs.mkdirSync(out, { recursive: true });
status('building');
try {
  const entryAbs = path.resolve(jobDir, 'upload', entry);
  for (const template of Object.keys(TEMPLATES).reverse()) { // the order of the cards
    const work = path.join(out, `_${template}`);
    const stage = path.join(work, 'extract');
    const siteDir = path.join(work, 'site');
    const { content } = extractSite(path.dirname(entryAbs), stage, { entry: path.basename(entryAbs), template });
    prepareSite(siteDir, stage, content, { allFonts: true });
    let built;
    try { built = buildSite(siteDir); } finally { unlinkModules(siteDir); }
    if (!built.ok) throw new Error(`The ${template} preview did not build`);
    const dist = path.join(out, template);
    fs.rmSync(dist, { recursive: true, force: true });
    fs.cpSync(path.join(siteDir, 'dist'), dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'preview-driver.js'), `const ARC_LOOKS=${JSON.stringify(LOOKS)};\n${fs.readFileSync(path.join(HERE, 'preview-driver.js'), 'utf8')}`);
    const html = path.join(dist, 'index.html');
    fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('</body>', '<script src="./preview-driver.js"></script></body>'));
    fs.rmSync(work, { recursive: true, force: true });
    ready.push(template);
    status('building');
  }
  status('done');
} catch (e) {
  status('error', String(e.message).slice(0, 200));
  process.exit(1);
}
