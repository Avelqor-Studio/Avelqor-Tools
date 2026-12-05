---
title: "JPG to PNG Converter: Lossless Copies for Editing"
description: "Convert JPG to PNG in your browser for a lossless copy that won't lose more detail each time you save it. Many images at once, never uploaded."
h1: "JPG to PNG Converter"
subtitle: "Save JPG photos as lossless PNG files, ready for editing, one or many at once."
primaryKeyword: "jpg to png"
directAnswer: "To convert JPG to PNG, add your JPG or JPEG files and select Convert. Each image is saved as a lossless PNG with the same width and height, so later edits and saves lose nothing more. The PNG is usually larger than the JPG. Download the copies one by one or together as a ZIP."
updated: 2026-11-15
example:
  file: "landscape.jpg"
  width: 800
  height: 600
  before: 42055
  after: 333622
workedExample:
  inputs:
    - label: "JPG"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, {{result.before}}"
  results:
    - label: "Saved as"
      value: "{{result.name}}, same {{example.width}} × {{example.height}} px"
    - label: "PNG size"
      value: "{{result.after}}, about {{result.times}} times the JPG"
faq:
  - q: "Why is the PNG larger than the JPG?"
    a: "A JPG stores a photo in a compact, lossy way. A PNG stores every pixel exactly, and photos have millions of slightly different pixels that lossless compression can't shrink much. The picture is the same; the PNG simply describes it in full."
  - q: "Does converting JPG to PNG improve quality?"
    a: "No. Detail the JPG already dropped can't come back, so the PNG looks exactly like the JPG. What PNG adds is that no further detail is lost: you can edit and save it many times, while each JPG save loses a little more."
  - q: "Will the PNG have a transparent background?"
    a: "No. A JPG has no transparency, so every pixel in the PNG stays opaque, including a white background. To remove a background you need an image editor; this page only changes the format."
  - q: "When is it worth converting a JPG to PNG?"
    a: "When you will edit the image in several rounds, when an app or form asks for PNG or when you add text or graphics to a photo and want them to stay crisp. To share or email a photo, keep the smaller JPG."
  - q: "Is a JPEG file the same as a JPG?"
    a: "Yes. JPG and JPEG are two extensions for the same format. This page takes both, and also recognizes a JPG by its content when the name has another extension."
---

A JPG to PNG converter saves a JPG photo again as a PNG, a lossless format that keeps every pixel exactly from then on. In the worked example, a {{result.before}} JPG becomes a {{result.after}} PNG with the same {{example.width}} × {{example.height}} px.

## How to convert JPG to PNG

1. Select Choose images and pick your JPG or JPEG photos, or drag them onto the drop area. Photos the camera stored sideways are turned upright.
2. Select Convert. PNG has no quality setting: it is always lossless.
3. Check the sizes shown on each image: the PNG is usually several times larger than the JPG.
4. Select Download for each image, or Download all (ZIP) for two or more.

Added a WebP, AVIF or SVG instead? Its message links to [WebP to PNG](/webp-to-png/), [AVIF to PNG](/avif-to-png/) or [SVG to PNG](/svg-to-png/). For GIF, BMP or TIFF files, use the [image converter](/image-converter/).

## Why PNG files from photos are large

Lossless compression finds repeated patterns: long runs of the same color, as in screenshots and graphics, shrink a lot. A photo has noise and soft gradients, so nearly every pixel differs from its neighbor and there is little to repeat. That is why a PNG of a photo is often several times the size of the JPG, as in the worked example.

## What changes in the PNG

- **Quality:** the same as the JPG, kept exactly from now on.
- **Size:** the width and height in pixels stay the same; the file is usually larger.
- **Transparency:** none; the PNG is fully opaque, like the JPG.
- **Metadata:** the PNG holds no camera, date, location or other metadata from the JPG. To remove it and keep the JPG format, use the [EXIF Remover](/exif-remover/).
- **Colors:** converted to sRGB, the standard color space on the web. Some browsers add their own standard sRGB profile; nothing comes from the original's profile.

## Limits

- **Formats:** JPG and JPEG in, PNG out.
- **Size and number:** up to 50 megapixels per image, 100 MiB per file (shown on the page as 104.9 MB) and 100 files at a time. The [image converter](/image-converter/) lists every limit.

## Sources

- [Portable Network Graphics (PNG) Specification, Third Edition](https://www.w3.org/TR/png-3/) (W3C Recommendation, June 24, 2025; PNG is lossless)
- [Recommendation T.81: Digital compression and coding of continuous-tone still images](https://www.w3.org/Graphics/JPEG/itu-t81.pdf) (CCITT, approved September 18, 1992; the JPEG standard)
