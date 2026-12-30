CREATE TABLE sessions (
  id_hash    text PRIMARY KEY, -- HMAC of the id in the cookie: the table alone cannot be used to sign in
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_id ON sessions (user_id);
