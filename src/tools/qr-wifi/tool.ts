import { qrExample } from "../qr-generator/example";
import { SENSITIVE_KEYS, STATE_KEYS } from "../qr-generator/state";
import type { ToolMeta } from "../types";

// Slug `/wifi-qr-code/`. A preset on the generator's
// island: no engine of its own, own content. The island is QrGenerator with
// `preset="wifi"` (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "qr-wifi",
  category: "qr",
  release: 1,
  slugs: { en: "wifi-qr-code" },
  strings: ["qr"],
  related: ["qr-generator", "qr-vcard", "barcode-generator"],
  nextStep: null,
  example: qrExample("wifi"),
  stateKeys: STATE_KEYS,
  sensitiveKeys: SENSITIVE_KEYS,
  schema: { howTo: false },
  privacy: "inputs",
  icon: "qr",
  tile: "qr-wifi",
  needs: { worker: false, wasm: [] },
};

export default tool;
