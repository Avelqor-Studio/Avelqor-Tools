// Tool page sections, in page order. ToolLayout renders them in this order, each in a
// `data-section` wrapper; tests/e2e/dev-tool-layout.spec.ts checks the rendered order against it.
export const TOOL_SECTIONS = [
  "breadcrumb", // 1
  "heading", // 2: h1 and subtitle
  "tool", // 3 and 4: the island, which holds the result (default slot)
  "privacy", // 5: not for file tools, whose Dropzone holds the on-device line
  "notice", // 5: the YMYL notice, under the privacy line, only for tools that have one
  "next-step", // 6
  "ad", // 7
  "direct-answer", // 8
  "how-it-works", // 9: the content body
  "worked-example", // 10
  "faq", // 11
  "related", // 12
  "byline", // 13
] as const;

/**
 * Sections filled through a named ToolLayout slot. ToolLayout renders a slot's wrapper only when
 * its output is not empty, so an unfilled slot leaves no markup and reserves no space.
 */
export const TOOL_SLOTS = [
  "next-step",
  "ad",
  "how-it-works",
  "worked-example",
  "faq",
  "related",
] as const satisfies readonly (typeof TOOL_SECTIONS)[number][];

export type ToolSlot = (typeof TOOL_SLOTS)[number];
