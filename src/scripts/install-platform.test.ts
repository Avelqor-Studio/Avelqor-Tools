import { describe, expect, it } from "vitest";
import { inAppBrowser, installPlatform } from "./install-platform";
import { shareUrl } from "./share-url";

const UA = {
  chromeWin:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  edgeWin:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
  firefoxWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
  firefoxAndroid: "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chromeIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1",
  safariIpadDesktopMode:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  safari17Mac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  safari16Mac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15",
  chromeMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  // In-app browsers.
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36",
  facebookAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/485.0.0.62.79;]",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 352.0.0.38.100 Android (34/14; 420dpi; 1080x2400; Google; Pixel 8; shiba; shiba; en_US; 650201467)",
  facebookIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/485.0.0.40.104;FBBV/656066880;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/80]",
  instagramIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 352.0.0.21.88 (iPhone15,2; iOS 17_5; en_US; en; scale=3.00; 1179x2556; 649917380)",
  lineIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 Line/14.12.0",
  lineAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Line/14.12.1/IAB",
  iosAppView:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
};

describe("installPlatform", () => {
  it.each([
    ["Chrome on Windows", UA.chromeWin, 0, "menu"],
    ["Edge", UA.edgeWin, 0, "menu"],
    ["Chrome on Android", UA.chromeAndroid, 5, "menu"],
    ["Samsung Internet", UA.samsung, 5, "menu"],
    ["Chrome on a Mac", UA.chromeMac, 0, "menu"],
    ["Safari on iPhone", UA.safariIphone, 5, "ios"],
    ["Chrome on iPhone", UA.chromeIphone, 5, "ios"],
    ["iPad in desktop mode", UA.safariIpadDesktopMode, 5, "ios"],
    ["Safari 17 on a Mac", UA.safari17Mac, 0, "mac"],
    ["Safari 16 on a Mac", UA.safari16Mac, 0, null],
    ["Firefox on Windows", UA.firefoxWin, 0, null],
    ["Firefox on Android", UA.firefoxAndroid, 5, null],
    ["an Android WebView", UA.androidWebView, 5, null],
    ["Facebook on Android", UA.facebookAndroid, 5, null],
    ["Instagram on Android", UA.instagramAndroid, 5, null],
    ["Line on Android", UA.lineAndroid, 5, null],
    ["Facebook on iPhone", UA.facebookIphone, 5, null],
    ["Instagram on iPhone", UA.instagramIphone, 5, null],
    ["Line on iPhone (with a Safari token)", UA.lineIphone, 5, null],
    ["an iOS app's web view without a Safari token", UA.iosAppView, 5, null],
  ])("%s", (_name, ua, touch, expected) => {
    expect(installPlatform(ua, touch)).toBe(expected);
  });
});

describe("inAppBrowser", () => {
  it("flags in-app browsers, even ones that look like Chrome or Safari", () => {
    for (const ua of [
      UA.androidWebView,
      UA.facebookAndroid,
      UA.instagramAndroid,
      UA.lineAndroid,
      UA.facebookIphone,
      UA.instagramIphone,
      UA.lineIphone,
      UA.iosAppView,
    ]) {
      expect(inAppBrowser(ua, 5), ua).toBe(true);
    }
  });

  it("leaves real browsers alone", () => {
    for (const ua of [
      UA.chromeAndroid,
      UA.samsung,
      UA.safariIphone,
      UA.chromeIphone,
      UA.chromeWin,
    ]) {
      expect(inAppBrowser(ua, 5), ua).toBe(false);
    }
    expect(inAppBrowser(UA.safari17Mac, 0)).toBe(false);
  });
});

describe("shareUrl", () => {
  it("drops the fragment and keeps the path and query", () => {
    expect(shareUrl("https://tools.avelqor.com/loan/?x=1#a=b&c=d")).toBe(
      "https://tools.avelqor.com/loan/?x=1",
    );
  });

  it("leaves a plain address unchanged", () => {
    expect(shareUrl("https://tools.avelqor.com/")).toBe("https://tools.avelqor.com/");
  });
});
