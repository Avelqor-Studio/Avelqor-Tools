---
title: "AVIF to PNG Converter: Keep Transparency and Detail"
description: "Convert AVIF to PNG in your browser and keep transparent backgrounds, for editors and apps that don't open AVIF. Many images at once, never uploaded."
h1: "AVIF to PNG Converter"
subtitle: "Turn AVIF images into lossless PNG files that keep their transparency, one or many at once."
primaryKeyword: "avif to png"
directAnswer: "To convert AVIF to PNG, add your AVIF files and select Convert. Your browser decodes each AVIF and saves it as a lossless PNG with the same width and height, and transparent backgrounds stay transparent. The PNG opens in image editors and apps that don't take AVIF, and it is much larger. Download the copies one by one or as a ZIP."
updated: 2026-11-15
example:
  file: "landscape.avif"
  width: 800
  height: 600
  before: 9842
  after: 199664
workedExample:
  inputs:
    - label: "AVIF"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, transparent corners, {{result.before}}"
  results:
    - label: "Saved as"
      value: "{{result.name}}, corners still transparent"
    - label: "PNG size"
      value: "{{result.after}}, about {{result.times}} times the AVIF"
faq:
  - q: "Does AVIF to PNG keep transparency?"
    a: "Yes. AVIF and PNG both store a separate opacity value for every pixel, so transparent backgrounds, soft shadows and anti-aliased edges come through unchanged."
  - q: "Is AVIF lossless?"
    a: "It can be. The AVIF format supports both lossless and lossy compression, so it depends on how the file was saved. Either way, the PNG keeps every pixel your browser decodes from the AVIF, and it can't bring back detail a lossy AVIF dropped."
  - q: "How much bigger is the PNG than the AVIF?"
    a: "It depends on the image, and the difference is largest for photos. In the worked example, the {{result.before}} AVIF becomes a {{result.after}} PNG, about {{result.times}} times larger, because PNG stores every decoded pixel exactly while AVIF is one of the most compact image formats."
  - q: "Can every image editor open the PNG?"
    a: "Practically every image editor, office program and operating system opens PNG, which is why it is a safe format to hand an AVIF image to an app that doesn't know AVIF."
  - q: "Does the PNG keep HDR colors?"
    a: "No. Your browser converts HDR and 10-bit AVIF images to standard 8-bit sRGB when it decodes them, the way a standard screen shows them, and the PNG stores that."
---

An AVIF to PNG converter saves an AVIF image as a PNG, a lossless format that every image editor opens and that keeps transparency. In the worked example, a {{result.before}} AVIF with transparent corners becomes a {{result.after}} PNG, corners still transparent.

## How to convert AVIF to PNG

1. Select Choose images and pick your AVIF files, or drag them onto the drop area. If this browser can't read AVIF, the page says so before you start.
2. Select Convert. PNG has no quality setting, and transparent areas stay transparent.
3. Check the sizes shown on each image: the PNG is usually many times larger than the AVIF.
4. Select Download for each image, or Download all (ZIP) for two or more.

Added a JPG, WebP or SVG instead? Its message links to [JPG to PNG](/jpg-to-png/), [WebP to PNG](/webp-to-png/) or [SVG to PNG](/svg-to-png/).

## Why convert AVIF to PNG

AVIF keeps files small for the web, but many editors, design tools and office programs can't open it yet. A PNG works everywhere and keeps every pixel exactly, so you can edit it, add text and save it again without further loss. Transparent areas stay transparent, which a JPG can't do. This page reads AVIF with your browser's own decoder, so it needs a browser that can open AVIF; the [AVIF to JPG converter](/avif-to-jpg/) lists which ones do.

## What changes in the PNG

- **Transparency:** kept exactly.
- **HDR and wide color:** converted to standard 8-bit sRGB.
- **Animation:** only the first frame is kept.
- **Size:** the width and height in pixels stay the same; the file is much larger.
- **Metadata:** the PNG holds no camera, date, location or other metadata from the AVIF.

## Limits

- **Formats:** AVIF in, PNG out.
- **Browsers:** AVIF is read only where the browser can read it.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [AV1 Image File Format (AVIF) v1.2.0](https://aomediacodec.github.io/av1-avif/v1.2.0.html) (Alliance for Open Media, final deliverable, October 16, 2025; AVIF image items can be coded lossy or lossless)
- [Image file type and format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) (MDN; compression, transparency and licensing of each format; updated November 5, 2026)
- [AVIF image format](https://caniuse.com/avif) (Can I use; browsers that open AVIF; accessed November 16, 2026)
