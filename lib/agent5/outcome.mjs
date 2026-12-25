// Runs the React step (runReact) in its own process, so that nothing in it (an exception, a crash, a hang) can end
// the job as an error. reactStep() never throws: a failed step comes back as a react block with failReason.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TIMEOUT_MS = 10 * 60 * 1000;

const noPaths = (s) => String(s).split('\n')[0].replace(/(?:[A-Za-z]:)?[\\/](?:[^\\/\s'"]+[\\/])+/g, '').slice(0, 200);
const failed = (template, failReason, detail = failReason) => ({
  template, failReason, stopReason: detail, checks: { build: 'fail', accessibility: 'not run', content: 'not run' },
});

/** The warnings a job shows for its React block. All start "React site:" so a rebuild can replace them. */
export function reactWarnings(react) {
  if (!react) return [];
  if (react.failReason) return [`React site: ${react.failReason}`];
  const out = (react.tableWarnings || []).map((w) => `React site: ${w}`);
  if (react.checks.accessibility !== 'pass') out.push('React site: accessibility score is below the fixed site or a new critical issue appeared');
  if (react.checks.content !== 'pass') out.push(`React site: content check failed${react.stopReason ? ` (${react.stopReason})` : ''}`);
  return out;
}

export async function reactStep(opts, onStep = () => {}) {
  const out = path.join(opts.jobDir, 'react-step.json');
  fs.mkdirSync(opts.jobDir, { recursive: true });
  fs.rmSync(out, { force: true });
  if (opts.previewPath) fs.rmSync(opts.previewPath, { force: true });
  let timedOut = false;
  await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(HERE, 'react-step.mjs'), JSON.stringify(opts), out], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    const timer = setTimeout(() => {
      timedOut = true; // vite and the browser are children of the child: stop the whole tree
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']);
      else process.kill(-child.pid, 'SIGKILL');
    }, TIMEOUT_MS);
    let buffer = '';
    child.stdout.on('data', (b) => {
      const lines = (buffer + b).split('\n');
      buffer = lines.pop();
      for (const l of lines) l.startsWith('@step ') ? onStep(l.slice(6).trim()) : console.log(l);
    });
    child.stderr.on('data', (b) => process.stderr.write(b));
    const end = () => { clearTimeout(timer); resolve(); };
    child.on('error', end);
    child.on('close', end);
  });
  let res = null;
  try { res = JSON.parse(fs.readFileSync(out, 'utf8')); } catch {}
  fs.rmSync(out, { force: true });
  if (timedOut) return failed(opts.template, 'Making the React site took longer than 10 minutes and was stopped.');
  if (!res) return failed(opts.template, 'Making the React site stopped unexpectedly.');
  if (res.error) return failed(opts.template, `Something went wrong while making the React site: ${noPaths(res.error)}`, res.error.slice(0, 300));
  const react = res.react;
  if (react.checks.build !== 'pass') {
    react.failReason = /^Build failed/.test(react.stopReason || '') || !react.stopReason
      ? 'The new site could not be built from your page.'
      : `The built site did not pass a check: ${react.stopReason}`;
  }
  return react;
}
