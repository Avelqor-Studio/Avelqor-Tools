import { qrExample } from "../qr-generator/example";
import { SENSITIVE_KEYS, STATE_KEYS } from "../qr-generator/state";
import type { ToolMeta } from "../types";

// Slug `/contact-qr-code/`; the tool id stays `qr-vcard`
// (ids are stable). A preset on the generator's island: no engine of its own,
// own content. The island is QrGenerator with `preset="vcard"` (src/tools/ToolIsland.astro).
const tool: ToolMeta = {
  id: "qr-vcard",
  category: "qr",
  release: 1,
  slugs: { en: "contact-qr-code" },
  strings: ["qr"],
  related: ["qr-generator", "qr-wifi", "barcode-generator"],
  nextStep: null,
  example: qrExample("vcard"),
  stateKeys: STATE_KEYS,
  sensitiveKeys: SENSITIVE_KEYS,
  schema: { howTo: false },
  privacy: "inputs",
  icon: "qr",
  tile: "qr-vcard",
  needs: { worker: false, wasm: [] },
};

export default tool;
