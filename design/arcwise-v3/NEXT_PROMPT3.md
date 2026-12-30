NEW TASK: build the Admin area from board 6 (design/arcwise-v3/source/Admin.dc.html). PLAN ONLY, no edits, no commits.

Read: Admin.dc.html (all views: Jobs, Users, Templates, Colours and fonts), the server, the database layer and migrations, the auth/session code, and design/arcwise-v3/DIFFERENCES.md.

Give me:
1. Every feature on the Admin board, per view, and what data each one needs. Mark each: already in the database/server, or missing.
2. What the server must add: database migration (users.role, users.blocked_at, jobs counters such as AI runs, stored templates / colour sets / font sets, a settings table if needed), ADMIN_EMAILS in .env (do not print its value), a requireAdmin check on /api/admin/*, the admin API routes, how a blocked user is stopped (sessions, new jobs, running jobs), and what happens to existing users and jobs.
3. Security: who can become admin, how admin actions are checked and logged, what an admin may see of other users' jobs and files (privacy), protection against an admin blocking themselves or the last admin.
4. A small-steps plan (each step testable alone, nothing breaks between steps) with a time guess per step. Order: server first, then the page.
5. Which existing tests break, and the new tests you would write. Tests must never touch the main database and never call the Claude API.
6. Risks and questions, with your recommendation first in each.

Rules for later (not now): one migration needs my explicit OK. Admin is a new branch from feature/step-flow named feature/admin. Do NOT push. Do NOT commit .env, jobs/ or node_modules. Never print or log secrets or tokens.
Wait for my "go".
