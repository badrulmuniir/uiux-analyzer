# ArcWise v3 design spec (source of truth for the React port)

Design owner: Badrul. Design file: Claude Design artifact "ArcWise v3" (7 boards, 1280 px wide).
Source files are in `source/`. Reference renders of the logo and background are in `reference/`.

Rule: the `.dc.html` files are the truth for layout, copy and CSS. This spec lists what must not be lost.
Copy text word for word. Do not invent text, icons or illustrations. No stock icons.

## 1. Boards and where they go in the app

| Board file | Title | Page in the React app |
|---|---|---|
| Main.dc.html | 1 Home | Home / landing |
| Upload.dc.html | 2 Upload a site | Upload page |
| Flow.dc.html | 3 Agents 1 to 5 | Job page while Agents 1 to 4 run, and results |
| Template.dc.html | 4 Pick a template | Template, colours and fonts picker |
| FlowBuild.dc.html | 5 Agent 5 builds | Job page while Agent 5 builds the React site |
| Admin.dc.html | 6 Admin | Admin pages |
| Login.dc.html | 7 Sign in | Sign in (Google OAuth) |

Map each board to an existing route. If a route does not exist, list it in the plan before creating it.
Backend, API routes, job logic and database are NOT part of this task. Do not change them.

## 2. Tokens

Dark is the default theme. Light theme is `data-theme="light"`.

| Token | Dark | Light |
|---|---|---|
| --bg | #0E1426 | #FAF9F7 |
| --panel | #151D36 | #FFFFFF |
| --panel2 | #1B2544 | #F1EFEA |
| --line | #26304F | #E4E0D8 |
| --line2 | #37425F | #CFCAC0 |
| --line3 | #6B6A65 | #9A978F |
| --text | #EEF1F8 | #0E1426 |
| --muted | #9FA8C4 | #5F5C55 |
| --accent | #EC4899 | #BE185D |
| --accent-bg | #3A1228 | #FCE7F3 |
| --ok / --warn / --bad | #4ADE80 / #FBBF24 / #F87171 | #166534 / #92400E / #B42318 |
| --ok-bg / --bad-bg / --warn-bg | #10301D / #3A1A1D / #3A2C12 | #DCF5E5 / #FDE8E8 / #FEF0D8 |

Fixed colours (both themes unless noted):
- Button: white `#FFFFFF`, text navy `#14205C`, hover `#BFD2FF`. Light theme hover `#D6E2FF`, text `#24357F`.
- Logo ring: gradient `#5D74C9` to `#AFC0FF`. Light: `#5B73D6` to `#24357F`. Agent dots lit `#F4F7FF`, off `#3C4D8E`. Retry flash `#F9A8D4`.
- Pink `#F9A8D4` is only for the retry flash and the Home pipeline dot. Buttons are never pink.

Fonts (Google Fonts):
- Inter 400, 500, 600 for body and UI.
- Source Serif 4 (400, 600, italic 400) for headings, class `.h`, letter-spacing -0.02em.
- Fraunces italic 300 for the "ArcWise" wordmark, letter-spacing -0.01em.

## 3. Motion catalogue (build all of it, 100%)

Respect `prefers-reduced-motion: reduce` everywhere: no loops, show still frames (rules in section 4).

### 3.1 Logo (most important)
Self-contained SVG + JS animation. Port it by copying, do not redraw or rewrite.
- Template with placeholders: `reference/logo-template-with-placeholders.html`.
- Placeholders: `__N__` (0 = loop, 1 to 5 = running with N agents lit), `__L__` (light true/false), `__S__` (1.3 small, 1 big), `__W__` (stroke 5 small, 3 big), `__A__`, `__B__` (ring gradient), `__F__` (glow filter).
- Same replacement rules as `arcDoc(n, light, small)` in `source/Flow.dc.html`.
- It is shown inside `<iframe srcdoc=...>` (title "ArcWise logo animation", `tabindex=-1`, `aria-hidden`, `pointer-events:none`, transparent background). Keep the iframe approach.
- Loop (n = 0), 12.2 s, runs forever: drop falls, ring draws itself, 5 agent dots pop in, ring tilts and spins in 3D with a light sweep, agents light up one by one with one retry on Agent 4 (pink flash), "done" sweep and two ring pulses, everything folds back into the centre dot.
- Running (n = 1 to 5): N agents lit, centre dot lit, continuous 3D tilt, travelling light between agents, ring pulse. No tick mark anywhere.
- Where it shows: header (small, 42 px, `margin:-6px`), Upload page (big, 130 px), running overlay on Flow/FlowBuild (200 px, `n = ceil(step / 2)` clamped 1 to 5), Sign in (huge background, see 3.8).
- Reduced motion: still frame (the script already handles it).

