import { cleanNumber } from "./phone";
import { type EncodeResult, fail, ok } from "./types";

export interface SmsInput {
  readonly number: string;
  readonly message: string;
}

/** `SMSTO:<number>:<message>`. The message is optional and kept as typed (it may hold colons). */
export function encodeSms({ number, message }: SmsInput): EncodeResult<"number"> {
  if (number.trim() === "") return fail({ number: "required" });
  const clean = cleanNumber(number);
  return clean === null ? fail({ number: "invalid" }) : ok(`SMSTO:${clean}:${message}`);
}
