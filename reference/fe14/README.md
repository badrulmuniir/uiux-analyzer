# ArcWise frontend reference (FE1.4)

Design source for `web/`. Files are Claude Design boards (`*.dc.html`). They are
HTML with small template tags. Open them in a text editor to read exact
numbers, text, states and CSS. Do NOT copy the template tags into React.
Rebuild the screens in React and match the look and the words.

Boards (see canvas.json for order):
- Main.dc.html       Landing page (explains the product)
- System.dc.html     The app: upload, pick theme, running, done, settings (interactive)
- PickTheme.dc.html  Same app, opens on the Pick theme step
- Done.dc.html       Done screen, Light minimal result
- DoneSidebar.dc.html Done screen, Sidebar result
- Settings.dc.html   Settings screen

## Screens and flow
1. Upload: drop .zip, entry page select, button "Next: pick theme".
2. Pick theme (NEW, before analysis): step bar (1 Upload done, 2 Pick theme,
   3 Analyze, 4 Fix and validate, 5 Done). Two radio cards: "Light minimal"
   and "Sidebar". Each card has a LIVE PREVIEW that auto-scrolls the whole
   page (menu, hero, cards, photos, table, form, footer), blocks fade/slide in
   once, Pause/Play button, hover pauses, reduced motion = paused and fully
   visible. Selected card: pink border + the word "Selected". Buttons: Back,
   "Start analysis". Server gets a `template` field: "minimal" or "sidebar".
3. Running: 7-step progress.
4. Done: score before/after, Live preview tabs (Before / After fix / React
   site), Outputs panel, "React site checks" with 4 cards: Build,
   Accessibility, Content kept, Scroll reveal (all text visible after scroll).
   A line says which template was used.
5. Settings.

## Look
Dark default, light option. Inter for UI, Source Serif 4 for page titles.
Colours (dark / light): bg #1F1E1D / #FAF9F7, panel #262624 / #FFFFFF,
panel2 #2E2D2B / #F1EFEA, line #3A3936 / #E4E0D8, text #F5F3EF / #1F1E1D,
muted #ADAAA3 / #5F5C55, accent #EC4899 / #BE185D, ok #4ADE80 / #166534,
bad #F87171 / #B42318, warn #FBBF24 / #92400E.
Targets at least 44px high. Focus ring visible. Contrast at least 4.5:1.

## Rules
- The previews in the Pick theme cards use placeholder words ("Card title").
  In the real app use the user's OWN content from Agent 5 output. If a real
  preview is too heavy, use the drawn placeholder previews and say so.
- Never invent content. Never copy another site's logo, name, text or photos.
- Theme 2 (Sidebar) exact numbers are in reference/theme2/README.md.
