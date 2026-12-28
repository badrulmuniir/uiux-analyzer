// The "React site" score: Agent 1 (analyze.mjs) and Agent 2 (evaluate.mjs) on every page of the built site, served
// from a free local port. It runs in its own process with a time limit, so nothing in it can fail a job.
// scoreSite() never throws: a check that did not work comes back with reactScore null. No number is ever made up.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serveDir, scoreOf } from './checks.mjs';
import { evaluate } from '../../evaluate.mjs';

const SELF = fileURLToPath(import.meta.url);
const TIMEOUT_MS = 3 * 60 * 1000;

const none = (why) => ({ reactScore: null, reactProblems: null, reactIssues: [], reactPages: [], reactScoreError: why });

const pagesOf = (dir, at = '') => fs.readdirSync(path.join(dir, at), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? pagesOf(dir, `${at}${e.name}/`) : /\.html?$/i.test(e.name) ? [at + e.name] : []))
  .sort();

async function check(distDir) {
  const pages = pagesOf(distDir);
  if (!pages.length) throw new Error('the built site has no page');
  const server = await serveDir(distDir);
  const found = [];
  try {
    for (const page of pages) {
      const { issues } = await scoreOf(`${server.url}/${page.split('/').map(encodeURIComponent).join('/')}`);
      found.push(...issues.map((i) => ({ ...i, page })));
    }
  } finally {
    await server.close();
  }
  // one row per rule, over all pages: the score counts which rules failed, the row how many elements
  const { score, issues } = evaluate(found);
  const rows = new Map();
  for (const i of issues) {
    const row = rows.get(i.id) || { id: i.id, impact: i.impact ?? null, wcag: i.wcag ?? null, help: i.help ?? null, nodes: 0, pages: [] };
    row.nodes += i.nodes?.length ?? 0;
    if (!row.pages.includes(i.page)) row.pages.push(i.page);
    rows.set(i.id, row);
  }
  return { reactScore: score, reactProblems: rows.size, reactIssues: [...rows.values()], reactPages: pages };
}

export async function scoreSite(distDir, { timeoutMs = Number(process.env.ARCWISE_SITE_SCORE_TIMEOUT_MS) || TIMEOUT_MS } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arcwise-score-'));
  const out = path.join(tmp, 'score.json');
  try {
    let timedOut = false;
    let tail = '';
    await new Promise((resolve) => {
      const child = spawn(process.execPath, [SELF, path.resolve(distDir), out], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
      const timer = setTimeout(() => {
        timedOut = true; // the analyzer and its browser are children of the child: stop the whole tree
        if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']);
        else process.kill(-child.pid, 'SIGKILL');
      }, timeoutMs);
      child.stderr.on('data', (b) => { tail = (tail + b).slice(-2000); });
      const end = () => { clearTimeout(timer); resolve(); };
      child.on('error', (e) => { tail = e.message; end(); });
      child.on('close', end);
    });
    if (timedOut) return none('The check took too long and was stopped.');
    try { return JSON.parse(fs.readFileSync(out, 'utf8')); } catch { return none(tail.split('\n').find((l) => /^\w*Error/.test(l))?.trim() || 'The check stopped unexpectedly.'); }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const [, , dist, out] = process.argv;
  if (process.env.ARCWISE_TEST_SCORE_FAIL && fs.existsSync(process.env.ARCWISE_TEST_SCORE_FAIL)) throw new Error('forced failure (test)'); // tests/react-score.mjs
  fs.writeFileSync(out, JSON.stringify(await check(dist)));
}
