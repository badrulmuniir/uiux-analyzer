Do these two files in order, in one go.

PART 1: read design/arcwise-v3/NEXT_PROMPT4.md and do its steps 1 to 4 (fix test:auth timeout, run the old tests one at a time, build the retry limit, commit so git status is clean except the untracked reference/ items). Do NOT stop at its STOP line; do not give the browser-test instructions yet. If a test fails or you need my OK for a change to a test line, stop and ask.

PART 2: when feature/step-flow is clean and committed, read design/arcwise-v3/NEXT_PROMPT5.md and do exactly what it says (new branch feature/admin, steps 1 to 3, then STOP and wait for my "go"). Show me the 003_admin.sql first and wait for my OK before creating or running it.

At the first stop, also give me the exact clicks to test the new step-by-step flow in the browser (fake fixes first, then a real AI job), because I have not tested it yet.
Do NOT push. Do NOT commit .env, jobs/ or node_modules.
