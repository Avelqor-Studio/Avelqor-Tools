// Which install route a browser has. Pure, so it is unit-tested with real user agents.
// - "menu": a Chromium browser. It installs through its own prompt (beforeinstallprompt, handled
//   by app-actions.ts), and the button shows only while that prompt is held; the steps for
//   its menu are the fallback when the prompt cannot be shown.
// - "ios": every browser on iPhone and iPad, via Share, Add to Home Screen.
// - "mac": Safari 17 or later on a Mac, via File, Add to Dock.
// - null: no install route a page can describe (Firefox desktop, older Safari), or an app's
//   in-app browser, which cannot install a site; so no button.

export type InstallPlatform = "ios" | "mac" | "menu";

/**
 * An app's in-app browser: an Android WebView ("; wv)"), an iOS web view without Safari's
 * token, or Facebook, Instagram and Line, whose views may carry Chrome's or Safari's tokens.
 */
export function inAppBrowser(userAgent: string, touchPoints = 0): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  return (
    /FBAN|FBAV|Instagram|\bLine\//.test(userAgent) ||
    (/Android/.test(userAgent) && /; wv\)/.test(userAgent)) ||
    (ios && !/Safari\//.test(userAgent))
  );
}

export function installPlatform(userAgent: string, touchPoints = 0): InstallPlatform | null {
  const ua = userAgent;
  if (inAppBrowser(ua, touchPoints)) return null;
  const iPadOnMac = /Macintosh/.test(ua) && touchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOnMac) return "ios";
  if (/Android/.test(ua) && /Firefox\//.test(ua)) return null;
  if (/Chrome\/|Chromium\/|Edg\/|SamsungBrowser\/|OPR\//.test(ua)) return "menu";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) {
    const version = /Version\/(\d+)/.exec(ua);
    return version && Number(version[1]) >= 17 ? "mac" : null;
  }
  return null;
}
