// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import directive, { LOAD_WAIT_MS, loadOrTimeout, warmIntl, warmLocales } from "./warm-directive";

type Load = Parameters<typeof directive>[0];

function setReadyState(state: DocumentReadyState): void {
  Object.defineProperty(document, "readyState", { value: state, configurable: true });
}

function setLanguages(languages: readonly string[]): void {
  Object.defineProperty(navigator, "languages", { value: languages, configurable: true });
}

/** Runs the directive with a fake island; `hydrated` counts the calls of its hydrate function. */
function start() {
  const state = { hydrated: 0, loaded: 0 };
  const hydrate = vi.fn(async () => {
    state.hydrated += 1;
  });
  const load: Load = async () => {
    state.loaded += 1;
    return hydrate;
  };
  // The directive type allows a plain return; this one returns a promise.
  const done = Promise.resolve(
    directive(load, { name: "warm", value: "" }, document.createElement("div")),
  );
  return { state, done };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.lang = "en";
  setLanguages(["en-US"]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setReadyState("complete");
});

describe("client:warm", () => {
  it("starts loading the island at once and hydrates once, when load has already fired", async () => {
    setReadyState("complete");
    const { state, done } = start();
    expect(state.loaded).toBe(1);
    expect(state.hydrated).toBe(0);
    await vi.runAllTimersAsync();
    await done;
    expect(state.hydrated).toBe(1);
  });

  it("waits for the load event, then hydrates without waiting for the timeout", async () => {
    setReadyState("interactive");
    const { state, done } = start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.hydrated).toBe(0);
    window.dispatchEvent(new Event("load"));
    // A few zero-delay tasks for the warm-up, far less than the rest of the timeout.
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(state.hydrated).toBe(1);
  });

  it("hydrates after LOAD_WAIT_MS when the load event is late", async () => {
    setReadyState("interactive");
    const { state, done } = start();
    await vi.advanceTimersByTimeAsync(LOAD_WAIT_MS - 1);
    expect(state.hydrated).toBe(0);
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(state.hydrated).toBe(1);
    // A load event after the timeout changes nothing.
    window.dispatchEvent(new Event("load"));
    await vi.runAllTimersAsync();
    expect(state.hydrated).toBe(1);
  });

  it("hydrates when every Intl constructor throws", async () => {
    setReadyState("complete");
    const fail = () => {
      throw new RangeError("no ICU data");
    };
    vi.spyOn(Intl, "NumberFormat").mockImplementation(fail);
    vi.spyOn(Intl, "Locale").mockImplementation(fail);
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(fail);
    vi.spyOn(Intl, "DisplayNames").mockImplementation(fail);
    const { state, done } = start();
    await vi.runAllTimersAsync();
    await done;
    expect(state.hydrated).toBe(1);
  });

  it("hydrates with an invalid page language, and still warms the browser locale", async () => {
    setReadyState("complete");
    document.documentElement.lang = "not a locale";
    setLanguages(["de-DE"]);
    const numberFormat = vi.spyOn(Intl, "NumberFormat");
    const { state, done } = start();
    await vi.runAllTimersAsync();
    await done;
    expect(state.hydrated).toBe(1);
    expect(numberFormat).toHaveBeenCalledWith("de-DE");
  });
});

describe("warmLocales", () => {
  it("is the page language, then the browser locale the islands switch to", () => {
    document.documentElement.lang = "en";
    setLanguages(["de-DE", "en-US"]);
    expect(warmLocales()).toEqual(["en", "de-DE"]);
  });

  it("is the page language alone when the browser locale is the same", () => {
    document.documentElement.lang = "en-US";
    setLanguages(["en-US"]);
    expect(warmLocales()).toEqual(["en-US"]);
  });

  it("falls back to en without a page language and keeps going when Intl throws", () => {
    document.documentElement.lang = "";
    vi.spyOn(Intl.NumberFormat, "supportedLocalesOf").mockImplementation(() => {
      throw new TypeError("no Intl");
    });
    expect(warmLocales()).toEqual(["en"]);
  });
});

describe("warmIntl and loadOrTimeout", () => {
  it("builds each Intl kind once per locale, each NumberFormat in a task of its own", async () => {
    const numberFormat = vi.spyOn(Intl, "NumberFormat");
    const displayNames = vi.spyOn(Intl, "DisplayNames");
    const done = warmIntl(["en", "fr-FR"]);
    expect(numberFormat).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(numberFormat).toHaveBeenCalledTimes(1);
    expect(displayNames).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    await done;
    expect(numberFormat.mock.calls.map(([locale]) => locale)).toEqual(["en", "fr-FR"]);
    expect(displayNames).toHaveBeenCalledTimes(2);
  });

  it("resolves at once after load and removes its listener once the timeout wins", async () => {
    setReadyState("complete");
    await loadOrTimeout(50);
    setReadyState("loading");
    const remove = vi.spyOn(window, "removeEventListener");
    const waiting = loadOrTimeout(50);
    await vi.advanceTimersByTimeAsync(50);
    await waiting;
    expect(remove).toHaveBeenCalledWith("load", expect.any(Function));
  });
});
