// Theme bootstrap contract: the inline script, its CSP hash and the stored-theme key.
// - Storage key `avelqor-theme` in localStorage; values "light" or "dark"; no value means System.
// - The early head script below sets or removes `data-theme` on <html> before first paint, inside
//   try/catch, so blocked storage leaves the page on the OS setting without an error.
// - Its exact text is fixed: the CSP lists its SHA-256 (THEME_SCRIPT_HASH in public/_headers),
//   and tests/unit/theme.test.ts fails when the two differ. Any edit changes the hash.

export const THEME_STORAGE_KEY = "avelqor-theme";

export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** The inline script BaseLayout puts first in <head>. Do not reformat: its hash is in the CSP. */
export const THEME_SCRIPT =
  'try{var t=localStorage.getItem("avelqor-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);else document.documentElement.removeAttribute("data-theme")}catch(e){}';

/** CSP source for THEME_SCRIPT: `'sha256-<base64>'` of its exact UTF-8 text. */
export const THEME_SCRIPT_HASH = "'sha256-NTHoGE/C8J+qe09ri+or7YUJfYxLoFDYuoNUczas1Vs='";
