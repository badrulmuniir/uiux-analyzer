// Builds the React site for one job: copy the template (not node_modules), write content + images, npm run build.
// node_modules is installed ONCE in templates/react-site and linked into every job folder.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const TEMPLATE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates', 'react-site');

export function ensureTemplateInstalled() {
  if (fs.existsSync(path.join(TEMPLATE_DIR, 'node_modules', 'vite'))) return;
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['install', '--no-audit', '--no-fund'], { cwd: TEMPLATE_DIR, encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`npm install in templates/react-site failed: ${(r.stderr || r.stdout || '').slice(-300)}`);
}

// brand colour -> --brand, --brand-dark, --brand-tint with a contrast guard (white text on brand: 4.5:1, on brand-dark: 7:1)
export function brandTheme(hexIn) {
  const hex = (/^#[0-9a-f]{6}$/i.test(hexIn || '') ? hexIn : '#1e4fa3').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const cw = (c) => 1.05 / (lum(...c) + 0.05);
  const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, bb, t) => a.map((v, i) => v + (bb[i] - v) * t);
  let dark = [r, g, b], n = 0;
  while (cw(dark) < 7 && n++ < 40) dark = mix(dark, [0, 0, 0], 0.08);
  let brand = [r, g, b]; n = 0;
  while (cw(brand) < 4.5 && n++ < 40) brand = mix(brand, [0, 0, 0], 0.08);
  const tint = mix([r, g, b], [255, 255, 255], 0.92);
  return `:root{--brand:${toHex(brand)};--brand-dark:${toHex(dark)};--brand-tint:${toHex(tint)};}\n`;
}

// siteDir: jobs/<id>/react-site ; stageDir holds content.json + public/ from the extractor.
export function prepareSite(siteDir, stageDir, content) {
  ensureTemplateInstalled();
  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.mkdirSync(siteDir, { recursive: true });
  for (const e of fs.readdirSync(TEMPLATE_DIR, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    fs.cpSync(path.join(TEMPLATE_DIR, e.name), path.join(siteDir, e.name), { recursive: true });
  }
  const pub = path.join(stageDir, 'public');
  if (fs.existsSync(pub)) fs.cpSync(pub, path.join(siteDir, 'public'), { recursive: true });
  fs.rmSync(path.join(siteDir, 'public', '.gitkeep'), { force: true });
  writeContent(siteDir, content);
  const nm = path.join(siteDir, 'node_modules');
  try { fs.symlinkSync(path.join(TEMPLATE_DIR, 'node_modules'), nm, 'junction'); }
  catch { fs.cpSync(path.join(TEMPLATE_DIR, 'node_modules'), nm, { recursive: true }); }
}

export function writeContent(siteDir, content) {
  fs.writeFileSync(path.join(siteDir, 'src', 'content.json'), JSON.stringify(content, null, 2));
  fs.writeFileSync(path.join(siteDir, 'src', 'theme.css'), brandTheme(content.site?.brand));
}

export function buildSite(siteDir) {
  fs.rmSync(path.join(siteDir, 'dist'), { recursive: true, force: true });
  const vite = path.join(TEMPLATE_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const r = spawnSync(process.execPath, [vite, 'build'], { cwd: siteDir, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const ok = r.status === 0 && fs.existsSync(path.join(siteDir, 'dist', 'index.html'));
  return { ok, log: `${r.stdout || ''}${r.stderr || ''}`.slice(-1500) };
}

// remove the node_modules link before zipping/leaving the job (rmdir on a junction removes only the link)
export function unlinkModules(siteDir) {
  const nm = path.join(siteDir, 'node_modules');
  try {
    if (!fs.existsSync(nm)) return;
    if (fs.lstatSync(nm).isSymbolicLink()) fs.rmdirSync(nm);
    else fs.rmSync(nm, { recursive: true, force: true });
  } catch {}
}
