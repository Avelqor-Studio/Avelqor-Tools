---
title: "Remove Location and Metadata from Photos – EXIF Remover"
description: "Remove GPS location, camera and date data from JPG, PNG and WebP photos in your browser. See what each file holds, then download a checked, clean copy."
h1: "EXIF Remover"
subtitle: "Remove location, camera and date data from JPG, PNG and WebP photos and check it's gone."
primaryKeyword: "remove location from photo"
directAnswer: "To remove the location and other metadata from a photo, add the JPG, PNG or WebP file and review the GPS position, camera and date it holds. Then select Remove metadata. The tool deletes the metadata without re-encoding the image, reads the cleaned copy again, and offers the download only when no location, camera, date or author data is left."
updated: 2026-11-14
example:
  place: "the Sydney Opera House"
  make: "Apple"
  model: "iPhone 15"
  dateTaken: "2026:11:01 09:30:00"
  latitude: -33.856783
  longitude: 151.215297
workedExample:
  inputs:
    - label: "Photo"
      value: "A synthetic JPG with a GPS position at {{example.place}}, built by this tool's code when the page was made. It is not a real iPhone photo."
    - label: "Camera"
      value: "{{example.make}} {{example.model}}"
    - label: "Date taken"
      value: "{{example.dateTaken}}"
  results:
    - label: "Location found"
      value: "{{result.found.location}}"
    - label: "Camera found"
      value: "{{result.found.camera}}"
    - label: "Date found"
      value: "{{result.found.date}}"
    - label: "File size before"
      value: "{{result.bytesBefore}}"
    - label: "Metadata removed"
      value: "{{result.removedBytes}}"
    - label: "Image data changed"
      value: "{{result.imageBytesChanged}} bytes"
    - label: "Metadata left after the check"
      value: "{{result.leftAfterCleaning}} items"
faq:
  - q: "Is EXIF data the same as metadata?"
    a: "EXIF is one kind of metadata. A photo can also hold XMP and IPTC metadata, comments, an embedded thumbnail and Content Credentials. This tool lists and removes all of them, not only EXIF."
  - q: "Does removing EXIF data reduce image quality?"
    a: "No. The tool deletes the metadata and copies the image data byte for byte. Nothing is re-encoded, so every pixel stays the same. One difference you may see: an HDR photo loses its extra HDR data and shows as a standard photo."
  - q: "Can EXIF data reveal my location?"
    a: "Yes. A phone with location turned on for its camera stores the GPS position where each photo was taken. Anyone with the file can read it. The tool shows the position before you clean the file."
  - q: "Can I remove only the GPS location?"
    a: "Not with this tool. It removes all metadata, so no detail is left behind by mistake. To remove only the location, use your phone's own settings, described under Remove location without a tool."
  - q: "Can I remove metadata from HEIC photos?"
    a: "Not at the moment. This tool cleans JPG, PNG and WebP. Convert a HEIC photo to JPG first, then add the JPG here to clean it."
  - q: "Why is the cleaned file smaller?"
    a: "The removed metadata took up space. In our test JPG, signed with the open-source c2patool, the Content Credentials and their preview image take up 232,207 of its 448,847 bytes. Extra images, such as HDR data, are removed too. The image data itself is unchanged."
  - q: "Why does the cleaned photo appear at a different size?"
    a: "Some photos store a print resolution, such as 144 dpi, in their EXIF data, and some browsers use it to size the image on screen. The cleaned copy no longer has that EXIF resolution, so it may appear larger or smaller. The pixels are the same."
  - q: "Do Instagram, WhatsApp or Discord remove EXIF data?"
    a: "Many apps strip metadata from the copy other people see, but the rules differ by app and change over time, and files sent as a document or original usually keep it. The app itself still receives your original file. To be sure, remove the metadata before you upload, then check the cleaned copy here."
---

To remove location from photo files, an EXIF remover deletes hidden data such as the GPS position, camera model and date without changing the pixels.

## What your photo reveals

EXIF data is information your camera or phone stores inside a photo, such as the GPS position, the device model and the date taken. Photos can also carry XMP and IPTC metadata, comments, an embedded thumbnail and Content Credentials. The tool lists what it finds in each file before anything changes.

## Remove location before sharing

1. Select Choose images, or drag photos onto the drop area. You can also click the drop area and paste them with Ctrl+V (⌘V on Mac).
2. Under "Found in this file", check what each photo holds. Select Show coordinates to see the GPS position.
3. Select Remove metadata.
4. When "Verified: no location, camera, date or author metadata left." appears, select Download for each photo, or Download all (ZIP) for two or more.

The original files on your device stay as they are.

## What is removed and what is kept

