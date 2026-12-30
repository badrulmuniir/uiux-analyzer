ALTER TABLE users
  ADD COLUMN role       text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  ADD COLUMN blocked_at timestamptz,
  ADD COLUMN ai_runs    integer NOT NULL DEFAULT 0;

-- empty on old jobs: shown as "–"
ALTER TABLE jobs ADD COLUMN ai_runs integer;

-- changes to the built-in choices, and what an admin adds. Empty = today's behaviour.
CREATE TABLE choices (
  kind        text NOT NULL CHECK (kind IN ('template', 'colours', 'font')),
  key         text NOT NULL,
  name        text,
  description text,
  data        json,     -- colour values; a template's long text and suggested colours and font
  shown       boolean NOT NULL DEFAULT true,
  status      text CHECK (status IN ('needs_review', 'approved')),  -- uploaded templates only
  report      json,     -- an uploaded template's check report
  removed_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, key),
  CHECK (status IS DISTINCT FROM 'needs_review' OR NOT shown)
);

CREATE TABLE admin_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  admin_email text NOT NULL,
  action      text NOT NULL,
  target      text,
  at          timestamptz NOT NULL DEFAULT now()
);
