---
title: "WebP to PNG Converter: Keep Transparency"
description: "Convert WebP to PNG in your browser and keep transparent backgrounds, for editors and apps that don't open WebP. Many images at once, never uploaded."
h1: "WebP to PNG Converter"
subtitle: "Turn WebP images into PNG files that keep their transparency, one or many at once."
primaryKeyword: "webp to png"
directAnswer: "To convert WebP to PNG, add your WebP files and select Convert. Each image is saved as a lossless PNG with the same width and height, and transparent backgrounds stay transparent. The PNG opens in editors and apps that don't take WebP, and it is usually larger. Download the copies one by one or as a ZIP."
updated: 2026-11-15
example:
  file: "landscape.webp"
  width: 800
  height: 600
  before: 7324
  after: 126245
workedExample:
  inputs:
    - label: "WebP"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, transparent corners, {{result.before}}"
  results:
    - label: "Saved as"
      value: "{{result.name}}, corners still transparent"
    - label: "PNG size"
      value: "{{result.after}}, about {{result.times}} times the WebP"
faq:
  - q: "Does WebP to PNG keep transparent backgrounds?"
    a: "Yes. PNG stores transparency just like WebP, including soft, semi-transparent edges, so a logo or cut-out keeps its transparent background in the PNG."
  - q: "Why is the PNG so much bigger than the WebP?"
    a: "A WebP is often saved lossy: it drops detail to stay small. A PNG is lossless and stores every pixel of the decoded image exactly, so it takes far more bytes. In the worked example, the {{result.before}} WebP becomes a {{result.after}} PNG, about {{result.times}} times larger."
  - q: "Is the PNG lossless after converting from WebP?"
    a: "From then on, yes: editing and saving the PNG loses nothing more. Detail a lossy WebP already dropped doesn't come back, so the PNG looks exactly like the WebP did."
  - q: "Should I pick PNG or JPG for a WebP image?"
    a: "Pick PNG for logos, graphics, screenshots and anything with transparency, or to edit the image further. Pick JPG for photos you want to share or upload, where a smaller file matters more than transparency."
  - q: "Can I convert many WebP files to PNG at once?"
    a: "Yes. Add up to 100 WebP files at a time. Each one is converted on your device, and Download all (ZIP) saves the PNGs in one file."
---

A WebP to PNG converter saves a WebP image as a PNG, which image editors and apps open widely and which keeps transparency. In the worked example, a {{result.before}} WebP with transparent corners becomes a {{result.after}} PNG, corners still transparent.

## How to convert WebP to PNG

1. Select Choose images and pick your WebP files, or drag them onto the drop area. You can add up to 100 at a time.
2. Select Convert. PNG has no quality setting, and transparent backgrounds stay transparent.
3. Check the sizes shown on each image: the PNG is usually much larger than the WebP.
4. Select Download for each image, or Download all (ZIP) for two or more.

Added a JPG, AVIF or SVG instead? Its message links to [JPG to PNG](/jpg-to-png/), [AVIF to PNG](/avif-to-png/) or [SVG to PNG](/svg-to-png/).

## Transparency in PNG

PNG and WebP both store an alpha channel: each pixel has its own opacity, from fully transparent to fully opaque. The PNG keeps those values exactly, so soft shadows and anti-aliased edges look the same on any background. JPG has no alpha channel, which is why this page writes PNG.

## What changes in the PNG

- **Transparency:** kept exactly.
- **Animation:** only the first frame is kept.
- **Size:** the width and height in pixels stay the same; the file is usually much larger.
- **Metadata:** the PNG holds no camera, date, location or other metadata from the WebP.
- **Colors:** converted to sRGB, the standard color space on the web. Some browsers add their own standard sRGB profile; nothing comes from the original's profile.

## Limits

- **Formats:** WebP in, PNG out.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [An image format for the Web](https://developers.google.com/speed/webp) (Google for Developers, WebP; lossy WebP 25–34% smaller than comparable JPEGs, lossless 26% smaller than PNGs; updated August 7, 2025)
- [Portable Network Graphics (PNG) Specification, Third Edition](https://www.w3.org/TR/png-3/) (W3C Recommendation, June 24, 2025; PNG is lossless)
