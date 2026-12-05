// Dev-only sample article for the article fixtures: labelled "Sample article", never in the
// content collection, never built. Copy is illustrative, not approved; dates are fixed so
// screenshots stay comparable.
import type { TocHeading } from "../../../components/content/toc";
import type { ArticleSummary } from "../../../lib/blog";
import { type ArticleData, articleSchema } from "../../../lib/content/schemas";

const DATE = new Date("2026-11-08T00:00:00Z");

const TEXT = {
  en: {
    title: "What photo metadata reveals, and how to check it",
    summary:
      "Most photos carry hidden details such as the date, the camera and sometimes the place. Here is what is stored and how to see it.",
    keyPoints: [
      "Photos often store the date, the camera model and its settings.",
      "Phone photos can include the exact location.",
      "You can check and remove these details before sharing.",
    ],
    faq: [
      {
        q: "Does every photo have metadata?",
        a: "Most photos from cameras and phones do. Screenshots and edited images often carry less.",
      },
      {
        q: "Is removing metadata the same as editing the photo?",
        a: "No. The pixels stay the same; only the stored details are removed.",
      },
    ],
    headings: [
      { depth: 2, slug: "what-metadata-is", text: "What metadata is" },
      { depth: 2, slug: "what-a-photo-records", text: "What a photo records" },
      { depth: 2, slug: "how-to-check-a-photo", text: "How to check a photo" },
    ],
    others: [
      { title: "How compound interest grows over ten years", tag: "explainer" as const },
      { title: "Choosing an image size for the web", tag: "guide" as const },
    ],
  },
  ar: {
    title: "ما الذي تكشفه بيانات الصورة الوصفية، وكيف تتحقق منها",
    summary:
      "تحمل معظم الصور تفاصيل مخفية مثل التاريخ والكاميرا وأحيانًا المكان. إليك ما يُخزَّن وكيف تراه.",
    keyPoints: [
      "تخزّن الصور غالبًا التاريخ وطراز الكاميرا وإعداداتها.",
      "قد تتضمن صور الهاتف الموقع الدقيق.",
      "يمكنك التحقق من هذه التفاصيل وإزالتها قبل المشاركة.",
    ],
    faq: [
      {
        q: "هل لكل صورة بيانات وصفية؟",
        a: "معظم صور الكاميرات والهواتف لها بيانات وصفية. لقطات الشاشة والصور المعدّلة تحمل غالبًا أقل.",
      },
      {
        q: "هل إزالة البيانات الوصفية مثل تعديل الصورة؟",
        a: "لا. تبقى البكسلات كما هي، وتُزال التفاصيل المخزّنة فقط.",
      },
    ],
    headings: [
      { depth: 2, slug: "what-metadata-is", text: "ما البيانات الوصفية" },
      { depth: 2, slug: "what-a-photo-records", text: "ما الذي تسجّله الصورة" },
      { depth: 2, slug: "how-to-check-a-photo", text: "كيف تتحقق من صورة" },
    ],
    others: [
      { title: "كيف تنمو الفائدة المركّبة خلال عشر سنوات", tag: "explainer" as const },
      { title: "اختيار حجم الصورة للويب", tag: "guide" as const },
    ],
  },
} as const;

export function sampleArticleData(locale: "en" | "ar"): ArticleData {
  const text = TEXT[locale];
  return articleSchema.parse({
    title: "Sample article (dev fixture)",
    description:
      "A sample article for the development fixture of the article template. It is not published and its copy is not approved.",
    h1: text.title,
    summary: text.summary,
    tag: "guide",
    published: DATE,
    updated: DATE,
    keyPoints: text.keyPoints,
    faq: text.faq,
    relatedTool: "sample-tool-1",
    draft: true,
  });
}

export function sampleHeadings(locale: "en" | "ar"): readonly TocHeading[] {
  return TEXT[locale].headings;
}

export function sampleArticle(locale: "en" | "ar"): ArticleSummary {
  return {
    id: "sample-article",
    path: `${locale === "ar" ? "/ar" : ""}/dev/fixtures/article/${locale}/`,
    title: TEXT[locale].title,
    summary: TEXT[locale].summary,
    tag: "guide",
    published: DATE,
    updated: DATE,
    readingMinutes: 6,
    sample: true,
  };
}

/** Three labelled sample cards for the Home "From the blog" section. */
export function sampleArticles(locale: "en" | "ar"): ArticleSummary[] {
  return [
    sampleArticle(locale),
    ...TEXT[locale].others.map((other, index) => ({
      ...sampleArticle(locale),
      id: `sample-article-${index + 2}`,
      title: other.title,
      tag: other.tag,
    })),
  ];
}