### 3.2 Wordmark card flip
"ArcWise" in Fraunces italic 300, white (`var(--text)`). Flips like a card every 10 s. Back side also says "ArcWise" in the same font.
Markup: `.wordmark.wmflip` > hidden real text (for screen readers) + `.wi[aria-hidden]` > `.wf` + `.wb`.
CSS: `.wmflip{display:inline-grid;perspective:420px}`, `.wi{animation:wmf 10s cubic-bezier(.45,1.25,.5,1) infinite;transform-style:preserve-3d}`, `.wf,.wb{backface-visibility:hidden}`, `.wb{transform:rotateX(180deg)}`.
`@keyframes wmf{0%,62%{rotateX(0)}70%,90%{rotateX(180deg)}98%,100%{rotateX(360deg)}}`.
Used in the header of every board.

### 3.3 3D dot network background (Upload and Template pages)
- Copy from `reference/network-background-dark.html` (built from `bgCss` + `bgJs` in `source/Upload.dc.html`, light version uses `light = true`).
- Canvas of rotating projected 3D points, links between near points, travelling pulses, pointer parallax, DPR capped at 2.
- Own pause button (`#b`, `aria-pressed`, "Pause background"). Keep it. It also joins the global Pause (section 4).
- Shown in an iframe behind the page content, `aria-hidden`.

### 3.4 Buttons
- All former pink buttons (`.pinkb`, `.playb`, pressed `.ctl button[aria-pressed="true"]`) are white with navy text, hover soft blue `#BFD2FF`. Light theme has an inset 1 px border.
- Sidebar toggle buttons (Flow/FlowBuild `.btn.tgl`, Upload/Template `.iconb`): hover `scale:1.14`, background `#BFD2FF`, colour `#14205C`; active `scale:.94`. Light: `#D6E2FF` / `#24357F`. Transition `.18s`, `scale .18s cubic-bezier(.2,.9,.3,1.3)`.
- Use the individual `scale` / `translate` CSS properties for hover, so they are not blocked by animations on `transform`.

### 3.5 Step navigation (Flow and FlowBuild)
Number circles 1 to 5 (`.nb`), classes: `run` (running), `cu` (current), `dn` (done).
- Current or running circle: white fill, dark navy `#14205C` number, weight 600. Light theme: navy `#24357F` fill, white number.
- Done circle: outline `#7F9CFF`, number `#BFD2FF`.
- Current, non-stop: `nbring 1.6s ease-out infinite` (box-shadow ring 0 to 10 px, `rgba(191,210,255,.65)` to 0) and `nbbreath 2.4s ease-in-out infinite` (scale 1 to 1.12).
- Moving to the next agent: `nbgo .6s cubic-bezier(.2,.9,.3,1.2)` (scale .55 and x -14 px to scale 1.22 to 1), then ring and breath start at .6 s.
- First draw: `nbpop .3s` (scale .5 to 1).
- Hover: `scale:1.18`, background `#BFD2FF`, number `#14205C`, shadow ring 4 px `rgba(191,210,255,.25)`, `animation:none`.

Top tab pills (`.pill`, current `.pc`):
- Current pill: white, navy text. Light theme: navy with white text.
- Enters from the left when the current agent changes: `pcgo` (x -26 px, scale .82 to 1.08 to 1).
- Non-stop: `pcglow` (ring 0 to 9 px `rgba(191,210,255,.5)`), plus a sweeping light `pcsweep` (x -120% to 120%).
- Clickable pills: hover `scale:1.06`, `#BFD2FF`, text `#14205C`.

