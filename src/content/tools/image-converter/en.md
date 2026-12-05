---
title: "Image Converter: 8 Formats to JPG, PNG, WebP or ICO"
description: "Convert images to JPG, PNG, WebP or ICO in your browser, from JPG, PNG, WebP, GIF, BMP, AVIF, TIFF and SVG. Mixed batches at once, never uploaded."
h1: "Image Converter"
subtitle: "Convert images to JPG, PNG, WebP or ICO from eight formats, one file or a mixed batch."
primaryKeyword: "image converter"
directAnswer: "To use this image converter, add images in JPG, PNG, WebP, GIF, BMP, AVIF, TIFF or SVG, choose JPG, PNG, WebP or ICO under Save as, and select Convert. Each file is converted in your browser, without its metadata. JPG, PNG and WebP keep the width and height; SVG is drawn at the size you choose, ICO at the sizes you tick. Download each file or a ZIP of all."
updated: 2026-11-15
example:
  file: "scan.bmp"
  width: 160
  height: 120
  before: 57654
  after: 1946
workedExample:
  inputs:
    - label: "BMP"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px, {{result.before}}"
    - label: "Save as"
      value: "JPG at 92%, the default, as {{result.name}}"
  results:
    - label: "JPG size"
      value: "{{result.after}}, {{result.percent}}% of the BMP"
faq:
  - q: "Which image format should I choose?"
    a: "JPG for photos you share, email or upload. PNG for screenshots, text, logos and anything with transparency, or to keep editing. WebP for images on a website, where small files load faster. ICO for a favicon or a Windows icon."
  - q: "Can I convert BMP and GIF files?"
    a: "Yes. BMP images convert like any other. A GIF converts to a single image: for an animated GIF that is its first frame, and the page notes it on that file."
  - q: "Can I convert files in different formats at once?"
    a: "Yes. Add JPG, PNG, WebP, GIF, BMP, AVIF, TIFF and SVG files together: they are all saved in the one format you choose under Save as. Each page of a multi-page TIFF becomes its own file."
  - q: "Can I convert an image to a smaller size in KB?"
    a: "Partly: saving as JPG or WebP at a lower Quality makes the file smaller, and each image shows its file size before and after, so you can compare it with the limit you need. The page doesn't aim for an exact size such as 100 KB. For a bigger cut, resize the image to fewer pixels first."
  - q: "Can I convert HEIC photos from an iPhone?"
    a: "Not at the moment: HEIC files get a message instead. When you pick photos from the library on an iPhone, iOS usually hands the page a JPG copy, which converts normally."
---

This image converter changes the format of your images: to JPG, PNG, WebP or ICO, from any of eight formats, in one batch. In the worked example, a {{result.before}} BMP becomes a {{result.after}} JPG of the same {{example.width}} × {{example.height}} px.

## How to convert images

1. Select Choose images, or drag images onto the drop area. You can also click the drop area and paste them with Ctrl+V (⌘V on Mac).
2. Under Save as, choose JPG, PNG, WebP or ICO. For JPG and WebP, set the Quality.
3. For ICO, tick the icon sizes. For SVG files, choose a scale or a width.
4. Select Convert. Each image shows its size in pixels and its file size before and after.
5. Select Download for each image, or Download all (ZIP) for two or more.

## Formats compared

| Format | Read here | Saved here | Transparency | Compression | Best for |
| --- | --- | --- | --- | --- | --- |
| JPG | Yes | Yes | No | Lossy | Photos, sharing |
| PNG | Yes | Yes | Yes | Lossless | Screenshots, logos, editing |
| WebP | Yes | Where the browser can | Yes | Lossy or lossless | Websites |
| ICO | No | Yes | Yes | PNG inside | Favicons, Windows icons |
| AVIF | Where the browser can | No | Yes | Lossy or lossless | Websites |
| GIF | First frame | No | Yes | Lossless, 256 colors | Simple animations |
| BMP | Yes | No | Sometimes | Usually none | Old Windows images |
| TIFF | Yes, every page | No | Yes | Several kinds | Scans, print |
| SVG | Yes | No | Yes | Vector | Logos, icons, diagrams |

## Which format to choose

Save as JPG when the image is a photo and a small file matters: transparent areas become white. Save as PNG when the image has text, sharp edges or transparency, or when you will edit it again, accepting a larger file. Save as WebP for a website, where it keeps transparency and usually makes the smallest files. Save as ICO for an icon: the page then asks which sizes to include, from 16 to 256 px. To [make an image smaller in KB](/resize-image/), resize it to fewer pixels, or save it as JPG or WebP at a lower Quality.

## Converters for one format

Each of these pages takes one format and explains what changes in it:

- [PNG to JPG](/png-to-jpg/) and [JPG to PNG](/jpg-to-png/)
- [WebP to JPG](/webp-to-jpg/), [WebP to PNG](/webp-to-png/) and [PNG to WebP](/png-to-webp/), which takes JPG too
- [AVIF to JPG](/avif-to-jpg/) and [AVIF to PNG](/avif-to-png/)
- [TIFF to JPG](/tiff-to-jpg/), one JPG per page
- [SVG to PNG](/svg-to-png/), at the width you choose
- [PNG to ICO](/png-to-ico/), for favicons and Windows icons

## Special formats

- **TIFF:** decoded by UTIF, an open-source TIFF decoder that loads only when you add the first TIFF. Every page of a multi-page TIFF becomes its own file.
- **SVG:** drawn at the size you choose, a scale of its own size or a width, so edges stay sharp. Nothing the SVG links to is fetched.
- **AVIF:** read with your browser's own decoder; the page says so when the browser can't.
- **GIF and animated WebP or AVIF:** the first frame is converted.

## How it works

Your browser decodes each image and turns photos upright using the rotation stored by the camera. A background worker writes the format you chose with your browser's own encoder. For ICO it first resizes the image to the largest icon size with pica, an open-source resizing library, and each smaller size from that one; an SVG is drawn at the size you choose. Every other image keeps its width and height. The new files hold no location, camera, date or other metadata, and nothing from the original color profile. Some browsers add their own standard sRGB profile. To clean photos without changing their format, use the [EXIF Remover](/exif-remover/).

## Limits

- **Formats:** HEIC photos can't be converted here. BigTIFF, TIFFs with old-style JPEG compression and compressed SVG (.svgz) aren't read.
- **Browsers:** AVIF is read and WebP is saved only where the browser can.
- **Image size:** up to 50 megapixels per image or TIFF page, and up to 100 MiB per file, shown on the page as 104.9 MB.
- **SVG size:** up to 8,192 pixels on a side.
- **ICO sizes:** 16 to 256 px, at least one.
- **Number of files:** up to 100 in the list at a time; up to 100 pages per TIFF.
- **ZIP:** Download all (ZIP) needs at least two converted images, up to 512 MiB together.
- **Runs in your browser:** speed and memory depend on your device.

## Sources

- [AV1 Image File Format (AVIF) v1.2.0](https://aomediacodec.github.io/av1-avif/v1.2.0.html) (Alliance for Open Media, final deliverable, October 16, 2025; AVIF image items can be coded lossy or lossless)
- [Image file type and format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types) (MDN; compression, transparency and licensing of each format; updated November 5, 2026)
- [An image format for the Web](https://developers.google.com/speed/webp) (Google for Developers, WebP; lossy WebP 25–34% smaller than comparable JPEGs, lossless 26% smaller than PNGs; updated August 7, 2025)
- [HTMLCanvasElement: toBlob() method](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) (MDN; which browsers save WebP, under Browser compatibility; updated October 12, 2026)
