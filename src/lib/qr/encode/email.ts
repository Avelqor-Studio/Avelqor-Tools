import { type EncodeResult, fail, ok } from "./types";

export interface EmailInput {
  readonly to: string;
  readonly subject: string;
  readonly body: string;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `mailto:<to>?subject=…&body=…`, the values percent-encoded; empty parts are left out. */
export function encodeEmail({ to, subject, body }: EmailInput): EncodeResult<"to"> {
  const address = to.trim();
  if (address === "") return fail({ to: "required" });
  if (!EMAIL.test(address)) return fail({ to: "invalid" });
  const query = [
    ["subject", subject],
    ["body", body],
  ]
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(value ?? "")}`);
  const recipient = encodeURIComponent(address).replace(/%40/g, "@");
  return ok(`mailto:${recipient}${query.length > 0 ? `?${query.join("&")}` : ""}`);
}
