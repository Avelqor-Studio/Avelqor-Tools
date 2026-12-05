// Cloudflare Web Analytics loader.
// Bundled by Astro as a same-origin module; BaseLayout renders it in production builds only.
// `spa: false`: the URL fragment sync must not count as soft pageviews.

export const BEACON_SRC = "https://static.cloudflareinsights.com/beacon.min.js";

interface BeaconHost {
  readonly document: Pick<Document, "readyState" | "createElement" | "head">;
  addEventListener(type: "load", listener: () => void, options: { once: true }): void;
}

/** Adds the manual beacon snippet once the window `load` event has fired. */
export function loadBeaconAfterLoad(host: BeaconHost, token: string): void {
  const inject = () => {
    const script = host.document.createElement("script");
    script.defer = true;
    script.src = BEACON_SRC;
    script.dataset["cfBeacon"] = JSON.stringify({ token, spa: false });
    host.document.head.append(script);
  };
  if (host.document.readyState === "complete") inject();
  else host.addEventListener("load", inject, { once: true });
}
