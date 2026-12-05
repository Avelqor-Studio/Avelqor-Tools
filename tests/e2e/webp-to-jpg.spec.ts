/// <reference types="node" />
import { converterTests, fixture } from "./helpers/converter";

// The WebP to JPG page: the shared converter checks (helpers/converter.ts)
// with this page's preset, worked example and refusals.
converterTests({
  path: "/webp-to-jpg/",
  title: "WebP to JPG Converter: Open WebP Images Anywhere",
  h1: "WebP to JPG Converter",
  output: "jpeg",
  example: {
    upload: fixture("photo.webp", "landscape.webp"),
    outputs: ["landscape.jpg"],
    bytes: 23598,
  },
  exampleText: ["landscape.jpg", "about 3.2 times the WebP"],
  second: fixture("webp-animated.webp", "animated.webp"),
  wrong: {
    upload: fixture("photo-alpha.png", "card.png"),
    text: "This file is in PNG format. Use PNG to JPG instead.",
    link: "PNG to JPG",
  },
  size: { width: 800, height: 600 },
  zip: "webp-to-jpg.zip",
});
