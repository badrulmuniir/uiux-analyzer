# Database design (job records)

PostgreSQL, used only when `DATABASE_URL` is set. Without it everything is files, as before.
Set up: `npm run db:migrate`, then `npm run db:import-jobs` once for jobs already in `jobs/`. Migrations: `db/migrations/`.

## users (for Google sign-in, a later step; nothing writes it yet)

| Column | Type | Notes |
|---|---|---|
| id | uuid | primary key |
| google_sub | text | unique, may be empty |
| email | text | unique, required |
| name, avatar_url | text | |
| created_at, last_login_at | timestamptz | |

## jobs

| Column | Type | Notes |
|---|---|---|
| id | text | the job id (10 characters), primary key |
| user_id | uuid | may be empty, links to users |
| site_name | text | the uploaded file name |
| status | text | queued, running, done, error |
| template, colours, font | text | |
| score_before, score_after, score_react | integer | empty when there is no number |
| problems_before, problems_after, problems_react | integer | failing rules; "after" only for an accepted fix |
| created_at, finished_at, files_removed_at | timestamptz | |
| meta, progress, result | json | copies of meta.json, status.json, result.json |

`schema_migrations` records which migration files have run.

## Rules

- The pipeline still writes the job folder. The server copies it into the record and reads the record back.
- A draft (uploaded, not yet analysed) has no record.
- After 24 hours the folder is removed, the record stays and `files_removed_at` is set.
- Delete all jobs removes records and folders, except jobs still queued or running.
- A server with its own `JOBS_DIR` (a test server) uses the database only if `ARCWISE_DB=1` is also set.
- `npm run test:db` uses `DATABASE_URL_TEST` only and empties it. The name must end in `_test`.
