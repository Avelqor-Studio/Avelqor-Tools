import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  booleanField,
  createFragmentSync,
  type DecodeIssue,
  defineUrlState,
  enumField,
  FORMAT_VERSION,
  formatNumber,
  nextStepHref,
  numberField,
  type StateOf,
  type SyncWindow,
  stringField,
} from "./index";

const fields = {
  amount: numberField({ default: 1000, min: 0, max: 1_000_000, step: 0.01 }),
  rate: numberField({ default: 5, min: -10, max: 50, step: 0.1 }),
  years: numberField({ default: 10, min: 1, max: 100, step: 1 }),
  mode: enumField(["yearly", "monthly", "daily"], "yearly"),
  label: stringField({ default: "", maxLength: 20 }),
  monthly: booleanField(false),
  password: stringField({ default: "", maxLength: 63 }),
};
const meta = {
  stateKeys: {
    amount: "a",
    rate: "r",
    years: "y",
    mode: "m",
    label: "l",
    monthly: "mo",
    password: "pw",
  },
  sensitiveKeys: ["password"],
};
const codec = defineUrlState(fields, meta);
type State = StateOf<typeof fields>;
const D = codec.defaults;

const issue = (kind: DecodeIssue["kind"], key: string, field?: string): DecodeIssue =>
  field === undefined ? { kind, key } : { kind, key, field };

// Seeded PRNG (mulberry32), so a failing random case reproduces.
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TRICKY = ["&", "=", "#", "?", "%", "+", " ", "/", "é", "😀", "\u0000", "<", '"', "a", "Z"];

function randomString(rand: () => number, maxLength: number): string {
  let text = "";
  const length = Math.floor(rand() * (maxLength + 1));
  for (let i = 0; i < length; i++) {
    text +=
      rand() < 0.5
        ? (TRICKY[Math.floor(rand() * TRICKY.length)] ?? "")
        : String.fromCodePoint(0x20 + Math.floor(rand() * 0xd000));
  }
  return text;
}

function randomNumber(rand: () => number, min: number, max: number, step: number, dp: number) {
  const steps = Math.round((max - min) / step);
  return Number((min + Math.floor(rand() * (steps + 1)) * step).toFixed(dp));
}

function randomState(rand: () => number): State {
  const pick = <T>(values: readonly T[], fallback: T): T =>
    values[Math.floor(rand() * values.length)] ?? fallback;
  return {
    amount: randomNumber(rand, 0, 1_000_000, 0.01, 2),
    rate: randomNumber(rand, -10, 50, 0.1, 1),
    years: randomNumber(rand, 1, 100, 1, 0),
    mode: pick(["yearly", "monthly", "daily"] as const, "yearly"),
    label: randomString(rand, 20),
    monthly: rand() < 0.5,
    password: randomString(rand, 63),
  };
}

