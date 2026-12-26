// npm run test:design -> the v3 choices (shared/design.mjs): contrast of the 3 colour sets, the 3 offline font sets,
// old saved keys, and the server's check of template / colours / font. No builds, no AI.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEMPLATES, COLOUR_SETS, FONT_SETS, INK, parseChoice, savedChoice, drawnBy } from '../shared/design.mjs';

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- contrast (WCAG), acceptance check 1
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
// the table of design-direction-v3.md: white on Primary, Primary on Secondary, text on Third
const TABLE = { moonlight: [13.5, 12.0, 5.3], garden: [7.1, 6.4, 11.6], fiesta: [8.7, 6.5, 8.0] };
ok('the three colour sets', same(Object.keys(COLOUR_SETS), Object.keys(TABLE)));
for (const [key, c] of Object.entries(COLOUR_SETS)) {
  const pairs = [['white on Primary', '#FFFFFF', c.primary, 7], ['Primary on Secondary', c.primary, c.secondary, 4.5], ['text on Third', c.onThird, c.third, 4.5], ['body text on Secondary', INK, c.secondary, 4.5], ['body text on white', INK, '#FFFFFF', 4.5]];
  for (const [what, fg, bg, min] of pairs) ok(`${key}: ${what} is at least ${min}:1`, ratio(fg, bg) >= min, ratio(fg, bg).toFixed(2));
  const got = pairs.slice(0, 3).map(([, fg, bg]) => Math.round(ratio(fg, bg) * 10) / 10);
  ok(`${key}: matches the table in the design`, same(got, TABLE[key]), got.join(', '));
}

// ---- fonts: installed, open licence, every file local
const faces = Object.values(FONT_SETS).flatMap((s) => [s.heading, s.body]);
ok('headings use the wdth files', Object.values(FONT_SETS).every((s) => s.heading.css === 'wdth.css'));
for (const f of new Map(faces.map((x) => [x.pkg + x.css, x])).values()) {
  const dir = path.join('templates/react-site/node_modules', f.pkg);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const css = fs.readFileSync(path.join(dir, f.css), 'utf8');
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/['"]/g, ''));
  ok(`${f.pkg}/${f.css}: OFL-1.1, "${f.family}", ${urls.length} local files`,
    pkg.license === 'OFL-1.1' && css.includes(`'${f.family}'`) && urls.length > 0 && urls.every((u) => u.startsWith('./') && fs.existsSync(path.join(dir, u))), pkg.license);
}

// ---- choices
ok('nothing sent: floatbar with its suggestions', same(parseChoice({}), { template: 'floatbar', colours: 'moonlight', font: 'strong' }));
ok('each template suggests its own colours and font', same(Object.keys(TEMPLATES).map((template) => Object.values(parseChoice({ template })).join()), ['floatbar,moonlight,strong', 'sidebar,garden,friendly', 'bigname,fiesta,classic']));
ok('the user can change colours and font', same(parseChoice({ template: 'sidebar', colours: 'fiesta', font: 'classic' }), { template: 'sidebar', colours: 'fiesta', font: 'classic' }));
ok('old saved keys are mapped, old custom colours ignored', same(savedChoice({ template: 'pill', colors: { primary: '#000000' }, shine: true }), { template: 'floatbar', colours: 'moonlight', font: 'strong' })
  && savedChoice({ template: 'minimal' }).template === 'bigname' && savedChoice({ template: 'sidebar' }).template === 'sidebar' && savedChoice({}).template === 'floatbar');
const kept = { template: 'sidebar', colours: 'fiesta', font: 'strong' };
ok('same template again keeps the saved colours and font', same(parseChoice({ template: 'sidebar' }, kept), kept));
ok('another template takes its suggestions', same(parseChoice({ template: 'bigname' }, kept), { template: 'bigname', colours: 'fiesta', font: 'classic' }));
ok('Phase 2a: every key has a template that can draw it', ['floatbar', 'sidebar', 'bigname', 'pill', 'minimal'].map(drawnBy).join() === 'floatbar,sidebar,minimal,floatbar,minimal');

// ---- the server: a hand-made draft job in a throw-away folder
const jobs = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-design-'));
const id = 'designtest';
const dir = path.join(jobs, id);
fs.mkdirSync(dir);
fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ originalName: 'x.zip', createdAt: new Date().toISOString(), entry: 'index.html', template: 'floatbar', colours: 'moonlight', font: 'strong' }));
fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state: 'draft', updatedAt: new Date().toISOString() }));
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const API = 'http://localhost:3102';
const send = (body) => fetch(`${API}/api/jobs/${id}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
let server;
try {
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: '3102', SKIP_FIX: '1', JOBS_DIR: jobs }, stdio: 'ignore' });
  const end = Date.now() + 30000;
  while (!(await fetch(`${API}/api/settings`).then((r) => r.ok, () => false))) {
    if (Date.now() > end) throw new Error('the server did not start');
    await new Promise((r) => setTimeout(r, 300));
  }
  const cases = [['template', 'clear'], ['template', 'toString'], ['colours', 'ocean'], ['font', 'comic'], ['font', 7]];
  for (const [field, value] of cases) {
    const res = await send({ [field]: value });
    const error = (await res.json()).error || '';
    ok(`start rejects ${field} ${JSON.stringify(value)}`, res.status === 400 && error.startsWith(`${field} must be one of`), `${res.status} ${error}`);
  }
  ok('the draft is still a draft', read('status.json').state === 'draft');
  // an upload with an unknown value is rejected before anything is written
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync('tests/sites/greenleaf.zip')]), 'greenleaf.zip');
  form.append('colours', 'ocean');
  const res = await fetch(`${API}/api/jobs`, { method: 'POST', body: form });
  ok('upload rejects unknown colours and writes nothing', res.status === 400 && fs.readdirSync(jobs).join() === id, String(res.status));
  // a good start is saved with all three; old colors / shine are not
  const good = await send({ template: 'sidebar', font: 'classic', colors: { primary: '#000000' }, shine: true });
  const meta = read('meta.json');
  ok('start saves template, colours and font', good.status === 200 && meta.template === 'sidebar' && meta.colours === 'garden' && meta.font === 'classic' && !('colors' in meta) && !('shine' in meta), JSON.stringify(meta));
} catch (e) {
  ok('test run', false, e.message);
} finally {
  server?.kill();
  await new Promise((r) => setTimeout(r, 1500));
  fs.rmSync(jobs, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
