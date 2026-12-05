/// <reference types="node" />
import { converterTests, fixture } from "./helpers/converter";

// The JPG to PNG page: the shared converter checks (helpers/converter.ts)
// with this page's preset, worked example and refusals.
converterTests({
  path: "/jpg-to-png/",
  title: "JPG to PNG Converter: Lossless Copies for Editing",
  h1: "JPG to PNG Converter",
  output: "png",
  example: {
    upload: fixture("photo.jpg", "landscape.jpg"),
    outputs: ["landscape.png"],
    bytes: 333622,
  },
  exampleText: ["landscape.png", "about 7.9 times the JPG"],
  second: fixture("jpeg-exif-gps.jpg", "camera.jpeg"),
  wrong: {
    upload: fixture("photo.webp", "holiday.webp"),
    text: "This file is in WebP format. Use WebP to PNG instead.",
    link: "WebP to PNG",
  },
  size: { width: 800, height: 600 },
  zip: "jpg-to-png.zip",
});
