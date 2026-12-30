I interrupted the test run on purpose. First check that no test servers or node processes from the interrupted run are still running (ports 3106, 3107, 5279 and any test server), and stop only those. Do not touch my dev server or Vite.

The test-line changes you applied to tests/auth.mjs, tests/pick-theme.mjs and tests/picker-screen.mjs stay. Do not run the three old tests yet.

Do these in order:
1. Remove the "Pause motion" button from every page (owner decision). Keep respecting prefers-reduced-motion and document.hidden (animations stop when the tab is hidden). Remove the manual pause code only if nothing else uses it. The network background keeps its own small pause button as the board has it. Add to design/arcwise-v3/DIFFERENCES.md: "Pause motion removed by the owner. WCAG 2.2.2 gap for users without reduced-motion on."
2. Limit "Retry this agent" to 3 per agent per job (same as Run again), with a clear message on the page when the limit is reached. Add it to the tests.
3. Update every test that mentions "Pause motion" or counts Tab presses (for example test:login: the first Tab goes to the logo link, the second to the Google button). Show me each test line you change.
4. Then run test:login, test:steps, test:steps-ui, then test:auth, test:pick, test:picker, one at a time (memory is low). Close nothing of mine.
5. Local commit "step-flow: remove pause motion, retry limit, update old tests".
Then STOP and give me the results.

You are on branch feature/step-flow. Do NOT push. Do NOT commit .env, jobs/ or node_modules.
