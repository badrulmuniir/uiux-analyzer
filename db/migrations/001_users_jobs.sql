CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub    text UNIQUE,
  email         text NOT NULL UNIQUE,
  name          text,
  avatar_url    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE jobs (
  id               text PRIMARY KEY CHECK (id ~ '^[a-z0-9]{10}$'),
  user_id          uuid REFERENCES users (id) ON DELETE SET NULL,
  site_name        text NOT NULL,
  status           text NOT NULL,
  template         text,
  colours          text,
  font             text,
  score_before     integer,
  score_after      integer,
  score_react      integer,
  problems_before  integer,
  problems_after   integer,
  problems_react   integer,
  created_at       timestamptz NOT NULL,
  finished_at      timestamptz,
  files_removed_at timestamptz,
  -- copies of the job's meta.json, status.json and result.json: the result page is drawn from these.
  -- json, not jsonb: text taken from a page may hold characters jsonb refuses.
  meta             json NOT NULL,
  progress         json,
  result           json
);

CREATE INDEX jobs_created_at ON jobs (created_at DESC);
CREATE INDEX jobs_user_id ON jobs (user_id);
