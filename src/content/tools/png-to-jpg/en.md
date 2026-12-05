---
title: "PNG to JPG Converter: Smaller Files, White Background"
description: "Convert PNG to JPG in your browser. Files get much smaller, transparent areas turn white, and you set the quality. Many images at once, never uploaded."
h1: "PNG to JPG Converter"
subtitle: "Turn PNG images into smaller JPG files, one or many at once, with transparent areas filled white."
primaryKeyword: "png to jpg"
directAnswer: "To convert PNG to JPG, add your PNG files, keep the quality at 92% or change it, and select Convert. Transparent areas become white, because JPG can't store transparency. Each image shows its file size before and after, and the JPG copies download one by one or together as a ZIP."
updated: 2026-11-15
example:
  file: "landscape.png"
  width: 800
  height: 600
  before: 223529
  after: 42112
workedExample:
  inputs:
    - label: "PNG"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, {{result.before}}"
    - label: "Quality"
      value: "92%, the default, saved as {{result.name}}"
  results:
    - label: "JPG size"
      value: "{{result.after}}, {{result.percent}}% of the PNG"
    - label: "Transparent corners"
      value: "White in {{result.name}}"
faq:
  - q: "Why is the JPG so much smaller than the PNG?"
    a: "PNG keeps every pixel exactly as it was. JPG is lossy: it drops fine detail the eye barely notices and stores the rest compactly. Photos and images with soft gradients shrink the most: in the worked example, the JPG is {{result.percent}}% of the PNG. Flat graphics with few colors shrink less."
  - q: "What happens to transparency when I convert PNG to JPG?"
    a: "JPG has no transparency, so transparent and semi-transparent pixels are blended onto white. A logo on a transparent background gets a white background in the JPG. Keep the PNG, or convert to WebP, when you need the transparency."
  - q: "Does converting PNG to JPG lose quality?"
    a: "A little. At the default 92% the difference is hard to see in photos. Sharp edges such as text, lines and screenshots can show faint smudges around them in a JPG, especially at lower quality settings."
  - q: "When should I keep a PNG instead of converting to JPG?"
    a: "Keep PNG for screenshots, text, diagrams, logos and anything with transparency or crisp edges, and for images you will edit and save again. Convert to JPG for photos you want to share, upload or email, where a smaller file matters more."
  - q: "Are my PNG files uploaded when I convert them?"
    a: "No. The conversion runs in your browser on your device, and the images never leave it."
---

A PNG to JPG converter saves a PNG image again as a JPG file, the format phones, cameras and most upload forms expect for photos. In the worked example, the {{result.before}} PNG becomes a {{result.after}} JPG of the same {{example.width}} × {{example.height}} px.

## How to convert PNG to JPG

1. Select Choose images and pick your PNG files, or drag them onto the drop area. To convert a screenshot you copied, click the drop area and paste it with Ctrl+V (⌘V on Mac).
2. Set the Quality. 92% keeps photos looking almost the same; lower values make smaller files.
3. Select Convert. An image with transparent areas gets a note that they were filled white.
4. Select Download for each image, or Download all (ZIP) for two or more.

Added a WebP, AVIF or TIFF instead? Its message links to [WebP to JPG](/webp-to-jpg/), [AVIF to JPG](/avif-to-jpg/) or [TIFF to JPG](/tiff-to-jpg/). For GIF, BMP or SVG files, use the [image converter](/image-converter/).

## PNG and JPG compared

| Feature | PNG | JPG |
| --- | --- | --- |
| Compression | Lossless: every pixel kept | Lossy: fine detail dropped, quality you choose |
| Transparency | Yes | No: filled white here |
| Best for | Screenshots, text, logos, graphics | Photos, sharing, uploads |
| File size for a photo | Large | {{result.percent}}% of the PNG in the worked example |

## What changes in the JPG

- **Transparency:** transparent areas are filled white.
- **Size:** the width and height in pixels stay the same; the file size is usually much smaller.
- **Quality:** set by the Quality slider, from 50% to 100%.
- **Metadata:** the JPG holds no text, author, date, location or other metadata from the PNG.
- **Colors:** converted to sRGB, the standard color space on the web. Some browsers add their own standard sRGB profile; nothing comes from the original's profile.

## Limits

- **Formats:** PNG in, JPG out.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [Image file type and format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) (MDN; compression, transparency and licensing of each format; updated November 5, 2026)
- [Portable Network Graphics (PNG) Specification, Third Edition](https://www.w3.org/TR/png-3/) (W3C Recommendation, June 24, 2025; PNG is lossless)
