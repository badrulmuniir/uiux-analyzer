// Who is an admin, and what only an admin may do. The one source is ADMIN_EMAILS: no page and no route changes it.
// users.role is a copy, brought up to date at start-up and at each sign-in.
import express from 'express';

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

export function adminRouter({ pool, admins }) {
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
