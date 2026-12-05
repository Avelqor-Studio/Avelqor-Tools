---
title: "HEIC to JPG Converter – No Upload, Batch to ZIP"
description: "Convert iPhone HEIC photos to JPG or PNG. Processed on your device, never uploaded. Set the quality, convert many at once and download one by one or as a ZIP."
h1: "HEIC to JPG Converter"
subtitle: "Convert iPhone HEIC and HEIF photos to JPG or PNG on your device, one file or a whole batch."
primaryKeyword: "heic to jpg"
directAnswer: "To convert a HEIC photo to JPG, add the HEIC file, keep JPG selected and choose a quality, then select Convert. The tool decodes the photo in your browser, turns it upright and saves it as a new JPG without camera or location data. Download each file, or all of them as one ZIP. The original stays unchanged on your device."
updated: 2026-11-14
example:
  first: "IMG_0001.HEIC"
  second: "IMG_0001.HEIC"
  third: "IMG_0002.HEIC"
  format: "jpeg"
  quality: 0.92
workedExample:
  inputs:
    - label: "First photo"
      value: "{{example.first}}"
    - label: "Second photo"
      value: "{{example.second}}"
    - label: "Third photo"
      value: "{{example.third}}"
    - label: "Convert to"
      value: "{{result.format}}, quality {{result.quality}}%"
  results:
    - label: "First download"
      value: "{{result.names.first}}"
    - label: "Second download"
      value: "{{result.names.second}}"
    - label: "Third download"
      value: "{{result.names.third}}"
    - label: "Download all"
      value: "{{result.zip}}"
faq:
  - q: "What is a HEIC file, and why can't some apps open it?"
    a: "HEIC is the High Efficiency Image File Format (HEIF) with HEVC compression. iPhones save photos in it when the camera format is set to High Efficiency, because it keeps photos smaller than JPG at similar quality. Many websites, older programs and some operating systems can't read it. JPG opens almost everywhere."
  - q: "Are my photos uploaded?"
    a: "No. The conversion runs on your device, in a background worker in your browser. The converter's code downloads from this site when you convert your first photo, and no photo data is sent anywhere. Our automated tests record every request the page makes during a conversion and fail on any request that carries file data."
  - q: "Should I choose JPG or PNG, and what does the quality slider do?"
    a: "Choose JPG to share or upload photos: the files are smaller and open almost everywhere. Choose PNG for lossless files or to keep transparency, at a much larger file size. The slider sets the JPG quality from 50% to 100%, 92% by default. Lower quality makes smaller files with more visible compression. PNG has no quality setting."
  - q: "Why is the JPG larger than the HEIC file?"
    a: "HEIC compresses photos more efficiently than JPG. Converting decodes the photo and compresses it again as JPG, so the JPG is often larger. In our test in Chrome, a 1600 × 1200 HEIC sample of 191.5 kB became a 232.6 kB JPG at the default 92% quality. Lower the quality for a smaller file."
  - q: "What happens to burst photos and image sequences?"
    a: "Only the main image is converted. A burst or another file with several images gives one JPG of the image the file marks as its main one, and the result says how many images the file holds. An image sequence (.heics) also gives one still image, not every frame. Depth maps and thumbnails stored in the file are left out."
  - q: "Why do HDR photos or unusual colors look different after converting?"
    a: "The JPG and PNG files this tool makes are standard-range sRGB images. Display P3 photos are converted to sRGB and get no note. An HDR photo is converted without adjusting its brightness range, so highlights and colors can look different. A photo in any other color space is copied without conversion. Only these two cases get a note on the result: \"HDR photo: colors may look different.\" or \"Unusual color space: colors may look different.\""
  - q: "Does converting HEIC to JPG reduce quality?"
    a: "A little. JPG is a lossy format, so converting compresses the photo again. Higher quality settings keep more detail and make larger files. Choose PNG if you need a lossless copy, at a much larger file size."
  - q: "Does the converted photo keep its date and location?"
    a: "No. The new file holds only the image: no date taken, location, camera model or other metadata. Some browsers add a standard color profile to the file, which holds no personal data. Your HEIC original keeps all of its data."
---

A HEIC to JPG converter turns HEIC photos, the format iPhones use for photos by default, into JPG files that almost any app or website can open.

## Convert HEIC photos to JPG

1. Add your HEIC or HEIF photos: choose them, drag them onto the page, or paste them.
2. Choose JPG or PNG. For JPG, set the quality: 92% is the default.
3. Select Convert. Each photo shows its progress, then its size before and after.
4. Download each photo, or all of them as one ZIP once two or more are converted.

Changing the format or the quality after converting keeps the files you have. Select Convert again to apply the new settings.

## What the converted file contains

- **Upright pixels:** rotation and mirroring stored in the HEIC are applied to the image.
- **The same size:** the photo keeps its width and height in pixels. Nothing is resized.
- **The main image only:** extra images in a burst, depth maps and thumbnails are left out.
- **sRGB colors:** Display P3 photos are converted to sRGB. Photos with more than 8 bits per color are saved with 8.
- **Transparency:** a JPG fills transparent areas with white. A PNG keeps them.
- **No metadata:** no date taken, location, camera model or other metadata is copied. To check or clean photos that are already JPG, PNG or WebP, use the [EXIF Remover](/exif-remover/).

## Stop your iPhone saving HEIC

1. Open Settings > Camera > Formats and choose Most Compatible. New photos are saved as JPG.
2. To send JPG when you move photos to a Mac or PC, open Settings > Apps > Photos, find Transfer to Mac or PC and choose Automatic.

The path can vary by iOS version: on older versions the Photos settings are directly under Settings > Photos. Photos you already took stay HEIC.

## Open HEIC on Mac or Windows

- **Mac:** open the photo in Preview and choose File > Export, set Format to JPEG and select Save. In Photos, choose File > Export > Export 1 Photo, set Photo Kind to JPEG and select Export.
- **Windows:** Windows needs the HEIF Image Extension, and usually the HEVC Video Extensions too, both from the Microsoft Store. Once they are installed, Photos and File Explorer show HEIC files. To get a JPG, open the photo in Paint and choose File > Save as > JPEG picture.

## Limits

- **Formats:** HEIC and HEIF photos (.heic, .heif, .hif, .heics). Files are recognized by their content, so a HEIC photo named .jpg still converts. A JPG, PNG or WebP gets a message instead.
- **File size:** up to 104.9 MB per file.
- **Pixels:** up to 50 megapixels per photo, enough for a 48 MP camera. A browser can have a lower limit. The photo then gets a message saying so.
- **Number of files:** up to 100 in the list at a time, converted one after another.
- **ZIP:** Download all (ZIP) needs at least two converted files. When they are too large together for one ZIP, the page says so: download them one by one.
- **Runs in your browser:** speed and memory depend on your device. If the browser runs out of memory, close other tabs and try the photo again.

## Sources

- [Using HEIF or HEVC media on Apple devices](https://support.apple.com/en-us/116944) (Apple Support)
- [HEIF Image Extension](https://apps.microsoft.com/detail/9pmmsr1cgpwg) (Microsoft Store)

## Your photos stay on your device

Decoding and saving run in your browser, in a background worker. The converter's code downloads from this site the first time you convert a photo. The photos are never uploaded. Our automated tests record every request the page makes while it converts photos. They fail on anything but plain requests for this site's own files.
