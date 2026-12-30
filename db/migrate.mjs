// npm run db:migrate -> applies db/migrations to DATABASE_URL. Safe to run again.
import 'dotenv/config';
import { migrate, openPool } from '../lib/db/connect.mjs';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add it to .env (see .env.example).');
  process.exit(1);
}
const pool = openPool(process.env.DATABASE_URL);
try {
  const applied = await migrate(pool);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to apply: the database is up to date.');
} catch (e) {
  console.error('Migration failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
