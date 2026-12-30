// Job records in the database. The pipeline still writes the job folder; a record is a copy of its meta, status and
// result, so the job list and result page can be shown after the folder is gone.
import fs from 'node:fs';
import path from 'node:path';
import { savedChoice } from '../../shared/design.mjs';

export const ACTIVE_STATES = ['queued', 'running'];

export function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
// null: no file, a job from before AI runs were counted
function countLines(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length; } catch { return null; }
}
export const readFolder = (dir) => ({
  meta: readJsonFile(path.join(dir, 'meta.json')),
  status: readJsonFile(path.join(dir, 'status.json')),
  result: readJsonFile(path.join(dir, 'result.json')),
  aiRuns: countLines(path.join(dir, 'ai-runs.log')),
});

const num = (v) => (Number.isFinite(v) ? v : null);
const date = (v) => (Number.isNaN(Date.parse(v)) ? null : new Date(v).toISOString());
const json = (v) => (v == null ? null : JSON.stringify(v));

export function toRecord(id, { meta, status, result, aiRuns = null }, fallbackDate = new Date()) {
  const state = status?.state ?? (result ? 'done' : 'error');
  const look = savedChoice(meta);
  const fixed = result && !result.fixSkipped && result.fixAccepted === true;
  return {
    id,
    site_name: meta.originalName || id,
    status: state,
    template: look.template ?? null,
    colours: look.colours ?? null,
    font: look.font ?? null,
    score_before: num(result?.scoreBefore ?? status?.scoreBefore),
    score_after: num(result ? result.scoreAfter : status?.scoreAfter),
    score_react: num(result?.reactScore),
    problems_before: num(result?.issuesFound ?? status?.issuesFound),
    problems_after: fixed ? (result.issuesRemaining || []).length : null,
    problems_react: num(result?.reactProblems),
    created_at: date(meta.createdAt) ?? fallbackDate.toISOString(),
    finished_at: date(result?.finishedAt) ?? (state === 'error' ? date(status?.updatedAt) : null),
    user_id: meta.userId ?? null,
    ai_runs: aiRuns,
    meta: json(meta),
    progress: json(status),
    result: json(result),
  };
}

export function jobStore(pool) {
  // one write at a time, so an older copy of a folder can never land after a newer one
  let last = Promise.resolve();
  const inOrder = (fn) => {
    const run = last.then(fn);
    last = run.catch(() => {});
    return run;
  };

  async function upsert(record) {
    const cols = Object.keys(record);
    // an owner once set is kept, and files_removed_at is not in the record: a later copy never clears either
    // nor is a count of AI runs ever lowered
    const kept = { user_id: 'COALESCE(jobs.user_id, EXCLUDED.user_id)', ai_runs: 'GREATEST(jobs.ai_runs, EXCLUDED.ai_runs)' };
    const set = cols.filter((c) => c !== 'id').map((c) => `${c} = ${kept[c] ?? `EXCLUDED.${c}`}`).join(', ');
    // an owner this database does not know is left empty
    const value = (c, i) => (c === 'user_id' ? `(SELECT id FROM users WHERE id = $${i + 1}::uuid)` : `$${i + 1}`);
    // the owner's total grows by what is new in this job, in the same transaction; deleting the job keeps the total
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const before = (await client.query('SELECT ai_runs FROM jobs WHERE id = $1 FOR UPDATE', [record.id])).rows[0]?.ai_runs ?? 0;
      const { rows } = await client.query(
        `INSERT INTO jobs (${cols.join(', ')}) VALUES (${cols.map(value).join(', ')})
         ON CONFLICT (id) DO UPDATE SET ${set} RETURNING (xmax = 0) AS created, user_id, ai_runs`,
        cols.map((c) => record[c]),
      );
      const { created, user_id: owner, ai_runs: now } = rows[0];
      if (owner && now > before) await client.query('UPDATE users SET ai_runs = ai_runs + $2 WHERE id = $1', [owner, now - before]);
      await client.query('COMMIT');
      return created;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  return {
    // Copies a job folder into its record. A folder that is gone, or a draft (not analysed yet), changes nothing.
    save: (id, dir) => inOrder(async () => {
      const files = readFolder(dir);
      if (!files.meta || files.status?.state === 'draft') return null;
      return upsert(toRecord(id, files, fs.statSync(dir).mtime));
    }),

    // the same shape the server returns from files
    async get(id) {
      const { rows } = await pool.query('SELECT meta, progress, result, files_removed_at FROM jobs WHERE id = $1', [id]);
      if (!rows[0]) return null;
      const { meta, progress, result, files_removed_at: removed } = rows[0];
      return { meta, status: progress, result, ...(removed && { filesRemovedAt: removed.toISOString() }) };
    },

    // userId given: only that user's jobs
    async list(userId = null) {
      const { rows } = await pool.query('SELECT id, site_name, status, meta, progress FROM jobs WHERE $1::uuid IS NULL OR user_id = $1 ORDER BY created_at DESC, id', [userId]);
      return rows.map((r) => ({
        id: r.id, name: r.site_name, state: r.status,
        scoreBefore: r.progress?.scoreBefore ?? null, scoreAfter: r.progress?.scoreAfter ?? null, createdAt: r.meta.createdAt,
      }));
    },

    // every user's jobs for the Admin area (one job when an id is given): no content of any site
    async adminList(id = null) {
      const { rows } = await pool.query(
        `SELECT j.id, j.site_name, j.status, j.score_before, j.score_after, j.created_at, j.ai_runs, j.progress, u.email
           FROM jobs j LEFT JOIN users u ON u.id = j.user_id WHERE $1::text IS NULL OR j.id = $1 ORDER BY j.created_at DESC, j.id LIMIT 500`,
        [id],
      );
      return rows;
    },

    // undefined: no record. null: a record without an owner.
    async owner(id) {
      const { rows } = await pool.query('SELECT user_id FROM jobs WHERE id = $1', [id]);
      return rows[0] ? rows[0].user_id : undefined;
    },

    async idsOf(userId) {
      return (await pool.query('SELECT id FROM jobs WHERE user_id = $1', [userId])).rows.map((r) => r.id);
    },

    remove: (ids) => inOrder(() => pool.query('DELETE FROM jobs WHERE id = ANY($1::text[])', [ids])),

    async withFiles() {
      const { rows } = await pool.query('SELECT id, status, progress FROM jobs WHERE files_removed_at IS NULL');
      return rows;
    },

    markFilesRemoved: (id) => inOrder(() => pool.query('UPDATE jobs SET files_removed_at = now() WHERE id = $1 AND files_removed_at IS NULL', [id])),

    // a queued or running job whose folder has disappeared can never finish
    interrupted: (id, progress, why = 'Server restarted') => inOrder(() => pool.query(`UPDATE jobs SET status = 'error', progress = $2, finished_at = now() WHERE id = $1`,
      [id, json({ ...progress, state: 'error', error: why })])),

    // every record except the ids given (the jobs still queued or running)
    removeAll: (keep = []) => inOrder(async () => (await pool.query('DELETE FROM jobs WHERE NOT (id = ANY($1::text[])) RETURNING id', [keep])).rows.map((r) => r.id)),
  };
}
