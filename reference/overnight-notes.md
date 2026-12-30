# Overnight run notes

No AI calls: every pipeline run and test uses SKIP_FIX=1, and ANTHROPIC_API_KEY is set to empty in the shell (dotenv does not override it). Nothing pushed.

## Part A: skipped

"react site score" is already committed (740d77e). Totals from that run: test:react-score 22/0, test:v3 demo 289/0 and rules 126/0, test:react-fail 11/0, test:pick 42/0, test:picker 42/0, test:table 3/0, test:design 39/0.
Kept as built: with no "After fix" score the page shows two scores; the first is labelled "Score" (the old label), not "Before".
Screenshots from that run: tests/.out-pick/react-score/ (layout-placeholder.png holds a made-up After value, for layout only).

## Part B: evidence run (reference/evidence-run.md)

20 sites, three templates each (60 runs), plus one repeat of UPSI in Sidebar. No AI calls. Nothing was fixed.
UPSI page: found in testing_convo_upsi/ (not in git). No earlier job for it in jobs/.
Choices made:
- wget is not installed and I did not install it. reference/evidence-scripts/mirror.mjs copied one page per public site.
- The repo already had 15 sites; 5 public pages were added so the run has more real ones. Skipped: malaysia.wordcamp.org/2024, penang.wordcamp.org/2023 (redirects), bangkok.wordcamp.org/2023.
- Copies and job folders are in C:/Users/Honor/analyzer-evidence (outside the repo, they stay there until you delete them). The copies hold other people's text and pictures: do not commit or publish them.

### Bugs seen (recorded, not fixed)

1. upsi-convocation, index page: an image at a private network address (10.99.1.23:1017, logo_iso.png) is kept as an outside link in the built site. The page load waits for it: the first Sidebar run failed ("page.goto: Timeout 30000ms exceeded", no React site at all), later runs took about 245 s. A built site should need nothing from outside.
2. upsi-convocation: the logo's description "LOGO UTAMA" is on no image of the built site.
3. wc-johorbahru, home page: the site name "WordCamp Johor Bahru 2026" is not drawn on desktop, so no React site is delivered (all three templates).
4. wc-asia-2025, home page: speaker names that are headings in the source are not headings in the built site (46 items). In Floatbar, on a phone, text goes off the page and menu links are 23px high, so no site is delivered.
5. wc-kualalumpur, home page: some links are lost ("WordCamp Kuala Lumpur", "peepso", "exabytes-wordpress-hosting").
6. wc-singapore, home page: "Venues" and "Accommodation" links appear twice, once in the source; 19 link-name problems remain.
7. sample, index page: the heading "Green Valley Bakery" is plain text in the built site.
8. theme-2021 (wp-themes.com preview): the heading "Twenty Twenty-One" is lost as a heading; React score 97 is below the original's 99.

### Odd

- wc-asia-2025 "Before" was 82 in one run and 89 in the others, on the same copy.

## Part C: final totals (all with SKIP_FIX=1 and an empty API key)

| Run | Passed | Failed |
|---|---|---|
| test:sites (8 sites x 3 templates, two sites per call) | 24 | 0 |
| test:v3 (all 14 parts) | 4025 | 0 |
| test:table | 3 | 0 |
| test:design | 39 | 0 |
| test:pick | 42 | 0 |
| test:picker | 42 | 0 |
| test:react-score | 22 | 0 |

No memory stops in this run. No test lines were changed.

### Odd
- When a call passed 10 minutes it went to the background and the next call started beside it, against "one background job at a time". This happened in the Floatbar and Big name evidence runs (their seconds may be higher than a job alone) and in the first test:v3 group (uni and tiny). All of those passed.
- The test:sites output "forms as bare HTML: check fails" is expected: it is a check that must fail.
