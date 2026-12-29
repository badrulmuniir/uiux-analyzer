You are working in the ArcWise project at C:\Users\Honor\analyzer (Express API on 3001, React + Vite app in web/ on 5173).

TASK
Port the finished ArcWise v3 design into the React app in web/, with 100% of the layout, copy and motion.
The design is in design/arcwise-v3/. Read these first, in this order:
1. design/arcwise-v3/SPEC.md (tokens, every motion with exact values, pause motion, accessibility, done checklist)
2. design/arcwise-v3/source/*.dc.html (7 boards: Main, Upload, Flow, Template, FlowBuild, Admin, Login). These are the truth for layout, copy and CSS. They are Design Component files: `<helmet>` = page head, `{{x}}` = a value, `<sc-if>` = if, `<sc-for>` = loop, `renderVals()` = the data for the page.
3. design/arcwise-v3/reference/ (logo template, logo renders, network background)

RULES
- Backend, API routes, job logic, database: do NOT change.
- Copy text word for word. Do not invent text, icons or illustrations. No stock icon packs.
- The logo is an SVG + JS animation in an iframe srcdoc. Copy it from reference/logo-template-with-placeholders.html and fill the placeholders exactly like arcDoc() in source/Flow.dc.html. Do not redraw or rewrite it.
- Use the exact keyframes, timings and colours in SPEC.md section 3. Use individual `scale` and `translate` CSS properties for hover.
- Respect prefers-reduced-motion. Add the new "Pause motion" button (SPEC.md section 4).
- English only. Keep WCAG 2.2 AA: visible focus, contrast, keyboard use, aria-hidden on decoration.
- Do NOT push. Do NOT commit .env, jobs/ or node_modules. Do not print or log secrets, tokens or GOOGLE_CLIENT_ID/SECRET.
- Do not install PostgreSQL. Tests must never touch the main database. Do not call the Claude API in tests.

WORK IN PHASES. Stop at the end of each phase and wait for me to say "go".

PHASE 0 (read only, no edits)
Audit web/: routes, pages, components, styles, how the job page gets progress, how templates are shown, how auth works.
Then give me a plan: board to route map, shared parts to build first (tokens/theme, Header with logo + wordmark flip + Pause motion, Logo component, Network background, Buttons), file list, risks. Ask me only what you cannot decide.

PHASE 1 (foundation)
Tokens and theme (dark default, light via data-theme), fonts, global CSS, Logo component, Wordmark flip, Pause motion (header + data-motion + localStorage), Network background component. Show me each on a small test page. Run the build.

PHASE 2 (pages, one at a time, in this order)
Login, Home, Upload, Flow (Agents 1 to 4), Template, FlowBuild (Agent 5), Admin.
After each page: run the build, tell me the route to open, list which motions from SPEC.md section 3 are on it.

PHASE 3 (check)
Compare each page with its board at 1280 px, dark and light, and at 360 px. Test reduced motion and Pause motion. Fix gaps. Give me a final list: what matches, what differs and why.

First do PHASE 0 now.
