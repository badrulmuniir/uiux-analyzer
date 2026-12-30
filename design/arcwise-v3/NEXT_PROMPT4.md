Do NOT start Admin yet. First finish feature/step-flow (your item 8). You are on feature/step-flow.

1. test:auth timed out: find out why (slow PC, memory, or a real hang). If it is only slowness, raise that test's timeout; do not weaken any check. If it is a real hang, tell me the cause before changing anything. Show me each test line you change.
2. Run test:pick and test:picker, one at a time, then test:auth, test:login, test:steps, test:steps-ui. Show me the results.
3. Build the retry limit: "Retry this agent" is limited to 3 per agent per job (same as Run again), with a clear message on the page when the limit is reached. Add it to tests/steps-api.mjs and tests/steps-ui.mjs.
4. Commit the three old test files and everything else pending, locally: "step-flow: finish old tests and retry limit". git status must be clean after, except the untracked reference/ items.
5. Tell me: which tests are still not run (test:v3, test:table, test:headings, test:sites), and give me the exact clicks to test the new flow in the browser: first with SKIP_FIX=1 (no AI), then one real AI job.
Then STOP. Do NOT start Admin. Do NOT push. Do NOT commit .env, jobs/ or node_modules.
