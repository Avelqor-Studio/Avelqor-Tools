---
title: "Resize Image by Pixels or % – Free Image Resizer"
description: "Resize JPG, PNG and WebP images by pixels or percentage, fit them in a box or crop to an exact size. Many files at once, in your browser, never uploaded."
h1: "Resize Image"
subtitle: "Resize JPG, PNG and WebP images to exact pixels, a percentage, a box or a cropped size, one file or many."
primaryKeyword: "resize image"
directAnswer: "To resize an image, add JPG, PNG or WebP files and choose how: exact pixels with the proportions kept, a percentage, fit within a box, or crop to fill an exact size. Pick the format and quality, then select Resize. Each file shows its old and new size, and the resized copies download one by one or as a ZIP."
updated: 2026-11-15
example:
  file: "IMG_0042.jpg"
  width: 4032
  height: 3024
  boxWidth: 1920
  boxHeight: 1080
  square: 1080
workedExample:
  inputs:
    - label: "Photo"
      value: "{{example.file}}, {{example.width}} × {{example.height}} px"
    - label: "Fit within"
      value: "{{example.boxWidth}} × {{example.boxHeight}} px"
    - label: "Crop to fill"
      value: "{{example.square}} × {{example.square}} px"
  results:
    - label: "Fit within gives"
      value: "{{result.fit.width}} × {{result.fit.height}} px, proportions kept"
    - label: "Crop to fill keeps"
      value: "The middle {{result.fill.crop}} × {{result.fill.crop}} px, starting {{result.fill.x}} px from the left edge"
    - label: "Download name"
      value: "{{result.name}}"
presets:
  - label: "HD (720p)"
    width: 1280
    height: 720
    source: "https://www.itu.int/rec/R-REC-BT.1543"
    reviewed: 2026-11-15
  - label: "Full HD (1080p)"
    width: 1920
    height: 1080
    source: "https://www.itu.int/rec/R-REC-BT.709"
    reviewed: 2026-11-15
  - label: "4K UHD"
    width: 3840
    height: 2160
    source: "https://www.itu.int/rec/R-REC-BT.2020"
    reviewed: 2026-11-15
faq:
  - q: "How do I resize an image without losing quality?"
    a: "Make it smaller rather than larger, and keep the proportions. Save photos as JPG or WebP at a high quality, such as the default 92%, or as PNG, which is lossless. Each save as JPG or WebP loses a little detail, so resize from the original file, not from a copy that was already resized."
  - q: "How do I resize a photo on iPhone?"
    a: "Open this page in Safari, select Choose images, then pick photos from your library. Choose the mode and size, then select Resize. Tap Download for each photo. Safari saves it to the Downloads folder in the Files app unless you chose another location, and from there you can share it or save it to Photos."
  - q: "Why is my resized file bigger than the original?"
    a: "The original may have been saved at a lower quality than the one you chose, or as a JPG while you save a PNG. PNG keeps every pixel exactly, so a photo saved as PNG is often several times larger. Choose JPG or WebP and a lower quality for smaller files."
  - q: "Can I make an image larger?"
    a: "Yes. Use a percentage above 100, or a size larger than the image. The result has more pixels but no new detail, so edges look softer, not sharper. Each enlarged image gets a note saying so."
  - q: "Does it keep the aspect ratio?"
    a: "Yes, unless you turn Keep proportions off. Pixels with Keep proportions on, Percentage and Fit within keep each image's proportions. Crop to fill gives exactly the size you type and cuts off the edges that don't fit, so nothing is stretched. Only Pixels with Keep proportions off stretches the image to the width and height you type."
  - q: "Do the colors stay the same?"
    a: "Colors are converted to sRGB, the standard color space on the web. Many recent phones take photos in the wider Display P3 space. Their resized copies are sRGB, so the most saturated colors can look slightly duller on screens that show P3."
  - q: "How do I resize an image for printing in inches or centimeters?"
    a: "This tool works in pixels only and doesn't write a DPI or PPI value into the file. To find the print size, divide the pixels by the print resolution in pixels per inch (PPI): at 300 PPI, a 3000 × 2400 px image prints at 10 × 8 inches. Multiply inches by 2.54 for centimeters. To print at a given size, multiply the inches by the PPI to get the pixels to type."
---

An image resizer changes how many pixels wide and tall a picture is, for example to fit an upload form, a website or an email. A {{example.width}} × {{example.height}} px photo fitted within {{example.boxWidth}} × {{example.boxHeight}} px becomes {{result.fit.width}} × {{result.fit.height}} px.

