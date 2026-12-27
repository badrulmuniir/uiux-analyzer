// Theme previews for the "Pick theme" step: the uploaded page's own content, built with each template.
// No AI, no fixes, no checks. Usage: node lib/agent5/preview-build.mjs <jobDir> <entry>   (<jobDir>/upload holds the site)
// Output: <jobDir>/preview/<template>/ (static site) and <jobDir>/preview/status.json { state, ready, error }.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSite } from './extract.mjs';
import { drawnBy } from '../../shared/design.mjs';
import { prepareSite, buildSite, unlinkModules } from './build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [, , jobDir, entry] = process.argv;
const out = path.join(jobDir, 'preview');
const ready = [];
const status = (state, error) => fs.writeFileSync(path.join(out, 'status.json'), JSON.stringify({ state, ready, error }));

fs.mkdirSync(out, { recursive: true });
status('building');
try {
  const entryAbs = path.resolve(jobDir, 'upload', entry);
  for (const template of ['minimal', 'sidebar', 'pill']) {
    const work = path.join(out, `_${template}`);
    const stage = path.join(work, 'extract');
    const siteDir = path.join(work, 'site');
    const drawn = drawnBy(template); // Floatbar replaces Pill, Big name replaces Light minimal; the folders keep the names
    const { content } = extractSite(path.dirname(entryAbs), stage, { entry: path.basename(entryAbs), template: drawn });
    prepareSite(siteDir, stage, content);
    let built;
    try { built = buildSite(siteDir); } finally { unlinkModules(siteDir); }
    if (!built.ok) throw new Error(`The ${template} preview did not build`);
    const dist = path.join(out, template);
    fs.rmSync(dist, { recursive: true, force: true });
    fs.cpSync(path.join(siteDir, 'dist'), dist, { recursive: true });
    fs.copyFileSync(path.join(HERE, 'preview-driver.js'), path.join(dist, 'preview-driver.js'));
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
