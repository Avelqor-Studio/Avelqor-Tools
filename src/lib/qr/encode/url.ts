import { type EncodeResult, fail, ok } from "./types";

export interface UrlInput {
  readonly url: string;
}

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** A host with a dot, `localhost` or an IPv6 address; a bare word is not a web address. */
const isHost = (host: string): boolean =>
  host.includes(".") || host === "localhost" || host.startsWith("[");

/** As entered, with `https://` added when no scheme is typed. Only http and https are accepted. */
export function encodeUrl({ url }: UrlInput): EncodeResult<"url"> {
  const typed = url.trim();
  if (typed === "") return fail({ url: "required" });
  // Browsers differ on spaces in a host, so the rule is ours: a link has none.
  if (/\s/.test(typed)) return fail({ url: "invalid" });
  const full = HAS_SCHEME.test(typed) ? typed : `https://${typed}`;
  try {
    const parsed = new URL(full);
    if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !isHost(parsed.hostname))
      return fail({ url: "invalid" });
  } catch {
    return fail({ url: "invalid" });
  }
  return ok(full);
}
