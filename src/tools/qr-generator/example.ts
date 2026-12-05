import { encodeContent, QR_TYPES, type QrFields, type QrType } from "../../lib/qr/encode";
import { buildMatrix } from "../../lib/qr/matrix";
import type { ExampleInputs, ToolExample } from "../types";

// The worked example: the build runs the frontmatter's form values through the same
// encoder and matrix builder as the island and reports what came out, so no number or payload on
// the page is typed by hand. Build time only: tool.ts is read by the routes and layouts, never by
// an island.

const EMPTY: QrFields = {
  url: "",
  text: "",
  emailTo: "",
  emailSubject: "",
  emailBody: "",
  phoneNumber: "",
  smsNumber: "",
  smsMessage: "",
  waNumber: "",
  waMessage: "",
  geoLatitude: "",
  geoLongitude: "",
  wifiSsid: "",
  wifiPassword: "",
  wifiSecurity: "WPA",
  wifiHidden: false,
  vcFirstName: "",
  vcLastName: "",
  vcOrganization: "",
  vcJobTitle: "",
  vcPhone: "",
  vcEmail: "",
  vcWebsite: "",
  vcStreet: "",
  vcCity: "",
  vcRegion: "",
  vcPostalCode: "",
  vcCountry: "",
  vcNote: "",
};

function fieldsFrom(inputs: ExampleInputs): QrFields {
  const fields: Record<string, string | boolean> = { ...EMPTY };
  for (const [key, value] of Object.entries(inputs)) {
    if (!(key in EMPTY)) throw new Error(`example input "${key}" is not a QR form field`);
    const expected = typeof EMPTY[key as keyof QrFields];
    if (typeof value !== expected) throw new Error(`example input "${key}" must be a ${expected}`);
    fields[key] = value as string | boolean;
  }
  return fields as unknown as QrFields;
}

/** Line breaks of a payload shown on one line, so a vCard fits a table cell. */
const oneLine = (payload: string): string => payload.trimEnd().replace(/\r?\n/g, " ↵ ");

/** The worked example of the QR tool for `type`. */
export function qrExample(type: QrType): ToolExample {
  if (!QR_TYPES.includes(type)) throw new Error(`unknown QR type "${type}"`);
  return {
    compute: (inputs) => {
      const encoded = encodeContent(type, fieldsFrom(inputs));
      if (!encoded.ok) {
        throw new Error(`example is not valid: ${JSON.stringify(encoded.errors)}`);
      }
      const matrix = buildMatrix(encoded.payload, "M");
      if (!matrix) throw new Error("example holds too much data for a QR code");
      return {
        payload: encoded.payload,
        stored: oneLine(encoded.payload),
        modules: `${matrix.size} × ${matrix.size}`,
        version: matrix.version,
      };
    },
  };
}
