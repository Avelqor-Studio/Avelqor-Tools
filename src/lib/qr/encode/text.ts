import { type EncodeResult, fail, ok } from "./types";

export interface TextInput {
  readonly text: string;
}

/** Raw UTF-8, as typed. Blank text is not a code. */
export function encodeText({ text }: TextInput): EncodeResult<"text"> {
  return text.trim() === "" ? fail({ text: "required" }) : ok(text);
}
