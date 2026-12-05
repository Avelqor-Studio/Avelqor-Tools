---
title: "Cookies"
description: "Avelqor Tools sets no cookies. It stores one item in your browser, your theme choice, and counts page views without cookies. How to see and clear it."
h1: "Cookies"
summary: "The site sets no cookies. It stores one item in your browser, avelqor-theme, and only after you choose Light or Dark. Page views are counted without cookies."
updated: 2026-12-05
draft: false
---

## No cookies

Avelqor Tools sets no cookies, and Cloudflare sets none when it delivers the pages. If Cloudflare's security systems ever need to check that a visitor is not an automated attack, they may set a strictly necessary security cookie for that check. There are no ads, embedded videos, social buttons or sign-in on the site, so no other company sets cookies through it.

## The one item we store

| Name | Where | What it holds | When it is set | How long it stays |
|---|---|---|---|---|
| `avelqor-theme` | Your browser's local storage | `light` or `dark` | When you choose Light or Dark under Theme | Until you choose System or clear the site's data |

This item is strictly necessary: it only remembers a choice you made, so the page shows the theme you asked for. It stays on your device and is never sent to us. Because the site stores nothing else, it shows no cookie banner.

## Analytics without cookies

The site counts page views with Cloudflare Web Analytics and with Umami Cloud, an analytics service run by Umami Software, Inc. Neither script sets cookies or stores anything in your browser. Umami doesn't store your IP address in its analytics records, and we see only aggregate totals. The [Privacy Policy](/privacy/) lists what each script reports.

## What the tools don't store

The tools don't save your files or your inputs in browser storage. Some tools keep their inputs in the page address, after a `#` sign. That is part of the link, not a cookie: it isn't sent to any server, but it stays in your browser history like any address you visit.

## How we keep this page true

An automated test opens a calculator page and the EXIF remover with Cloudflare's real analytics script, uses them and the theme choice, and then checks that the browser holds no cookie and nothing in storage besides `avelqor-theme`. It runs on every change to the site. Before moving to Umami Cloud, we loaded its script in two browser engines and checked that, after it reported page views, it left no cookie and nothing in local storage, session storage or IndexedDB. The automated test doesn't load it, because test builds leave it out.

## How to clear it

- **On the site:** choose System under Theme, at the bottom of any page. That removes `avelqor-theme`.
- **In your browser:** clear the cookies and site data for tools.avelqor.com in your browser's privacy settings. This also removes `avelqor-theme`.

If we ever add a cookie or another stored item, we will update this page and the [Privacy Policy](/privacy/) before it goes live.
