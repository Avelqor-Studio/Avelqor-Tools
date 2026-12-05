// Placeholder grammar for page copy: `{{result.<path>}}` and `{{example.<path>}}`.
// One grammar for the build (worked-example.ts fills placeholders) and scripts/content-lint.ts
// (checks them). Node runs content-lint via type stripping, so this file has no runtime imports
// and uses only erasable TypeScript.

/** Any `{{…}}` with no braces inside. */
export const PLACEHOLDER = /\{\{([^{}]*)\}\}/gu;

/** The inside of a valid placeholder: a dotted path into the result or the example inputs. */
export const PLACEHOLDER_PATH = /^\s*(?:result|example)(?:\.[A-Za-z_]+)+\s*$/u;

/** A `{{` that no `}}` closes. */
export const UNCLOSED = /\{\{(?![^{}]*\}\})/gu;

export interface PlaceholderPath {
  readonly root: "example" | "result";
  readonly keys: readonly string[];
  /** The dotted path, e.g. `result.finalBalance`. */
  readonly name: string;
}

/** True when `text` contains at least one `{{…}}`. */
export function hasPlaceholder(text: string): boolean {
  return text.search(PLACEHOLDER) >= 0;
}

function parse(inner: string): PlaceholderPath | null {
  if (!PLACEHOLDER_PATH.test(inner)) return null;
  const name = inner.trim();
  const [root, ...keys] = name.split(".");
  return { root: root === "result" ? "result" : "example", keys, name };
}

/** Trailing Unicode format characters of a value (RLM, LRM, ALM, isolates, embeddings). */
const TRAILING_FORMAT = /\p{Cf}+$/u;

/** True when `value`, ignoring trailing format characters, ends with a period. */
function endsWithPeriod(value: string): boolean {
  return value.replace(TRAILING_FORMAT, "").endsWith(".");
}

/**
 * `text` with each placeholder replaced by `resolve(path)`, in one pass, so an inserted value is
 * never read as a placeholder. Throws on a malformed or unclosed placeholder. Plain text in and
 * out: callers render the result as text, or HTML-escape it before it meets markup.
 *
 * When an inserted value ends with a period (ignoring trailing `\p{Cf}` format characters, as in
 * `ر.س.` plus RLM and an isolate) and the template's next character is a period, that template
 * period is dropped, so a sentence never ends in a doubled period.
 */
export function fillPlaceholders(text: string, resolve: (path: PlaceholderPath) => string): string {
  for (const match of text.matchAll(UNCLOSED)) {
    throw new Error(`unclosed placeholder at "${text.slice(match.index, match.index + 24)}"`);
  }
  let out = "";
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const [source, inner = ""] = match;
    const path = parse(inner);
    if (!path) {
      throw new Error(`placeholder "${source}" must be {{result.<path>}} or {{example.<path>}}`);
    }
    const value = resolve(path);
    out += text.slice(last, match.index) + value;
    last = match.index + source.length;
    if (text[last] === "." && endsWithPeriod(value)) last += 1;
  }
  return out + text.slice(last);
}
