import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  arabicLists,
  arUiStringFiles,
  lintContentDir,
  lintFaqOverlap,
  lintFiles,
  lintLayout,
  lintText,
  lintToolPage,
  lintToolPages,
  lintUiStrings,
  UI_STRING_FILES,
} from "./content-lint.ts";

const fixture = (name: string) => `scripts/fixtures/content-lint/${name}.md`;
const rules = (text: string) => lintText(text, "test.md").map((issue) => issue.rule);

describe("fixtures", () => {
  it("passes the valid fixture", () => {
    expect(lintFiles([fixture("valid")])).toEqual([]);
  });

  it("fails the banned-phrase fixture with its position", () => {
    expect(lintFiles([fixture("banned-phrase")])).toEqual([
      {
        file: fixture("banned-phrase"),
        line: 5,
        column: 15,
        rule: "banned-phrase",
        message: 'banned phrase "Effortlessly"',
      },
    ]);
  });

  it("fails the bad-name fixture", () => {
    expect(lintFiles([fixture("bad-name")]).map((issue) => issue.rule)).toEqual(["author-name"]);
  });

  it("fails the bad-placeholder fixture", () => {
    expect(lintFiles([fixture("bad-placeholder")]).map((issue) => issue.rule)).toEqual([
      "placeholder",
    ]);
  });
});

describe("banned phrases", () => {
  it.each([
    "In today's fast-paced world, files are big.",
    "In today’s fast paced world, files are big.",
    "Unlock the power of compounding.",
    "It works seamlessly.",
    "Elevate your savings.",
    "This elevates your photos.",
    "Look no further.",
    "Whether you're a student or a retiree, it helps.",
    "Whether you’re an investor\nor a saver, it helps.",
    "Whether you are a novice or an expert.",
    "It will revolutionise budgeting.",
    "A real game-changer.",
    "Game changing results.",
    "EFFORTLESSLY fast.",
  ])("flags %j", (text) => {
    expect(rules(text)).toEqual(["banned-phrase"]);
  });

  it.each([
    "Enter the elevation in metres.",
    "Whether you save monthly or yearly, the formula is the same.",
    "Whether you're a saver. Or a spender.",
    "The seams of the image stay sharp.",
  ])("allows %j", (text) => {
    expect(rules(text)).toEqual([]);
  });
});

describe("author name: exact spelling", () => {
  it("allows the exact name", () => {
    expect(rules("By Suliaman İbrahim · Updated")).toEqual([]);
  });

  it.each([
    "Suliaman Ibrahim",
    "suliaman ibrahim",
    "SULIAMAN İBRAHİM",
    "Sulıaman İbrahim",
    "Suliaman İbrahım",
    "Suliaman  İbrahim",
    "Süleyman İbrahim",
    "Suleyman Ibrahim",
    "Süleyman Ibrahim",
    "Suleyman İbrahim",
    "süleyman ibrahim",
    "SÜLEYMAN İBRAHİM",
    "Süleyman İbrahım",
    "Süleyman İbrahim",
    "Süleyman  İbrahim",
  ])("flags %j", (name) => {
    expect(rules(`By ${name}.`)).toEqual(["author-name"]);
  });
});

