// Evidence files of the tax rates dataset. One file per official source in
// `evidence/`: a header written by hand (URL, method, `keep:` patterns), the capture record written
// by `scripts/tax-rates-evidence.ts` (date, final URL, SHA-256, size), `---`, then the lines kept
// verbatim from the source as text. Used by the capture script and the tests; never by a page.

/**
 * "page" and "tedb-soap" are captured by the script. "browser": a person read the page in a
 * browser and pasted its text, because the page is rendered by script or the host refuses
 * automated clients; the capture record is
 * the day it was read and the SHA-256 and size of the pasted text, and the script leaves the file
 * alone (re-check it by hand).
 */
type EvidenceMethod = "page" | "tedb-soap" | "browser";

export interface EvidenceHeader {
  url: string;
  method: EvidenceMethod;
  /** "curl" for a server that refuses Node's TLS handshake; Node's fetch otherwise. */
  client?: "curl";
  /** Request body for a POST (TEDB's SOAP service). */
  post?: string;
  soapAction?: string;
  /** Capture record: "YYYY-MM-DD", the URL after redirects, SHA-256 and size of the response. */
  retrieved?: string;
  finalUrl?: string;
  sha256?: string;
  bytes?: number;
}

interface Evidence {
  header: EvidenceHeader;
  keep: RegExp[];
  /** The kept lines, verbatim. */
  lines: string[];
}

const KEYS: Record<string, keyof EvidenceHeader> = {
  url: "url",
  method: "method",
  client: "client",
  post: "post",
  "soap-action": "soapAction",
  retrieved: "retrieved",
  "final-url": "finalUrl",
  sha256: "sha256",
};

export function parseEvidence(text: string): Evidence {
  const normalized = text.replace(/\r\n/g, "\n");
  const split = normalized.indexOf("\n---\n");
  if (split === -1) throw new Error('no "---" line between the header and the lines');
  const header: Partial<EvidenceHeader> = {};
  const keep: RegExp[] = [];
  for (const line of normalized.slice(0, split).split("\n")) {
    if (line.startsWith("#") || line.trim() === "") continue;
    const colon = line.indexOf(":");
    const key = line.slice(0, colon);
    const value = line.slice(colon + 1).trim();
    if (colon === -1) throw new Error(`header line without a key: ${line}`);
    if (key === "keep") keep.push(new RegExp(value, "u"));
    else if (key === "bytes") header.bytes = Number(value);
    else if (key in KEYS) Object.assign(header, { [KEYS[key] as string]: value });
    else throw new Error(`unknown header key: ${key}`);
  }
  if (header.url === undefined) throw new Error("no url");
  if (header.method !== "page" && header.method !== "tedb-soap" && header.method !== "browser")
    throw new Error(
      `method must be "page", "tedb-soap" or "browser", not ${String(header.method)}`,
    );
  const lines = normalized
    .slice(split + 5)
    .split("\n")
    .filter((line) => line !== "");
  return { header: header as EvidenceHeader, keep, lines };
}

/** Whitespace collapsed, so an excerpt matches across the line breaks of the text rendering. */
export const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The kept lines as one text, for excerpts that span lines (table rows, headings). */
export const evidenceText = (evidence: Evidence): string => collapse(evidence.lines.join(" "));

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

/**
 * Whether `text` states `rate` (a dataset decimal string) as a number of its own: with a point or
 * a comma as the decimal mark, trailing zeros allowed ("20.0", "8,1"), or as an English word for
 * a whole number up to twenty followed by "per cent" or "percent" ("six per cent").
 */
export function statesRate(text: string, rate: string): boolean {
  const [whole = "", decimals = ""] = rate.split(".");
  const fraction = decimals === "" ? "(?:[.,]0+)?" : `[.,]${decimals}0*`;
  const number = new RegExp(`(?<![\\d.,])${whole}${fraction}(?![\\d]|[.,]\\d)`, "u");
  if (number.test(text)) return true;
  const word = decimals === "" ? WORDS[Number(whole)] : undefined;
  return word !== undefined && new RegExp(`\\b${word} ?per ?cent\\b`, "iu").test(text);
}
