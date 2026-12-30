// npm run db:claim-jobs -- <email> -> every job without an owner goes to that user. Safe to run again.
import 'dotenv/config';
import { openPool } from '../lib/db/connect.mjs';

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !process.env.DATABASE_URL) {
  console.error(email ? 'DATABASE_URL is not set. Add it to .env (see .env.example).' : 'Usage: npm run db:claim-jobs -- <email>');
  process.exit(1);
}
const pool = openPool(process.env.DATABASE_URL);
try {
  const user = (await pool.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
  if (!user) {
    console.error('No user has this email. Sign in once with it, then run this again.');
    process.exitCode = 1;
  } else {
    const { rowCount } = await pool.query('UPDATE jobs SET user_id = $1 WHERE user_id IS NULL', [user.id]);
    console.log(`Gave ${rowCount} job${rowCount === 1 ? '' : 's'} without an owner to this user.`);
  }
} catch (e) {
  console.error('Claim failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
