// `client:warm`: `client:load` with the cold start of `Intl` run first, in small tasks of its own
// (TBT). The finance islands format money, percentages and dates while they hydrate, first
// in the page language and after mount in the browser's. The first `Intl` object for a locale
// loads ICU data, and the first `Intl.Locale` maximize, `Intl.DateTimeFormat` and
// `Intl.DisplayNames` load more: about 70 ms on the 4× throttled CPU of Lighthouse's mobile
// profile, 40 of them for the first NumberFormat. Inside hydration they add to the island's tasks;
// in tasks of their own none passes the 50 ms line. The objects are thrown away: only the loaded
// data stays. The island's code is fetched meanwhile.
//
// The warm-up starts at the window `load` event: the first frame and its largest paint are done by
// then, so these tasks are not among what Lighthouse's simulation holds the LCP behind. A page
// whose `load` is late (a slow third-party request) waits LOAD_WAIT_MS at most. Whatever happens
// in the warm-up (an invalid page language, an Intl that throws), the island hydrates.
import type { ClientDirective } from "astro";

/** The longest wait for the `load` event before the warm-up and hydration start anyway. */
export const LOAD_WAIT_MS = 2500;

/** A task of its own: each step starts in a fresh one. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Resolves at the window `load` event (at once if it has fired), or after `ms` at the latest. */
export function loadOrTimeout(ms = LOAD_WAIT_MS): Promise<void> {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      removeEventListener("load", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    addEventListener("load", done, { once: true });
  });
}

/** The page language, then the browser locale the islands switch to after mount (browserLocale). */
export function warmLocales(): string[] {
  const page = document.documentElement.lang || "en";
  let browser: string | undefined;
  try {
    const candidates = navigator.languages.length > 0 ? navigator.languages : [navigator.language];
    browser = Intl.NumberFormat.supportedLocalesOf(candidates)[0];
  } catch {
    browser = undefined;
  }
  return browser && browser !== page ? [page, browser] : [page];
}

/** Builds and drops one object of each Intl kind the islands use, per locale, in small tasks. */
export async function warmIntl(locales: readonly string[]): Promise<void> {
  for (const locale of locales) {
    // A head start only: a failure here (an invalid locale, a missing Intl API) is ignored.
    try {
      await nextTask();
      new Intl.NumberFormat(locale);
      await nextTask();
      new Intl.Locale(locale).maximize();
      new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
      new Intl.DisplayNames(locale, { type: "currency" });
    } catch {
      // The island formats as before, with the cold start inside its own tasks.
    }
  }
  await nextTask();
}

const directive: ClientDirective = async (load) => {
  const loading = load();
  try {
    await loadOrTimeout();
    // Out of the load event's task: the browser locale lookup is the first use of Intl, and the
    // first use pays the cold start.
    await nextTask();
    await warmIntl(warmLocales());
  } catch {
    // Never in practice; the island must hydrate all the same.
  }
  const hydrate = await loading;
  await hydrate();
};

export default directive;
