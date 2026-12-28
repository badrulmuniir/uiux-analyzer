# ArcWise design direction v3 (reference for Claude Code)

Date: 2026-12-26. Status: approved by the user. This replaces design-direction-v2.md (Clear, Bold, Calm), which must not be built.

## Files to read
| File | What it is |
|---|---|
| `reference/templates-v3/styles.css` | Exact look of the 3 templates. `#A` = Floatbar, `#B` = Sidebar, `#C` = Big name |
| `reference/templates-v3/render.js` | Which block each template draws, and the adapt rules |
| `reference/templates-v3/behaviour.js` | Scroll animations, active link, More button |
| `reference/templates-v3/sample-sites.js` | 4 sample sites to test with |
| `reference/templates-v3/preview.html` | The approved result. Open it in a browser. Do not read it as text, it holds large embedded images |

These are reference code. Rebuild them as React components in `templates/react-site/`. Do not paste `innerHTML` strings into React. The sample words and pictures are test data only and must never appear in a generated site.

## What the user picks
Three choices. Choosing a template also sets its suggested colour set and font. The user can then change either one.

| Template | Key | Suggested colours | Suggested font |
|---|---|---|---|
| Floatbar | `floatbar` | `moonlight` | `strong` |
| Sidebar | `sidebar` | `garden` | `friendly` |
| Big name | `bigname` | `fiesta` | `classic` |

Server fields: `template`, `colours`, `font`. Accept only the keys on this page. If `colours` or `font` is missing, use the suggested one for the template. Default template: `floatbar`.

Old saved jobs may hold old keys. Map them: `pill` to `floatbar`, `minimal` to `bigname`, `sidebar` stays `sidebar`. Old custom colours are ignored.

## Colour sets
| Set | Primary | Secondary | Third | Text on Third | White on Primary | Primary on Secondary | Text on Third (ratio) |
|---|---|---|---|---|---|---|---|
| `moonlight` | #2B2D42 | #EDF2F4 | #D90429 | #FFFFFF | 13.5 | 12.0 | 5.3 |
| `garden` | #0B6547 | #EAF6F2 | #FFD400 | #1F1E1D | 7.1 | 6.4 | 11.6 |
| `fiesta` | #813405 | #F8DDA4 | #F9A03F | #1F1E1D | 8.7 | 6.5 | 8.0 |

Body text is #1F1E1D. No custom colours, no shine, no "From my site" colours. Third is not used for text on a light background. Links in body text use Primary with an underline.

## Fonts
| Key | Headings | Body |
|---|---|---|
| `strong` | Archivo (wide) | Archivo |
| `friendly` | Bricolage Grotesque | Instrument Sans |
| `classic` | Roboto Serif | Instrument Sans |

All are open licence (OFL). Bundle them from `@fontsource-variable/archivo`, `bricolage-grotesque`, `roboto-serif` and `instrument-sans`. Use the `wdth` files for the three heading fonts, because the templates change letter width. Bundle only the chosen font set in each generated site. Nothing loads from the internet. Exact weights, widths and spacing are in `styles.css` under `html[data-f]`.

## Templates and motion
| Template | Layout | Motion |
|---|---|---|
| Floatbar | Small menu bar floats on top. Full-screen sections | ~~Each section slides over the last one. A block slides to the active link~~ (dropped, see decision 34) |
| Sidebar | Full-height side panel with name, menu, address. Top bar on phones | ~~Photos open like a curtain. A block slides to the active link~~ (dropped as written, see decision 34) |
| Big name | Site name as wide as the screen | ~~Name shrinks into the top bar. Photos swap while the list scrolls. Letters get wider on the active item~~ (dropped, see decision 34) |

Motion rules:
- With `prefers-reduced-motion: reduce`, nothing moves ~~and sections do not stack~~ (dropped: sections never stack).
- All content is visible without the animation code running.
- No motion library. CSS and one small script are enough.

