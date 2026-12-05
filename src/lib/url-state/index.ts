// Tool state in the URL fragment: `#v=1&<key>=<value>&…`.
// Fragments never reach our server, Cloudflare logs or ad requests. Keys come from the tool's
// `stateKeys`, sensitive fields from its `sensitiveKeys` (src/tools/types.ts). Decoded strings are
// data: islands render them through Svelte text bindings only, never `{@html}`.
import type { NextStep, ToolMeta } from "../../tools/types";

export const FORMAT_VERSION = 1;

interface NumberField {
  readonly type: "number";
  readonly default: number;
  readonly min: number;
  readonly max: number;
  /** Values snap to `min + n * step`. */
  readonly step: number;
}
interface EnumField<T extends string = string> {
  readonly type: "enum";
  readonly default: T;
  readonly values: readonly T[];
}
interface StringField {
  readonly type: "string";
  readonly default: string;
  /** In code points. Longer values are rejected, never truncated. */
  readonly maxLength: number;
}
interface BooleanField {
  readonly type: "boolean";
  readonly default: boolean;
}
type Field = NumberField | EnumField | StringField | BooleanField;
export type Fields = Readonly<Record<string, Field>>;

type ValueOf<F extends Field> =
  F extends EnumField<infer T>
    ? T
    : F extends NumberField
      ? number
      : F extends StringField
        ? string
        : boolean;

export type StateOf<F extends Fields> = { readonly [K in keyof F]: ValueOf<F[K]> };

export const numberField = (field: Omit<NumberField, "type">): NumberField => ({
  type: "number",
  ...field,
});
export const enumField = <const T extends string>(
  values: readonly T[],
  def: NoInfer<T>,
): EnumField<T> => ({ type: "enum", values, default: def });
export const stringField = (field: Omit<StringField, "type">): StringField => ({
  type: "string",
  ...field,
});
export const booleanField = (def: boolean): BooleanField => ({ type: "boolean", default: def });

/**
 * `version`: `v` is missing or not FORMAT_VERSION, so every field keeps its default.
 * `clamped`: a number was out of range or off its step and was moved to the nearest valid value.
 * `invalid`: the value cannot be read (or a string is too long), so the field keeps its default.
 */
export interface DecodeIssue {
  readonly kind: "version" | "unknown" | "duplicate" | "malformed" | "invalid" | "clamped";
  /** The fragment key as it appears in the URL. */
  readonly key: string;
  /** The state field, when the key belongs to one. */
  readonly field?: string;
}

interface EncodeOptions {
  /** Write sensitive fields too. Only after the user opted in and saw the notice. */
  readonly includeSensitive?: boolean;
}

export interface UrlStateCodec<F extends Fields> {
  readonly defaults: StateOf<F>;
  /** The fragment without `#`; `""` when every field has its default. */
  encode(state: StateOf<F>, options?: EncodeOptions): string;
  /** Accepts the hash with or without `#`. Never throws. */
  decode(hash: string): { readonly state: StateOf<F>; readonly issues: readonly DecodeIssue[] };
}

const FRAGMENT_KEY = /^[a-z][a-z0-9]*$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const MAX_BOUND = 1e21; // toFixed switches to exponent notation from here on

/** encodeURIComponent throws on lone surrogates; replace them with U+FFFD first. */
const encodePart = (value: string): string =>
  encodeURIComponent(value.replace(LONE_SURROGATE, "\uFFFD"));

/** `+` is a space (form encoding); we always write a literal `+` as `%2B`. */
function decodePart(value: string): string | null {
  try {
    return decodeURIComponent(value.replaceAll("+", " "));
  } catch {
    return null;
  }
}

const byKey = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]): number =>
  a < b ? -1 : 1;

function decimalsOf(step: number): number {
  const [mantissa = "", exponent] = String(step).split("e-");
  const dot = mantissa.indexOf(".");
  return (dot < 0 ? 0 : mantissa.length - dot - 1) + (exponent ? Number(exponent) : 0);
}

/** Fixed-point text for a number on a `step` grid: no exponent, no trailing zeros, no `-0`. */
export function formatNumber(value: number, step: number): string {
  if (!Number.isFinite(value)) return "";
  let text = value.toFixed(decimalsOf(step));
  if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
  return text === "-0" ? "0" : text;
}

