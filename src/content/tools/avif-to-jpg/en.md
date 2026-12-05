---
title: "AVIF to JPG Converter: Turn AVIF Into Shareable JPGs"
description: "Convert AVIF to JPG in your browser, so AVIF images open in any app, editor or upload form. Many images at once, never uploaded, nothing to install."
h1: "AVIF to JPG Converter"
subtitle: "Turn AVIF images into JPG files that open everywhere, one or many at once."
primaryKeyword: "avif to jpg"
directAnswer: "To convert AVIF to JPG, add your AVIF files, keep the quality at 92% or change it, and select Convert. Your browser decodes each AVIF and saves it as a JPG with the same width and height, ready for apps and forms that don't take AVIF. Transparent areas become white. Download the copies one by one or as a ZIP."
updated: 2026-11-15
example:
  file: "landscape.avif"
  width: 800
  height: 600
  before: 8109
  after: 32416
workedExample:
  inputs:
    - label: "AVIF"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, {{result.before}}"
    - label: "Quality"
      value: "92%, the default, saved as {{result.name}}"
  results:
    - label: "JPG size"
      value: "{{result.after}}, about {{result.times}} times the AVIF"
faq:
  - q: "What is an AVIF file?"
    a: "AVIF is an image format built on AV1, a royalty-free video codec. It stores photos in very small files, smaller than JPG or WebP at a similar quality, so many websites now send images as AVIF."
  - q: "Why won't my AVIF image open?"
    a: "Many programs made before AVIF became common can't decode it, even though current browsers show it. A JPG opens in all of them, so converting fixes the error."
  - q: "Is the JPG larger than the AVIF?"
    a: "Usually by several times, as in the worked example: AVIF compresses photos much more tightly than JPG. Lower the Quality setting if the JPG must stay small."
  - q: "How do I convert AVIF to JPG on a Mac or Windows PC?"
    a: "Open this page in a current browser and add the AVIF files: there is nothing to install, and the files stay on your computer. On a Mac, use Safari, Chrome or Firefox; on Windows, Edge, Chrome or Firefox."
  - q: "What happens to HDR or 10-bit AVIF photos?"
    a: "They are converted to a standard 8-bit JPG in sRGB, the way your browser shows them on a standard screen. Very bright highlights can look flatter than on an HDR display."
  - q: "Can I convert an animated AVIF?"
    a: "Only its first frame: a JPG holds a single image. The page notes it on any animated file."
---

An AVIF to JPG converter turns AVIF images, a compact format newer than WebP, into JPG files for editors, print services and forms that can't open AVIF. In the worked example, a {{result.before}} AVIF becomes a {{result.after}} JPG of the same {{example.width}} × {{example.height}} px.

## How to convert AVIF to JPG

1. Open this page in current Chrome, Edge, Firefox or Safari, which read AVIF. Select Choose images and pick your AVIF files, or drag them onto the drop area.
2. Set the Quality. 92% keeps photos looking almost the same; lower values make smaller files.
3. Select Convert. Transparent areas are filled white, and an animated AVIF keeps only its first frame.
4. Select Download for each image, or Download all (ZIP) for two or more.

Added a PNG, WebP or TIFF instead? Its message links to [PNG to JPG](/png-to-jpg/), [WebP to JPG](/webp-to-jpg/) or [TIFF to JPG](/tiff-to-jpg/).

## AVIF and JPG compared

| Feature | AVIF | JPG |
| --- | --- | --- |
| Based on | AV1 video coding | JPEG standard from 1992 |
| File size for a photo | Very small | Several times larger |
| Transparency | Yes | No: filled white here |
| HDR and 10-bit color | Yes | No: 8-bit sRGB here |
| Opens in | Current browsers and newer apps | Almost every app and form |

## Browsers that can open AVIF

This page uses your browser's own AVIF decoder; no decoder is downloaded. Current Chrome, Edge, Firefox and Safari read AVIF. The page tests this when it loads, and in a browser that can't, it says so before you add files.

## What changes in the JPG

- **Transparency:** transparent areas are filled white.
- **HDR and wide color:** converted to standard 8-bit sRGB, as a standard screen shows them.
- **Animation:** only the first frame is kept.
- **Size:** the width and height in pixels stay the same; the file is usually larger than the AVIF.
- **Metadata:** the JPG holds no camera, date, location or other metadata from the AVIF.

## Limits

- **Formats:** AVIF in, JPG out.
- **Browsers:** AVIF is read only where the browser can read it.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [AV1 Image File Format (AVIF) v1.2.0](https://aomediacodec.github.io/av1-avif/v1.2.0.html) (Alliance for Open Media, final deliverable, October 16, 2025; AVIF image items can be coded lossy or lossless)
- [AVIF image format](https://caniuse.com/avif) (Can I use; browsers that open AVIF; accessed November 16, 2026)
- [Image file type and format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) (MDN; compression, transparency and licensing of each format; updated November 5, 2026)
- [Recommendation T.81: Digital compression and coding of continuous-tone still images](https://www.w3.org/Graphics/JPEG/itu-t81.pdf) (CCITT, approved September 18, 1992; the JPEG standard)