| Data type | What it is | Example | Removed or kept |
| --- | --- | --- | --- |
| EXIF | Details the camera or phone writes into the photo | Camera model, date taken, serial number, camera settings | Removed |
| GPS location | Where the photo was taken, in EXIF or XMP | 33.8568° S, 151.2153° E | Removed |
| XMP and IPTC | Metadata added by editing and publishing apps | Author, copyright, description | Removed |
| Comments | Text notes stored in the file | A caption | Removed |
| Embedded thumbnail | A small preview copy of the photo | A preview inside the EXIF data | Removed |
| Content Credentials (C2PA) | A signed record of how the image was made or edited | "Taken with a camera, then edited in an app" | Removed |
| Extra images | Further images stored in a JPG | HDR data, so an HDR photo shows as a standard one | Removed |
| Data after the image | Bytes stored after the end of the image | Anything an app appended | Removed |
| Image data | The pixels | Every pixel of the photo | Kept, byte for byte |
| Orientation | Which way up the photo is shown | Rotated 90° | Kept when the photo is stored rotated, as a small EXIF block with only this value |
| Color profile | How to display the colors | sRGB | Kept. Its header can name the profile's maker, a device model and a date |

## Content Credentials (C2PA)

Content Credentials record how an image was made or edited, for example which camera took it and which app edited it. They can name the app or device that made the image and the person or company that signed the record. The tool removes them with the rest of the metadata. A cleaned photo can then no longer prove where it came from.

## How the result is checked

After cleaning, the tool reads the new file again from the start. The download appears only if no metadata is left except the orientation and the color profile. If anything remains, or a part of the file can't be read, the download is blocked and the message names what was found.

## Limits

- **Formats:** JPG, PNG and WebP. HEIC photos can't be cleaned here: convert the photo to JPG first.
- **File size:** up to 100 MiB per file, shown on the page as 104.9 MB.
- **Number of files:** up to 100 in the list at a time. Remove some to add more.
- **ZIP:** Download all (ZIP) needs at least two cleaned files, up to 512 MiB together.
- **Runs in your browser:** speed and memory depend on your device. If the browser runs out of memory, close other tabs or clean fewer files at once.
- **Download name:** Chromium on Linux without a UTF-8 language setting saves a file named, for example, Fotoğraf.jpg as "download", with no extension. Rename it, or use Download all (ZIP).
- **What blocks a download:** metadata still found after cleaning, a damaged or incomplete file, an unusually complex file structure, a section the tool doesn't recognize, contradictory rotation data or a PNG checksum error. Nothing is changed or downloaded in those cases.

## Remove location without a tool

These steps are about location only. To remove the camera, date and other details too, use the tool above.

### iPhone

From Apple's guide, [Manage location metadata in Photos](https://support.apple.com/guide/personal-safety/manage-location-metadata-in-photos-ips0d7a5df82/web):

- **Share without location:** in Photos, select the photos and tap Share, then Options. Turn off Location. "Location Not Included" appears above the Options button.
- **Remove it from a saved photo:** in Photos, tap Albums, open the photo and tap More. Tap Adjust Info, then Adjust Location, then No Location.
- **Stop recording it:** go to Settings > Privacy & Security > Location Services > Camera, then tap Never.

### Mac

In Photos, select the photos, then choose Image > Location > Hide Location. Choose Revert to Original Location to undo it.

### Windows

Right-click the file and choose Properties. Open the Details tab and select Remove Properties and Personal Information. Choose Remove the following properties from this file, tick the ones you want gone and select OK. Windows can leave some fields behind, so add the file to the tool above to check it.

### Android

Google Photos can't remove a location your camera added automatically, according to Google's help page [Understand, find and edit your photos' locations](https://support.google.com/photos/answer/6153599). To stop new photos from recording a location, open the Camera app's settings and turn the location setting off. Its name varies by manufacturer, as Google's [camera location settings](https://support.google.com/photos/answer/9921876) page lists.

## Sources

- [Manage location metadata in Photos](https://support.apple.com/guide/personal-safety/manage-location-metadata-in-photos-ips0d7a5df82/web) (Apple Support; the iPhone and Mac steps; accessed 2026-11-17)
- [Understand, find and edit your photos' locations](https://support.google.com/photos/answer/6153599) (Google Photos Help; camera-added locations can't be removed in Google Photos; accessed 2026-11-14)
- [Change your camera location settings](https://support.google.com/photos/answer/9921876) (Google Photos Help; the location setting's name by phone maker; accessed 2026-11-14)

## Your files stay on your device

Reading, cleaning and checking all run in your browser, in a background worker. The photos are never uploaded. Our automated tests record every request the page makes while it reads and cleans files. They fail on any request other than loading the page's own files and the site's analytics script.
