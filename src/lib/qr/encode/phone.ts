import { type EncodeResult, fail, ok } from "./types";

export interface PhoneInput {
  readonly number: string;
}

const NUMBER = /^\+?[0-9 ()\-.]+$/;

/**
 * A phone number reduced to digits and a leading `+`, or null when it is not one (needs 3 to 15
 * digits). Shared by the phone, SMS and contact encoders.
 */
export function cleanNumber(typed: string): string | null {
  const value = typed.trim();
  if (!NUMBER.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 15) return null;
  return value.startsWith("+") ? `+${digits}` : digits;
}

/** `tel:` plus the number; spaces, dashes, dots and brackets are dropped. */
export function encodePhone({ number }: PhoneInput): EncodeResult<"number"> {
  if (number.trim() === "") return fail({ number: "required" });
  const clean = cleanNumber(number);
  return clean === null ? fail({ number: "invalid" }) : ok(`tel:${clean}`);
}
