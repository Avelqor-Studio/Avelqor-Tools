---
title: "WiFi QR Code Generator – Share Your Network Without Typing"
description: "Turn your WiFi name and password into a QR code guests can scan to join. Handles special characters and hidden networks. Free PNG or SVG, no sign-up."
h1: "WiFi QR Code Generator"
subtitle: "Turn your network name and password into a QR code guests can scan to join."
primaryKeyword: "wifi qr code"
directAnswer: "To make a WiFi QR code, enter your network name, choose its security type (WPA for most networks) and type the password. The code appears as you type. Guests scan it with their phone camera and join without typing anything. Download it as a PNG or SVG file to print or share. The password is written into the code, so share the code only with people you trust."
updated: 2026-11-16
example:
  wifiSsid: "CafeGuest"
  wifiPassword: "river-stone-lantern"
  wifiSecurity: "WPA"
workedExample:
  inputs:
    - label: "Network name"
      value: "{{example.wifiSsid}}"
    - label: "Password"
      value: "{{example.wifiPassword}}"
    - label: "Security"
      value: "{{example.wifiSecurity}}"
  results:
    - label: "Text stored in the code"
      value: "{{result.stored}}"
    - label: "Grid of squares (modules)"
      value: "{{result.modules}}"
faq:
  - q: "Will my WiFi QR code expire?"
    a: "No. The code stores the network name, the password and the security type directly, so it has no expiry date and depends on no service. It stops working only when your network changes: a new name, a new password or a different security setting."
  - q: "My WiFi password changed. Do I need a new code?"
    a: "Yes. The old code still holds the old password, so phones that scan it will fail to join. Make a new code with the new password and replace the printed copy. Static codes cannot be edited after they are made, because no server sits between the code and the phone."
  - q: "Is it safe to put my WiFi password in a QR code?"
    a: "The password is written into the code in plain text, so anyone who can see or photograph the code can read it. Display it only where you would be happy to tell people the password, and use a guest network for visitors. This page builds the code in your browser and does not send the password anywhere."
  - q: "Why does my phone say it cannot join the network?"
    a: "Check that the name and password match your router exactly, including capital letters and spaces. Pick the same security type as the router. Choose a hidden network only if the router hides its name. Very low contrast or a cropped quiet zone can also stop a scan from completing."
  - q: "Can I make a code for a hidden network?"
    a: "Yes. Turn on the hidden network option and the code tells the phone to look for a network that does not announce its name. Leave it off for a normal network, because a phone that is told to look for a hidden network may take longer to connect."
  - q: "Can I make a WiFi QR code from my phone's settings?"
    a: "Yes. On an iPhone with iOS 18 or later, open the Passwords app, tap Wi-Fi, pick the network and tap Show Network QR Code. On Android, open Settings > Network & internet > Internet, tap your network and tap Share; menu names vary by maker. Those codes appear on screen. This page makes a file you can print."
  - q: "What size should I print a WiFi QR code?"
    a: "Large enough that a phone can read it from where people will stand. A table card at arm's length works at about 4 cm (1.5 in) wide. A wall sign read from 1 m (3 ft) needs about 10 cm (4 in). Scan the printed copy before you display it."
---

Guests ask for the password, you read it out, someone mistypes a character and it starts again. A WiFi QR code replaces that with one scan.

## Share your WiFi password with a QR code

Enter the network name exactly as it appears on a phone's WiFi list, pick the security type your router uses and type the password. For a WPA or WPA2 network, which covers almost every home router, choose WPA or WPA2. Choose WEP only for an old network that still uses it, because WEP is insecure. Check the preview, then download the PNG for a document or the SVG for a printed sign. For a link, text or phone number, use the [QR code generator](/qr-code-generator/).

## How it works

A WiFi code is a line of text that phones know how to read. It starts with `WIFI:` and lists fields separated by semicolons: the security type `T:` (WPA covers WPA and WPA2), the network name `S:`, the password `P:` and whether the network is hidden `H:`. A phone that scans it offers to join that network.

Five characters have a special meaning in that format: the backslash, the semicolon, the comma, the colon and the double quote. If a network name or password contains one, the tool puts a backslash in front of it so the phone reads it as part of the value and not as the end of a field. The worked example shows the exact text for a simple network.

## Hidden networks and special characters

Turn on the hidden network option if your router does not broadcast its name. Names and passwords with symbols, spaces or non-English letters are supported and stay exactly as you typed them. Open networks need no password: choose None (open network) under Security, and the code holds the network name without a password.

## Guest networks and rentals

A code on the fridge or the welcome card saves answering the same question for every visitor. If you run a guest network, put its code on display and keep your main network's password private. When you change a password, make a new code and replace the old one.

## Printing your code

Print the code on plain paper or a card, with a dark code on a light background and a blank border around it. Choose a higher error-correction level if the card may get scuffed or wet. Scan the printed copy with a phone before you put it up.

## Your password stays on your device

The code is made in your browser, and the network name and password are not uploaded. Nothing is added to the page address while you type. If you press Copy link, the network name and settings go after the # sign. The password and any logo are never included.
