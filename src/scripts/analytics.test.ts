import { describe, expect, it } from "vitest";
import { ANALYTICS_TOKEN } from "../config/site";
import { BEACON_SRC, loadBeaconAfterLoad } from "./analytics";

type Host = Parameters<typeof loadBeaconAfterLoad>[0];

interface FakeScript {
  defer: boolean;
  src: string;
  dataset: Record<string, string>;
}

function fakeHost(readyState: DocumentReadyState) {
  const appended: FakeScript[] = [];
  const listeners: { type: string; listener: () => void; once: boolean }[] = [];
  const host = {
    document: {
      readyState,
      createElement: (tag: string) => {
        expect(tag).toBe("script");
        return { defer: false, src: "", dataset: {} };
      },
      head: { append: (script: FakeScript) => appended.push(script) },
    },
    addEventListener: (type: string, listener: () => void, options: { once: boolean }) =>
      listeners.push({ type, listener, once: options.once }),
  } as unknown as Host;
  return { host, appended, listeners };
}

describe("loadBeaconAfterLoad", () => {
  it("uses Cloudflare's beacon URL and the site token", () => {
    expect(BEACON_SRC).toBe("https://static.cloudflareinsights.com/beacon.min.js");
    expect(ANALYTICS_TOKEN).toBe("6570bc2c7d954a0caa914e5acfc95dad");
  });

  it("adds nothing until the window load event, then the manual snippet once", () => {
    const { host, appended, listeners } = fakeHost("interactive");
    loadBeaconAfterLoad(host, ANALYTICS_TOKEN);

    expect(appended).toEqual([]);
    expect(listeners).toHaveLength(1);
    expect(listeners[0]?.type).toBe("load");
    expect(listeners[0]?.once).toBe(true);

    listeners[0]?.listener();
    expect(appended).toEqual([
      {
        defer: true,
        src: BEACON_SRC,
        dataset: { cfBeacon: JSON.stringify({ token: ANALYTICS_TOKEN, spa: false }) },
      },
    ]);
  });

  it("configures the beacon with the token and SPA tracking off, nothing else", () => {
    const { host, appended } = fakeHost("complete");
    loadBeaconAfterLoad(host, ANALYTICS_TOKEN);

    expect(JSON.parse(appended[0]?.dataset["cfBeacon"] ?? "")).toStrictEqual({
      token: ANALYTICS_TOKEN,
      spa: false,
    });
  });

  it("adds the snippet at once when the page has already loaded", () => {
    const { host, appended, listeners } = fakeHost("complete");
    loadBeaconAfterLoad(host, ANALYTICS_TOKEN);

    expect(listeners).toEqual([]);
    expect(appended).toHaveLength(1);
    expect(appended[0]?.src).toBe(BEACON_SRC);
  });
});
