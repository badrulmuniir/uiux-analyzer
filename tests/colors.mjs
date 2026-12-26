// npm run test:colors -> the colour rules (shared/colors.mjs) and the server's check of them. No builds, no AI.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRESETS, FLAT_YELLOWS, swatches, snap, parseChoice, palette, ratio } from '../shared/colors.mjs';

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); };

const primaries = swatches(0);
const empty = primaries.filter((p) => !swatches(1, p).length || !swatches(2, p).length);
ok(`every primary (${primaries.length}) has secondary and third colours`, primaries.length > 0 && empty.length === 0, empty.join(' '));
const bad = primaries.flatMap((p) => swatches(2, p).map((third) => ({ primary: p, secondary: swatches(1, p)[0], third })))
  .filter((c) => parseChoice(c).error || palette(c).checks.some(([, r]) => r < 4.5));
ok('every offered accent passes all four contrast lines', bad.length === 0, JSON.stringify(bad.slice(0, 2)));
for (const { name, colors } of PRESETS) {
  ok(`preset ${name} passes and is not moved`, !parseChoice(colors).error && JSON.stringify(snap(colors)) === JSON.stringify(colors), parseChoice(colors).error);
}
ok('white text on the current and hovered nav item is at least 7:1 for every primary', primaries.every((primary) => ratio(palette({ ...PRESETS[0].colors, primary }).navItem, '#FFFFFF') >= 7));
const good = PRESETS[1].colors;
ok('the three flat yellows pass', FLAT_YELLOWS.every((third) => !parseChoice({ ...good, third }).error));

// ---- the server: a hand-made draft job in a throw-away folder
const jobs = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-colors-'));
const id = 'colourtest';
fs.mkdirSync(path.join(jobs, id));
fs.writeFileSync(path.join(jobs, id, 'meta.json'), JSON.stringify({ originalName: 'x.zip', createdAt: new Date().toISOString(), entry: 'index.html', template: 'minimal' }));
fs.writeFileSync(path.join(jobs, id, 'status.json'), JSON.stringify({ state: 'draft', updatedAt: new Date().toISOString() }));
const API = 'http://localhost:3102';
let server;
try {
  if (await fetch(API).then(() => true, () => false)) throw new Error(`${API} is already in use`);
  server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: '3102', SKIP_FIX: '1', JOBS_DIR: jobs }, stdio: 'ignore' });
  const end = Date.now() + 30000;
  while (!(await fetch(`${API}/api/settings`).then((r) => r.ok, () => false))) {
    if (Date.now() > end) throw new Error('the server did not start');
    await new Promise((r) => setTimeout(r, 300));
  }
  const cases = [
    ['a failing colour', { colors: { ...good, primary: '#FF7A1A' } }, /colors\.primary #FF7A1A: too light/],
    ['a yellow outside the three', { colors: { ...good, third: '#FFBF00' } }, /colors\.third #FFBF00: in the yellow range only/],
    ['a lime', { colors: { ...good, third: '#C0FF00' } }, /yellow range/],
    ['a missing colour', { colors: { primary: good.primary } }, /colors\.secondary must be a hex colour/],
    ['shine that is not a boolean', { colors: good, shine: 'yes' }, /shine must be true or false/],
  ];
  for (const [what, body, message] of cases) {
    const res = await fetch(`${API}/api/jobs/${id}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const error = (await res.json()).error || '';
    ok(`server rejects ${what}`, res.status === 400 && message.test(error), `${res.status} ${error}`);
  }
  ok('the draft is still a draft', JSON.parse(fs.readFileSync(path.join(jobs, id, 'status.json'), 'utf8')).state === 'draft');
} catch (e) {
  ok('test run', false, e.message);
} finally {
  server?.kill();
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(jobs, { recursive: true, force: true, maxRetries: 5 });
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
