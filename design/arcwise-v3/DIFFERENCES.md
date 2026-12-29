# ArcWise v3: where the app differs from the design

Kept up to date during the port. "No server support" means the backend, which this task does not change.

## Left out: no server support
- **Admin board** (`Admin.dc.html`): no admin roles, user blocking, or stored templates, colours and fonts.
- **Step-by-step agents**: no "Start Agent 2/3/4" buttons, no "Run again from Agent 2", no "Finish without new design". The server runs all five agents in one go.
- **Template pick after Agent 4**: the template is still picked right after upload, so the upload button stays "Next: pick template".
- **Results panel data**: page tree, outline, layout boxes, problem markers on the preview, counts of fixes by kind, per-step run lines from the server, file sizes, "Download all".
- **Settings "Apply fixes" switch**: the server decides this.

## Changed on purpose
- **Retry loop on Home** goes back to Agent 3, as the real pipeline does (the design draws Agent 2).
- **Home images** are real screenshots of the three templates built from a sample site (the design's image links are not in the folder).
- **One motion setting**: the network background's own pause button and "Pause motion" are the same switch.
- **Network background frame** is not `aria-hidden`: it holds a button, which must stay reachable. Its canvas is hidden.
- **Logo and background files** are copies of the design's, with small run-time switches for "Pause motion" and hidden pages. The drawing code is unchanged. `__W__` is filled everywhere, as in the reference renders (`arcDoc()` in the boards fills only the first).

## Kept although the design does not show them
- Problems table, React site checks, rebuild and retry, notices and error messages (restyled).

## Sign in (`/login`)
- **Added:** the "Pause motion" button, top right (SPEC section 4; not on the board).
- **Kept:** the line "Only approved Google accounts can sign in while ArcWise is in testing." and the sign-in error messages. The board has neither.
- **Logo link** goes to `/`, the app's Home.
- **Padding** above and below the card is 64 px (board: 32 px), so the card never sits under "Pause motion".

## Home (`/`)
- **Added:** the "Pause motion" button in the header (SPEC section 4; not on the board). It also stops the four demos; each demo's own Play button still plays it.
- **Added:** a "Skip to content" link, shown on keyboard focus.
- **Retry loop:** Agent 4 back to Agent 3, in the drawing and in its spoken description. The pink borders moved with it: Agents 3 and 4 (the board has 2 and 4).
- **"Sign in"** opens `/app`, which shows the sign-in page to a visitor who is not signed in.
- **Demo numbers** (13 problems, score 19 to 100 and so on) are the board's example, not real data. Each demo that shows numbers is labelled "Example" (the board has no label).
- **Demos pause** while the page is hidden.
- **Narrow screens** (640 px and less): the header scrolls away instead of staying on top, because it wraps to several rows.
- **Pipeline diagram** can be focused, so it can be scrolled with the keyboard on a narrow screen.

## Upload (`/app`, `/app/settings`)
- **Button** says "Next: pick template" (board: "Upload and start Agent 1"), and the entry page list offers the pages found in the zip (board: "Let me pick after upload").
- **Size limit:** shows the real number when the server gives it ("Up to 50 MB."), the board's sentence until then.
- **Sidebar:** no "Admin" link. The signed-in name opens "Sign out" (board: "Guest session" only).
- **Added:** "Pause motion", top right, beside the background's own button.
- **Settings:** no "Apply fixes" section.
- **Narrow screens (640 px and less):** the sidebar starts closed and opens over the page.

## Job page: Agents 1 to 4 and results (`/app/:id`, board Flow)
- **No step buttons:** all agents run by themselves. So there are no "Start Agent N", "Pick a template", "Run again from Agent 2" or "Finish without new design" buttons.
- **Run lines:** the eight real pipeline steps (the "Task list" with its progress bar) replace the board's three lines per agent; the server reports no progress inside an agent.
- **Preview:** screenshots, not the live pages. Tabs are "Original", "After fix", "React site" (board: "New design"). No problem markers on the preview and no address notes.
- **Score view:** the bars are in the left sidebar when the job is done (board: in the middle during Agent 4).
- **Results, 1 Analysis:** the problem list only; no Pages / Outline / Boxes views, and rows are not clickable.
- **Results, 4 Validation:** no "New critical problems" row.
- **Results, 5 Downloads:** no "Download all" and no file sizes.
- **Text changed to stay true:** Agent 1 "Gives you" drops "Pages, outline, boxes and"; Agent 4 "Next" says the React site is built in the template already picked; finished-agent intros drop "then start Agent N"; the finished text names only the tabs that exist.
- **Added:** "Problems: before and after" table and "Problems in the React site" under the preview; React site checks with rebuild and retry (in 4 Validation); notices; screenshot downloads; queued, failed and not-found states.
- **Narrow screens (760 px and less):** sidebars stack above and below the preview.

## Pick template (second step of `/app`, board Template)
- **Kept from the app:** the step bar, "Back", "Pause previews" and the button "Start analysis" (board: "Build React site"). All agents then run by themselves.
- **Previews:** the server's real previews of your page, scrolling by themselves; they follow "Pause motion".
- **Colour and font choices** are radio buttons (arrow keys) with the board's look, not toggle buttons.
- **Added:** the network background (SPEC 3.3).

## Job page: Agent 5 (board FlowBuild)
- Same page as Flow, in its Agent 5 state. The template was picked before Agent 1, so there is no pick step here.
- The run lines are the real steps (Extract content, Build React site, Check the React site, Check the new site), not the board's three.
- The preview under the running logo shows the screenshot of the original page.
