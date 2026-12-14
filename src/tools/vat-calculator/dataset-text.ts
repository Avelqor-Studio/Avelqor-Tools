// Build only: the reviewed translations of the tax rates dataset's English text that the VAT page
// shows, per page locale: `names` (tax names, rate labels, source authorities) and `titles` (the
// source pages' titles, with the page's language where it is not the page locale's). Each is keyed
// by the English text itself, so a changed or new English text has no translation and fails the
// test that every shown text has one (vat-tool.test.ts), instead of showing a stale one. Titles
// have a map of their own: a title can repeat a name ("Value added tax") but reads differently.
// The page passes the translations to its island as a prop, so no client chunk carries them.
import type { Locale } from "../../i18n";
import ar from "./dataset-text.ar.json";
import type { DatasetText } from "./vat-tool";

const TEXT: Partial<Record<Locale, DatasetText>> = { ar };

/** The translations of the dataset's text in `locale`; none in the default locale. */
export const datasetTextOf = (locale: Locale): DatasetText | undefined => TEXT[locale];

/** A dataset name in `locale`: its translation, or itself where there is none. */
export function datasetName(locale: Locale): (name: string) => string {
  const names = TEXT[locale]?.names;
  return (name) => names?.[name] ?? name;
}
