---
title: "Contact QR Code Generator – Free vCard QR, No Sign-Up"
description: "Make a contact QR code that saves your name, phone, email and address to a phone in one scan. Free vCard QR in PNG or SVG, no sign-up."
h1: "Contact QR Code Generator"
subtitle: "Make a vCard QR code that saves your name, phone and email to a phone in one scan."
primaryKeyword: "contact qr code"
directAnswer: "To make a contact QR code, enter a name and any details you want to share, such as a company, phone, email, website and address. The code appears as you type. A phone that scans it offers to save the contact. Download the code as a PNG or SVG file for a business card, a sign or an email signature."
updated: 2026-11-16
example:
  vcFirstName: "Ada"
  vcLastName: "Lovelace"
  vcOrganization: "Analytical Engines"
  vcPhone: "+44 20 7946 0958"
  vcEmail: "ada@example.com"
workedExample:
  inputs:
    - label: "Name"
      value: "{{example.vcFirstName}} {{example.vcLastName}}"
    - label: "Company"
      value: "{{example.vcOrganization}}"
    - label: "Phone"
      value: "{{example.vcPhone}}"
    - label: "Email"
      value: "{{example.vcEmail}}"
  results:
    - label: "Text stored in the code (↵ marks a line break)"
      value: "{{result.stored}}"
    - label: "Grid of squares (modules)"
      value: "{{result.modules}}"
faq:
  - q: "Will the code work on iPhone and Android?"
    a: "Contact cards in the vCard format are the common way to share a contact, and phone cameras and scanner apps generally offer to save one. What the phone shows, and how many taps it takes to save the contact, can differ by phone and system version. Scan your own code on the phones you care about before you print it."
  - q: "What should I put on a business card QR code?"
    a: "Keep it short: a name, a phone number, an email address and a website are enough. Every extra field makes the code denser, so the squares get smaller and the code needs more room on the card. Leave out anything you would not want a stranger to have, such as a home address."
  - q: "Can I change my details after printing?"
    a: "No. A static code stores the details inside the pattern, so changing a phone number or job title means making a new code and reprinting. That is the trade-off for a code that never expires and needs no account. If your details change often, print the code on something cheap to replace."
  - q: "What is the difference between a vCard QR code and a digital business card?"
    a: "A vCard QR code holds the contact details themselves and saves them to the phone. A digital business card is usually a web page that a link or code opens, and the page can be edited later. This tool makes the first kind, so there is no page to host and nothing to keep online."
  - q: "Why will my contact QR code not scan?"
    a: "The most common cause is a code that holds too much, so the squares are too small for the print size. Remove optional fields or print larger. Also check for low contrast between the code and its background, a missing blank border and a blurry print. Test the printed copy with a phone."
  - q: "Can I add a photo or a logo?"
    a: "Not a photo: it would make the code far too dense to scan. You can add a logo under Colors, shapes and logo, but many contact cards are long enough that the middle of the code holds a pattern that scanners need; the tool then leaves the logo out and tells you why. The code itself stores text only: name, company, job title, phone, email, website, address and a note. For a code with your logo, a link to your website or profile made with our QR code generator usually has room."
---

A contact QR code puts your details on a phone in one scan, so nobody has to type your number or your email address.

## Contact QR code for business cards

Print the code on your business card, a conference badge or a shop window. A person who scans it can save you as a contact. Fill in only what you want to share. A name or a company is required, and every other field is optional. To share a link, text or phone number instead, use the [QR code generator](/qr-code-generator/).

## How it works

The tool writes your details as vCard 3.0 text, the standard format for a contact. It starts with `BEGIN:VCARD` and ends with `END:VCARD`, with one line for each detail, such as the name, the company, the phone and the email. The text is turned into a QR code in your browser.

Commas, semicolons, backslashes and line breaks inside a value have a meaning in vCard, so the tool escapes them. A company called "Analytical Engines, Ltd." keeps its comma instead of being split in two. Names in any language, including Arabic and Turkish, are stored as UTF-8 text and appear as you typed them.

## Which fields to include

- **Name.** First and last name, as you want them in the contacts list.
- **Company and job title.** Useful at events, where people need to remember who you are.
- **Phone and email.** The two details people use most. Include the country code on the phone number.
- **Website.** A link to your page or profile. If you leave out `https://`, the tool adds it.
- **Address.** Street, city, region, postal code and country, if you want people to find you.
- **Note.** A short line such as a role or a reminder. Keep it brief.

## Size and scan distance on a card

A contact code holds much more text than a web link, so its squares are small. Print it at a size where each square is clearly visible, and scan the printed card with a phone before you order a batch.

## How much a contact code can hold

The worked example below fills a grid of {{result.modules}} squares with just a name, a company, a phone number and an email address. Every extra field adds text, and more text means more squares, each one smaller at the same print size. The tool warns you when the code gets dense.

## Your details stay on your device

The code is built in your browser. The details you type are not uploaded, and nothing is added to the page address while you type. If you press Copy link, your details are written into that link after a # sign. Browsers do not send that part of a link to a server, but anyone you give the link to can read your details. A logo is not part of the link.
