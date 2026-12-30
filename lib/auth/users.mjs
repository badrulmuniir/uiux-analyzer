// The person behind a verified Google account: found by google_sub, else by email, else created.
// Returns null when the email belongs to a user who signs in with a different Google account.
export async function signInUser(pool, { sub, email, name, picture }) {
  const mail = String(email).toLowerCase();
  const fill = [name || null, picture || null];
  const bySub = await pool.query(
    'UPDATE users SET name = COALESCE($2, name), avatar_url = COALESCE($3, avatar_url), last_login_at = now() WHERE google_sub = $1 RETURNING id',
    [sub, ...fill],
  );
  if (bySub.rows[0]) return bySub.rows[0].id;
  const byEmail = await pool.query(
    `INSERT INTO users (google_sub, email, name, avatar_url, last_login_at) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE SET google_sub = EXCLUDED.google_sub, name = COALESCE(EXCLUDED.name, users.name),
       avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url), last_login_at = now()
     WHERE users.google_sub IS NULL
     RETURNING id`,
    [sub, mail, ...fill],
  );
  return byEmail.rows[0]?.id ?? null;
}
