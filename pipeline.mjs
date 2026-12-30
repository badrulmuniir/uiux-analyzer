import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Annotation, StateGraph, START, END } from '@langchain/langgraph';
import { runAnalyzer, evaluate } from './evaluate.mjs';
import { improveAll } from './improver.mjs';
import { validate } from './validator.mjs';
import { parseJobArgs } from './jobkit.mjs';

const replace = (_, b) => b;

const State = Annotation.Root({
  dir: Annotation({ reducer: replace, default: () => 'sample/' }),
  entry: Annotation({ reducer: replace, default: () => 'index.html' }),
  issues: Annotation({ reducer: replace, default: () => [] }),
  scoreBefore: Annotation({ reducer: replace, default: () => 0 }),
  edits: Annotation({ reducer: replace, default: () => [] }),
  scoreAfter: Annotation({ reducer: replace, default: () => null }),
  accepted: Annotation({ reducer: replace, default: () => false }),
  feedback: Annotation({ reducer: replace, default: () => '' }),
  attempts: Annotation({ reducer: replace, default: () => 0 }),
  candidateDir: Annotation({ reducer: replace, default: () => 'candidate' }), // where the fixed copy is written
});

export const MAX_ATTEMPTS = 3;

async function analyzerNode(state) {
  return { issues: runAnalyzer(path.join(state.dir, state.entry)) };
}

async function evaluatorNode(state) {
  const { score, issues } = evaluate(state.issues);
  const update = { issues, scoreBefore: score };
  if (issues.length === 0) update.accepted = true; // nothing to fix
  return update;
}

export function listFiles(root) {
  const out = [];
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, d.name);
    if (d.isDirectory()) out.push(...listFiles(p));
    else if (/\.(html?|css|js)$/i.test(d.name)) out.push(p);
  }
  return out;
}

async function improverNode(state) {
  const root = path.resolve(state.dir);
  const files = {};
  for (const f of listFiles(root)) {
    files[path.relative(root, f).split(path.sep).join('/')] = fs.readFileSync(f, 'utf8');
  }
  const { edits } = await improveAll(state.issues, files, state.feedback);
  return { edits, attempts: state.attempts + 1 };
}

async function validatorNode(state) {
  const r = validate(state.edits, state.dir, state.entry, state.candidateDir);
  return { accepted: r.accepted, scoreAfter: r.scoreAfter, feedback: r.reason };
}

const graph = new StateGraph(State)
  .addNode('analyzerNode', analyzerNode)
  .addNode('evaluatorNode', evaluatorNode)
  .addNode('improverNode', improverNode)
  .addNode('validatorNode', validatorNode)
  .addEdge(START, 'analyzerNode')
  .addEdge('analyzerNode', 'evaluatorNode')
  .addConditionalEdges('evaluatorNode', (s) =>
    s.issues.length > 0 && !s.accepted ? 'improverNode' : END
  )
  .addEdge('improverNode', 'validatorNode')
  .addConditionalEdges('validatorNode', (s) =>
    !s.accepted && s.attempts < MAX_ATTEMPTS ? 'improverNode' : END
  );

export const pipeline = graph.compile();

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // usage: node pipeline.mjs [dir] [entry] [--workdir <dir>] [--input <file>]
  const job = parseJobArgs(process.argv.slice(2));
  let [dir = 'sample/', entry = 'index.html'] = job.rest;
  if (job.input) { dir = path.dirname(path.resolve(job.input)); entry = path.basename(job.input); }
  const s = await pipeline.invoke({ dir, entry, candidateDir: job.paths.candidate });
  console.log(`scoreBefore: ${s.scoreBefore}`);
  console.log(`scoreAfter: ${s.scoreAfter}`);
  console.log(`accepted: ${s.accepted}`);
  console.log(`attempts: ${s.attempts}`);
  console.log(`issues found: ${s.issues.length}`);
  if (fs.existsSync(path.join(job.paths.candidate, s.entry))) {
    const left = evaluate(runAnalyzer(path.join(job.paths.candidate, s.entry))).issues;
    console.log(`issues still present (${left.length}): ${[...new Set(left.map((i) => i.id))].join(', ')}`);
  }
}
