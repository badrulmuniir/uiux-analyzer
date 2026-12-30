// What Agents 1 to 4 leave behind when they run one at a time: jobs/<id>/agents/<n>.json, and a partial result.json.
import fs from 'node:fs';
import path from 'node:path';
import { writeJsonAtomic } from '../jobkit.mjs';

export const agentFile = (workdir, n) => path.join(workdir, 'agents', `${n}.json`);
export const writeAgent = (workdir, n, data) => writeJsonAtomic(agentFile(workdir, n), data);
export const readAgent = (workdir, n) => {
  try { return JSON.parse(fs.readFileSync(agentFile(workdir, n), 'utf8')); } catch { return null; }
};

export const ids = (issues) => [...new Set(issues.map((i) => i.id))];

// One record per rule, for result.json "issues". afterIssues: of the fixed copy, or null when there is none.
export function issueDetail(issues, afterIssues) {
  const trim = (n) => ({ target: String(n.target ?? '').slice(0, 200), html: String(n.html ?? '').slice(0, 300), detail: String(n.detail ?? '').split('\n').slice(0, 3).join(' ').slice(0, 300) });
  return [...new Map(issues.map((i) => [i.id, i])).values()].map((i) => {
    const same = issues.filter((x) => x.id === i.id);
    const nodesBefore = same.flatMap((x) => x.nodes ?? []);
    const after = afterIssues ? afterIssues.filter((x) => x.id === i.id).flatMap((x) => x.nodes ?? []) : null;
    return {
      id: i.id, impact: i.impact ?? null, wcag: i.wcag ?? null, help: i.help ?? null, source: i.source ?? null,
      nodesBefore: nodesBefore.length, nodesAfter: after ? after.length : null, // null = no fixed copy was analysed
      samplesBefore: nodesBefore.slice(0, 3).map(trim), samplesAfter: after ? after.slice(0, 3).map(trim) : null,
    };
  });
}

// The pipeline state Agent 5 (or "Finish without new design") starts from, as pipeline.mjs would have left it.
export function loadState(workdir, skipFix) {
  const two = readAgent(workdir, 2);
  const four = readAgent(workdir, 4);
  if (!two || (!skipFix && !four)) throw new Error('Agents 1 to 4 have not all finished');
  const nothing = two.issues.length === 0;
  return {
    issues: two.issues, scoreBefore: two.score,
    scoreAfter: skipFix || nothing ? null : four.scoreAfter,
    accepted: !skipFix && (nothing || four.accepted === true),
    attempts: skipFix || nothing ? 0 : four.attempts,
  };
}
