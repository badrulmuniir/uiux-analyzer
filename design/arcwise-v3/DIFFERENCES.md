# ArcWise v3: where the app differs from the design

Kept up to date during the port. "No server support" means the backend, which this task does not change.

## Left out: no server support
- **Admin board, "Add font"**: left out by the owner. Fonts can only be shown or hidden (no Remove either).
- **Admin board, "Add template" and template "Delete"**: not built yet. The three built-in templates can be hidden and renamed, not deleted.
- **Results panel data**: page tree, outline, layout boxes, problem markers on the preview, counts of fixes by kind, file sizes, "Download all".
- **Settings "Apply fixes" switch**: the server decides this.

## Changed on purpose
- **Retry loop on Home** goes back to Agent 3, as the real pipeline does (the design draws Agent 2).
- **Home images** are real screenshots of the three templates built from a sample site (the design's image links are not in the folder).
- Pause motion removed by the owner. WCAG 2.2.2 gap for users without reduced-motion on.
- **Network background button** pauses only the background. Other motion follows the reduced-motion setting and cannot be paused in the app.
- **Network background frame** is not `aria-hidden`: it holds a button, which must stay reachable. Its canvas is hidden.
- **Logo and background files** are copies of the design's, with small run-time switches for reduced motion and hidden pages. The drawing code is unchanged. `__W__` is filled everywhere, as in the reference renders (`arcDoc()` in the boards fills only the first).

## Kept although the design does not show them
- Problems table, React site checks, rebuild and retry, notices and error messages (restyled).

## Sign in (`/login`)
- **Kept:** the line "Only approved Google accounts can sign in while ArcWise is in testing." and the sign-in error messages. The board has neither.
- **Logo link** goes to `/`, the app's Home.

## Home (`/`)
- Under reduced motion the four demos wait; each demo's own Play button still plays it.
- **Added:** a "Skip to content" link, shown on keyboard focus.
- **Retry loop:** Agent 4 back to Agent 3, in the drawing and in its spoken description. The pink borders moved with it: Agents 3 and 4 (the board has 2 and 4).
- **"Sign in"** opens `/app`, which shows the sign-in page to a visitor who is not signed in.
- **Demo numbers** (13 problems, score 19 to 100 and so on) are the board's example, not real data. Each demo that shows numbers is labelled "Example" (the board has no label).
- **Demos pause** while the page is hidden.
- **Narrow screens** (640 px and less): the header scrolls away instead of staying on top, because it wraps to several rows.
- **Pipeline diagram** can be focused, so it can be scrolled with the keyboard on a narrow screen.

## Upload (`/app`, `/app/settings`)
- The entry page list offers the pages found in the zip (board: "Let me pick after upload").
- **Size limit:** shows the real number when the server gives it ("Up to 50 MB."), the board's sentence until then.
- **Sidebar:** no "Admin" link. The signed-in name opens "Sign out" (board: "Guest session" only).
- **Settings:** no "Apply fixes" section.
- **Narrow screens (640 px and less):** the sidebar starts closed and opens over the page.

## Job page: Agents 1 to 5 and results (`/app/:id`, board Flow)
- **The flow is the board's:** each agent waits for its button. "Run again from Agent 2" works 3 times per job. "Retry this agent" (not on the board) works 3 times per agent per job.
- **Run lines:** the board's three per agent. Agents 1 to 4 report which line they are on; Agent 5 follows the pipeline's steps.
- **Preview:** screenshots, not the live pages (no problem markers, no address notes). Tabs "Original", "After fix", "React site" (board: "New design").
- **Agent 4's checks:** three of the four. "Words, links and images unchanged" does not exist yet.
- **Results, 1 Analysis:** the problem list only; no Pages / Outline / Boxes views, and rows are not clickable.
- **Results while an agent runs:** hidden, as on the board.
- **Finished page:** keeps the app's text and scores in the sidebar (board: "Compare Original, Fix and New design").
- **Added, not on any board:** a failed agent ("Retry this agent"), queued, not found, fix rejected, nothing to fix, fixes off.
- **Added:** "Problems: before and after" table, "Problems in the React site", React site checks with rebuild and retry, notices, screenshot downloads.
- **Still there until the clean-up step:** the old "Task list" view, only for jobs started through the API with all agents at once.
- **Narrow screens (760 px and less):** sidebars stack above and below the preview.

## Pick template (`/app/:id/template`, board Template)
- Opens from "Pick a template" after Agent 4. "Build React site" starts Agent 5.
- **Added:** "Pause previews" (the previews scroll by themselves) and the network background with its pause button (SPEC 3.3).
- **Colour and font choices** are radio buttons (arrow keys) with the board's look, not toggle buttons.
- **No way back on the page** (the board has none): the logo goes to Upload; the job stays in the sidebar list.

## Admin (`/admin`, `/admin/users`, board Admin)
- **Added:** "Queued" and "Waiting" job states, counted under the "Running" filter. A waiting job has "Delete".
- **Real tables and a native dialog** instead of the board's grids and overlay, for keyboard and screen reader use.
- **Admins cannot be blocked**, so their rows have no button (the board hides it only for you).
- **Block** also stops the user's queued and running jobs, and the dialog says so.
- **Sign in page** says what the owner can see.
- **Narrow screens:** the sections go on top and the tables scroll sideways (the board has no phone layout).

