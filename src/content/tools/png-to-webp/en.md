---
title: "PNG to WebP Converter (JPG Too): Smaller Images"
description: "Convert PNG or JPG to WebP in your browser for much smaller images that keep transparency. Set the quality, convert many at once, never uploaded."
h1: "PNG to WebP Converter"
subtitle: "Turn PNG and JPG images into smaller WebP files for websites, one or many at once."
primaryKeyword: "png to webp"
directAnswer: "To convert PNG to WebP, add PNG or JPG files, keep the quality at 92% or change it, and select Convert. Each image is saved as a WebP with the same width and height, usually much smaller, with transparency kept. Download the copies one by one or as a ZIP. Converting to WebP needs a browser that can save WebP images."
updated: 2026-11-15
example:
  file: "landscape.png"
  width: 800
  height: 600
  before: 223529
  after: 28686
workedExample:
  inputs:
    - label: "PNG"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, transparent corners, {{result.before}}"
    - label: "Quality"
      value: "92%, the default, saved as {{result.name}}"
  results:
    - label: "WebP size"
      value: "{{result.after}}, {{result.percent}}% of the PNG"
    - label: "Transparent corners"
      value: "Still transparent in {{result.name}}"
faq:
  - q: "How much smaller is WebP than PNG?"
    a: "It depends on the image. Photos and images with gradients often shrink to a small fraction of the PNG, as in the worked example. Simple graphics with flat colors shrink less. Each converted file shows both sizes, so you can compare."
  - q: "Can I convert JPG to WebP here too?"
    a: "Yes. This page takes JPG and JPEG files as well as PNG. A JPG converted to WebP at a similar quality is usually smaller too, though the gain is less than from a PNG."
  - q: "Does WebP keep transparency?"
    a: "Yes. WebP stores transparency like PNG, including soft edges, so a logo or cut-out keeps its transparent background."
  - q: "Why can't I convert to WebP in Safari?"
    a: "Converting here uses the browser's own encoder, and Safari can't save WebP images, although it shows them. The page says so in that case. Current Chrome, Edge and Firefox can save WebP."
  - q: "What quality should I choose for WebP?"
    a: "Start at the default 92% and compare the two file sizes each image shows; lower the Quality step by step while the image still looks right to you. Keep graphics with text or fine lines as PNG, or use 100%."
---

A PNG to WebP converter saves PNG or JPG images as WebP, a format made for the web that keeps transparency and makes files much smaller. In the worked example, a {{result.before}} PNG becomes a {{result.after}} WebP of the same {{example.width}} × {{example.height}} px.

## How to convert PNG or JPG to WebP

1. Select Choose images and pick PNG or JPG files, or drag them onto the drop area. One batch can mix both, and JPG photos stored sideways are turned upright.
2. Set the Quality. 92% keeps images looking almost the same; lower values make smaller files.
3. Select Convert. In a browser that can't save WebP, the page says so instead of converting.
4. Select Download for each image, or Download all (ZIP) for two or more.

A file that is already a WebP gets a message saying so. For GIF, BMP, AVIF, TIFF or SVG files, use the [image converter](/image-converter/), which saves WebP too.

## Why WebP for websites

Smaller images make pages load faster, especially on phones. WebP keeps what PNG and JPG are each good at: transparency like PNG, and small photos like JPG, usually smaller still. All current major browsers show WebP. Keep a PNG or JPG copy for apps and forms that don't take WebP.

## Browsers that can save WebP

Converting runs in your browser with its own encoder. Current Chrome, Edge and Firefox save WebP. Safari shows WebP images but can't save them, so in Safari this page tells you so instead of offering a conversion that would fail.

## What changes in the WebP

- **Size:** the width and height in pixels stay the same; the file is usually much smaller.
- **Transparency:** kept.
- **Quality:** set by the Quality slider, from 50% to 100%.
- **Metadata:** the WebP holds no camera, date, location or other metadata from the original.
- **Colors:** converted to sRGB, the standard color space on the web. Some browsers add their own standard sRGB profile; nothing comes from the original's profile.

## Limits

- **Formats:** PNG and JPG in, WebP out.
- **Browsers:** WebP is saved only where the browser can save it.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [An image format for the Web](https://developers.google.com/speed/webp) (Google for Developers, WebP; lossy WebP 25–34% smaller than comparable JPEGs, lossless 26% smaller than PNGs; updated August 7, 2025)
- [HTMLCanvasElement: toBlob() method](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) (MDN; which browsers save WebP, under Browser compatibility; updated October 12, 2026)
- [WebP image format](https://caniuse.com/webp) (Can I use; browsers that show WebP; accessed November 16, 2026)
