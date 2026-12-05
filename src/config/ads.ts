/**
 * Ad build flag, declared in astro.config.mjs `env.schema`: false unless the build
 * runs with ADS_ENABLED=true, and read at build time only, so no client code sees it. AdSlot
 * renders nothing while it is false.
 */
export { ADS_ENABLED } from "astro:env/server";
