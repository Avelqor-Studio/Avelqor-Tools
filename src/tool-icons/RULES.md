# Tool and category icon rules (Avelqor)

## Two systems
- UI icons: the `custom/` set, 1.5 stroke. Not to be modified.
- Tool and category icons: two solid plates. The outside reference was for the idea only; nothing was copied or traced.

## Shape
- `viewBox="0 0 32 32"`, shown at 32px on cards, 24px in lists and 44px on Home page cards.
- Back plate `.b`: about 18×18, rx=3, color `--ti-soft`.
- Front plate `.f`: about 20×20, rx=3, color `--ti-strong`, with a 45° cut of length 3 at the top corner on the end side.
- Glyph: `.g` 2px stroke, `.gf` solid, or `.gs` solid with an outline. Color `--ti-glyph`. No letters or text inside the icon.
- No hex colors inside the SVG: every color comes from classes and tokens.css. File size under 500 bytes.

## Plate arrangement (it carries meaning)
| Arrangement | Back | Front | Tools |
|---|---|---|---|
| category | 3,3→21,21 | 9,9→29,29 | the four categories |
| convert | 2,2→21,21 | 10,10→29,29 (equal sizes) | image-convert |
| compress | large 2,2→24,24 | small 14,14→30,30 | image-compress |
| resize | small 2,2→17,17 | large 9,9→29,29, with a two-headed diagonal arrow | image-resize |
| remove | as category, with an r=6 notch at the bottom on the start side | | exif-remove |
| generate | | 8,8→27,27, with a sparkle past the corner | qr-generator |
| calculate | stacked card 7,4→25,26 (≈80% of the width, 4px higher, centered) | 5,8→27,30 | compound-interest, markup, percent, grade-calculator, gpa-calculator (a mortarboard), average-calculator (a dot plot with a pointer at the mean) |

## Colors
- `.ti-<slug>` sets `--ti-strong` (cat-icon), `--ti-soft` and `--ti-glyph`.
- `--ti-soft = color-mix(in oklab, var(--cat-<slug>-icon) 40%, var(--surface))`, with a hex fallback. Contrast against the surface ≥ 1.86 in light mode and ≥ 2.19 in dark mode.
- `--ti-glyph` = `--surface` in light mode and `--paper` (#0a161c) in dark mode.

## Use and accessibility
- `aria-hidden="true" focusable="false"` where the icon is used, always with the tool's name as text beside it.
- RTL: no tool or category icon mirrors, compound-interest included (`mirrorInRtl:false`).

## Template
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" class="ti ti-SLUG"><path class="b" d="…"/><path class="f" d="…"/><path class="g" d="…"/></svg>
```

## Hero
- hero.svg is inlined in the HTML, because CSS variables don't work inside `<img>`. It is about 6 KB inline and 1.45 KB gzipped. It sits in an `aspect-ratio:560/460` box, so CLS = 0, and the H1 is the LCP element.
- No readable text inside it: the heading, description and call-to-action button are all HTML.
- RTL: only the `.deco` layer mirrors, with `scale(-1,1)`. The floating icons `.ic` are mirrored a second time so they stay as drawn. The `.win` window doesn't mirror, since it is abstract and has no direction.

## Motion (motion.css)
- Floating: 5px over 5.5–8 seconds with staggered delays, using transform only.
- Cards on hover/focus-visible: 2px lift and a soft shadow over 180ms.
- Reveal on scroll inside `@supports(animation-timeline:view())`; content is visible by default.
- All motion stops under `prefers-reduced-motion`. No properties that affect layout.

## Ads
- One neutral slot labeled "Advertisement", with empty space around it and no decoration near it.
- Not allowed: purple gradients, glassmorphism, testimonials, logos, invented numbers, prices.

## Launch and production state
- Production shows only tools with release=live and published categories. A category opens with its first live tool, and "Browse by category" is hidden while fewer than 2 categories are published.
- "Coming soon" badges and "Soon" cards in the grid-* mockups are for illustration only (mockup-only) and never go into the code.
- Hero: the floating icons come from available tools only (`python3 hero.py <live...>`); the remaining slots are plates without a glyph, in the category colors. hero.svg = one tool (the default), hero-many.svg for the full state.
- Compact mobile card: the description is visually hidden (visually-hidden), not removed, so screen readers still reach it.
