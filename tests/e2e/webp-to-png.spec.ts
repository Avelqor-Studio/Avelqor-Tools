/// <reference types="node" />
import { converterTests, fixture } from "./helpers/converter";

// The WebP to PNG page: the shared converter checks (helpers/converter.ts)
// with this page's preset, worked example and refusals.
converterTests({
  path: "/webp-to-png/",
  title: "WebP to PNG Converter: Keep Transparency",
  h1: "WebP to PNG Converter",
  output: "png",
  example: {
    upload: fixture("photo-alpha.webp", "landscape.webp"),
    outputs: ["landscape.png"],
    bytes: 126245,
  },
  exampleText: ["landscape.png", "about 17.2 times the WebP"],
  second: fixture("webp-alpha-exif.webp", "sticker.webp"),
  wrong: {
    upload: fixture("photo.jpg", "photo.jpg"),
    text: "This file is in JPG format. Use JPG to PNG instead.",
    link: "JPG to PNG",
  },
  size: { width: 800, height: 600 },
  zip: "webp-to-png.zip",
});