## How to resize an image

1. Select Choose images, or drag JPG, PNG or WebP files onto the drop area. You can also click the drop area and paste them with Ctrl+V (⌘V on Mac).
2. Under Resize by, choose Pixels, Percentage, Fit within or Crop to fill, then type the size.
3. Under Save as, keep Same as input or choose JPG, PNG or WebP, and set the quality.
4. Select Resize. Each image then shows its size before and after, in pixels and in file size.
5. Select Download for each image, or Download all (ZIP) for two or more.

The original files on your device stay as they are.

## Resize image by pixels

Type a width or a height in pixels. With Keep proportions on, type one side and the other follows each image's own shape, so a batch of landscape and portrait photos all keep their proportions. With it off, every image becomes exactly the width and height you type, stretched if its shape is different.

## Resize image by percentage

Type a percentage from 1 to 1,000. 50% halves the width and the height, so the image has a quarter of the pixels. Above 100% makes the image larger, but adds no detail.

## Fit within or crop to fill

| Mode | What you type | What you get |
| --- | --- | --- |
| Fit within | A box, such as {{example.boxWidth}} × {{example.boxHeight}} | The largest size that fits inside the box, proportions kept |
| Crop to fill | An exact size, such as {{example.square}} × {{example.square}} | Exactly that size: the image is scaled to cover it, then cropped around its center |

Both modes offer common sizes from the video standards listed under Sources: HD (1280 × 720), Full HD (1920 × 1080) and 4K UHD (3840 × 2160).

## Need a smaller file size?

Fewer pixels make a smaller file. Halving the width and the height leaves a quarter of the pixels, so the file is usually much smaller. To make it smaller still, save as JPG or WebP and lower the Quality. This tool doesn't resize to a target file size in KB. After resizing, each image shows its new file size, so you can compare it with the limit you need, change the size or quality and select Resize again.

## Resize multiple images

Add up to 100 images to the list. One setting applies to all of them, and each image is resized in turn. An image that can't be resized gets its own message and doesn't stop the others. With two or more resized images, Download all (ZIP) saves them in one file. Each name gets the new size, such as {{result.name}}.

## How it works

Your browser decodes each image and turns it upright using the rotation stored by the camera. The tool then resizes it with pica, an open-source resizing library that uses a high-quality filter, and saves it again in the format you chose. Colors are converted to sRGB. Transparent areas stay transparent in PNG and WebP and become white in JPG. The new file holds no location, camera, date or other metadata. The original color profile isn't kept either: some browsers add their own standard sRGB profile instead.

## Limits

- **Formats:** JPG, PNG and WebP. HEIC photos can't be resized here: save or export the photo as JPG first.
- **Animated images:** only the first frame of an animated WebP is kept.
- **WebP output:** offered only in browsers that can save WebP images.
- **WebP with Same as input:** where the browser can't save WebP, a WebP image is saved as PNG if it has transparent areas, otherwise as JPG, with a note.
- **Image size:** up to 50 megapixels per image, and up to 100 MiB per file, shown on the page as 104.9 MB.
- **New size:** up to 30,000 pixels on a side and 50 megapixels in total.
- **Number of files:** up to 100 in the list at a time. Remove some to add more.
- **ZIP:** Download all (ZIP) needs at least two resized images, up to 512 MiB together.
- **Runs in your browser:** speed and memory depend on your device. If the browser runs out of memory, close other tabs or choose a smaller size.

## Sources

- [ITU-R BT.1543-1: 1280 × 720, 16:9 progressively-captured image format](https://www.itu.int/rec/R-REC-BT.1543) (ITU, June 2015; the HD preset; checked 2026-11-15)
- [ITU-R BT.709-6: Parameter values for the HDTV standards](https://www.itu.int/rec/R-REC-BT.709) (ITU, June 2015; the Full HD preset, 1920 × 1080; checked 2026-11-15)
- [ITU-R BT.2020-2: Parameter values for ultra-high definition television systems](https://www.itu.int/rec/R-REC-BT.2020) (ITU, October 2015; the 4K UHD preset, 3840 × 2160; checked 2026-11-15)

## Your files stay on your device

Decoding, resizing and saving all run in your browser. The images are never uploaded. Our automated tests record every request the page makes while it resizes files. They fail on any request other than loading the page's own files and the site's analytics script.
