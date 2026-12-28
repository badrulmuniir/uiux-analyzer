# Sign-in design

Google sign-in, backend only. On only with `ARCWISE_AUTH=1`; needs `DATABASE_URL`, `SESSION_SECRET` (32+ characters)
and `npm run db:migrate`. A server with its own `JOBS_DIR` takes `ARCWISE_AUTH` from the shell only, never from `.env`.

## Routes

| Route | Does |
|---|---|
| GET /auth/google | starts the OAuth code flow (PKCE, state, nonce; scopes openid email profile) |
| GET /auth/google/callback | checks state, exchanges the code, verifies the id token, signs in, goes to FRONTEND_URL |
| POST /auth/logout | deletes the session row and the cookie |
| GET /api/me | id, email, name, avatar_url, or 401 |
| POST /auth/test-login | tests only: needs ARCWISE_TEST_LOGIN=1, not production, from this computer; otherwise 404 |

Refused accounts (denied at Google, unverified email, or an email that already belongs to another Google account) go to
`FRONTEND_URL/login?error=not_allowed`. A failed exchange goes to `?error=failed`. A bad state is answered with 400.

## Sessions

- Table `sessions`: HMAC of the session id, user_id, created_at, expires_at. 30 days, not extended by use.
- Cookie `arcwise_session`: httpOnly, sameSite=lax, secure in production. Expired rows are removed hourly.
- A change (POST, DELETE) whose Origin is not the frontend is refused.

## What is private

- Everything under `/api/jobs` and `/api/drafts`: 401 without a session.
- A job answers only its owner. Anyone else gets 404, the same as a job that does not exist.
- The list and "delete all jobs" cover the signed-in user's jobs only.
- Pick template previews run sandboxed and cannot send the cookie, so the owner is redirected to a signed address for
  that one job, valid for one hour. Whoever has that address can open the preview during that hour.
- Public: `/api/settings`, `/api/me` and the sign-in routes.

## Old jobs

`npm run db:claim-jobs -- <email>` gives every job without an owner to that user (who has signed in once).

## Screens

- `/login`: one card with the wordmark, "Sign in to ArcWise" and "Continue with Google", a full page load to
  `/auth/google`. `?error=not_allowed` says the account is not approved; any other error says sign-in did not work.
  Screenshots: `fe18-login-dark.png`, `fe18-login-light.png`.
- `/app`: asks `/api/me` first. 401 goes to `/login`, and so does a 401 on any later request. With sign-in off (404)
  the app opens as before, with "Guest session". Opening `/login` while signed in goes to `/app`.
- Sidebar foot: the user's picture (or first letter) and name. It opens the email and "Sign out"; Esc closes it.
- The dev server passes `/api` and `/auth` to the backend.
