/// <reference types="node" />
import { converterTests, fixture } from "./helpers/converter";

// The PNG to JPG page: the shared converter checks (helpers/converter.ts)
// with this page's preset, worked example and refusals.
converterTests({
  path: "/png-to-jpg/",
  title: "PNG to JPG Converter: Smaller Files, White Background",
  h1: "PNG to JPG Converter",
  output: "jpeg",
  example: {
    upload: fixture("photo-alpha.png", "landscape.png"),
    outputs: ["landscape.jpg"],
    bytes: 42112,
  },
  exampleText: ["landscape.jpg", "19% of the PNG"],
  second: fixture("png-alpha-text.png", "logo.png"),
  notes: ["Transparent areas were filled with white for JPG."],
  wrong: {
    upload: fixture("photo.webp", "holiday.webp"),
    text: "This file is in WebP format. Use WebP to JPG instead.",
    link: "WebP to JPG",
  },
  size: { width: 800, height: 600 },
  zip: "png-to-jpg.zip",
});
