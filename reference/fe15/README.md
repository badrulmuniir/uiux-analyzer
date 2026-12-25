# ArcWise frontend reference (FE1.5)

Newer than reference/fe14. Same boards, same colours and flow (see fe14/README.md).
Only the Pick theme step changed. Read PickTheme.dc.html first.

## Pick theme step (new)
Gallery: two cards, ONLY a live preview, no text on the card.
- Preview auto-scrolls the whole page and loops. No Pause button.
- Chosen theme shows a pink border and a pink tick. Default: minimal.
- Each card is a button. aria-label says the theme name, "chosen" if chosen,
  and "Open full preview".
- Under the cards: hint line, then Back and "Start analysis".

Click a card -> full-screen dialog (role=dialog, aria-modal, focus moves in,
Close returns focus to the card):
- Top bar: ArcWise name, Close button.
- Left (wide): the whole site in an iframe the user can scroll. Menu stays
  in view (sticky). Blocks fade in once when they enter view
  (IntersectionObserver, 16px up, 500ms, stagger 80ms).
  Prev and next arrows switch to the other theme.
- Right panel (max 380px): theme name, one-line subtitle, pink
  "Choose this theme" button (becomes "Chosen", aria-pressed), short
  description, 5 points, and a small preview of the other theme.
- Choose closes the dialog and sets the theme. Start analysis sends
  template=minimal|sidebar.
- Phone: right panel goes under the preview.
- prefers-reduced-motion: no scroll animation, everything visible.

## Real app rules
- Design previews use placeholder words. The real previews must use the
  user's OWN content from the Agent 5 output, built with each template, and
  must be served from the job (for example /api/jobs/:id/preview/:template/).
- Descriptions and points are fixed text per theme. Do not invent facts.
- Never copy another site's logo, name, text or photos.
