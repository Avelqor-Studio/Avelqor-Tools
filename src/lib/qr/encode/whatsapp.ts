import { type EncodeResult, fail, ok } from "./types";

export interface WhatsappInput {
  readonly number: string;
  readonly message: string;
}

/**
 * `https://wa.me/<digits>?text=<encoded>`. Non-digits are stripped and a leading `00` (the
 * international call prefix) dropped; wa.me wants the number without `+` or leading zeros.
 */
export function encodeWhatsapp({ number, message }: WhatsappInput): EncodeResult<"number"> {
  if (number.trim() === "") return fail({ number: "required" });
  const digits = number.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length < 7 || digits.length > 15 || !/^[1-9]/.test(digits))
    return fail({ number: "invalid" });
  const text = message === "" ? "" : `?text=${encodeURIComponent(message)}`;
  return ok(`https://wa.me/${digits}${text}`);
}
