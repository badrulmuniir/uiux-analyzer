// npm run db:import-jobs -> a record for every job folder with a readable result. Safe to run again.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPool } from '../lib/db/connect.mjs';
import { jobStore, readFolder } from '../lib/db/jobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JOBS = process.env.JOBS_DIR ? path.resolve(process.env.JOBS_DIR) : path.join(ROOT, 'jobs');
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add it to .env (see .env.example).');
  process.exit(1);
}
const pool = openPool(process.env.DATABASE_URL);
const store = jobStore(pool);
let added = 0, updated = 0;
const skipped = [];
try {
  for (const d of fs.existsSync(JOBS) ? fs.readdirSync(JOBS, { withFileTypes: true }) : []) {
    if (!d.isDirectory()) continue;
    const dir = path.join(JOBS, d.name);
    const { meta, result } = readFolder(dir);
    if (!/^[a-z0-9]{10}$/.test(d.name)) skipped.push([d.name, 'the folder name is not a job id']);
    else if (!meta) skipped.push([d.name, 'no readable meta.json']);
    else if (!result) skipped.push([d.name, 'no readable result.json']);
    else {
      const created = await store.save(d.name, dir);
      if (created === null) skipped.push([d.name, 'a draft that was never analysed']);
      else if (created) added++;
      else updated++;
    }
  }
  console.log(`Imported ${added} new, updated ${updated}, skipped ${skipped.length}.`);
  for (const [name, why] of skipped) console.log(`  skipped ${name}: ${why}`);
} catch (e) {
  console.error('Import failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
