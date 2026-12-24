// Node runs scripts/new-tool.ts against this file via type stripping: keep it to erasable
// TypeScript syntax and `import type`.
import type { Locale, Slugs } from "../i18n";
import type { ToolTileName } from "../tool-icons";
import type { ToolIconName } from "./icons";

// The site's hubs. A hub is published only once it has a live tool.
export const CATEGORY_IDS = [
  "finance",
  "business",
  "image",
  "qr",
  "developer",
  "text",
  "pdf",
  "time",
  "school",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

/**
 * A category's color tokens: the icon color and its plate, defined in
 * both modes in src/styles/tokens.css. Used only on category and tool icons and their plates.
 */
export interface CategoryColor {
  readonly icon: `--cat-${CategoryId}-icon`;
  readonly bg: `--cat-${CategoryId}-bg`;
}

export type Release = 1 | 2 | 3;

/**
 * Which privacy claim the page makes. `inputs`: the sentence under the tool,
 * UI string `privacy.inputs`. `files`: the Dropzone's on-device line instead.
 */
export type PrivacyId = "files" | "inputs";

/** Page-level notice, UI string `notice.<id>`. */
export type NoticeId = "finance" | "tax" | "wage" | "words" | "grades" | "gpa";

/** Tool state as the island holds it, keyed by state field name. */
type ToolState = Readonly<Record<string, unknown>>;

/** Fragment parameters for the target tool, keyed by its short fragment keys. */
type FragmentParams = Readonly<Record<string, string>>;

export interface NextStep {
  /** Target tool id. The card is hidden unless the target is live. */
  readonly to: string;
  /** The settings the link passes on; omitted when it passes none (the card then says so). */
  readonly map?: (state: ToolState) => FragmentParams;
  /** The link's text when it isn't the target's name, as a UI string key (`nextStep.*`). */
  readonly label?: `nextStep.${string}`;
}

type ExampleValue = string | number | boolean;

/** The frontmatter `example`, as the content schema allows it. */
export type ExampleInputs = Readonly<Record<string, ExampleValue | readonly ExampleValue[]>>;

/** How the build runs the tool's logic for the worked example. */
export interface ToolExample {
  /**
   * Calls logic.ts with the frontmatter `example` and returns its result object. Pure and
   * deterministic; checks the inputs it needs and throws, naming the key, when one is missing
   * or of the wrong type. `locale` is the page locale (the default locale when left out), for a
   * result that names things in words (a country, a date) rather than as a number or an input value.
   */
  readonly compute: (inputs: ExampleInputs, locale?: Locale) => unknown;
  /**
   * `Intl.NumberFormat` options per number path (`result.total`); plain `Intl` defaults for
   * paths not listed. The island formats the same values with the same options.
   */
  readonly formats?: Readonly<Record<string, Intl.NumberFormatOptions>>;
  /**
   * The UI string namespace of a text input's choices, per path (`example.frequency` →
   * `ln.frequency`, so `monthly` reads `ln.frequency.monthly`): a page in another locale shows the
   * choice in its own language. The default locale shows the raw value, as its approved
   * copy was written.
   */
  readonly choices?: Readonly<Record<string, string>>;
}

/** Non-translatable tool metadata, the default export of `src/tools/<id>/tool.ts`. */
export interface ToolMeta {
  readonly id: string;
  readonly category: CategoryId;
  /** The release the tool ships with; it is live once that release is current. */
  readonly release: Release;
  /** Slug per locale; a locale is listed only once its content is reviewed. */
  readonly slugs: Slugs & { readonly en: string };
  /**
   * The UI strings the tool's island and shell use: namespaces (`ci`, every `ci.*` key)
   * or key prefixes (`ln.currency`). A page in another locale is published only once these and the
   * chrome strings are reviewed there, and its island gets exactly these strings in that locale.
   * `src/i18n/tool-strings.test.ts` fails when the island asks for a key outside them.
   */
  readonly strings: readonly string[];
  readonly related: readonly string[];
  readonly nextStep: NextStep | null;
  readonly example: ToolExample;
  /** State field → short fragment key. `v` is reserved for the format version. */
  readonly stateKeys: Readonly<Record<string, string>>;
  /** State fields left out of share links unless the user opts in. */
  readonly sensitiveKeys: readonly string[];
  readonly schema: { readonly howTo: boolean };
  /** `files` for tools that take files, `inputs` for calculators and generators. */
  readonly privacy: PrivacyId;
  readonly notice?: NoticeId;
  /** The 24 px glyph: a key of `TOOL_ICONS` in src/tools/icons.ts (Avelqor icon or Lucide fallback). */
  readonly icon: ToolIconName;
  /**
   * The supplied tool tile (two plates and a glyph, src/tool-icons). Without one, the
   * glyph on its category plate is the fallback.
   */
  readonly tile?: ToolTileName;
  /**
   * `wasm`: npm packages whose .wasm ships as a separate file. The license gate allows an LGPL
   * package only when it is listed here by a live tool and in LGPL_WASM_ALLOWLIST
   * (scripts/licenses.ts).
   */
  readonly needs: { readonly worker: boolean; readonly wasm: readonly string[] };
  /** Only when the island exceeds the 60 KB default, up to 120 KB, with a reason. */
  readonly jsBudget?: { readonly kb: number; readonly reason: string };
}
