import type { ToolMeta } from "../types";
import { qrExample } from "./example";
import { SENSITIVE_KEYS, STATE_KEYS } from "./state";

// Slug `/qr-code-generator/`; the title lives in the content file. The WiFi and contact pages are presets on this tool's island; they
// share its fragment schema, and the WiFi password stays out of share links. Related:
// the two variants; the launch check needs more live QR tools than R1 has.
const tool: ToolMeta = {
  id: "qr-generator",
  category: "qr",
  release: 1,
  slugs: { en: "qr-code-generator" },
  strings: ["qr"],
  related: ["qr-wifi", "qr-vcard"],
  nextStep: null,
  example: qrExample("url"),
  stateKeys: STATE_KEYS,
  sensitiveKeys: SENSITIVE_KEYS,
  schema: { howTo: false },
  privacy: "inputs",
  icon: "qr",
  tile: "qr-generator",
  needs: { worker: false, wasm: [] },
};

export default tool;
