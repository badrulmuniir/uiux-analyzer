// Builds the React site for one job: copy the template (not node_modules), write content + images, npm run build.
// node_modules is installed ONCE in templates/react-site and linked into every job folder.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeTheme } from './make-theme.mjs';
import { COLOUR_SETS, FONT_SETS, INK, savedChoice } from '../../shared/design.mjs';

export const TEMPLATE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates', 'react-site');

export function ensureTemplateInstalled() {
  if (['vite', '@fontsource-variable/dm-sans', '@fontsource-variable/archivo', '@fontsource-variable/bricolage-grotesque', '@fontsource-variable/roboto-serif', '@fontsource-variable/instrument-sans'].every((m) => fs.existsSync(path.join(TEMPLATE_DIR, 'node_modules', m)))) return;
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['install', '--no-audit', '--no-fund'], { cwd: TEMPLATE_DIR, encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`npm install in templates/react-site failed: ${(r.stderr || r.stdout || '').slice(-300)}`);
}

// siteDir: jobs/<id>/react-site ; stageDir holds content.json + public/ from the extractor.
export function prepareSite(siteDir, stageDir, content, look) {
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
  writeContent(siteDir, content, look);
  const nm = path.join(siteDir, 'node_modules');
  try { fs.symlinkSync(path.join(TEMPLATE_DIR, 'node_modules'), nm, 'junction'); }
  catch { fs.cpSync(path.join(TEMPLATE_DIR, 'node_modules'), nm, { recursive: true }); }
}

const NEW = ['floatbar', 'sidebar']; // the templates of design v3 that are built
// The new templates: only the chosen font set is imported, so only its files are in the built site.
function writeLook(siteDir, template, look = {}) {
  const { colours, font } = savedChoice({ template, ...look });
  const c = COLOUR_SETS[colours], f = FONT_SETS[font];
  const imports = [...new Set([f.heading, f.body].map((x) => `${x.pkg}/${x.css}`))];
  fs.writeFileSync(path.join(siteDir, 'src', 'look.js'), [...imports, './v3/look.css', './v3/base.css', `./v3/${template}.css`].map((x) => `import '${x}';\n`).join(''));
  const vars = { p: c.primary, s: c.secondary, t: c.third, tt: c.onThird, ink: INK, fh: `'${f.heading.family}'`, fb: `'${f.body.family}'`, hw: f.hw, w: f.w, n: f.n, ls: f.ls, z: f.z };
  fs.writeFileSync(path.join(siteDir, 'src', 'v3', 'look.css'), `:root{${Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(';')}}\n`);
}

export function writeContent(siteDir, content, look) {
  fs.writeFileSync(path.join(siteDir, 'src', 'content.json'), JSON.stringify(content, null, 2));
  fs.writeFileSync(path.join(siteDir, 'src', 'theme.css'), makeTheme(content.site?.brand));
  if (NEW.includes(content.site?.template)) writeLook(siteDir, content.site.template, look);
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
