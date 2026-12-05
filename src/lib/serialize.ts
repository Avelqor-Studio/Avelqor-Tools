/**
 * JSON for a `<script type="application/json">` data block: `<`, `>`, `&`, U+2028 and U+2029
 * become `\uXXXX` escapes, so the text can't close the element or open a comment. Browsers never
 * run a data block, so it needs no CSP hash. JSON.parse gives back the same value.
 */
export function serializeData(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
