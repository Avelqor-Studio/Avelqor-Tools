import { EMAIL } from "./email";
import { cleanNumber } from "./phone";
import { type EncodeResult, type FieldErrors, fail, hasErrors, ok } from "./types";
import { encodeUrl } from "./url";

export interface VcardInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly organization: string;
  readonly jobTitle: string;
  readonly phone: string;
  readonly email: string;
  readonly website: string;
  readonly street: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
  readonly country: string;
  readonly note: string;
}

export type VcardField = keyof VcardInput;

/** `\ , ;` get a backslash and line breaks become `\n` (vCard 3.0, RFC 2426 §4). */
export const escapeVcard = (value: string): string =>
  value.replace(/[\\,;]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");

/**
 * vCard 3.0 with `N`, `FN`, `ORG`, `TITLE`, `TEL`, `EMAIL`, `URL`, `ADR` and `NOTE`, lines joined
 * by CRLF. A name or an organization is required; the other fields are optional and left out when
 * empty. Names stay in UTF-8, as typed.
 */
export function encodeVcard(input: VcardInput): EncodeResult<VcardField> {
  const v: VcardInput = {
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    organization: input.organization.trim(),
    jobTitle: input.jobTitle.trim(),
    phone: input.phone.trim(),
    email: input.email.trim(),
    website: input.website.trim(),
    street: input.street.trim(),
    city: input.city.trim(),
    region: input.region.trim(),
    postalCode: input.postalCode.trim(),
    country: input.country.trim(),
    note: input.note.trim(),
  };
  const errors: FieldErrors<VcardField> = {};
  if (v.firstName === "" && v.lastName === "" && v.organization === "") {
    errors.firstName = "required";
  }
  const phone = v.phone === "" ? null : cleanNumber(v.phone);
  if (v.phone !== "" && phone === null) errors.phone = "invalid";
  if (v.email !== "" && !EMAIL.test(v.email)) errors.email = "invalid";
  const site = v.website === "" ? null : encodeUrl({ url: v.website });
  if (site && !site.ok) errors.website = "invalid";
  if (hasErrors(errors)) return fail(errors);

  const e = escapeVcard;
  const fullName = [v.firstName, v.lastName].filter(Boolean).join(" ") || v.organization;
  const address = [v.street, v.city, v.region, v.postalCode, v.country];
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${e(v.lastName)};${e(v.firstName)};;;`,
    `FN:${e(fullName)}`,
    v.organization && `ORG:${e(v.organization)}`,
    v.jobTitle && `TITLE:${e(v.jobTitle)}`,
    phone && `TEL;TYPE=CELL:${phone}`,
    v.email && `EMAIL;TYPE=INTERNET:${e(v.email)}`,
    site?.ok && `URL:${site.payload}`,
    address.some(Boolean) && `ADR;TYPE=WORK:;;${address.map(e).join(";")}`,
    v.note && `NOTE:${e(v.note)}`,
    "END:VCARD",
  ].filter((line): line is string => typeof line === "string" && line !== "");
  return ok(`${lines.join("\r\n")}\r\n`);
}