function normalize(value: number, field: NumberField): number {
  const clamped = Math.min(field.max, Math.max(field.min, value));
  const steps = Math.round((clamped - field.min) / field.step);
  return Number(formatNumber(field.min + steps * field.step, field.step));
}

const codePoints = (value: string): number => [...value].length;

/** The fragment text for a value, or null to leave it out of the URL. */
function write(field: Field, value: unknown): string | null {
  if (value === field.default) return null;
  switch (field.type) {
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      const normalized = normalize(value, field);
      return normalized === field.default ? null : formatNumber(normalized, field.step);
    }
    case "enum":
      return field.values.includes(value as string) ? (value as string) : null;
    case "string":
      return typeof value === "string" && codePoints(value) <= field.maxLength ? value : null;
    case "boolean":
      return typeof value === "boolean" ? (value ? "1" : "0") : null;
  }
}

function read(field: Field, text: string): { value: unknown; clamped?: true } | null {
  switch (field.type) {
    case "number": {
      const value = NUMBER.test(text) ? Number(text) : Number.NaN;
      if (!Number.isFinite(value)) return null;
      const normalized = normalize(value, field);
      return normalized === value ? { value: normalized } : { value: normalized, clamped: true };
    }
    case "enum":
      return field.values.includes(text) ? { value: text } : null;
    case "string":
      return codePoints(text) <= field.maxLength ? { value: text } : null;
    case "boolean":
      return text === "1" || text === "0" ? { value: text === "1" } : null;
  }
}

function assertValid(name: string, field: Field): void {
  const fail = (reason: string) => {
    throw new Error(`url-state field "${name}": ${reason}`);
  };
  switch (field.type) {
    case "number": {
      const { min, max, step } = field;
      if (!(Math.abs(min) < MAX_BOUND && Math.abs(max) < MAX_BOUND && min <= max)) {
        fail("min and max must be finite, below 1e21, and min <= max");
      }
      if (!(step > 0 && Number.isFinite(step))) fail("step must be a positive number");
      for (const value of [min, max, field.default]) {
        if (normalize(value, field) !== value) fail(`${value} is out of range or off the step`);
      }
      break;
    }
    case "enum":
      if (!field.values.includes(field.default)) fail("default is not one of the values");
      break;
    case "string":
      if (!(Number.isInteger(field.maxLength) && field.maxLength > 0)) {
        fail("maxLength must be a positive integer");
      }
      if (codePoints(field.default) > field.maxLength) fail("default is longer than maxLength");
      break;
    case "boolean":
      break;
  }
}

/**
 * The codec for one tool. Throws on a broken schema (a bug in our code, caught by tests);
 * never throws on user input.
 */
export function defineUrlState<F extends Fields>(
  fields: F,
  meta: Pick<ToolMeta, "stateKeys" | "sensitiveKeys">,
): UrlStateCodec<F> {
  const entries = Object.entries(fields)
    .map(([name, field]) => {
      const key = Object.hasOwn(meta.stateKeys, name) ? meta.stateKeys[name] : undefined;
      if (key === undefined || key === "v" || !FRAGMENT_KEY.test(key)) {
        throw new Error(`url-state field "${name}": needs a stateKeys entry other than "v"`);
      }
      assertValid(name, field);
      return [key, { name, field, sensitive: meta.sensitiveKeys.includes(name) }] as const;
    })
    .sort(byKey);
  const byFragmentKey = new Map(entries);
  if (byFragmentKey.size !== entries.length)
    throw new Error("url-state: a stateKeys key is used twice");

  const defaults = Object.fromEntries(
    entries.map(([, { name, field }]) => [name, field.default]),
  ) as StateOf<F>;

  return {
    defaults,
    encode(state, options) {
      const values = state as Readonly<Record<string, unknown>>;
      const params: string[] = [];
      for (const [key, { name, field, sensitive }] of entries) {
        if (sensitive && !options?.includeSensitive) continue;
        const text = write(field, values[name]);
        if (text !== null) params.push(`${key}=${encodePart(text)}`);
      }
      return params.length > 0 ? `v=${FORMAT_VERSION}&${params.join("&")}` : "";
    },
    decode(hash) {
      const raw = hash.startsWith("#") ? hash.slice(1) : hash;
      const state: Record<string, unknown> = { ...defaults };
      // A fragment without `=` is an in-page anchor such as `#faq`, not tool state.
      if (!raw.includes("=")) return { state: state as StateOf<F>, issues: [] };

      const issues: DecodeIssue[] = [];
      const params = new Map<string, string>();
      for (const part of raw.split("&")) {
        if (part === "") continue;
        const eq = part.indexOf("=");
        const rawKey = eq < 0 ? part : part.slice(0, eq);
        const key = decodePart(rawKey);
        if (key === null) issues.push({ kind: "malformed", key: rawKey });
        else if (params.has(key)) issues.push({ kind: "duplicate", key });
        else params.set(key, eq < 0 ? "" : part.slice(eq + 1));
      }

      const version = params.get("v");
      if (version === undefined || decodePart(version) !== String(FORMAT_VERSION)) {
        return { state: state as StateOf<F>, issues: [{ kind: "version", key: "v" }] };
      }
      params.delete("v");

      for (const [key, rawValue] of params) {
        const entry = byFragmentKey.get(key);
        if (!entry) {
          issues.push({ kind: "unknown", key });
          continue;
        }
        const text = decodePart(rawValue);
        const result = text === null ? null : read(entry.field, text);
        if (result) {
          state[entry.name] = result.value;
          if (result.clamped) issues.push({ kind: "clamped", key, field: entry.name });
        } else {
          issues.push({ kind: text === null ? "malformed" : "invalid", key, field: entry.name });
        }
      }
      return { state: state as StateOf<F>, issues };
    },
  };
}

