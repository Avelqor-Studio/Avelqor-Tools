---
title: "TIFF to JPG Converter: Multi-Page TIFFs, One JPG per Page"
description: "Convert TIFF to JPG in your browser, including multi-page scans: each page becomes its own JPG. LZW, Deflate, JPEG and fax TIFFs, never uploaded."
h1: "TIFF to JPG Converter"
subtitle: "Turn TIFF scans and photos into JPG files, one JPG for each page of a multi-page TIFF."
primaryKeyword: "tiff to jpg"
directAnswer: "To convert TIFF to JPG, add your TIFF or TIF files, keep the quality at 92% or change it, and select Convert. Each page of a multi-page TIFF becomes its own JPG, named with its page number. Transparent areas become white and the image is turned upright. Download the JPGs one by one or together as a ZIP."
updated: 2026-11-15
example:
  file: "scan.tiff"
  width: 200
  height: 150
  pages: 3
  before: 270432
  after: 12232
workedExample:
  inputs:
    - label: "TIFF"
      value: "{{example.file}}, {{example.pages}} pages of {{example.width}} × {{example.height}} px, {{result.before}}"
    - label: "Quality"
      value: "92%, the default, for {{result.pages}} JPGs"
  results:
    - label: "Saved as"
      value: "{{result.names}}"
    - label: "All JPGs together"
      value: "{{result.after}}, {{result.percent}}% of the TIFF"
faq:
  - q: "How are multi-page TIFF files converted?"
    a: "Each page becomes its own JPG, named after the TIFF with its page number, such as scan-page-2.jpg. A file shows every page with its own download, and Download all (ZIP) saves them in one file. Up to 100 pages per TIFF."
  - q: "Which kinds of TIFF can it read?"
    a: "Uncompressed, LZW, Deflate, PackBits and JPEG-compressed TIFFs, and CCITT Group 3 and Group 4 fax scans; black-and-white, gray (8 or 16 bits), color, color with transparency and CMYK. Other kinds get a message saying so instead of a blank image."
  - q: "Why is the JPG so much smaller than the TIFF?"
    a: "TIFFs from scanners and cameras are often uncompressed or losslessly compressed, so they keep every pixel. A JPG stores the same picture in a lossy, compact way, often a fraction of the size, which is easier to email or upload."
  - q: "What happens to CMYK TIFF files?"
    a: "CMYK is converted to RGB with a simple formula, without the file's color profile, so colors can shift slightly. That is fine for viewing and sharing; for printing, keep the original TIFF."
  - q: "Are layers kept when converting a TIFF?"
    a: "No. A JPG has one flat image. TIFFs saved by image editors also store a flattened copy of the image, and that copy is what gets converted. Transparent areas become white."
---

A TIFF to JPG converter saves TIFF images, common for scans, faxes and print files, as JPG files that open and upload anywhere. In the worked example, a {{result.before}} uncompressed {{example.pages}}-page {{example.file}} becomes {{result.names}}, {{result.after}} together.

## How to convert TIFF to JPG

1. Select Choose images, or drag TIFF or TIF files onto the drop area. You can also click the drop area and paste them with Ctrl+V (⌘V on Mac).
2. Set the Quality. 92% keeps scans and photos looking almost the same; lower values make smaller files.
3. Select Convert. Each page then shows its size in pixels and the file size before and after.
4. Select Download for each page, or Download all (ZIP) for two or more.

A file that isn't a TIFF gets a message with a link to the page that converts it.

## Multi-page TIFF files

A TIFF can hold several pages, as a scanner or fax machine often saves them. Every page becomes its own JPG, named with the page number, in page order. Small preview images some programs store next to the pages are left out. A TIFF with more than 100 pages gets a message instead.

## TIFF kinds this page reads

| Kind | Read |
| --- | --- |
| Compression | None, LZW, Deflate, PackBits, JPEG, CCITT Group 3 and Group 4 |
| Colors | Black and white, gray (8 or 16 bits), RGB, RGB with transparency, CMYK |
| Orientation | Turned upright from the file's Orientation tag |

## What changes in the JPG

- **Pages:** one JPG per page.
- **Transparency:** transparent areas are filled white.
- **CMYK and 16-bit images:** converted to 8-bit RGB.
- **Metadata:** the JPG holds no scanner, camera, date, location or other metadata from the TIFF.
- **Size:** the width and height in pixels stay the same; the file is usually much smaller.

## How it works

TIFF isn't a format browsers decode themselves, so this page decodes it with UTIF, an open-source TIFF decoder, which loads only when you add the first TIFF and runs in a background worker. Each TIFF page is then turned upright and its transparent pixels are filled with white, and your browser's own encoder saves it as JPG at the quality you chose. Nothing is resized, and nothing from the original file is carried over.

## Limits

- **Formats:** TIFF in, JPG out. BigTIFF files and TIFFs with old-style JPEG compression aren't read.
- **Image size:** up to 50 megapixels per page, and up to 100 MiB per file, shown on the page as 104.9 MB.
- **Pages:** up to 100 per TIFF.
- **Number of files:** up to 100 in the list at a time.
- **ZIP:** Download all (ZIP) needs at least two JPGs, up to 512 MiB together.
- **Runs in your browser:** speed and memory depend on your device.

## Sources

- [TIFF, Revision 6.0](https://www.itu.int/itudoc/itu-t/com16/tiff-fx/docs/tiff6.pdf) (Aldus, final, June 3, 1992; pages, compressions and color kinds)
- [TIFF, Revision 6.0](https://www.loc.gov/preservation/digital/formats/fdd/fdd000022.shtml) (Library of Congress format description; multi-page files; updated May 8, 2024)
