---
title: "SVG to PNG Converter: Pick the Exact Width or Scale"
description: "Convert SVG to PNG in your browser: pick a scale or an exact width, and the vector is drawn sharp at that size. Transparency kept, never uploaded."
h1: "SVG to PNG Converter"
subtitle: "Turn SVG graphics into sharp PNG images at the size you choose, with transparent backgrounds kept."
primaryKeyword: "svg to png"
directAnswer: "To convert SVG to PNG, add your SVG files, choose a scale of the SVG's own size or type a width in pixels, and select Convert. The vector is drawn at that size, so edges stay sharp, and transparent areas stay transparent. Download the PNGs one by one or together as a ZIP."
updated: 2026-11-15
example:
  file: "logo.svg"
  width: 120
  height: 60
  scale: 4
  before: 705
  after: 7324
workedExample:
  inputs:
    - label: "SVG"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px of its own, {{result.before}}"
    - label: "Size"
      value: "Scale {{example.scale}}×"
  results:
    - label: "Saved as"
      value: "{{result.name}}, {{result.width}} × {{result.height}} px, transparent background"
    - label: "PNG size"
      value: "{{result.after}}"
faq:
  - q: "What size will the PNG be?"
    a: "With a scale, the SVG's own size times the scale: a 120 × 60 px SVG at 2× gives 240 × 120 px. With a width, exactly that many pixels wide, and the height follows the SVG's proportions; an SVG without a size of its own becomes a square. The largest is 8,192 px on a side."
  - q: "How do I get a high-resolution PNG from an SVG?"
    a: "Choose a scale of 2×, 3× or 4×, or type the width you need. The SVG is drawn at that size, not drawn small and enlarged, so lines and text stay crisp at that resolution."
  - q: "Does the PNG keep the transparent background?"
    a: "Yes. Anything the SVG doesn't paint stays transparent in the PNG, so a logo drops onto any background."
  - q: "Why does text in my SVG look different in the PNG?"
    a: "An SVG often names fonts instead of containing them. If a font isn't installed on your device, or is linked from the web, a fallback font is used. Convert the text to outlines in your design app before exporting the SVG."
  - q: "Are images and fonts linked from the SVG loaded?"
    a: "No. The SVG is drawn as an image, so your browser fetches nothing it links to and runs no script in it. Linked images and fonts are left out; images embedded in the SVG itself are drawn."
  - q: "What DPI is the PNG?"
    a: "DPI matters only when you print, so choose the size in pixels. Multiply the print width in inches by the printer's pixels per inch: a 2-inch logo at 300 PPI needs a width of 600 px."
---

An SVG to PNG converter draws a vector SVG graphic as a PNG image of a fixed pixel size, for apps, documents and websites that don't take SVG. In the worked example, a {{example.width}} × {{example.height}} px logo at {{example.scale}}× becomes a {{result.width}} × {{result.height}} px PNG.

## How to convert SVG to PNG

1. Select Choose images, or drag SVG files onto the drop area. You can also click the drop area and paste them with Ctrl+V (⌘V on Mac).
2. Under SVG size, choose Scale and a multiple of the SVG's own size, or choose Width and type the pixels.
3. Select Convert. Each image then shows its size in pixels and its file size.
4. Select Download for each image, or Download all (ZIP) for two or more.

A file that isn't an SVG gets a message with a link to the page that converts it.

## The SVG's own size

An SVG states its size with `width` and `height`, or only with a `viewBox`. This page reads absolute units: pixels, points, picas, millimeters, centimeters and inches, at the CSS standard of 96 pixels per inch. Sizes in percent or em count as none. An SVG without a size of its own can't be scaled: choose Width instead.

## Drawn at the size you choose

A PNG has a fixed number of pixels, while an SVG describes shapes. This page draws the shapes directly at the output size, so a 4× PNG is as sharp as the original artwork, not an enlarged small image.

## Nothing is fetched from the SVG

SVG files can link to images, stylesheets and fonts on the web, or contain scripts. Here the SVG is drawn the way a web page draws an `<img>`: your browser fetches nothing it links to and runs no script in it. That keeps the conversion private, but linked images and fonts are missing from the PNG.

## How it works

Your browser draws each SVG once at the size you chose, with its transparency, and its own encoder saves the result as PNG in a background worker. The PNG holds no title, description, metadata or other text from the SVG. Some browsers add their own standard sRGB color profile.

## Limits

- **Formats:** SVG in, PNG out. Compressed SVG (.svgz) isn't read: save it as plain SVG first.
- **Size:** up to 8,192 pixels on a side and 50 megapixels in total.
- **Files:** up to 100 MiB each, shown on the page as 104.9 MB, and up to 100 in the list at a time.
- **ZIP:** Download all (ZIP) needs at least two converted images, up to 512 MiB together.
- **Runs in your browser:** a very complex SVG at a large size can take a moment to draw.

## Sources

- [CSS Values and Units Module Level 3](https://www.w3.org/TR/css-values-3/) (W3C Candidate Recommendation Draft, March 22, 2024; 1in = 96px)
