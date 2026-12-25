# Theme 3: "Pill" (SaaS layout) reference

Layout and look reference only. Main.dc.html is a design board (HTML with
template tags). Read it for exact numbers. Its words (Flowdesk, prices,
names, quotes) are placeholders: NEVER use them. The real template styles
the user's OWN content.

Template id: `pill`  (site.template = "pill"; unknown still falls back to minimal)

## Look
- Font: DM Sans (same offline bundle as the sidebar theme). Weights 400/500/600.
- Page bg #FDFDFD. Greys: #EFEFEF (chips, cards), text #000, body #3C3C3C,
  second hero line #6E6E6E, muted #767676.
- Container: max-width 1180, padding 24px 32px 80px, centred.
- Focus ring: 3px solid #1B1B18, offset 2px.

## Parts
1. Top menu: floating pill, 60 high, radius 99, bg #FDFDFD, shadow
   0 0 24px rgba(0,0,0,.09), padding 0 10px 0 24px. Site name left (14/500),
   links 12px in 36-high pills (padding 0 16, hover #F6F6F6), colour #3C3C3C.
   Last item may be the brand chip. Margin-bottom 56. Wraps on phones.
   (Use the site's OWN menu items only.)
2. Hero: left aligned, max-width 680. Heading 46/54, weight 500,
   letter-spacing -0.02em; second line in #6E6E6E. Intro 14/22 #3C3C3C
   max 520. Two chips 44 high, padding 0 24, radius 99, 12px/500:
   first = brand tint, second = #EFEFEF #101010.
   Big picture under it: radius 36, aspect 16/7, bg #EFEFEF.
3. Section: margin-top 72. h2 27/34 weight 500. Intro 14/22.
   Grid of cards: flex-wrap, gap 20, margin-top 28.
4. Feature cards: radius 36, padding 25, min-height 200, title 14/19/500,
   text 12/18. FIRST card brand tint with BLACK text, others #EFEFEF.
5. Photo cards ("work"): radius 28, overflow hidden, shadow
   0 0 24px rgba(0,0,0,.09), image aspect 4/3, body padding 20, tag chip
   (24 high, radius 99, #EFEFEF, 11px/500), title 14/19/500, text 12/18.
6. Highlight panel / quote: radius 36, bg #EFEFEF, padding 36.
7. Plan or price cards: radius 36, padding 28; normal = #EFEFEF,
   highlighted one = #FDFDFD with shadow 0 0 28px rgba(0,0,0,.12).
   Only if the site really has such blocks. Never invent them.
8. Form: inputs 44 high, radius 99, border 1px #767676, padding 0 22,
   labels 12/500 above, textarea radius 28. Submit #101010 white text,
   44 high, radius 99.
9. Footer: pill 58 high, radius 99, border 2px #EFEFEF, soft shadow
   0 2px 14px rgba(0,0,0,.06), padding 0 28, 12px text.

## Phone
Menu pill wraps (or shows a Menu button), one column cards, targets >= 44px,
no sideways scroll at 360px, inputs 16px text.

## Rules
- Brand colour only on the first chip and first card, with the same
  contrast guard as the sidebar theme (text >= 4.5:1).
- Blocks fade in once on scroll (shared reveal hook).
- Do not move text between elements. Never drop content.
