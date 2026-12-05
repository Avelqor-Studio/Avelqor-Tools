// Umami tag. An external `defer` script: it adds no byte to a page's initial JS
// bundle and never blocks rendering. Only a production build with SITE_LIVE=true (the
// Cloudflare Pages production environment) gets it, so astro dev, local builds, previews and e2e
// never load it. `data-domains` stops events on any other host (pages.dev, localhost), and the
// query and the `#` part are stripped from every URL it reports: share links keep tool inputs there.
import { UMAMI } from "../../config/site";

interface Build {
  /** `import.meta.env.PROD`. */
  readonly prod: boolean;
  /** `process.env.SITE_LIVE` at build time. */
  readonly siteLive: string | undefined;
}

/** The Umami `<script>` attributes for this build, or null when it must not load. */
export function umamiAttributes(build: Build): Readonly<Record<string, string>> | null {
  if (!build.prod || build.siteLive !== "true") return null;
  return {
    src: UMAMI.src,
    "data-website-id": UMAMI.websiteId,
    "data-domains": UMAMI.host,
    "data-exclude-search": "true",
    "data-exclude-hash": "true",
  };
}
