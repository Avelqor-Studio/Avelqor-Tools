// svelte-check type-checks .ts files without Astro's language service, so a test that imports an
// .astro component (Astro container API) needs this fallback. `astro check` resolves the import
// to the real component and its Props instead.
declare module "*.astro" {
  const Component: import("astro/runtime/server/index.js").AstroComponentFactory;
  export default Component;
}
