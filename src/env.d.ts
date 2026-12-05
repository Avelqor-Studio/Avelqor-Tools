/// <reference types="astro/client" />

import "astro";

declare module "astro" {
  interface AstroClientDirectives {
    /** `client:load` after the cold start of `Intl` (src/scripts/warm-directive.ts). */
    "client:warm"?: boolean;
  }
}
