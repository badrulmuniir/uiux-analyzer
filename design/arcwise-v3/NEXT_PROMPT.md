Yes, apply the test line changes to tests/auth.mjs, tests/pick-theme.mjs and tests/picker-screen.mjs. The proposed diff is in C:\Users\Honor\AppData\Local\Temp\claude\s\064939015541\scratchpad\old-test-changes.patch (if it is gone, redo the same changes: replace each "Next: pick template" click with Upload and start Agent 1, then Start Agent 2, 3, 4, then the Pick a template link; and the other changes from your table).
Then run test:auth, test:pick and test:picker one at a time and show me the results. Local commit "step-flow: update old tests for the new flow".
One more change: limit "Retry this agent" to 3 per agent per job (same as Run again), with a clear message on the page when the limit is reached. Add it to the tests.
Then STOP. I will test in the browser.
You are on branch feature/step-flow. Do NOT push. Do NOT commit .env, jobs/ or node_modules.
