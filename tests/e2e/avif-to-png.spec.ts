/// <reference types="node" />
import { converterTests, fixture } from "./helpers/converter";

// The AVIF to PNG page: the shared converter checks (helpers/converter.ts) with
// this page's preset, worked example and refusals; conversions run where the browser decodes AVIF.
converterTests({
  path: "/avif-to-png/",
  title: "AVIF to PNG Converter: Keep Transparency and Detail",
  h1: "AVIF to PNG Converter",
  output: "png",
  avif: true,
  example: {
    upload: fixture("photo-alpha.avif", "landscape.avif"),
    outputs: ["landscape.png"],
    bytes: 199664,
  },
  exampleText: ["landscape.png", "about 20.3 times the AVIF"],
  second: fixture("avif-alpha-exif.avif", "sticker.avif"),
  wrong: {
    upload: fixture("photo.jpg", "photo.jpg"),
    text: "This file is in JPG format. Use JPG to PNG instead.",
    link: "JPG to PNG",
  },
  size: { width: 800, height: 600 },
  zip: "avif-to-png.zip",
});
