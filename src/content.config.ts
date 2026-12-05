import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { articleSchema, categorySchema, pageSchema, toolSchema } from "./lib/content/schemas";

// One folder per id, one file per locale: src/content/<collection>/<id>/<locale>.md.
// Entry ids are "<id>/<locale>". scripts/content-lint.ts checks the folder and file names.
const tools = defineCollection({
  loader: glob({ pattern: "*/*.md", base: "./src/content/tools" }),
  schema: toolSchema,
});

const categories = defineCollection({
  loader: glob({ pattern: "*/*.md", base: "./src/content/categories" }),
  schema: categorySchema,
});

const pages = defineCollection({
  loader: glob({ pattern: "*/*.md", base: "./src/content/pages" }),
  schema: pageSchema,
});

// Blog articles: src/content/articles/<id>/<locale>.md. None is published yet.
const articles = defineCollection({
  loader: glob({ pattern: "*/*.md", base: "./src/content/articles" }),
  schema: articleSchema,
});

export const collections = { tools, categories, pages, articles };
