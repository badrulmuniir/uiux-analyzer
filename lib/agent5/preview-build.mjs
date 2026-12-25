// Theme previews for the "Pick theme" step: the uploaded page's own content, built with each template.
// No AI, no fixes, no checks. Usage: node lib/agent5/preview-build.mjs <dir> <entry>   (<dir>/upload holds the site)
// Output: <dir>/<template>/dist/ and <dir>/status.json { state, ready: [templates] }.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSite } from './extract.mjs';
import { prepareSite, buildSite, unlinkModules } from './build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [, , dir, entry] = process.argv;
const ready = [];
const status = (state, error) => fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state, ready, error }));

try {
  const entryAbs = path.resolve(dir, 'upload', entry);
  for (const template of ['minimal', 'sidebar']) {
    const stage = path.join(dir, template, 'extract');
    const siteDir = path.join(dir, template, 'site');
    const { content } = extractSite(path.dirname(entryAbs), stage, { entry: path.basename(entryAbs), template });
    prepareSite(siteDir, stage, content);
    let built;
    try { built = buildSite(siteDir); } finally { unlinkModules(siteDir); }
    if (!built.ok) throw new Error(`The ${template} preview did not build`);
    const dist = path.join(dir, template, 'dist');
    fs.cpSync(path.join(siteDir, 'dist'), dist, { recursive: true });
    fs.copyFileSync(path.join(HERE, 'preview-driver.js'), path.join(dist, 'preview-driver.js'));
    const html = path.join(dist, 'index.html');
    fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('</body>', '<script src="./preview-driver.js"></script></body>'));
    fs.rmSync(siteDir, { recursive: true, force: true });
    fs.rmSync(stage, { recursive: true, force: true });
    ready.push(template);
    status('building');
  }
  status('done');
} catch (e) {
  status('error', String(e.message).slice(0, 200));
  process.exit(1);
}
