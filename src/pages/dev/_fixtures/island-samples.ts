// Dev-only sample Arabic strings for the finance islands' right-to-left fixture: each
// value is "نص تجريبي" ("sample text") with its number and the English string's placeholders, so
// an island can hydrate in Arabic before any reviewed translation exists. Sample text, not copy:
// it is registered through useSampleStrings(), which throws outside the dev server, and imported
// only by the injected /dev/ fixture routes (astro.config.mjs), so none of it reaches dist/.
import { inStringScope, type UiStrings } from "../../../i18n";
import breakEven from "../../../i18n/ui.breakeven.en.json";
import deferred from "../../../i18n/ui.deferred.en.json";
import en from "../../../i18n/ui.en.json";
import inflation from "../../../i18n/ui.inflation.en.json";
import margin from "../../../i18n/ui.margin.en.json";
import roi from "../../../i18n/ui.roi.en.json";

const ENGLISH: Readonly<Record<string, string>> = {
  ...en,
  ...deferred,
  ...margin,
  ...inflation,
  ...breakEven,
  ...roi,
};

/** The Arabic pilot's islands, each on its own fixture page (/dev/fixtures/finance/<tool>/). */
export const FINANCE_FIXTURE_TOOLS = [
  "compound-interest",
  "loan-calculator",
  "profit-margin-calculator",
] as const;

/** Labelled sample strings for every client key a tool scope in `entries` covers. */
export function sampleIslandStrings(entries: readonly string[]): UiStrings {
  return Object.fromEntries(
    Object.entries(ENGLISH)
      .filter(([key]) => inStringScope(key, entries))
      .map(([key, value], index) => {
        const params = [...value.matchAll(/\{\w+\}/g)].map(([param]) => param);
        return [key, [`نص تجريبي ${index + 1}`, ...params].join(" ")];
      }),
  );
}
