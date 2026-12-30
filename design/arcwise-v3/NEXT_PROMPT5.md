GO for Admin. Start only if feature/step-flow is clean and committed (git status clean except the untracked reference/ items). If not, stop and tell me.
Create and stay on a new branch from feature/step-flow: feature/admin.

Decisions (all your recommendations accepted, with these changes):
- Q1: "Add template" WILL be built, as the LAST step (step 9), with your package format and safety design accepted, plus 3 conditions:
  a) SPIKE FIRST. Before building the rest of step 9, write a small throw-away test that proves the sandboxed, no-network headless Chromium pre-render cannot read files on this PC (including .env), cannot reach the network, and cannot reach the API on port 3001. If it cannot prove this, STOP and tell me.
  b) Provide a valid sample template zip (made from the existing floatbar template) and a short README for template authors in design/arcwise-v3/TEMPLATE_AUTHORS.md.
  c) Only ADMIN_EMAILS can be admin. No route to add admins.
- Q2: no "Add font". Show/hide only for the three built-in fonts.
- Q3: build "Add colour set" with the 4.5:1 contrast check, values saved with each job.
- Q4 to Q7: your recommendations.
- Item 8 is done before this task.

Migration 003_admin.sql: show me the full SQL first and wait for my OK before creating or running it. Never run a migration on my main database without telling me. Tell me the exact pg_dump backup command to run myself first (no passwords in it, I will enter it). Add the status and report columns for templates into the same migration.

Work in steps 1 to 9 from your plan. After each step: run the tests (one at a time, memory is low), local commit "admin: <step>".
STOP after step 3 and wait for my "go". Then do steps 4 to 8 and STOP. Then do the step 9 spike only and STOP and report.

Rules: tests never touch the main database and never call the Claude API. Show me each existing test line you change. Never print or log secrets or tokens. Do NOT push. Do NOT commit .env, jobs/ or node_modules.