## Adapt rules (most important part)
| If the site has | Do this |
|---|---|
| No hero photo | Draw the hero as big text on a full colour block. No empty photo box |
| Items without photos | Draw a list with big names and lines. Never an empty picture column |
| 2 to 4 items, all with photos (Floatbar) | One big photo and rows. Any other number: use the list |
| Site name longer than 20 letters | Show the name at normal size in every template. No shrinking name in Big name |
| Menu links that do not fit | Move the last links into a **More** button. Measure the real width again on resize. Sidebar shows all links on a computer |
| Heading of 31 to 55 letters | 72% size. Longer than 55: 52% size |
| Table with more than 3 columns | Put it in a box that scrolls sideways. The box can get keyboard focus and has a label |
| Section taller than the screen (Floatbar) | Stick it by its bottom edge, so it can be read to the end first. See `size()` in `behaviour.js` |
| Two sections side by side with the same background | Change one, so the edge is visible |
| No address, hours, form or footer text | Leave that part out. Never draw an empty block and never invent text |

More button: a real `<button>` with `aria-expanded`. Escape closes it and returns focus. When the active link is inside it, the button is marked.

Content the extractor finds but no block fits (video, map, gallery, long post list) must still appear in one plain readable block. Content kept beats design.

## Shared rules
1. Corners 4px on buttons and fields, 8px on the floating bar. No pill shapes.
2. No equal-card grids. Only the floating bar has a shadow.
3. One button style: Third colour, or Primary where the background is already Third.
4. Every field has a visible label. Hours and timetables are real tables with header cells.
5. Tap targets at least 44px high in menus.
6. Footer: site name, address, legal text and links, only what the source has.

## Acceptance checks
1. Contrast: every pair in the colour table at least 4.5, white on Primary at least 7. Run over all 3 sets.
2. No sideways page scroll at 360, 820 and 1280px, for all 4 sample sites on all 3 templates.
3. Accessibility: axe finds no new problem in the generated site. Its score equals or beats the source site.
4. Content kept: all text, images, links, forms and tables are still there, in the DOM, including links inside More.
5. More button works with the keyboard.
6. Reduced motion: no movement and no hidden content.
7. A site with no photos has no empty picture box.
8. No sample text from this folder in any generated site.

## Out of scope now
Dark mode, custom colours, shop cart, login, video, map and gallery layouts, social icons, header buttons, AI labelling decision.

## Decisions
Date: 2026-12-26. Agreed after the plan. Where these differ from the text above or from the reference code, these win.

1. **Titles and heading levels.** Section titles stay visible and every heading keeps its source level. The look comes from CSS.
2. **Table headers.** Header rows are never hidden. A table with 3 columns or fewer shows them as a small header row.
3. **No `innerHTML`.** A converter turns the extractor's HTML strings into React elements. It works from an allow list of tags. An unknown tag keeps its text. `javascript:` and other unsafe URLs are blocked.
4. **Address.** Read only from an `<address>` element. Without one, leave it out. Never guess.
5. **Video, map, iframe.** The extractor still drops them (a plain block for them is a separate task), but every dropped one must be listed in the report. Never drop one silently.
6. **Header buttons.** Shown as ordinary menu links.
7. **Site name.** Take the first that exists: header brand text, logo alt text, `og:site_name`, page title.
8. **Behaviour checks.** They open the More button and measure stacked sections with reduced motion, without requiring less than before. In Phase 3, Floatbar is also tested with motion ON, proving that every section can be read to its end.
9. **Smaller points.** No "today" highlight. A price is an ordinary paragraph. Only number cells are right-aligned and kept on one line. If only some items have photos, use the list and show those photos small. Unknown `template`, `colours` or `font` values are rejected; old `colors` and `shine` are ignored.

Look fixes, 2026-12-27 (Floatbar; the same rules apply to the other templates):

10. **No h1.** The first section is drawn as the hero, with its own title and first photo. Pictures that stand before the first title join it. The heading keeps its source level.
11. **Titles come first.** A section title is first in its section: on the left on a computer, on top on a phone.
12. **Fields outside a `<form>`.** Labels, fields and buttons that stand next to each other are grouped into a form in their section. Nothing from them is left as loose text. A button without any text cannot be shown and is listed in the report.
13. **Height.** Only the hero, the photo items and the short table fill the screen. Other sections are as tall as their content, with normal padding.
14. **Menu.** No menu link is cut or covered at any width. The menu is measured again when the fonts have loaded.
15. **Footer name.** The site name is shown once.
16. **Table columns.** A whole column is aligned one way, header included: right when most of its cells are numbers. This changes decision 9 for cells such as "Closed".
17. **Long site name.** The box fits its text. The name is set small only when it does not fit on one line at full size beside "More"; menu links move into "More" first.
18. **Footer links** that stand next to each other have a space between them.

