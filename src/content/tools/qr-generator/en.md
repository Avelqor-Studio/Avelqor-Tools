---
title: "Free QR Code Generator – No Sign-Up, Never Expires"
description: "Make a free QR code for a link, text, email, phone, WiFi or contact. Add a logo and colors. Static codes never expire. PNG or SVG, no sign-up."
h1: "QR Code Generator"
subtitle: "Make a static QR code for a link, text, email, phone and more, and download PNG or SVG."
primaryKeyword: "qr code generator"
directAnswer: "With this QR code generator, choose what it should open, such as a website link, text, an email or a WiFi network, and fill in the details. The code appears as you type. Download it as a PNG or SVG file. It is a static code: the data is stored in the code itself, so it never expires."
updated: 2026-11-16
example:
  url: "https://example.com/menu"
workedExample:
  inputs:
    - label: "Website address"
      value: "{{example.url}}"
  results:
    - label: "Text stored in the code"
      value: "{{result.stored}}"
    - label: "Grid of squares (modules)"
      value: "{{result.modules}}"
faq:
  - q: "Do QR codes expire?"
    a: "Not the ones made here. This is a static code: your link or text is written into the pattern, so no account or server can switch it off. A QR code stops working when the short link or hosted page it points to is switched off, or when the page it opens is moved or deleted."
  - q: "What is the difference between a static and a dynamic QR code?"
    a: "A static code holds your data directly, so it never changes and never needs a subscription. A dynamic code holds a short web address that redirects to your real link. That lets the owner edit the destination and count scans, but the code stops working if the service stops redirecting. This page makes static codes only."
  - q: "Why did my QR code stop working?"
    a: "The most common cause is a dynamic code whose trial or subscription ended. Other causes are a destination page that was moved or deleted, a damaged or tiny printout, a code that was cropped so the blank border is missing and low contrast between the code and its background. Check the link in a browser first, then the print."
  - q: "Is there a scan limit?"
    a: "No. A static code is only a picture of your data, so it can be scanned any number of times by any number of people. Scan counts and limits belong to dynamic codes, which count scans on a server. This tool does not count scans or see them."
  - q: "How small can I print a QR code?"
    a: "It depends on how much the code holds and how far away it is scanned. A common rule of thumb is that the scanning distance should be no more than about ten times the width of the code. A short link makes a simpler code with larger squares, which prints well at smaller sizes. Test a printed copy with a phone before you print many."
  - q: "How do I scan a QR code with my phone?"
    a: "On an iPhone, open the Camera app and point it at the code; this has worked since iOS 11. On most Android phones, use the Camera app or Google Lens. Hold the phone steady, keep the whole code in view and tap the banner that appears."
  - q: "Can I add a logo to my QR code?"
    a: "Yes. Open Colors, shapes and logo and add a PNG, JPG or WebP picture. The logo goes in the middle of the code, and error correction is set to High so scanners can rebuild the part the logo covers. If the code has no room in the middle, or the logo would hide too much, the tool makes the logo smaller or leaves it out and tells you why. Scan the download with your phone before you print it."
  - q: "Does this tool store my link or text?"
    a: "No. The code is built in your browser and nothing you type is sent to us. Copy link puts your settings in the link after a # sign, a part browsers do not send to a server. The link never includes a WiFi password or a logo, so type the password and add the logo again after you open it."
---

Pick a content type, fill in the fields and the code updates as you type. When it looks right, download it as a PNG for screens and documents or as an SVG for print and design work.

## How it works

The tool turns what you enter into a single piece of text in the format phones expect: a web address for a link, `mailto:` for an email, `tel:` for a phone number, `SMSTO:` for a text message, `geo:` for a location, `WIFI:` for a network and a vCard for a contact. That text is converted into a grid of dark and light squares, called modules, with error correction added so a damaged code can still be read. At the lowest error-correction level, the largest code holds about 2,950 characters of English text, and fewer for Arabic, Chinese or emoji, which take 2 to 4 bytes each. The more text you add, the denser the grid gets. The grid is drawn as an SVG, and the PNG is painted from the same shapes at a whole number of pixels per module. Square modules keep sharp edges, and rounded modules, dots and round corners get smooth edges.

## Static codes never expire

A static code stores your content in the pattern itself. There is no redirect, no account and no server that has to stay online, so a code printed today works as long as its content does. The worked example on this page shows exactly what a code holds: for a link, the link itself.

## Choose the content type

- **Website link.** Opens a page. If you leave out `https://`, the tool adds it.
- **Plain text.** Shows the text as typed, in any language.
- **Email, phone number and text message.** Open the matching app with the details filled in.
- **WhatsApp message.** Opens a chat with the number you give, with an optional first message.
- **Location.** Shares a map location at the latitude and longitude you enter.
- **WiFi network.** Joins a network without typing the password. There is a [WiFi QR code](/wifi-qr-code/) page with extra guidance.
- **Contact card.** Saves a name, phone, email and address to the phone's contacts. See the [contact QR code](/contact-qr-code/) page.

For a barcode on a product or a stock label, use the [barcode generator](/barcode-generator/).

## Make a code that scans

- Keep a dark code on a light background. The tool warns you when the colors are too close or the code is lighter than its background.
- Keep the blank border, called the quiet zone, at 4 modules or more.
- Use a higher error-correction level for printed codes that may get scuffed. It makes the pattern denser.
- Download the SVG when the code will be printed large, because it stays sharp at any size.
- Always scan a printed copy with a phone before you print many.

## Customize your QR code with a logo and colors

Open **Colors, shapes and logo** below the fields to change how the code looks. Pick the code and background colors, the module shape (square, rounded or dots) and the corner style (square, rounded or circle). The PNG and the SVG show the same design.

To put a logo in the middle, add a PNG, JPG or WebP picture. The tool clears a square in the center for it and sets error correction to High, because scanners rebuild the covered part through error correction. It limits how much of the code the logo hides: if the size you chose is too big, it uses a smaller one and tells you. Some codes have no room in the middle, because they are very short or because a pattern that scanners need sits there; then the tool leaves the logo out and says so. If you lower error correction, the logo may be left out too. The logo stays on your device and is never added to a share link.

A logo, light colors and round shapes all make a code harder to read than plain dark squares on white. Scan the downloaded code with your phone before you print it.

## Your data stays on your device

Everything runs in your browser. The code is built on your device and the downloads are made there. Nothing you type is uploaded, and neither is a logo you add. The page does not call a service to make the code.

## Sources

- [ISO/IEC 18004:2024, QR code bar code symbology specification](https://www.iso.org/standard/83389.html), ISO/IEC, published August 2024. Defines the error-correction levels that let a code be read when part of it is covered.
