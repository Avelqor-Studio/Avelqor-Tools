// The QR content encoders behind one entry. The island and the tests hand it the
// content type and the flat form values; it returns the string to encode or a field-level error.
// Calendar events and crypto addresses are not here yet: their payload formats wait for the device
// scan matrix.
import { encodeEmail } from "./email";
import { encodeGeo } from "./geo";
import { encodePhone } from "./phone";
import { encodeSms } from "./sms";
import { encodeText } from "./text";
import type { EncodeResult, FieldError } from "./types";
import { encodeUrl } from "./url";
import { encodeVcard } from "./vcard";
import { encodeWhatsapp } from "./whatsapp";
import { encodeWifi, WIFI_SECURITY, type WifiSecurity } from "./wifi";

export type { FieldError } from "./types";
export { WIFI_SECURITY };

export const QR_TYPES = [
  "url",
  "text",
  "email",
  "phone",
  "sms",
  "whatsapp",
  "geo",
  "wifi",
  "vcard",
] as const;
export type QrType = (typeof QR_TYPES)[number];

/** Every text field of the forms, by name. The island keeps one value for each. */
export interface QrFields {
  readonly url: string;
  readonly text: string;
  readonly emailTo: string;
  readonly emailSubject: string;
  readonly emailBody: string;
  readonly phoneNumber: string;
  readonly smsNumber: string;
  readonly smsMessage: string;
  readonly waNumber: string;
  readonly waMessage: string;
  readonly geoLatitude: string;
  readonly geoLongitude: string;
  readonly wifiSsid: string;
  readonly wifiPassword: string;
  readonly wifiSecurity: WifiSecurity;
  readonly wifiHidden: boolean;
  readonly vcFirstName: string;
  readonly vcLastName: string;
  readonly vcOrganization: string;
  readonly vcJobTitle: string;
  readonly vcPhone: string;
  readonly vcEmail: string;
  readonly vcWebsite: string;
  readonly vcStreet: string;
  readonly vcCity: string;
  readonly vcRegion: string;
  readonly vcPostalCode: string;
  readonly vcCountry: string;
  readonly vcNote: string;
}

export type QrFieldName = keyof QrFields;

export type QrEncoded =
  | { readonly ok: true; readonly payload: string }
  | { readonly ok: false; readonly errors: Partial<Record<QrFieldName, FieldError>> };

/** Renames an encoder's field errors to the flat form names. */
function named<K extends string>(
  result: EncodeResult<K>,
  names: Readonly<Record<K, QrFieldName>>,
): QrEncoded {
  if (result.ok) return result;
  const errors: Partial<Record<QrFieldName, FieldError>> = {};
  for (const [key, code] of Object.entries(result.errors) as [K, FieldError][]) {
    errors[names[key]] = code;
  }
  return { ok: false, errors };
}

/** The payload for `type` from the form values, or the errors by field name. */
export function encodeContent(type: QrType, f: QrFields): QrEncoded {
  switch (type) {
    case "url":
      return named(encodeUrl({ url: f.url }), { url: "url" });
    case "text":
      return named(encodeText({ text: f.text }), { text: "text" });
    case "email":
      return named(encodeEmail({ to: f.emailTo, subject: f.emailSubject, body: f.emailBody }), {
        to: "emailTo",
      });
    case "phone":
      return named(encodePhone({ number: f.phoneNumber }), { number: "phoneNumber" });
    case "sms":
      return named(encodeSms({ number: f.smsNumber, message: f.smsMessage }), {
        number: "smsNumber",
      });
    case "whatsapp":
      return named(encodeWhatsapp({ number: f.waNumber, message: f.waMessage }), {
        number: "waNumber",
      });
    case "geo":
      return named(encodeGeo({ latitude: f.geoLatitude, longitude: f.geoLongitude }), {
        latitude: "geoLatitude",
        longitude: "geoLongitude",
      });
    case "wifi":
      return named(
        encodeWifi({
          ssid: f.wifiSsid,
          password: f.wifiPassword,
          security: f.wifiSecurity,
          hidden: f.wifiHidden,
        }),
        { ssid: "wifiSsid", password: "wifiPassword" },
      );
    case "vcard":
      return named(
        encodeVcard({
          firstName: f.vcFirstName,
          lastName: f.vcLastName,
          organization: f.vcOrganization,
          jobTitle: f.vcJobTitle,
          phone: f.vcPhone,
          email: f.vcEmail,
          website: f.vcWebsite,
          street: f.vcStreet,
          city: f.vcCity,
          region: f.vcRegion,
          postalCode: f.vcPostalCode,
          country: f.vcCountry,
          note: f.vcNote,
        }),
        {
          firstName: "vcFirstName",
          lastName: "vcLastName",
          organization: "vcOrganization",
          jobTitle: "vcJobTitle",
          phone: "vcPhone",
          email: "vcEmail",
          website: "vcWebsite",
          street: "vcStreet",
          city: "vcCity",
          region: "vcRegion",
          postalCode: "vcPostalCode",
          country: "vcCountry",
          note: "vcNote",
        },
      );
  }
}