describe("encode", () => {
  it("writes nothing when every field has its default", () => {
    expect(codec.encode(D)).toBe("");
    expect(codec.encode(D, { includeSensitive: true })).toBe("");
  });

  it("writes `v` first, then only non-default keys in sorted key order", () => {
    const state: State = { ...D, years: 20, amount: 1500, monthly: true, mode: "daily" };
    expect(codec.encode(state)).toBe(`v=${FORMAT_VERSION}&a=1500&m=daily&mo=1&y=20`);
  });

  it("does not depend on the order fields are declared in", () => {
    const reversed = Object.fromEntries(Object.entries(fields).reverse()) as typeof fields;
    const other = defineUrlState(reversed, meta);
    const state: State = { ...D, label: "x", rate: 7.5, years: 3, monthly: true };
    expect(other.encode(state)).toBe(codec.encode(state));
  });

  it("writes numbers without float noise or exponent, rounded to the step", () => {
    expect(codec.encode({ ...D, amount: 0.1 + 0.2 })).toBe("v=1&a=0.3");
    expect(codec.encode({ ...D, amount: 12.346 })).toBe("v=1&a=12.35");
    expect(codec.encode({ ...D, amount: 999_999.99 })).toBe("v=1&a=999999.99");
    expect(codec.encode({ ...D, rate: -0.04 })).toBe("v=1&r=0");
    expect(codec.encode({ ...D, amount: 5e-7 })).toBe("v=1&a=0");
  });

  it("clamps out-of-range numbers and leaves out values it cannot represent", () => {
    expect(codec.encode({ ...D, amount: 5e9 })).toBe("v=1&a=1000000");
    expect(codec.encode({ ...D, amount: Number.NaN, years: Number.POSITIVE_INFINITY })).toBe("");
    expect(codec.encode({ ...D, label: "x".repeat(21) })).toBe("");
    expect(codec.encode({ ...D, mode: "weekly" as never })).toBe("");
  });

  it("escapes every reserved character and never writes `?` or `#`", () => {
    const label = "a&b=c#d?e%f+g h/é";
    const encoded = codec.encode({ ...D, label });
    expect(encoded).toBe("v=1&l=a%26b%3Dc%23d%3Fe%25f%2Bg%20h%2F%C3%A9");
    expect(codec.decode(`#${encoded}`)).toEqual({ state: { ...D, label }, issues: [] });
  });

  it("replaces lone surrogates instead of throwing", () => {
    expect(codec.encode({ ...D, label: "a\uD800b" })).toBe("v=1&l=a%EF%BF%BDb");
  });

  it("leaves sensitive fields out unless the user opted in", () => {
    const state: State = { ...D, password: "hunter2 secret", years: 2 };
    expect(codec.encode(state)).toBe("v=1&y=2");
    expect(codec.encode(state, { includeSensitive: true })).toBe("v=1&pw=hunter2%20secret&y=2");
    expect(codec.encode({ ...D, password: "x" })).toBe("");
  });
});

describe("decode", () => {
  it("returns defaults without issues for an empty fragment or an in-page anchor", () => {
    for (const hash of ["", "#", "#faq", "faq", "#&&"]) {
      expect(codec.decode(hash), hash).toEqual({ state: D, issues: [] });
    }
  });

  it("accepts the hash with or without `#`", () => {
    const expected = { state: { ...D, years: 3 }, issues: [] };
    expect(codec.decode("#v=1&y=3")).toEqual(expected);
    expect(codec.decode("v=1&y=3")).toEqual(expected);
  });

  it("falls back to defaults for a missing, unknown or older version", () => {
    for (const hash of ["#y=3", "#v=2&y=3", "#v=0&y=3", "#v=abc&y=3", "#v=&y=3", "#v=01&y=3"]) {
      expect(codec.decode(hash), hash).toEqual({ state: D, issues: [issue("version", "v")] });
    }
  });

  it("reads sensitive fields from a link the sender opted in to", () => {
    expect(codec.decode("#v=1&pw=a%20b").state.password).toBe("a b");
  });

  it("reads `+` as a space and `%2B` as a plus", () => {
    expect(codec.decode("#v=1&l=a+b%2Bc").state.label).toBe("a b+c");
  });

  it("clamps numbers out of range or off the step and reports them", () => {
    expect(codec.decode("#v=1&a=2000000&r=-20&y=2.5&mo=1")).toEqual({
      state: { ...D, amount: 1_000_000, rate: -10, years: 3, monthly: true },
      issues: [
        issue("clamped", "a", "amount"),
        issue("clamped", "r", "rate"),
        issue("clamped", "y", "years"),
      ],
    });
    expect(codec.decode("#v=1&a=0.30000000000000004").state.amount).toBe(0.3);
    expect(codec.decode("#v=1&r=-0").state.rate).toBe(0);
  });

  it("rejects NaN, Infinity and every number form other than plain decimals", () => {
    const bad = [
      "NaN",
      "Infinity",
      "-Infinity",
      "1e3",
      "0x10",
      "%205",
      "+5",
      "5.",
      ".5",
      "",
      "1,5",
    ];
    for (const value of [...bad, "1".repeat(400)]) {
      expect(codec.decode(`#v=1&y=${value}`), value).toEqual({
        state: D,
        issues: [issue("invalid", "y", "years")],
      });
    }
  });

  it("rejects enum and boolean values outside their set", () => {
    expect(codec.decode("#v=1&m=weekly&mo=true").issues).toEqual([
      issue("invalid", "m", "mode"),
      issue("invalid", "mo", "monthly"),
    ]);
  });

  it("rejects strings over maxLength instead of truncating them", () => {
    const emoji = "😀".repeat(20); // 20 code points, 40 UTF-16 units
    expect(codec.decode(`#v=1&l=${encodeURIComponent(emoji)}`).state.label).toBe(emoji);
    expect(codec.decode(`#v=1&l=${"x".repeat(21)}`)).toEqual({
      state: D,
      issues: [issue("invalid", "l", "label")],
    });
  });

  it("keeps the first of duplicate keys and reports the rest", () => {
    expect(codec.decode("#v=1&y=3&y=4&v=2")).toEqual({
      state: { ...D, years: 3 },
      issues: [issue("duplicate", "y"), issue("duplicate", "v")],
    });
  });

  it("reports malformed percent-encoding without throwing", () => {
    expect(codec.decode("#v=1&l=%E0%A4%A&y=4")).toEqual({
      state: { ...D, years: 4 },
      issues: [issue("malformed", "l", "label")],
    });
    expect(codec.decode("#v=1&l=%ED%A0%80").issues).toEqual([issue("malformed", "l", "label")]);
    expect(codec.decode("#v=1&%ZZ=1").issues).toEqual([issue("malformed", "%ZZ")]);
    expect(codec.decode("#v=%").issues).toEqual([issue("version", "v")]);
  });

  it("ignores and reports unknown keys, including prototype keys", () => {
    const { state, issues } = codec.decode("#v=1&zz=1&__proto__=x&constructor=y&y=3");
    expect(state).toEqual({ ...D, years: 3 });
    expect(Object.getPrototypeOf(state)).toBe(Object.prototype);
    expect(issues).toEqual([
      issue("unknown", "zz"),
      issue("unknown", "__proto__"),
      issue("unknown", "constructor"),
    ]);
  });

  it("decodes a value without `=` as an empty string", () => {
    expect(codec.decode("#v=1&l&y=3").state).toEqual({ ...D, years: 3 });
  });
});