### 3.6 Results panel accordion headers (`.sh`, 5 sections)
- Open or last-clicked section is light blue (`#BFD2FF`, text `#14205C`; light theme `#D6E2FF`). It follows what the user clicked, NOT the current agent.
- The open header has NO animation (no slide, glow, sweep, title or chevron movement).
- Other headers on hover: light blue tint gradient (`rgba(191,210,255,.26)` to `.10`), 1 px inset outline `rgba(191,210,255,.6)`, title slides right 4 px and turns white, chevron grows and drops 2 px, one-time light sweep (`shsweep`).
- New content in a section: `shin` (brightness 1.35 and x -10 px, settles in 0.6 s). `shpulse` is the inset white pulse used for attention.

### 3.7 Home page
- Entrance: `ua` / `ub` fade and rise 10 px, `.45s`, stagger `.12s .24s .36s`.
- Bars: `ga` / `gb` grow width from 0, 1.4 s ease-out.
- Scroll reveal: `rv` (opacity 0, rise 32 px) with `animation-timeline:view()`, `animation-range: entry 0% entry 55%`, inside `@supports`. Without support, show normally.
- Pipeline diagram "How the agents work together": 6 nodes (Upload, Agent 1 to 5), line with a pink dot travelling left to right (`pd 8s linear infinite`), dashed accent loop under Agent 2 to Agent 4 with a dot (`ld 4s linear infinite`), caption "Not good enough? Try again, up to 3 times". Agents 2 and 4 have the accent border.
  - NOTE: the diagram draws the retry loop from Agent 4 back to Agent 2 (owner's choice on the design). The real pipeline retries Agent 3. This diagram is visual only: do not change any pipeline logic. Ask the owner if this should be Agent 3.
- Three small feature demos have play/pause buttons (white). Keep behaviour of the source.

### 3.8 Sign in page
- Big logo (loop) behind the card: `min(820px,105vmin)` square, centered, `opacity:.5`, `pointer-events:none`, `z-index:0`.
- Card: panel colour at 88 % mixed with transparent, `backdrop-filter: blur(3px)`, 1 px `--line2` border, `z-index:1`.

### 3.9 Running overlay (Flow, FlowBuild)
Over the preview while a step runs: full-cover layer `rgba(9,13,28,.6)`, logo `runDoc` 200 px, step title in white 15 px, `role="status"` `aria-live="polite"`.
`lgfloat` (up and down 16 px with rotate -4 to 4 deg) and `lgshadow` keyframes exist in the Flow files for a floating logo with a shadow. Keep both.

## 4. Pause motion (NEW, not in the design yet, required)
WCAG 2.2.2 (Pause, Stop, Hide): moving content that lasts over 5 s needs a pause control.
- Header button "Pause motion" (toggle, `aria-pressed`), same white button style. Saved in `localStorage` (wrap in try/catch).
- Sets `data-motion="off"` on the root. CSS: `[data-motion="off"] *{animation:none!important}` plus: logo iframes re-render with the still frame, wordmark stays on the front, network canvas stops, pulses and sweeps stop.
- Default is ON (motion) unless `prefers-reduced-motion: reduce`, then default is off.
- The network background keeps its own button and stays in sync with this one.

## 5. Accessibility floor (do not lose)
- Keyboard focus visible on every control, `outline-offset:2px`.
- Decorative iframes and canvases are `aria-hidden`; wordmark has real hidden text.
- Contrast: white button navy text OK. Do not put text on light blue below 4.5:1.
- Everything works at 360 px width. Boards were designed at 1280 px. Phone and light mode were NOT visually checked in the design: check them during the port.

## 6. Known gaps in the design (be honest, do not hide)
- Not checked on screen after the last hover changes (step circles, pills, Results headers, toggle buttons).
- Light theme and phone width not reviewed for the new motion.
- Home still has pink bullets and progress bars (only buttons became white).
- Flow files have `info.did`, `info.gave`, `info.next` placeholders that were in the design before.
- Template/Upload files are large (~440 KB) because template previews are embedded. Do not copy those embedded previews into the app. Use the real generated templates from Agent 5.

## 7. Done means
1. Every board matches its `.dc.html` at 1280 px in dark and light.
2. Every item in section 3 exists and runs, with the exact values above.
3. Pause motion works and reduced motion is respected.
4. `npm run build` passes (and lint and tests if the project has them). Existing features still work: upload, job progress, results, template pick, Agent 5 output, admin, Google sign in.
5. No changes to backend, `.env`, `jobs/`, `node_modules`. Nothing pushed.