describe("US spelling", () => {
  const british = (text: string) =>
    lintText(text, "test.md")
      .filter((issue) => issue.rule === "spelling")
      .map((issue) => issue.message.match(/"([^"]+)"/)?.[1]);

  it("flags common British forms in any case and inflection", () => {
    expect(
      british(
        "Colour and colours, a favourite, odd behaviour, a licence, organise, Recognised, " +
          "summarising, prioritisation, analyse, the centre, a catalogue, grey, cancelled, cancelling.",
      ),
    ).toEqual([
      "Colour",
      "colours",
      "favourite",
      "behaviour",
      "licence",
      "organise",
      "Recognised",
      "summarising",
      "prioritisation",
      "analyse",
      "centre",
      "catalogue",
      "grey",
      "cancelled",
      "cancelling",
    ]);
  });

  it("leaves web addresses alone", () => {
    expect(
      british(
        "[OGL](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/), " +
          "<https://example.org/colour> and a licence.",
      ),
    ).toEqual(["licence"]);
  });

  it("allows the US forms and words that only look British", () => {
    expect(
      british(
        "Color, favorite, behavior, license, organize, recognized, analyze, center, catalog, " +
          "gray, canceled, cancellation, analyses, analysis, emphasis, promise, advertise, " +
          "exercise, surprise, otherwise, comprise, enterprise, expertise, raised, noise.",
      ),
    ).toEqual([]);
  });

  it("lints UI string values, not their keys, and names the key", () => {
    const dir = mkdtempSync(join(tmpdir(), "ui-strings-"));
    const file = join(dir, "ui.en.json");
    writeFileSync(
      file,
      `{
  "note.colourSpace": "Unusual color space.",
  "kept": "Kept: colour profile."
}
`,
    );
    try {
      const issues = lintUiStrings(file);
      expect(issues.map(({ line, rule, message }) => ({ line, rule, message }))).toEqual([
        {
          line: 3,
          rule: "spelling",
          message: 'kept: British spelling "colour": the site is US English (color)',
        },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes the repo's English UI strings, server-only and deferred ones included", () => {
    expect(UI_STRING_FILES.flatMap((path) => lintUiStrings(path))).toEqual([]);
  });
});

describe("placeholders", () => {
  it.each(["{{result.finalBalance}}", "{{ result.schedule.lastYear }}", "{{example.principal}}"])(
    "allows %j",
    (text) => {
      expect(rules(text)).toEqual([]);
    },
  );

  it.each([
    "{{result.finalBalance 16,470.09}}",
    "{{16470}}",
    "{{result.year10}}",
    "{{ result.total = 1000 }}",
  ])("flags the number in %j", (text) => {
    const [issue] = lintText(text, "test.md");
    expect(issue?.message).toMatch(/hand-typed number/);
  });

  it.each(["{{total}}", "{{result}}", "{{result.total | currency}}", "{{}}"])(
    "flags the malformed %j",
    (text) => {
      const [issue] = lintText(text, "test.md");
      expect(issue?.message).toMatch(/must be \{\{result/);
    },
  );

  it("flags an unclosed placeholder", () => {
    expect(rules("Balance: {{result.total and more")).toEqual(["placeholder"]);
  });
});

describe("layout", () => {
  it.each(["tools/compound-interest/en.md", "categories/finance/es.md", "pages/about/fr.md"])(
    "allows %j",
    (path) => {
      expect(lintLayout(path, path)).toEqual([]);
    },
  );

  it.each([
    "tools/compound-interest.md",
    "blog/post/en.md",
    "tools/Compound_Interest/en.md",
    "tools/compound-interest/it.md",
    "tools/compound-interest/en.mdx",
    "tools/compound-interest/notes/en.md",
  ])("flags %j", (path) => {
    expect(lintLayout(path, path).map((issue) => issue.rule)).toEqual(["layout"]);
  });
});

describe("lintContentDir", () => {
  let root = "";

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };

  it("checks layout and text of every file under the root", () => {
    root = mkdtempSync(join(tmpdir(), "content-lint-"));
    write("tools/image-resizer/en.md", "Resize photos.");
    write("tools/image-resizer/xx.md", "Resize photos seamlessly.");
    write("pages/about/notes.txt", "Notes.");

    const { files, issues } = lintContentDir(root);
    expect(files).toBe(3);
    expect(issues.map(({ file, rule }) => [file.slice(root.length + 1), rule])).toEqual([
      ["pages/about/notes.txt", "layout"],
      ["tools/image-resizer/xx.md", "layout"],
      ["tools/image-resizer/xx.md", "banned-phrase"],
    ]);
  });

  it("returns no issues for a missing root", () => {
    root = join(tmpdir(), "content-lint-missing");
    expect(lintContentDir(root)).toEqual({ files: 0, issues: [] });
  });
});

describe("faq-overlap", () => {
  let root = "";

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const page = (path: string, ...questions: string[]) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    const faq = questions.map((q) => `  - q: "${q}"\n    a: "Answer."`).join("\n");
    writeFileSync(join(root, path), `---\nfaq:\n${faq}\n---\nBody.\n`);
  };

  it("flags a question that two tool pages share, ignoring case", () => {
    root = mkdtempSync(join(tmpdir(), "faq-overlap-"));
    page("tools/a/en.md", "Do QR codes expire?", "Is there a limit?");
    page("tools/b/en.md", "Will my code expire?", "do qr codes EXPIRE?");
    const issues = lintFaqOverlap(root);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ rule: "faq-overlap", line: 5 });
    expect(issues[0]?.file).toContain("tools/b/en.md");
  });

  it("reads single-quoted and unquoted questions too", () => {
    root = mkdtempSync(join(tmpdir(), "faq-overlap-"));
    const raw = (path: string, ...lines: string[]) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), ["---", "faq:", ...lines, "---", ""].join("\n"));
    };
    raw(
      "tools/a/en.md",
      "  - q: Do QR codes expire?",
      "    a: x",
      "  - q: 'Isn''t it free?'",
      "    a: x",
    );
    raw("tools/b/en.md", '  - q: "do qr codes expire?"', "    a: x");
    raw("tools/c/en.md", "  - q: 'ISN''T IT FREE?'", "    a: x");
    const issues = lintFaqOverlap(root);
    expect(issues.map((issue) => issue.file.split("/").at(-2))).toEqual(["b", "c"]);
  });

  it("passes when every question is its own", () => {
    root = mkdtempSync(join(tmpdir(), "faq-overlap-"));
    page("tools/a/en.md", "One?", "Two?");
    page("tools/b/en.md", "Three?");
    expect(lintFaqOverlap(root)).toEqual([]);
  });
});

