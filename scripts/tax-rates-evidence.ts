// Tax rates evidence capture: `pnpm data:tax-rates`, and `pnpm data:payroll` for the payroll
// rules (`--dir src/data/payroll/evidence`). Run by hand, never in CI or the build.
//
// Each file in src/data/tax-rates/evidence/ (or the `--dir` folder) is the trail for one official
// source. Its header names
// the URL, how it is read and which lines to keep (`keep:` regular expressions); everything below
// `---` is written by this script. For each file the script fetches the URL, records the date, the
// response's SHA-256 and size, turns the response into text lines (HTML: tags stripped, one line
// per block or table row; TEDB SOAP: one line per rate result without its CN/CPA code lists) and
// keeps the matching lines verbatim. A failed fetch leaves that file as it was and is reported.
//
// The rates in rates.json are typed by hand from these lines; the tests require every row's
// excerpt to be in its source's evidence and its rate to be in its excerpt. After a
// capture, `git diff src/data/tax-rates/evidence/` shows what the authorities changed.
// Usage: node scripts/tax-rates-evidence.ts [--dir <folder>] [source-id ...]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type EvidenceHeader, parseEvidence } from "../src/data/tax-rates/evidence.ts";

const EVIDENCE_DIR = "src/data/tax-rates/evidence";
/** A plain browser name: some authorities refuse unknown clients. No personal details. */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  euro: "€",
  pound: "£",
  percnt: "%",
  hellip: "…",
  shy: "",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code =
        name[1] === "x" || name[1] === "X"
          ? Number.parseInt(name.slice(2), 16)
          : Number(name.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const BLOCK =
  /<\/?(p|div|li|ul|ol|tr|table|thead|tbody|tfoot|h[1-6]|section|article|header|footer|main|nav|aside|dd|dt|dl|blockquote|figure|figcaption|caption|br|hr|details|summary|form|label|option)\b[^>]*>/gi;

/** HTML as text lines: scripts, styles and comments dropped, one line per block, cells joined by " | ". */
export function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    // Line breaks in the source are spaces in HTML; only blocks start a line.
    .replace(/\s+/g, " ")
    // A table row stays one line even when its cells hold paragraphs.
    .replace(/<tr\b[\s\S]*?<\/tr>/gi, (row) => `\n${row.replace(BLOCK, " ")}\n`)
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(BLOCK, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(text)
    .split("\n")
    .map((line) => line.replace(/[\s ​]+/g, " ").trim())
    .filter((line) => line !== "" && line !== "|");
}

/**
 * TEDB SOAP response as one line per rate result: member state, rate type, value, situation date
 * and the category's identifier (e.g. REGION for a territory's rate). The CN and CPA code lists,
 * the category's description and the comment are dropped; the caller drops duplicates.
 */
export function tedbToLines(xml: string): string[] {
  return xml
    .split("<vatRateResults>")
    .slice(1)
    .map((result) =>
      decodeEntities(
        result
          .replace(/<\/vatRateResults>[\s\S]*$/, "")
          .replace(/<(cnCodes|cpaCodes|comment|description)>[\s\S]*?<\/\1>/g, "")
          .replace(/\s+/g, " "),
      ).trim(),
    );
}

interface Download {
  bytes: Buffer;
  finalUrl: string;
}

async function download(header: EvidenceHeader): Promise<Download> {
  const { url, post } = header;
  const response = await fetch(url, {
    method: post === undefined ? "GET" : "POST",
    headers: {
      "User-Agent": USER_AGENT,
      "Accept-Language": "en",
      ...(post === undefined
        ? {}
        : { "Content-Type": "text/xml; charset=utf-8", SOAPAction: header.soapAction ?? "" }),
    },
    ...(post === undefined ? {} : { body: post }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
  return { bytes: Buffer.from(await response.arrayBuffer()), finalUrl: response.url };
}

/** `client: curl` in the header: for servers that refuse Node's TLS handshake (GET only). */
function downloadWithCurl(url: string): Download {
  const file = join(mkdtempSync(join(tmpdir(), "tax-rates-")), "body");
  try {
    const out = execFileSync(
      "curl",
      [
        "-sSL",
        "-m",
        "60",
        "-A",
        USER_AGENT,
        "-H",
        "Accept-Language: en",
        "-o",
        file,
        "-w",
        "%{http_code} %{url_effective}",
        url,
      ],
      { encoding: "utf8" },
    );
    const [status, finalUrl = url] = out.split(" ");
    if (status !== "200") throw new Error(`HTTP ${status}`);
    return { bytes: readFileSync(file), finalUrl };
  } finally {
    rmSync(dirname(file), { recursive: true, force: true });
  }
}

async function capture(path: string): Promise<string> {
  const original = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const evidence = parseEvidence(original);
  const { url, method } = evidence.header;
  const response =
    evidence.header.client === "curl" ? downloadWithCurl(url) : await download(evidence.header);
  const bytes = response.bytes;
  const text = bytes.toString("utf8");
  const lines = method === "tedb-soap" ? tedbToLines(text) : htmlToLines(text);
  const kept = lines.filter((line) => evidence.keep.some((pattern) => pattern.test(line)));
  if (kept.length === 0) throw new Error("no line matches the keep patterns");
  const head = original.slice(0, original.indexOf("\n---\n")).split("\n");
  const set = (key: string, value: string) => {
    const at = head.findIndex((line) => line.startsWith(`${key}:`));
    if (at === -1) head.push(`${key}: ${value}`);
    else head[at] = `${key}: ${value}`;
  };
  set("retrieved", new Date().toISOString().slice(0, 10));
  set("final-url", response.finalUrl);
  set("sha256", createHash("sha256").update(bytes).digest("hex"));
  set("bytes", String(bytes.length));
  return `${head.join("\n")}\n---\n${[...new Set(kept)].join("\n")}\n`;
}

/** `--dir <path>` and the source ids after it; the tax rates' evidence folder by default. */
export function parseArgs(args: readonly string[]): { dir: string; wanted: Set<string> } {
  const at = args.indexOf("--dir");
  if (at === -1) return { dir: EVIDENCE_DIR, wanted: new Set(args) };
  const dir = args[at + 1];
  if (dir === undefined || dir.startsWith("--")) throw new Error("--dir needs a folder");
  return { dir, wanted: new Set(args.filter((_, index) => index !== at && index !== at + 1)) };
}

async function main() {
  const { dir, wanted } = parseArgs(process.argv.slice(2));
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".txt"))
    .filter((name) => wanted.size === 0 || wanted.has(basename(name, ".txt")));
  const failures: string[] = [];
  for (const name of files) {
    const path = resolve(dir, name);
    try {
      if (parseEvidence(readFileSync(path, "utf8")).header.method === "browser") {
        console.log(`skip  ${name}: copied from a browser; re-check it by hand`);
        continue;
      }
      writeFileSync(path, await capture(path));
      console.log(`ok    ${name}`);
    } catch (error) {
      const reason =
        error instanceof Error
          ? `${error.message}${error.cause ? ` (${String(error.cause)})` : ""}`
          : String(error);
      failures.push(`${name}: ${reason}`);
      console.log(`FAIL  ${name}: ${reason}`);
    }
  }
  if (failures.length > 0) process.exitCode = 1;
}

// Run as a script, not when a test imports it (as scripts/cpi.ts: import.meta.main is not in every
// Node 24 release that `engines` allows).
const isEntryPoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isEntryPoint) await main();