/** What the sync helper needs from `window`; tests pass a fake. */
export interface SyncWindow {
  readonly location: Pick<Location, "hash" | "pathname" | "search">;
  readonly history: Pick<History, "state" | "replaceState">;
  addEventListener(type: "pagehide", listener: () => void): void;
  removeEventListener(type: "pagehide", listener: () => void): void;
}

export interface FragmentSync<F extends Fields> {
  /** Schedules a debounced `history.replaceState` with the encoded state. */
  update(state: StateOf<F>, options?: EncodeOptions): void;
  /** Writes a pending update now. Also runs on `pagehide`. */
  flush(): void;
  /** Flushes, then stops listening. */
  dispose(): void;
}

/**
 * Keeps the fragment in sync with the island's state through `history.replaceState` only (no
 * history entries). Skips the write when the URL already matches. Inert without a window (SSR).
 */
export function createFragmentSync<F extends Fields>(
  codec: UrlStateCodec<F>,
  {
    delayMs = 300,
    win = typeof window === "undefined" ? undefined : window,
  }: { readonly delayMs?: number; readonly win?: SyncWindow | undefined } = {},
): FragmentSync<F> {
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (pending === null || !win) return;
    const target = pending === "" ? "" : `#${pending}`;
    pending = null;
    const { hash, pathname, search } = win.location;
    // Default state leaves an in-page anchor (`#faq`) alone.
    if (hash === target || (target === "" && !hash.includes("="))) return;
    win.history.replaceState(win.history.state, "", `${pathname}${search}${target}`);
  };
  win?.addEventListener("pagehide", flush);

  return {
    update(state, options) {
      if (!win) return;
      pending = codec.encode(state, options);
      clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    dispose() {
      flush();
      win?.removeEventListener("pagehide", flush);
    },
  };
}

/**
 * The next-step card link: `path#v=1&…` with the target's fragment keys. Sensitive fields of the
 * source tool are removed before `map` sees the state, so they can never reach the link.
 */
export function nextStepHref(
  path: string,
  step: Pick<NextStep, "map">,
  state: Readonly<Record<string, unknown>>,
  sensitiveKeys: readonly string[],
): string {
  if (!step.map) return path;
  const shareable = Object.fromEntries(
    Object.entries(state).filter(([name]) => !sensitiveKeys.includes(name)),
  );
  const params = Object.entries(step.map(shareable))
    .filter(([key, value]) => key !== "v" && FRAGMENT_KEY.test(key) && value !== "")
    .sort(byKey)
    .map(([key, value]) => `${key}=${encodePart(value)}`);
  return params.length > 0 ? `${path}#v=${FORMAT_VERSION}&${params.join("&")}` : path;
}

export { type PublishedToolState, publishToolState, subscribeToolState } from "./tool-state";
