import { describe, expect, it } from "vitest";
import { articlePath, paginate, readingMinutes } from ".";

describe("blog helpers", () => {
  it("builds English-slug article paths in every locale", () => {
    expect(articlePath("photo-metadata", "en")).toBe("/blog/photo-metadata/");
    expect(articlePath("photo-metadata", "ar")).toBe("/ar/blog/photo-metadata/");
    expect(() => articlePath("Photo Metadata", "en")).toThrow(/kebab-case/);
  });

  it("counts reading time from words, at least one minute", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("word ".repeat(200))).toBe(1);
    expect(readingMinutes("word ".repeat(201))).toBe(2);
    expect(readingMinutes("[a link](https://example.com/very/long/path) ## heading")).toBe(1);
  });

  it("paginates and always returns one page", () => {
    expect(paginate([], 2)).toEqual([[]]);
    expect(paginate([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});
