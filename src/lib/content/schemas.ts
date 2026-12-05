import { z } from "astro/zod";
import { hasPlaceholder } from "./placeholders";

// Frontmatter schemas for the content collections. Kept out of
// src/content.config.ts so they run in Vitest without Astro's virtual modules.

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

const text = z.string().trim().min(1);

const baseFields = {
  title: text.max(60),
  description: text.min(110).max(160),
  h1: text,
  // Set by hand when the content materially changes (the byline's date).
  updated: z.coerce.date(),
};

const exampleValue = z.union([z.string(), z.number(), z.boolean()]);

// A labelled value of the worked example. Values come from placeholders, never
// typed numbers.
const exampleRow = z.object({
  label: text,
  value: text.refine(hasPlaceholder, "value must use a {{example.*}} or {{result.*}} placeholder"),
});
const exampleRows = z.array(exampleRow).min(1).max(8);

export const toolSchema = z.object({
  ...baseFields,
  // One sentence under the h1 that states what the tool produces.
  subtitle: text.max(140),
  primaryKeyword: text,
  directAnswer: text.refine((value) => {
    const words = wordCount(value);
    return words >= 40 && words <= 70;
  }, "directAnswer must be 40–70 words"),
  // Inputs only: results are computed at build time from the tool's logic.ts.
  example: z
    .record(z.string(), z.union([exampleValue, z.array(exampleValue)]))
    .refine((inputs) => Object.keys(inputs).length > 0, "example needs at least one input"),
  // What the worked example section lists, filled from `example` and the computed result.
  workedExample: z.object({ inputs: exampleRows, results: exampleRows }),
  faq: z
    .array(z.object({ q: text, a: text }))
    .min(4)
    .max(8),
  howTo: z.array(text).min(2).optional(),
  // Size presets of the image resizer: stable, well-known sizes only, each with the
  // official spec it comes from and the date that spec was last checked.
  presets: z
    .array(
      z.object({
        label: text.max(24),
        width: z.number().int().min(1).max(30_000),
        height: z.number().int().min(1).max(30_000),
        source: z.url(),
        reviewed: z.coerce.date(),
      }),
    )
    .min(1)
    .max(6)
    .optional(),
});

/** Frontmatter of a tool page, as ToolLayout receives it. */
export type ToolData = z.output<typeof toolSchema>;

export const categorySchema = z.object(baseFields);

/** Frontmatter of a hub page, as HubLayout receives it; the body is the hub's intro. */
export type CategoryData = z.output<typeof categorySchema>;

// Text pages (About, Who built this, Contact, Privacy, Terms, Methodology, Cookies) share one
// document template: an "In short" summary, prose and the last-updated date.
// A draft is rendered only by the dev server, for copy review; production builds
// skip it, and nothing links to it (no link to an unpublished page).
export const pageSchema = z.object({
  ...baseFields,
  // The "In short" box under the h1.
  summary: text.max(400),
  draft: z.boolean(),
});

/** Frontmatter of a text page. */
export type PageData = z.output<typeof pageSchema>;

/** Article tags: a closed list, so the tag filter and the labels stay in step. */
export const ARTICLE_TAGS = ["guide", "explainer"] as const;

// Blog articles. Published only with reviewed content: no invented
// biography, reviewers, sources or articles. A draft never builds in production.
export const articleSchema = z.object({
  ...baseFields,
  // The standfirst under the h1, also the card summary on the blog index.
  summary: text.max(240),
  tag: z.enum(ARTICLE_TAGS),
  published: z.coerce.date(),
  keyPoints: z.array(text).min(2).max(5),
  sources: z.array(z.object({ title: text, url: z.url(), publisher: text.optional() })).default([]),
  // A tool used in the article: its card shows only while the tool is live (RelatedToolCard).
  relatedTool: text.optional(),
  faq: z.array(z.object({ q: text, a: text })).default([]),
  draft: z.boolean(),
});

/** Frontmatter of an article. */
export type ArticleData = z.output<typeof articleSchema>;