describe("tool page rules", () => {
  const page = (over: { keyword?: string; answer?: string; faq?: string[]; body?: string } = {}) =>
    [
      "---",
      `primaryKeyword: "${over.keyword ?? "qr code generator"}"`,
      `directAnswer: "${over.answer ?? "A QR code generator turns text into a scannable square."}"`,
      "faq:",
      ...(over.faq ?? ["Is it free?", "How big can it be?"]).flatMap((q) => [
        `  - q: "${q}"`,
        '    a: "Yes."',
      ]),
      "---",
      over.body ?? "## How it works\n\nText.\n",
    ].join("\n");
  const messages = (text: string, category?: string) =>
    lintToolPage(text, "t.md", category).map((issue) => issue.message);

  it("passes a page that follows the rules", () => {
    expect(messages(page())).toEqual([]);
  });

  it("fails an FAQ question without a question mark, with its line", () => {
    const issues = lintToolPage(page({ faq: ["Is it free?", "How big can it be"] }), "t.md");
    expect(issues).toEqual([
      expect.objectContaining({
        rule: "tool-page",
        line: 7,
        message: expect.stringMatching(/end with/),
      }),
    ]);
  });

  it("fails a primaryKeyword word missing from directAnswer, and ignores case and punctuation", () => {
    expect(messages(page({ answer: "A QR-code Maker turns text into a square." }))).toEqual([
      expect.stringMatching(/missing: generator/),
    ]);
    expect(messages(page({ answer: "This Generator makes a QR code: scan it." }))).toEqual([]);
  });

  it("fails a partial word: keyword words match whole words", () => {
    expect(messages(page({ answer: "A QR code generators page for text and links." }))).toEqual([
      expect.stringMatching(/missing: generator/),
    ]);
  });

  it("requires ## Sources with an https link on finance tools only", () => {
    expect(messages(page(), "finance")).toEqual([expect.stringMatching(/needs a ## Sources/)]);
    expect(messages(page({ body: "## Sources\n\nNo links here.\n" }), "finance")).toEqual([
      expect.stringMatching(/at least one https link/),
    ]);
    expect(
      messages(page({ body: "## Sources\n\n- [Doc](http://example.com)\n" }), "finance"),
    ).toEqual([expect.stringMatching(/at least one https link/)]);
    expect(
      messages(
        page({ body: "## Sources\n\n- [Doc](https://example.com/a)\n\n## Privacy\n" }),
        "finance",
      ),
    ).toEqual([]);
    expect(messages(page({ body: "## Privacy\n\nSee https://example.com\n" }), "finance")).toEqual([
      expect.stringMatching(/needs a ## Sources/),
    ]);
    expect(messages(page(), "qr")).toEqual([]);
  });

  it("passes the repo's tool pages", () => {
    expect(lintToolPages()).toEqual([]);
  });
});

describe("Arabic rules", () => {
  const ARABIC = "scripts/fixtures/content-lint/arabic";
  const page = (name: string) => `${ARABIC}/tools/${name}/ar.md`;
  const pageRules = (name: string) =>
    lintToolPages(ARABIC, `${ARABIC}/no-tools`)
      .filter((issue) => issue.file === page(name))
      .map((issue) => issue.message);
  const lists = { allowed: arabicLists().allowed, banned: ["عبارة ممنوعة"] };

  it("passes the valid fixture: brand, currency codes, URLs, code, placeholders and the name", () => {
    expect(lintFiles([page("valid")], lists)).toEqual([]);
    expect(pageRules("valid")).toEqual([]);
    expect(lintUiStrings(`${ARABIC}/ui-valid/ui.ar.json`, lists)).toEqual([]);
  });

  it("fails an Arabic FAQ question that ends with the Latin question mark", () => {
    expect(pageRules("question-mark")).toEqual([expect.stringMatching(/must end with "؟"/)]);
  });

  it("keeps the Latin question mark for English pages", () => {
    const english = [
      "---",
      'primaryKeyword: "a"',
      'directAnswer: "a"',
      "faq:",
      '  - q: "Why؟"',
      "---",
    ];
    expect(lintToolPage(english.join("\n"), "en.md").map((issue) => issue.message)).toEqual([
      expect.stringMatching(/must end with "\?"/),
    ]);
  });

  it("matches primaryKeyword words whole: a prefixed form (بـ, الـ) is another word", () => {
    expect(pageRules("prefixed-keyword")).toEqual([expect.stringMatching(/missing: حاسبة$/)]);
    const vowelled = ["---", 'primaryKeyword: "حَاسِبَة"', 'directAnswer: "هذه حَاسِبَة."', "---"];
    expect(lintToolPage(vowelled.join("\n"), "ar.md", undefined, "ar")).toEqual([]);
  });

  it("asks finance pages for an Arabic sources section", () => {
    const text = ["---", 'primaryKeyword: "أ"', 'directAnswer: "أ"', "---", "", "## Sources", ""];
    const issues = lintToolPage(
      `${text.join("\n")}\nhttps://a.example/\n`,
      "ar.md",
      "finance",
      "ar",
    );
    expect(issues.map((issue) => issue.message)).toEqual([
      "finance tool needs a ## المصادر section",
    ]);
  });

  it("fails leftover English in an Arabic page and an Arabic UI file, with its position", () => {
    expect(lintFiles([page("leftover-english")], lists)).toEqual([
      expect.objectContaining({ rule: "leftover-english", line: 10, column: 20 }),
    ]);
    expect(lintUiStrings(`${ARABIC}/ui-leftover/ui.ar.json`, lists)).toEqual([
      expect.objectContaining({
        rule: "leftover-english",
        line: 3,
        message: expect.stringMatching(/^fixture\.b: Latin-script word "Download"/),
      }),
    ]);
  });

  it("fails a phrase of the Arabic banned list, which starts empty", () => {
    expect(arabicLists().banned).toEqual([]);
    expect(lintFiles([page("banned-phrase")], lists).map((issue) => issue.rule)).toEqual([
      "banned-phrase",
    ]);
    expect(lintFiles([page("banned-phrase")], { ...lists, banned: [] })).toEqual([]);
  });

  it("allows the brand, the Latin terms kept as written and currency codes only", () => {
    const { allowed } = arabicLists();
    expect(allowed.slice(0, 2)).toEqual(["Avelqor Tools", "Avelqor"]);
    // the Arabic style guide's list of Latin terms kept as written.
    const kept = ["APR", "CSV", "Excel", "PDF", "PMT", "PNG", "QR", "WebP", "YYYY-MM-DD"];
    // Vendor and standard names, written as their owners write them in Arabic (glossary D8).
    const vendors = ["Chrome", "Edge", "Google", "Microsoft", "ISO", "SIX"];
    // The Business pages: "markup" once per page, the sources' publishers.
    const business = ["markup", "OpenStax", "Rice University", "Business Queensland", "BDC", "SBA"];
    // The ROI and compound interest pages: ROI at its first mention, FV, the SEC's site.
    const finance = ["ROI", "FV", "Investor.gov"];
    // The VAT page: VAT at its first mention, the rate sources' sites and short names.
    const vat = ["VAT", "Your Europe", "GOV.UK", "ESTV", "TEDB", "Skatteetaten", "Skatturinn"];
    kept.push(...vendors, ...business, ...finance, ...vat);
    expect(allowed.slice(2, 2 + kept.length)).toEqual(kept);
    expect(allowed.slice(2 + kept.length).every((entry) => /^[A-Z]{3}$/.test(entry))).toBe(true);
    expect(allowed).toContain("SAR");
  });

  it("asks an Arabic finance page for the sources heading in logical order", () => {
    // «المصادر» as stored: alef, lam, meem, sad, alef, dal, reh. A copy that a terminal showed
    // reversed would hold the letters backwards and fail.
    const heading = String.fromCodePoint(0x627, 0x644, 0x645, 0x635, 0x627, 0x62f, 0x631);
    const page = (title: string) =>
      `---
primaryKeyword: "a"
directAnswer: "a"
---

## ${title}

- [x](https://example.com)
`;
    expect(lintToolPage(page(heading), "ar.md", "finance", "ar")).toEqual([]);
    const reversed = [...heading].reverse().join("");
    expect(lintToolPage(page(reversed), "ar.md", "finance", "ar")).toHaveLength(1);
  });

  it("lints every per-tool English UI file and each Arabic one that exists", () => {
    expect(UI_STRING_FILES).toEqual(
      expect.arrayContaining(["src/i18n/ui.inflation.en.json", "src/i18n/ui.breakeven.en.json"]),
    );
    expect(arUiStringFiles().toSorted()).toEqual([
      "src/i18n/ui.ar.json",
      "src/i18n/ui.breakeven.ar.json",
      "src/i18n/ui.margin.ar.json",
      "src/i18n/ui.roi.ar.json",
      "src/i18n/ui.server.ar.json",
      "src/i18n/ui.vat.ar.json",
    ]);
    expect(arUiStringFiles(`${ARABIC}/ui-valid`)).toEqual([`${ARABIC}/ui-valid/ui.ar.json`]);
  });
});