Polish, 2026-12-27:

19. **Tables on a phone.** No cell is cut and no word is broken. A table that does not fit scrolls sideways as a whole, in a box that takes keyboard focus, has a name and shows an edge while there is more to see.
20. **Long name on a phone.** Never under 12px in the menu bar. When it needs more than three lines, the words that fit are shown with "…"; the whole name is in the footer.
21. **Hero title on a phone.** Line height at least 1.05.
22. **Buttons that say nothing.** A button outside any form that shows only a symbol, has no label and has no field beside it is left out and listed in the report.
23. **Hero links.** Standalone links in the hero all use the one button style. 
24. **Links to missing pages.** A link to a page or file that is not in the upload stays a real link with its original href, styled like the other links in that place (hero, menu, More, footer). The report lists them as "Links to pages not in this upload". Only a link that goes nowhere at all (an empty href, `#`, a `#anchor` with no matching section, or a `javascript:` or similar address) becomes plain text, and is listed too.

Sidebar and buttons, 2026-12-27:

25. **Submit button without text.** Its name is its aria-label, title, value, or the alt of an image in it. Without any, the form is kept, no text is made up, and the report lists "Submit button has no name". All templates.
26. **Sidebar hero.** The title comes first (decision 11), so the photo stands under it, not above it as in the reference.
27. **Sidebar height.** No Sidebar section is stretched to the screen. The panel scrolls by itself when the menu is taller than the screen.
28. **Sidebar, narrow right side.** When the space beside the panel is under 760px, the two-column sections and the photo grid stack in one column.
29. **Sidebar panel.** The menu starts under the site name with a fixed gap. The address stands at the bottom of the panel. Without an address the menu does not move.
30. **Sidebar photo items.** Rows of two or three, never one item left alone: 3 items are 3 columns when there is room, else 1 column. All photos of a row have the same height. This replaces the reference's staggered heights. A single card stays a card and uses the full width of its section. The rule is in the extractor, so every template gets the same cards: a box holding one picture, one heading from h3 to h6 and its text is one card, even alone, judged by structure and not by class names. A picture, heading and text that stand loose in the section, with no box of their own, are not a card.

Big name, 2026-12-27:

31. **Big name without motion.** The menu bar stays at the top. The site name stands under it, as wide as the screen, and scrolls away. A name over 20 letters is at normal size, on one line when it fits. ~~The shrinking name comes in Phase 3.~~ (dropped, decision 34)
32. **Big name hero.** The title comes first (decision 11), so the photo stands under it, not above it as in the reference.
33. **Big name photo items.** One item under another, its photo beside its words (above them on a phone), all photos the same height. One column, so no item is left alone in a row of a grid (decision 30). ~~Swapping photos comes in Phase 3.~~ (dropped, decision 34)

Motion, 2026-12-28:

34. **Which motion is in.** Small and calm, only when motion is wanted; with reduced motion or without JavaScript nothing moves and nothing waits.

    | What | Templates | How long |
    |---|---|---|
    | Blocks fade in as they scroll into view, and rise 10px if they hold no link or field | all three | 0.4 s |
    | A thin bar (Big name: the line) slides to the current menu link. It runs where no letters are, and the link takes its look at once, so menu text stays readable | all three | 0.3 s |
    | Photos open like a curtain | Sidebar | 0.6 s |
    | The "More" list fades open | all three | 0.15 s |
    | Buttons get an underline on hover, nothing moves | all three | at once |

    **Left out on purpose:** stacking sections (Floatbar), the shrinking name, the swapping photos and the widening letters (Big name). Reason: they can hide keyboard focus or shift text. A block sliding behind the menu links is left out too: it puts letters on a colour they cannot be read on.

## Phases
- 1: remove the old colour picker and shine; add `template`, `colours`, `font`, the colour sets and the font sets.
- 2a: converter, extractor changes, footer, Floatbar. The old content-kept tests must still pass.
- 2b: Sidebar and Big name. Only now remove the old templates and Tailwind.
- 2b-3, when the old templates are removed: every preview card label must match the template it shows (Floatbar, Sidebar, Big name). Do not leave this to Phase 4. The test lines this needs are approved by the user then.
- 3: motion.
- 4: picker screen.

No test is loosened to make it pass.
