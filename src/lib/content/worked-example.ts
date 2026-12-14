// Worked examples at build time: the tool's logic runs on the frontmatter
// `example`, and every placeholder in the page copy is filled with its value as plain text.
// Called from page frontmatter only, so it ships no client JS.
import {
  contentFormatters,
  i18nConfig,
  isolate,
  type Locale,
  t,
  textDirection,
  type UiKey,
} from "../../i18n";
import type { ExampleInputs, ToolMeta } from "../../tools/types";
import { fillPlaceholders, type PlaceholderPath } from "./placeholders";
import type { ToolData } from "./schemas";

type Plain = Readonly<Record<string, unknown>>;

const isPlain = (value: unknown): value is Plain =>
  typeof value === "object" &&
  value !== null &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => same(item, b[i]));
  }
  if (isPlain(a) && isPlain(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => same(a[key], b[key]));
  }
  return false;
}

/** A deep-frozen copy, so compute can't change the inputs between its two runs. */
function frozen(inputs: ExampleInputs): ExampleInputs {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(inputs).map(([key, value]) => [
        key,
        Array.isArray(value) ? Object.freeze([...value]) : value,
      ]),
    ),
  );
}

/** The tool's result for its example. Runs compute twice: a pure function returns equal results. */
function computeResult(tool: ToolMeta, inputs: ExampleInputs, locale: Locale): Plain {
  const where = `Worked example of "${tool.id}"`;
  const run = (): unknown => {
    try {
      return tool.example.compute(frozen(inputs), locale);
    } catch (error) {
      throw new Error(`${where}: logic.ts threw: ${messageOf(error)}`, { cause: error });
    }
  };
  const result = run();
  if (!isPlain(result)) throw new Error(`${where}: compute must return a plain object`);
  if (!same(result, run())) {
    throw new Error(`${where}: compute returned different results for the same inputs`);
  }
  return result;
}

/** Gives the text of one placeholder: a string value as is, a number formatted. */
export type ExampleResolver = (path: PlaceholderPath) => string;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * The text of a string value. The default locale shows it as is, as its approved copy was
 * written; a page in another locale writes it in its own language: a `YYYY-MM-DD` date as
 * a long date ("24 نوفمبر 2031"), a choice through its UI string (`example.choices`).
 */
function textValue(tool: ToolMeta, path: PlaceholderPath, value: string, locale: Locale): string {
  if (locale === i18nConfig.defaultLocale) return value;
  if (ISO_DATE.test(value))
    return contentFormatters(locale)
      .date({ dateStyle: "long", timeZone: "UTC" })
      .format(new Date(`${value}T00:00:00Z`));
  const namespace = tool.example.choices?.[path.name];
  if (namespace === undefined) return value;
  const key = `${namespace}.${value}` as UiKey;
  const text = t(key, {}, locale);
  if (text === key) throw new Error(`{{${path.name}}}: no UI string "${key}"`);
  return text;
}

/**
 * The placeholder values of a tool page: the tool's logic runs on `example` (twice, see
 * computeResult), and numbers are formatted with `Intl` in the page locale and the tool's
 * `example.formats`, amounts in the example's own `currency` input when it has one. On a
 * right-to-left page each value is isolated from the text around it. Throws, naming
 * the tool, when the logic fails.
 */
export function exampleResolver(
  tool: ToolMeta,
  example: ExampleInputs,
  locale: Locale,
): ExampleResolver {
  const result = computeResult(tool, example, locale);
  const roots = { example, result };
  const formats = tool.example.formats ?? {};
  const { number } = contentFormatters(locale);
  const code = example["currency"];
  const options = (name: string): Intl.NumberFormatOptions | undefined => {
    const format = formats[name];
    return format?.style === "currency" && typeof code === "string" && CURRENCY_CODE.test(code)
      ? { ...format, currency: code }
      : format;
  };
  const bidi = textDirection(locale) === "rtl" ? isolate : (text: string) => text;

  return (path) => bidi(plainValue(path));

  function plainValue(path: PlaceholderPath): string {
    let value: unknown = roots[path.root];
    for (const key of path.keys) {
      if (!isPlain(value) || !Object.hasOwn(value, key)) {
        throw new Error(`{{${path.name}}}: unknown key "${key}"`);
      }
      value = value[key];
    }
    if (typeof value === "string") return textValue(tool, path, value, locale);
    if (typeof value === "number" && Number.isFinite(value)) {
      return number(options(path.name)).format(value);
    }
    const kind = Array.isArray(value) ? "an array" : String(value);
    throw new Error(`{{${path.name}}}: no printable value (${kind})`);
  }
}

/**
 * The page copy with every placeholder filled. Every string field is filled (direct answer, FAQ,
 * worked example rows, …); `example` itself is left as is. `resolve` defaults to the tool's
 * exampleResolver(); the route passes its own so the body is filled from the same run. Throws,
 * naming the tool and the field, when the logic fails or a placeholder can't be filled, which
 * fails the build.
 */
export function resolveToolData(
  tool: ToolMeta,
  data: ToolData,
  locale: Locale,
  resolve: ExampleResolver = exampleResolver(tool, data.example, locale),
): ToolData {
  const fill = (value: unknown, where: string): unknown => {
    if (typeof value === "string") {
      try {
        return fillPlaceholders(value, resolve);
      } catch (error) {
        throw new Error(`Worked example of "${tool.id}", ${where}: ${messageOf(error)}`, {
          cause: error,
        });
      }
    }
    if (Array.isArray(value)) return value.map((item, i) => fill(item, `${where}[${i}]`));
    if (isPlain(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          fill(item, where ? `${where}.${key}` : key),
        ]),
      );
    }
    return value;
  };

  const { example, ...copy } = data;
  return { ...(fill(copy, "") as Omit<ToolData, "example">), example };
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

/**
 * The rendered Markdown body (HTML) with its placeholders filled. Each value is HTML-escaped
 * before it is inserted, so a value is always text, never markup. Throws, naming
 * the tool, when a placeholder can't be filled.
 */
export function fillBodyHtml(tool: ToolMeta, html: string, resolve: ExampleResolver): string {
  try {
    return fillPlaceholders(html, (path) => escapeHtml(resolve(path)));
  } catch (error) {
    throw new Error(`Worked example of "${tool.id}", body: ${messageOf(error)}`, { cause: error });
  }
}