describe("round trips", () => {
  it("restores 500 random valid states exactly, sensitive fields included", () => {
    const rand = prng(19);
    for (let i = 0; i < 500; i++) {
      const state = randomState(rand);
      const encoded = codec.encode(state, { includeSensitive: true });
      expect(encoded).not.toMatch(/[?#\s]/);
      expect(codec.decode(`#${encoded}`), encoded).toEqual({ state, issues: [] });
      expect(codec.encode(codec.decode(encoded).state, { includeSensitive: true })).toBe(encoded);
    }
  });

  it("restores random states without sensitive fields when not opted in", () => {
    const rand = prng(7);
    for (let i = 0; i < 200; i++) {
      const state = randomState(rand);
      expect(codec.decode(codec.encode(state)).state).toEqual({ ...state, password: "" });
    }
  });

  it("never throws on random junk and always returns a valid state", () => {
    const rand = prng(42);
    const alphabet = [
      "v",
      "=",
      "1",
      "&",
      "%",
      "E",
      "D",
      "A",
      "+",
      "#",
      "y",
      "a",
      "l",
      "m",
      "-",
      ".",
      "9",
    ];
    for (let i = 0; i < 2000; i++) {
      let hash = "";
      for (let j = Math.floor(rand() * 40); j > 0; j--) {
        hash += alphabet[Math.floor(rand() * alphabet.length)];
      }
      const { state } = codec.decode(i % 2 ? hash : `v=1&${hash}`);
      expect(state.years >= 1 && state.years <= 100 && Number.isInteger(state.years), hash).toBe(
        true,
      );
      expect(state.amount >= 0 && state.amount <= 1_000_000, hash).toBe(true);
      expect(["yearly", "monthly", "daily"]).toContain(state.mode);
      expect([...state.label].length).toBeLessThanOrEqual(20);
      expect(codec.decode(codec.encode(state)).issues).toEqual([]);
    }
  });
});

describe("formatNumber", () => {
  it("formats with the step's decimals, no exponent, no trailing zeros, no -0", () => {
    expect(formatNumber(1e20, 1)).toBe("100000000000000000000");
    expect(formatNumber(-0, 1)).toBe("0");
    expect(formatNumber(-0.001, 0.01)).toBe("0");
    expect(formatNumber(1.1, 0.01)).toBe("1.1");
    expect(formatNumber(100, 1)).toBe("100");
    expect(formatNumber(100, 0.5)).toBe("100");
    expect(formatNumber(1e-7, 1e-7)).toBe("0.0000001");
    expect(formatNumber(2.5e-7, 2.5e-7)).toBe("0.00000025");
    expect(formatNumber(Number.NaN, 1)).toBe("");
  });
});

describe("defineUrlState", () => {
  const define = (field: Parameters<typeof defineUrlState>[0][string], key = "x") =>
    defineUrlState({ x: field }, { stateKeys: { x: key }, sensitiveKeys: [] });

  it("rejects a broken schema", () => {
    expect(() =>
      defineUrlState({ x: booleanField(false) }, { stateKeys: {}, sensitiveKeys: [] }),
    ).toThrow(/stateKeys/);
    expect(() => define(booleanField(false), "v")).toThrow(/stateKeys/);
    expect(() => define(booleanField(false), "Bad-key")).toThrow(/stateKeys/);
    expect(() =>
      defineUrlState(
        { x: booleanField(false), y: booleanField(false) },
        { stateKeys: { x: "k", y: "k" }, sensitiveKeys: [] },
      ),
    ).toThrow(/twice/);
    expect(() => define(numberField({ default: 0, min: 5, max: 1, step: 1 }))).toThrow(/min/);
    expect(() => define(numberField({ default: 0, min: 0, max: 1e21, step: 1 }))).toThrow(/1e21/);
    expect(() => define(numberField({ default: 0, min: 0, max: 10, step: 0 }))).toThrow(/step/);
    expect(() => define(numberField({ default: 0, min: 0, max: 10, step: 3 }))).toThrow(
      /off the step/,
    );
    expect(() => define(numberField({ default: 11, min: 0, max: 10, step: 1 }))).toThrow(
      /out of range/,
    );
    expect(() => define(numberField({ default: 0.5, min: 0, max: 10, step: 1 }))).toThrow(
      /off the step/,
    );
    expect(() => define(enumField(["a", "b"], "c" as never))).toThrow(/default/);
    expect(() => define(stringField({ default: "", maxLength: 0 }))).toThrow(/maxLength/);
    expect(() => define(stringField({ default: "abc", maxLength: 2 }))).toThrow(/longer/);
  });
});

function fakeWindow(start: string) {
  const url = new URL(start, "https://tools.avelqor.com");
  const listeners = new Set<() => void>();
  const replaceState = vi.fn((_data: unknown, _unused: string, next?: string | URL | null) => {
    url.href = new URL(String(next), url).href;
  });
  const pushState = vi.fn();
  const history = { state: { keep: true }, replaceState, pushState };
  const win: SyncWindow = {
    location: {
      get hash() {
        return url.hash;
      },
      get pathname() {
        return url.pathname;
      },
      get search() {
        return url.search;
      },
    },
    history,
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  const pagehide = () => {
    for (const listener of listeners) listener();
  };
  return { win, url, replaceState, pushState, listeners, pagehide };
}

describe("createFragmentSync", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes once after a burst of updates, with replaceState only", () => {
    const fake = fakeWindow("/compound-interest-calculator/");
    const sync = createFragmentSync(codec, { win: fake.win });
    for (let years = 1; years <= 5; years++) sync.update({ ...D, years });
    vi.advanceTimersByTime(299);
    expect(fake.replaceState).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fake.replaceState).toHaveBeenCalledOnce();
    expect(fake.replaceState).toHaveBeenCalledWith(
      { keep: true },
      "",
      "/compound-interest-calculator/#v=1&y=5",
    );
    expect(fake.pushState).not.toHaveBeenCalled();
  });

  it("never writes a query string and keeps an existing one", () => {
    const plain = fakeWindow("/tool/");
    const syncPlain = createFragmentSync(codec, { win: plain.win });
    syncPlain.update({ ...D, label: "a?b=c" });
    syncPlain.flush();
    expect(plain.replaceState.mock.calls[0]?.[2]).toBe("/tool/#v=1&l=a%3Fb%3Dc");
    expect(plain.url.search).toBe("");

    const tagged = fakeWindow("/tool/?utm_source=x");
    const syncTagged = createFragmentSync(codec, { win: tagged.win });
    syncTagged.update({ ...D, years: 2 });
    syncTagged.flush();
    expect(tagged.replaceState.mock.calls[0]?.[2]).toBe("/tool/?utm_source=x#v=1&y=2");
  });

  it("skips the write when the URL already holds the state", () => {
    const fake = fakeWindow("/tool/#v=1&y=5");
    const sync = createFragmentSync(codec, { win: fake.win });
    sync.update({ ...D, years: 5 });
    vi.runAllTimers();
    expect(fake.replaceState).not.toHaveBeenCalled();
  });

  it("removes the fragment on reset but leaves an in-page anchor alone", () => {
    const stateful = fakeWindow("/tool/#v=1&y=5");
    createFragmentSync(codec, { win: stateful.win }).update(D);
    vi.runAllTimers();
    expect(stateful.replaceState).toHaveBeenCalledWith({ keep: true }, "", "/tool/");

    const anchored = fakeWindow("/tool/#faq");
    createFragmentSync(codec, { win: anchored.win }).update(D);
    vi.runAllTimers();
    expect(anchored.replaceState).not.toHaveBeenCalled();
  });

  it("leaves sensitive fields out of the URL unless opted in", () => {
    const fake = fakeWindow("/wifi-qr-code-generator/");
    const sync = createFragmentSync(codec, { win: fake.win });
    sync.update({ ...D, password: "secret", years: 2 });
    sync.flush();
    expect(fake.url.hash).toBe("#v=1&y=2");
    sync.update({ ...D, password: "secret", years: 2 }, { includeSensitive: true });
    sync.flush();
    expect(fake.url.hash).toBe("#v=1&pw=secret&y=2");
  });

  it("flushes a pending write on pagehide, once", () => {
    const fake = fakeWindow("/tool/");
    const sync = createFragmentSync(codec, { win: fake.win });
    sync.update({ ...D, years: 9 });
    fake.pagehide();
    expect(fake.url.hash).toBe("#v=1&y=9");
    vi.runAllTimers();
    fake.pagehide();
    expect(fake.replaceState).toHaveBeenCalledOnce();
  });

  it("flushes on dispose and stops listening", () => {
    const fake = fakeWindow("/tool/");
    const sync = createFragmentSync(codec, { win: fake.win });
    expect(fake.listeners.size).toBe(1);
    sync.update({ ...D, years: 9 });
    sync.dispose();
    expect(fake.url.hash).toBe("#v=1&y=9");
    expect(fake.listeners.size).toBe(0);
  });

  it("does nothing without a window (SSR)", () => {
    expect(typeof window).toBe("undefined");
    const sync = createFragmentSync(codec);
    sync.update({ ...D, years: 9 });
    vi.runAllTimers();
    expect(() => sync.dispose()).not.toThrow();
  });
});

describe("nextStepHref", () => {
  const map = vi.fn((state: Readonly<Record<string, unknown>>) => ({
    w: String(state["width"]),
    a: "x y",
    v: "9",
    "Bad-key": "1",
    e: "",
    pw: String(state["password"]),
  }));

  it("builds a sorted, versioned fragment link without sensitive fields", () => {
    const href = nextStepHref("/image-resizer/", { map }, { width: 640, password: "secret" }, [
      "password",
    ]);
    expect(map).toHaveBeenCalledWith({ width: 640 });
    expect(href).toBe("/image-resizer/#v=1&a=x%20y&pw=undefined&w=640");
    expect(href).not.toContain("secret");
  });

  it("links to the plain path when nothing maps", () => {
    expect(nextStepHref("/image-resizer/", { map: () => ({}) }, {}, [])).toBe("/image-resizer/");
  });

  it("links to the plain path when the step passes no settings", () => {
    expect(nextStepHref("/png-to-webp/", {}, { width: 640 }, [])).toBe("/png-to-webp/");
  });
});
