// Who is an admin, and what only an admin may do. The one source is ADMIN_EMAILS: no page and no route changes it.
// users.role is a copy, brought up to date at start-up and at each sign-in.
import express from 'express';
import { KINDS, checkColourSet, lastShown, listOf, loadCatalog, newColourKey } from './choices.mjs';

export const adminEmails = (text) => new Set(String(text || '').split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean));

export const syncRoles = (pool, admins, userId = null) => pool.query(
  `UPDATE users SET role = CASE WHEN lower(email) = ANY($1::text[]) THEN 'admin' ELSE 'user' END WHERE $2::uuid IS NULL OR id = $2`,
  [[...admins], userId],
);

export const isAdmin = (admins, user) => Boolean(user) && admins.has(String(user.email).toLowerCase());

// What was done, by whom, to whom. Never a token, a cookie or anything from a site.
const log = (db, admin, action, target) => db.query('INSERT INTO admin_log (admin_id, admin_email, action, target) VALUES ($1, $2, $3, $4)', [admin.id, admin.email, action, target]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_USER = { error: 'User not found' };
const NO_JOB = { error: 'Job not found' };
const JOB_ID = /^[a-z0-9]{10}$/;

// Why a job stopped, fit to show an admin: one line, no folder of this computer, nothing the model or a page wrote.
export function shortError(text, roots = []) {
  if (!text) return null;
  let line = String(text).split(/\r?\n/)[0];
  if (/parse model output|model output missing/i.test(line)) return 'The AI answer could not be read';
  for (const root of roots) for (const r of [root, root.replaceAll('\\', '/')]) line = line.replaceAll(r, '[folder]');
  return line.replace(/(file:\/\/\S+|\b[A-Za-z]:[\\/][^\s'"]*|(?<![\w.])\/(home|Users|tmp|var|private)\/[^\s'"]*)/g, '[path]').slice(0, 200);
}

// how far a job got, 1 to 5. A job run all at once has only the pipeline's own step number.
function agentOf(status, progress = {}) {
  if (status === 'done') return 5;
  if (progress.agent) return progress.agent;
  const step = progress.step || 0;
  return step >= 5 ? 5 : step >= 3 ? step : 1;
}

export function adminRouter({ pool, admins, jobs, choices }) {
  // one transaction, so a block, the end of the sessions and the log line happen together or not at all
  async function together(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await work(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  const person = async (id) => (UUID.test(id) ? (await pool.query('SELECT id, email FROM users WHERE id = $1', [id])).rows[0] : undefined);

  const router = express.Router();
  // anyone else gets the answer of an address that does not exist
  router.use((req, res, next) => (isAdmin(admins, req.user) ? next() : res.status(404).json({ error: 'Not found' })));

  const jobOf = (r) => ({
    id: r.id, file: r.site_name, user: r.email, state: r.status, agent: agentOf(r.status, r.progress ?? {}),
    scoreBefore: r.score_before, scoreAfter: r.score_after, createdAt: r.created_at, aiRuns: r.ai_runs,
    error: r.status === 'error' ? shortError(r.progress?.error, jobs.errorRoots) : null,
  });
  const jobRecord = async (id) => (JOB_ID.test(id) ? (await jobs.list(id))[0] : undefined);
  const named = (r) => `${r.id} (${r.site_name}, ${r.email ?? 'no owner'})`;

  router.get('/jobs', async (req, res) => res.json((await jobs.list()).map(jobOf)));

  router.post('/jobs/:id/cancel', async (req, res) => {
    const record = await jobRecord(req.params.id);
    if (!record) return res.status(404).json(NO_JOB);
    if (!await jobs.cancel(record.id)) return res.status(409).json({ error: 'This job is not queued or running' });
    await log(pool, req.user, 'cancel job', named(record));
    res.json(jobOf((await jobs.list(record.id))[0]));
  });

  router.delete('/jobs/:id', async (req, res) => {
    const record = await jobRecord(req.params.id);
    if (!record) return res.status(404).json(NO_JOB);
    if (!await jobs.remove(record.id)) return res.status(409).json({ error: 'This job is queued or running. Cancel it first.' });
    await log(pool, req.user, 'delete job', named(record));
    res.json({ deleted: 1 });
  });

  // ---- templates, colour sets and fonts
  // one change at a time, so two hides cannot together leave nothing shown
  const change = async (work) => {
    const out = await together(async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(727002)');
      return work(db, await loadCatalog(db));
    });
    await choices.reload();
    return out;
  };
  const keep = (kind) => ({ status: 409, body: { error: `Keep at least one ${{ template: 'template', colours: 'colour set', font: 'font' }[kind]} shown.` } });
  const NO_CHOICE = { status: 404, body: { error: 'Not found' } };

  router.get('/choices', async (req, res) => res.json(await loadCatalog(pool)));

  router.post('/choices/colours', express.json(), async (req, res) => {
    const made = await change(async (db, catalog) => {
      const set = checkColourSet(req.body, catalog.colours);
      if (set.error) return { status: 400, body: set };
      const key = newColourKey();
      await db.query("INSERT INTO choices (kind, key, name, data) VALUES ('colours', $1, $2, $3)", [key, set.name, JSON.stringify(set.data)]);
      await log(db, req.user, 'add colour set', `${key} (${set.name})`);
      return { status: 201, body: { key, name: set.name, ...set.data, builtIn: false, shown: true } };
    });
    res.status(made.status).json(made.body);
  });

  // { shown } for any of them; { name, description } for a template
  router.post('/choices/:kind/:key', express.json(), async (req, res) => {
    const { kind, key } = req.params;
    if (!KINDS.includes(kind)) return res.status(404).json(NO_CHOICE.body);
    const { shown } = req.body ?? {};
    const text = (v, max) => (v === undefined ? null : typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : false);
    const [name, description] = kind === 'template' ? [text(req.body?.name, 40), text(req.body?.description, 80)] : [null, null];
    if (name === false || description === false) return res.status(400).json({ error: 'A name has up to 40 letters, a description up to 80.' });
    if ((shown !== undefined && typeof shown !== 'boolean') || (shown === undefined && name === null && description === null)) return res.status(400).json({ error: 'Nothing to change' });
    const done = await change(async (db, catalog) => {
      const list = listOf(catalog, kind);
      const entry = list.find((c) => c.key === key);
      if (!entry) return NO_CHOICE;
      if (name && list.some((c) => c.key !== key && c.name.toLowerCase() === name.toLowerCase())) return { status: 400, body: { error: 'This name is in use.' } };
      if (shown === false && lastShown(list, key)) return keep(kind);
      await db.query(
        `INSERT INTO choices (kind, key, shown, name, description) VALUES ($1, $2, COALESCE($3, true), $4, $5)
         ON CONFLICT (kind, key) DO UPDATE SET shown = COALESCE($3, choices.shown), name = COALESCE($4, choices.name), description = COALESCE($5, choices.description), updated_at = now()`,
        [kind, key, shown ?? null, name, description],
      );
      if (shown !== undefined && shown !== entry.shown) await log(db, req.user, `${shown ? 'show' : 'hide'} ${kind}`, key);
      if (name !== null || description !== null) await log(db, req.user, `edit ${kind}`, `${key} (${name ?? entry.name})`);
      return { status: 200, body: { ...entry, shown: shown ?? entry.shown, ...(name && { name }), ...(description && { description }) } };
    });
    res.status(done.status).json(done.body);
  });

  // only colour sets can be removed. A job that uses one keeps its own copy of the values.
  router.delete('/choices/colours/:key', async (req, res) => {
    const { key } = req.params;
    const done = await change(async (db, catalog) => {
      const entry = catalog.colours.find((c) => c.key === key);
      if (!entry) return NO_CHOICE;
      if (lastShown(catalog.colours, key)) return keep('colours');
      await db.query("INSERT INTO choices (kind, key, shown, removed_at) VALUES ('colours', $1, false, now()) ON CONFLICT (kind, key) DO UPDATE SET shown = false, removed_at = now(), updated_at = now()", [key]);
      await log(db, req.user, 'remove colour set', `${key} (${entry.name})`);
      return { status: 200, body: { removed: key } };
    });
    res.status(done.status).json(done.body);
  });

  router.get('/users', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.ai_runs, u.blocked_at, (SELECT count(*)::int FROM jobs j WHERE j.user_id = u.id) AS jobs
         FROM users u ORDER BY u.created_at, u.email`,
    );
    res.json(rows.map((u) => ({
      id: u.id, name: u.name, email: u.email, role: isAdmin(admins, u) ? 'admin' : 'user',
      jobs: u.jobs, aiRuns: u.ai_runs, blocked: u.blocked_at !== null, you: u.id === req.user.id,
    })));
  });

  // Blocked: signed out everywhere, and no new session. No admin can be blocked, so the last one cannot be lost.
  router.post('/users/:id/block', async (req, res) => {
    const user = await person(req.params.id);
    if (!user) return res.status(404).json(NO_USER);
    if (isAdmin(admins, user)) return res.status(409).json({ error: 'An admin cannot be blocked' });
    await together(async (db) => {
      const changed = await db.query('UPDATE users SET blocked_at = now() WHERE id = $1 AND blocked_at IS NULL', [user.id]);
      await db.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
      if (changed.rowCount) await log(db, req.user, 'block user', user.email);
    });
    // after the block, so nothing new can be queued: what they already have queued or running stops
    for (const id of await jobs.stopAllOf(user.id)) await log(pool, req.user, 'cancel job', `${id} (blocked ${user.email})`);
    res.json({ id: user.id, blocked: true });
  });

  router.post('/users/:id/unblock', async (req, res) => {
    const user = await person(req.params.id);
    if (!user) return res.status(404).json(NO_USER);
    await together(async (db) => {
      const changed = await db.query('UPDATE users SET blocked_at = NULL WHERE id = $1 AND blocked_at IS NOT NULL', [user.id]);
      if (changed.rowCount) await log(db, req.user, 'unblock user', user.email);
    });
    res.json({ id: user.id, blocked: false });
  });
  return router;
}
