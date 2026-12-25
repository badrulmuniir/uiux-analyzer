# Theme 2: Sidebar template (design reference)

Files here are the design for Agent 5 template "sidebar".
- theme2-screenshot.png : how it should look (desktop + phone)
- Main.dc.html : desktop board (1280 wide). Read the inline styles for exact sizes.
- Phone.dc.html : phone board (390 wide)
- Colours.dc.html : brand colour examples
- canvas.json : board sizes
- sidebar-ref.png (if saved in the parent folder) : the original layout reference. Layout only. Do NOT copy its logo, name, text or photos.

Rules: use only content from content.json. Do NOT invent text. The "Green Leaf Cafe" words in the boards are sample content.

## Numbers (CSS px)
Font: DM Sans (bundle with @fontsource-variable/dm-sans, offline)
Page bg #FDFDFD. Soft grey #EFEFEF.
Sidebar: 213 wide, radius 24, shadow 0 0 24px rgba(0,0,0,.09), padding 17px 14px, 4px from top/left, sticky.
Nav row: 29 high, 12px text, radius 99, padding 0 11, gap 1.5. Active: bg #EFEFEF, #181818, weight 500. Others #3C3C3C.
Main: padding-left 75, padding-top 62.
Headings: 25px / 32px / weight 500 / letter-spacing -0.02em. Second hero line #6E6E6E.
Body: 12px / 18px, #3C3C3C.
Chips: 37 high, padding 0 20, radius 99, gap 10, 12px weight 500. First = brand tint. Others #EFEFEF, #101010.
Cards: 264 wide, gap 20, radius 36, padding 25, title 14/19 weight 500, min-height 236. First = brand tint with BLACK text. Others #EFEFEF.
Inputs: 44 high, radius 99, border 1px #767676, bg #FDFDFD. Textarea radius 28. Submit: #101010 bg, white text, 37 high.
Footer: pill, 58 high, radius 99, border 2px #EFEFEF, soft shadow.
Phone: top pill bar with Menu/Close (aria-expanded), touch targets 44+, cards one column radius 32, inputs 16px text, no sideways scroll at 360px.
Contrast: all text >= 4.5:1. Focus ring 3px solid #1B1B18, offset 2px.
