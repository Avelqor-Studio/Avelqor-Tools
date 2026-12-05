// Island state of the QR tools: the fragment schema, shared by the generator and its WiFi
// and contact variants (presets on one engine, no engine changes). No DOM, so it is
// tested in node. Each tool.ts imports STATE_KEYS from here.

import { QR_TYPES, WIFI_SECURITY } from "../../lib/qr/encode";
import { DEFAULT_PNG_SIZE, ECC_LEVELS, PNG_SIZES } from "../../lib/qr/matrix";
import { allowedStyle, FINDER_STYLES, LOGO_SIZES, MODULE_STYLES } from "../../lib/qr/options";
import {
  booleanField,
  defineUrlState,
  enumField,
  numberField,
  type StateOf,
  stringField,
} from "../../lib/url-state";

/** Debounce between typing and a new preview (at most 150 ms). */
export const DEBOUNCE_MS = 120;
/** Longest content any field may hold, in code points. A QR code holds at most about 4,000. */
const LONG = 2000;
const SHORT = 200;

const text = (maxLength: number) => stringField({ default: "", maxLength });

export const FIELDS = {
  type: enumField(QR_TYPES, "url"),
  url: text(LONG),
  text: text(LONG),
  emailTo: text(SHORT),
  emailSubject: text(SHORT),
  emailBody: text(LONG),
  phoneNumber: text(40),
  smsNumber: text(40),
  smsMessage: text(500),
  waNumber: text(40),
  waMessage: text(500),
  geoLatitude: text(20),
  geoLongitude: text(20),
  wifiSsid: text(64),
  wifiPassword: text(128),
  wifiSecurity: enumField(WIFI_SECURITY, "WPA"),
  wifiHidden: booleanField(false),
  vcFirstName: text(SHORT),
  vcLastName: text(SHORT),
  vcOrganization: text(SHORT),
  vcJobTitle: text(SHORT),
  vcPhone: text(40),
  vcEmail: text(SHORT),
  vcWebsite: text(SHORT),
  vcStreet: text(SHORT),
  vcCity: text(SHORT),
  vcRegion: text(SHORT),
  vcPostalCode: text(40),
  vcCountry: text(SHORT),
  vcNote: text(500),
  foreground: stringField({ default: "#000000", maxLength: 7 }),
  background: stringField({ default: "#ffffff", maxLength: 7 }),
  ecc: enumField(ECC_LEVELS, "M"),
  moduleStyle: enumField(MODULE_STYLES, "square"),
  finderOuter: enumField(FINDER_STYLES, "square"),
  finderInner: enumField(FINDER_STYLES, "square"),
  logoSize: enumField(LOGO_SIZES, "medium"),
  quietZone: numberField({ default: 4, min: 0, max: 10, step: 1 }),
  pngSize: enumField(PNG_SIZES.map(String) as [string, ...string[]], String(DEFAULT_PNG_SIZE)),
} as const;

/**
 * Short fragment keys. The WiFi password has one but is never written. The logo itself is
 * not state at all, so no link can carry it; its size choice is.
 */
export const STATE_KEYS = {
  type: "t",
  url: "u",
  text: "tx",
  emailTo: "et",
  emailSubject: "es",
  emailBody: "eb",
  phoneNumber: "pn",
  smsNumber: "sn",
  smsMessage: "sm",
  waNumber: "wn",
  waMessage: "wm",
  geoLatitude: "la",
  geoLongitude: "lo",
  wifiSsid: "ws",
  wifiPassword: "wp",
  wifiSecurity: "wk",
  wifiHidden: "wh",
  vcFirstName: "fn",
  vcLastName: "ln",
  vcOrganization: "og",
  vcJobTitle: "jt",
  vcPhone: "vp",
  vcEmail: "ve",
  vcWebsite: "vw",
  vcStreet: "st",
  vcCity: "ct",
  vcRegion: "rg",
  vcPostalCode: "pc",
  vcCountry: "co",
  vcNote: "nt",
  foreground: "fg",
  background: "bg",
  ecc: "ec",
  moduleStyle: "ms",
  finderOuter: "fo",
  finderInner: "fi",
  logoSize: "ls",
  quietZone: "qz",
  pngSize: "sz",
} as const satisfies Record<keyof typeof FIELDS, string>;

/** Never written to a share link: there is no opt-in for it. */
export const SENSITIVE_KEYS = ["wifiPassword"] as const;

export const codec = defineUrlState(FIELDS, {
  stateKeys: STATE_KEYS,
  sensitiveKeys: SENSITIVE_KEYS,
});

export type QrState = StateOf<typeof FIELDS>;

/** What the form controls hold: strings for every choice, a number or empty for the quiet zone. */
export type Draft = {
  -readonly [K in keyof QrState]: QrState[K] extends string
    ? string
    : K extends "quietZone"
      ? number | null
      : QrState[K];
};

/** The page presets: the content type the page is about; the selector is hidden. */
export type Preset = "wifi" | "vcard";

export const toDraft = (state: QrState): Draft => ({ ...state });

const oneOf = <T extends string>(values: readonly T[], value: string, fallback: T): T =>
  values.find((candidate) => candidate === value) ?? fallback;

/**
 * The draft as state: a choice that is not one of the options, or a quiet zone that is not a whole
 * number from 0 to 10, becomes the default; a corner pair that is not offered takes the ring's shape.
 */
export function toState(draft: Draft): QrState {
  const quiet = draft.quietZone;
  const style = allowedStyle({
    module: oneOf(MODULE_STYLES, draft.moduleStyle, "square"),
    finderOuter: oneOf(FINDER_STYLES, draft.finderOuter, "square"),
    finderInner: oneOf(FINDER_STYLES, draft.finderInner, "square"),
  });
  return {
    ...draft,
    type: oneOf(QR_TYPES, draft.type, "url"),
    wifiSecurity: oneOf(WIFI_SECURITY, draft.wifiSecurity, "WPA"),
    ecc: oneOf(ECC_LEVELS, draft.ecc, "M"),
    moduleStyle: style.module,
    finderOuter: style.finderOuter,
    finderInner: style.finderInner,
    logoSize: oneOf(LOGO_SIZES, draft.logoSize, "medium"),
    pngSize: oneOf(PNG_SIZES.map(String), draft.pngSize, String(DEFAULT_PNG_SIZE)),
    quietZone: quiet !== null && Number.isInteger(quiet) && quiet >= 0 && quiet <= 10 ? quiet : 4,
  };
}
