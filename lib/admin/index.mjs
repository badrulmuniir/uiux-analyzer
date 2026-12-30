// Who is an admin, and what only an admin may do. The one source is ADMIN_EMAILS: no page and no route changes it.
// users.role is a copy, brought up to date at start-up and at each sign-in.
import express from 'express';

export const adminEmails = (text) => new Set(String(text || '').split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean));

export const syncRoles = (pool, admins, userId = null) => pool.query(
  `UPDATE users SET role = CASE WHEN lower(email) = ANY($1::text[]) THEN 'admin' ELSE 'user' END WHERE $2::uuid IS NULL OR id = $2`,
  [[...admins], userId],
);

export const isAdmin = (admins, user) => Boolean(user) && admins.has(String(user.email).toLowerCase());

export function adminRouter({ admins }) {
  const router = express.Router();
  // anyone else gets the answer of an address that does not exist
  router.use((req, res, next) => (isAdmin(admins, req.user) ? next() : res.status(404).json({ error: 'Not found' })));
  return router;
}
