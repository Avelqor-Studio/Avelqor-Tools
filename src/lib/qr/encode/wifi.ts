import { type EncodeResult, type FieldErrors, fail, hasErrors, ok } from "./types";

export const WIFI_SECURITY = ["WPA", "WEP", "nopass"] as const;
export type WifiSecurity = (typeof WIFI_SECURITY)[number];

export interface WifiInput {
  readonly ssid: string;
  readonly password: string;
  readonly security: WifiSecurity;
  readonly hidden: boolean;
}

const SSID_MAX_BYTES = 32;
/** A WPA pre-shared key written as 64 hex digits instead of a passphrase. */
const HEX_KEY = /^[0-9a-f]{64}$/i;
const byteLength = (value: string): number => new TextEncoder().encode(value).length;

/** A backslash before each of `\ ; , : "`, so a value cannot end its field or the code early. */
export const escapeWifi = (value: string): string => value.replace(/[\\;,:"]/g, "\\$&");

/**
 * `WIFI:T:<WPA|WEP|nopass>;S:<ssid>;P:<password>;H:<true|false>;;`. The network name is 1 to 32
 * BYTES of UTF-8 (IEEE 802.11), so an Arabic or emoji name holds fewer characters. A WPA
 * passphrase is 8 to 63 bytes, or exactly 64 hex digits (the raw key); an open network writes no
 * password. Values are escaped, never trimmed: a space can be part of a name or a password.
 */
export function encodeWifi({
  ssid,
  password,
  security,
  hidden,
}: WifiInput): EncodeResult<"ssid" | "password"> {
  const errors: FieldErrors<"ssid" | "password"> = {};
  if (ssid === "") errors.ssid = "required";
  else if (byteLength(ssid) > SSID_MAX_BYTES) errors.ssid = "tooLong";
  if (security !== "nopass") {
    const bytes = byteLength(password);
    if (password === "") errors.password = "required";
    else if (security === "WPA" && !HEX_KEY.test(password)) {
      if (bytes < 8) errors.password = "tooShort";
      else if (bytes > 63) errors.password = "tooLong";
    }
  }
  if (hasErrors(errors)) return fail(errors);
  const pass = security === "nopass" ? "" : `P:${escapeWifi(password)};`;
  return ok(`WIFI:T:${security};S:${escapeWifi(ssid)};${pass}H:${hidden};;`);
}
