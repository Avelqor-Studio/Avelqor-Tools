import type { ToolMeta } from "../types";
import { STATE_KEYS } from "./barcode-tool";
import { example } from "./example";

// The island draws the barcode as it is typed (BarcodeGenerator.svelte). `related`: the three QR
// pages for a 2D code instead, and the markup and profit margin calculators for pricing the
// products the barcodes label.
const tool: ToolMeta = {
  id: "barcode-generator",
  category: "qr",
  release: 1,
  slugs: { en: "barcode-generator" },
  strings: ["bc", "ln", "qr.download"],
  related: ["qr-generator", "qr-vcard", "qr-wifi", "markup-calculator", "profit-margin-calculator"],
  nextStep: null,
  example,
  stateKeys: STATE_KEYS,
  sensitiveKeys: [],
  schema: { howTo: false },
  privacy: "inputs",
  icon: "barcode",
  tile: "barcode-generator",
  needs: { worker: false, wasm: [] },
};

export default tool;
