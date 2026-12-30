// Google sign-in (OAuth code flow with PKCE, state and nonce) and server-side sessions.
// Client values, codes, tokens and Google's error text are never logged: some error messages carry the token.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { signInUser } from './users.mjs';
import { isAdmin, syncRoles } from '../admin/index.mjs';

const SESSION = 'arcwise_session';
const FLOW = 'arcwise_oauth';
const SESSION_MS = 30 * 24 * 3600 * 1000;
const FLOW_MS = 10 * 60 * 1000;
const PREVIEW_MS = 60 * 60 * 1000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const random = () => randomBytes(32).toString('base64url');
const cookie = (req, name) => {
  for (const part of (req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
};
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createAuth({ pool, env = process.env, admins = new Set() }) {
  const secret = env.SESSION_SECRET || '';
  if (secret.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 random characters');
  const frontend = (env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const redirectUri = env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/auth/google/callback';
  const clientId = env.GOOGLE_CLIENT_ID || '';
  const google = () => (clientId && env.GOOGLE_CLIENT_SECRET ? new OAuth2Client({ clientId, clientSecret: env.GOOGLE_CLIENT_SECRET, redirectUri }) : null);
  const production = env.NODE_ENV === 'production';
  const testLogin = env.ARCWISE_TEST_LOGIN === '1' && !production;

  const mac = (text) => createHmac('sha256', secret).update(text).digest('base64url');
  const options = (path) => ({ httpOnly: true, sameSite: 'lax', secure: production, path });

  async function startSession(res, userId) {
    await syncRoles(pool, admins, userId);
    const id = random();
    // one statement: a blocked user gets no session, even if blocked a moment ago
    const made = await pool.query('INSERT INTO sessions (id_hash, user_id, expires_at) SELECT $1, id, $3 FROM users WHERE id = $2 AND blocked_at IS NULL', [mac(id), userId, new Date(Date.now() + SESSION_MS)]);
    if (!made.rowCount) return false;
    res.cookie(SESSION, id, { ...options('/'), maxAge: SESSION_MS });
    return true;
  }

  async function userOf(req) {
    const id = cookie(req, SESSION);
    if (!id) return null;
    const { rows } = await pool.query(
      'SELECT u.id, u.email, u.name, u.avatar_url FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = $1 AND s.expires_at > now() AND u.blocked_at IS NULL',
      [mac(id)],
    );
    return rows[0] ?? null;
  }

  const router = express.Router();

  router.get('/auth/google', async (req, res) => {
    const client = google();
    if (!client) return res.status(503).json({ error: 'Google sign-in is not set up on this server' });
    const state = random(), nonce = random();
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
    // kept by the browser for ten minutes and signed, so the callback can trust it
    const flow = Buffer.from(JSON.stringify({ state, nonce, codeVerifier, until: Date.now() + FLOW_MS })).toString('base64url');
    res.cookie(FLOW, `${flow}.${mac(flow)}`, { ...options('/auth'), maxAge: FLOW_MS });
    res.redirect(client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'], state, nonce, prompt: 'select_account',
      code_challenge: codeChallenge, code_challenge_method: CodeChallengeMethod.S256,
    }));
  });

  router.get('/auth/google/callback', async (req, res) => {
    const [flow, signature] = String(cookie(req, FLOW) || '').split('.');
    res.clearCookie(FLOW, options('/auth'));
    let kept = null;
    if (flow && same(signature, mac(flow))) kept = JSON.parse(Buffer.from(flow, 'base64url').toString());
    if (!kept || kept.until < Date.now() || !same(req.query.state, kept.state)) {
      return res.status(400).json({ error: 'Sign-in could not be checked. Start again.' });
    }
    const back = (error) => res.redirect(`${frontend}/login?error=${error}`);
    if (req.query.error) return back(req.query.error === 'access_denied' ? 'not_allowed' : 'failed');
    const client = google();
    if (!client || typeof req.query.code !== 'string') return back('failed');
    let person;
    try {
      const { tokens } = await client.getToken({ code: req.query.code, codeVerifier: kept.codeVerifier });
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId }); // signature, issuer, audience, expiry
      person = ticket.getPayload();
    } catch (e) {
      console.error('sign-in failed: Google did not accept the code or the id token', e?.response?.status ?? '');
      return back('failed');
    }
    if (!same(person?.nonce, kept.nonce)) return back('failed');
    if (!person.sub || !person.email || person.email_verified !== true) return back('not_allowed');
    const userId = await signInUser(pool, person);
    if (!userId) return back('not_allowed');
    if (!await startSession(res, userId)) return back('blocked');
    res.redirect(frontend);
  });

  router.post('/auth/logout', async (req, res) => {
    const id = cookie(req, SESSION);
    if (id) await pool.query('DELETE FROM sessions WHERE id_hash = $1', [mac(id)]);
    res.clearCookie(SESSION, options('/'));
    res.status(204).end();
  });

  router.get('/api/me', async (req, res) => {
    const user = await userOf(req);
    if (!user) return res.status(401).json({ error: 'Sign in first' });
    res.json(isAdmin(admins, user) ? { ...user, admin: true } : user); // the field is there for admins only
  });

  // tests only: a session without Google. Not registered unless asked for, and never in production.
  if (testLogin) {
    router.post('/auth/test-login', express.json(), async (req, res) => {
      if (!LOOPBACK.has(req.socket.remoteAddress)) return res.status(404).json({ error: 'Not found' });
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email.includes('@')) return res.status(400).json({ error: 'Send an email' });
      const userId = await signInUser(pool, { sub: `test:${email}`, email, name: 'Test user' });
      if (!userId) return res.status(409).json({ error: 'This email signs in with Google' });
      if (!await startSession(res, userId)) return res.status(403).json({ error: 'This account is blocked' });
      res.json({ id: userId });
    });
  }

  return {
    router,
    frontendOrigin: new URL(frontend).origin,
    googleReady: Boolean(google()),
    async requireUser(req, res, next) {
      req.user = await userOf(req);
      if (!req.user) return res.status(401).json({ error: 'Sign in first' });
      next();
    },
    // A preview runs sandboxed, so its scripts and fonts arrive without the cookie: the address carries the proof.
    previewKey(jobId) {
      const until = Date.now() + PREVIEW_MS;
      return `${until}-${mac(`preview:${jobId}:${until}`)}`;
    },
    previewKeyValid(jobId, key) {
      const [, until, signature] = /^(\d+)-(.+)$/.exec(key) || [];
      return Boolean(until) && Number(until) > Date.now() && same(signature, mac(`preview:${jobId}:${until}`));
    },
    removeExpired: () => pool.query('DELETE FROM sessions WHERE expires_at <= now()'),
  };
}
