import { readFileSync } from "node:fs";
import { FileImage, Lock, MapPinOff, Upload } from "lucide";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exifRemove } from "../../icons";
import Dropzone from "./Dropzone.svelte";
import {
  addedMessage,
  formatBytes,
  matchesAccept,
  onFirstIntent,
  rejectionMessage,
  type ScreenOptions,
  screenFiles,
  typeList,
} from "./dropzone";
import Icon from "./Icon.svelte";
import type { AnyIcon } from "./icon";

const file = (name: string, type = "", size = 10): File =>
  new File([new Uint8Array(size)], name, { type });
const names = (files: readonly { name: string }[]): string[] => files.map((f) => f.name);
const reasons = (screened: Awaited<ReturnType<typeof screenFiles>>) =>
  screened.rejected.map(({ file, reason }) => `${file.name}:${reason}`);

const images = [".png", ".JPG", ".jpeg", "image/png", "image/jpeg"];

describe("matchesAccept", () => {
  it("matches extensions case-insensitively", () => {
    expect(matchesAccept(file("photo.PNG"), images)).toBe(true);
    expect(matchesAccept(file("photo.jpg"), images)).toBe(true);
    expect(matchesAccept(file("archive.tar.gz"), [".tar.gz"])).toBe(true);
    expect(matchesAccept(file("photo.png.txt"), images)).toBe(false);
    expect(matchesAccept(file("png"), images)).toBe(false);
  });

  it("matches MIME types and wildcards case-insensitively", () => {
    expect(matchesAccept(file("upload", "IMAGE/PNG"), images)).toBe(true);
    expect(matchesAccept(file("upload", "image/heic"), ["image/*"])).toBe(true);
    expect(matchesAccept(file("upload", "image/heic"), [" Image/* "])).toBe(true);
    expect(matchesAccept(file("upload", "video/mp4"), ["image/*"])).toBe(false);
    expect(matchesAccept(file("upload", "image/gif"), images)).toBe(false);
  });

  it("accepts by extension when the browser reports no MIME type", () => {
    expect(matchesAccept(file("IMG_0001.HEIC", ""), [".heic", "image/heic"])).toBe(true);
    expect(matchesAccept(file("IMG_0001", ""), ["image/*"])).toBe(false);
  });

  it("accepts everything with an empty list", () => {
    expect(matchesAccept(file("anything.bin"), [])).toBe(true);
  });
});

describe("screenFiles", () => {
  it("accepts all files without options", async () => {
    const result = await screenFiles([file("a.png"), file("b.txt")]);
    expect(names(result.accepted)).toEqual(["a.png", "b.txt"]);
    expect(result.rejected).toEqual([]);
  });

  it("rejects by type, then size, then count, keeping input order", async () => {
    const result = await screenFiles(
      [
        file("a.png", "image/png", 10),
        file("b.gif", "image/gif", 10),
        file("c.png", "image/png", 101),
        file("d.jpg", "image/jpeg", 100),
        file("e.png", "image/png", 10),
        file("f.txt", "", 999),
      ],
      { accept: images, maxBytes: 100, maxFiles: 2 },
    );
    expect(names(result.accepted)).toEqual(["a.png", "d.jpg"]);
    expect(reasons(result)).toEqual(["b.gif:type", "c.png:size", "e.png:count", "f.txt:type"]);
  });

  it("counts only valid files against maxFiles", async () => {
    const result = await screenFiles([file("a.gif"), file("b.png"), file("c.png")], {
      accept: images,
      maxFiles: 1,
    });
    expect(names(result.accepted)).toEqual(["b.png"]);
    expect(reasons(result)).toEqual(["a.gif:type", "c.png:count"]);
  });

  it("runs the signature check only on files kept after type, size and count", async () => {
    const signature = vi.fn(async (f: File) => f.name !== "b.png");
    const result = await screenFiles(
      [file("a.png"), file("b.png"), file("big.png", "", 500), file("x.gif"), file("c.png")],
      { accept: images, maxBytes: 100, maxFiles: 2, signature },
    );
    expect(names(signature.mock.calls.map(([f]) => f))).toEqual(["a.png", "b.png"]);
    // b.png fails its signature; c.png, dropped for the count, does not take its place.
    expect(names(result.accepted)).toEqual(["a.png"]);
    expect(reasons(result)).toEqual([
      "b.png:signature",
      "big.png:size",
      "x.gif:type",
      "c.png:count",
    ]);
  });

  it("treats false, a throw and an empty string as a generic signature failure", async () => {
    const signature = async (f: File): Promise<boolean | string> => {
      if (f.name === "throws.png") throw new Error("unreadable");
      return f.name === "empty.png" ? "" : f.name === "ok.png";
    };
    const result = await screenFiles(
      [file("ok.png"), file("no.png"), file("throws.png"), file("empty.png")],
      {
        signature,
      },
    );
    expect(names(result.accepted)).toEqual(["ok.png"]);
    expect(result.rejected.map(({ reason, detail }) => [reason, detail])).toEqual([
      ["signature", undefined],
      ["signature", undefined],
      ["signature", undefined],
    ]);
  });

  it("keeps a specific message returned by the signature check", async () => {
    const result = await screenFiles([file("photo.heic")], {
      signature: async () => "This file is a PNG, not HEIC.",
    });
    expect(result.rejected).toEqual([
      { file: expect.any(File), reason: "signature", detail: "This file is a PNG, not HEIC." },
    ]);
  });
});

describe("messages", () => {
  const options: ScreenOptions = {
    accept: [".heic", ".HEIF", ".heic", "image/heic"],
    maxBytes: 20_000_000,
    maxFiles: 3,
  };

  it("lists the accepted extensions", () => {
    expect(typeList(options.accept ?? [], "en")).toBe("HEIC or HEIF");
    expect(typeList([".jpg", ".png", ".webp"], "en")).toBe("JPG, PNG or WEBP");
    expect(typeList(["image/*"], "en")).toBe("");
  });

  it("formats sizes in decimal units", () => {
    expect(formatBytes(512, "en")).toBe("512 bytes");
    expect(formatBytes(1_500, "en")).toBe("1.5 kB");
    expect(formatBytes(20_000_000, "en")).toBe("20 MB");
    expect(formatBytes(23_456_789, "en")).toBe("23.5 MB");
  });

  it("spells out bytes with plurals; kB and MB stay short", () => {
    const sizes = [0, 1, 2, 252, 999];
    const expected = {
      en: ["0 bytes", "1 byte", "2 bytes", "252 bytes", "999 bytes"],
      // CLDR's own spaces: a no-break space (U+00A0) in German "1 Byte" and in every French form.
      de: ["0 Byte", "1 Byte", "2 Byte", "252 Byte", "999 Byte"],
      fr: ["0 octet", "1 octet", "2 octets", "252 octets", "999 octets"],
    } as const;
    for (const locale of ["en", "de", "fr"] as const) {
      expect(sizes.map((size) => formatBytes(size, locale))).toEqual(expected[locale]);
    }
    expect(formatBytes(1_000, "en")).toBe("1 kB");
    expect(formatBytes(1_000_000, "en")).toBe("1 MB");
  });

  it("matches a freshly built formatter at the unit boundaries and in other locales", () => {
    const fresh = (locale: string, unit: string, value: number) =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit,
        unitDisplay: unit === "byte" ? "long" : "short",
        maximumFractionDigits: 1,
      }).format(value);
    for (const locale of ["en", "de", "fr"] as const) {
      expect(formatBytes(999, locale)).toBe(fresh(locale, "byte", 999));
      expect(formatBytes(1_000, locale)).toBe(fresh(locale, "kilobyte", 1));
      expect(formatBytes(999_999, locale)).toBe(fresh(locale, "kilobyte", 999.999));
      expect(formatBytes(1_000_000, locale)).toBe(fresh(locale, "megabyte", 1));
      expect(formatBytes(23_456_789, locale)).toBe(fresh(locale, "megabyte", 23.456789));
    }
  });

  it("gives a specific message per reason", () => {
    const heic = file("IMG_1.png", "image/png", 23_456_789);
    expect(rejectionMessage({ file: heic, reason: "type" }, options)).toBe(
      "IMG_1.png was not added: choose a file in HEIC or HEIF format.",
    );
    expect(rejectionMessage({ file: heic, reason: "size" }, options)).toBe(
      "IMG_1.png was not added: it is 23.5 MB, over the 20 MB limit.",
    );
    expect(rejectionMessage({ file: heic, reason: "count" }, options)).toBe(
      "IMG_1.png was not added: add up to 3 files at a time.",
    );
    expect(rejectionMessage({ file: heic, reason: "count" }, { maxFiles: 1 })).toBe(
      "IMG_1.png was not added: add one file at a time.",
    );
    expect(rejectionMessage({ file: heic, reason: "signature" }, options)).toBe(
      "IMG_1.png was not added: its contents are not in HEIC or HEIF format. It may be renamed or damaged.",
    );
    expect(
      rejectionMessage({ file: heic, reason: "signature", detail: "This file is a PNG." }, options),
    ).toBe("IMG_1.png was not added: This file is a PNG.");
  });

  it("renders the same messages when typeLabel is absent", () => {
    const f = file("IMG_1.png", "image/png", 23_456_789);
    for (const reason of ["type", "size", "count", "signature"] as const) {
      expect(rejectionMessage({ file: f, reason }, { ...options, typeLabel: undefined })).toBe(
        rejectionMessage({ file: f, reason }, options),
      );
    }
    expect(
      rejectionMessage({ file: f, reason: "type" }, { ...options, typeLabel: undefined }),
    ).toBe("IMG_1.png was not added: choose a file in HEIC or HEIF format.");
  });

  it("names typeLabel's formats instead of the accept list's", () => {
    const f = file("photo.tiff", "image/tiff", 23_456_789);
    const labelled = { ...options, typeLabel: "JPG, PNG or WebP" };
    expect(rejectionMessage({ file: f, reason: "type" }, labelled)).toBe(
      "photo.tiff was not added: choose a file in JPG, PNG or WebP format.",
    );
    expect(rejectionMessage({ file: f, reason: "signature" }, labelled)).toBe(
      "photo.tiff was not added: its contents are not in JPG, PNG or WebP format. It may be renamed or damaged.",
    );
    expect(rejectionMessage({ file: f, reason: "size" }, labelled)).toBe(
      rejectionMessage({ file: f, reason: "size" }, options),
    );
  });

  it("falls back to generic type messages without extensions", () => {
    const f = file("clip.mp4", "video/mp4");
    const mimeOnly = { accept: ["image/*"] };
    expect(rejectionMessage({ file: f, reason: "type" }, mimeOnly)).toBe(
      "clip.mp4 was not added: this file type is not supported.",
    );
    expect(rejectionMessage({ file: f, reason: "signature" }, mimeOnly)).toBe(
      "clip.mp4 was not added: its contents do not match its type. It may be renamed or damaged.",
    );
  });

  it("summarises accepted files with plurals", () => {
    expect(addedMessage(1)).toBe("Added 1 file.");
    expect(addedMessage(4)).toBe("Added 4 files.");
  });
});

describe("Dropzone markup", () => {
  const html = (props: Partial<Parameters<typeof render<typeof Dropzone>>[1]["props"]> = {}) =>
    render(Dropzone, {
      props: { label: "Choose images", icon: Upload, onfiles: () => {}, id: "dz", ...props },
    }).body;
  const tag = (markup: string, name: string): string =>
    new RegExp(`<${name}(?=[\\s>/])[^>]*>`).exec(markup)?.[0] ?? "";
  // Dropzone writes its icons' wrappers as static markup; they must not drift from Icon's.
  const svgs = (markup: string): string[] =>
    [...markup.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(([svg]) =>
      svg
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/>\s+</g, "><")
        // Svelte writes a static empty element as <path></path>, {@html} keeps <path/>: same DOM.
        .replace(/<(\w+)([^<>]*?)\s*(?:\/>|><\/\1>)/g, "<$1$2/>"),
    );
  const iconSvg = (icon: AnyIcon, size: number): string =>
    svgs(render(Icon, { props: { icon, size } }).body)[0] ?? "";
  const ON_DEVICE = "Processed on your device. Never uploaded.";
  const onDeviceLine = (markup: string): string =>
    /<p class="on-device[ "][\s\S]*?<\/p>/.exec(markup)?.[0] ?? "";

  it("renders a real button described by the hint, and a hidden file input", () => {
    const out = html({ accept: [".png", "image/png"], maxFiles: 3 });
    const button = tag(out, "button");
    expect(button).toContain('type="button"');
    expect(button).toContain('id="dz"');
    expect(button).toContain('aria-describedby="dz-hint"');
    expect(out).toMatch(
      /<p id="dz-hint" class="hint[ "][^>]*>Drag files here, or paste with Ctrl\+V \(⌘V on Mac\)\.</,
    );
    const input = tag(out, "input");
    expect(input).toContain('type="file"');
    expect(input).toContain('tabindex="-1"');
    expect(input).toContain('aria-hidden="true"');
    expect(input).toContain('accept=".png,image/png"');
    expect(input).toContain("multiple");
  });

  it("takes a single file when maxFiles is 1 and accepts all types by default", () => {
    const input = tag(html({ maxFiles: 1, hint: "One image" }), "input");
    expect(input).not.toContain("multiple");
    expect(input).not.toContain("accept=");
  });

  it.each([
    ["Upload", Upload],
    ["MapPinOff", MapPinOff],
    ["FileImage", FileImage],
    ["Avelqor exif-remove", exifRemove],
  ])("renders the %s icon exactly as Icon does at 32 px", (_, icon: AnyIcon) => {
    const expected = iconSvg(icon, 32);
    expect(expected).toContain('width="32"');
    expect(svgs(html({ icon }))[0]).toBe(expected);
  });

  it("ends the zone with the on-device line and a decorative Lock as Icon renders it at 16 px", () => {
    const out = html();
    const line = onDeviceLine(out);
    expect(line).toContain(ON_DEVICE);
    expect(svgs(line)).toEqual([iconSvg(Lock, 16)]);
    expect(svgs(line)[0]).toContain('aria-hidden="true"');
    // Last in the zone: only the zone's closing tag follows before the live region.
    expect(out.slice(out.indexOf(line) + line.length)).toMatch(
      /^(?:<!--[^>]*-->|\s)*<\/div>\s*<div id="dz-status"/,
    );
    // Not part of the button's description, and shown when disabled too.
    expect(tag(out, "button")).toContain('aria-describedby="dz-hint"');
    expect(onDeviceLine(html({ disabled: true }))).toContain(ON_DEVICE);
  });

  it("leaves the on-device line out when onDevice is false", () => {
    const out = html({ onDevice: false });
    expect(out).not.toContain(ON_DEVICE);
    expect(svgs(out)).toHaveLength(1);
  });

  it("requires an icon", () => {
    // @ts-expect-error `icon` is required: each tool names its own.
    const props: Parameters<typeof render<typeof Dropzone>>[1]["props"] = {
      label: "Choose images",
      onfiles: () => {},
    };
    expect(props).not.toHaveProperty("icon");
  });

  it("keeps an empty polite live region and a zone outside the Tab order", () => {
    const out = html();
    expect(tag(out, 'div id="dz-status"')).toContain('aria-live="polite"');
    expect(tag(out, 'div id="dz-status"')).toContain("status-empty");
    expect(tag(out, 'div class="zone')).toContain('tabindex="-1"');
    expect(tag(out, 'div class="zone')).toContain('role="group" aria-labelledby="dz"');
  });

  it("disables the button and the input", () => {
    const out = html({ disabled: true });
    expect(tag(out, "button")).toMatch(/\sdisabled/);
    expect(tag(out, "input")).toMatch(/\sdisabled/);
    expect(out).toContain("zone-disabled");
  });

  it("keeps the on-device line in a disabled zone, under its zone-disabled hook", () => {
    const out = html({ disabled: true });
    const zone = tag(out, 'div class="zone');
    expect(zone).toContain("zone-disabled");
    const line = onDeviceLine(out);
    expect(line).toContain(ON_DEVICE);
    // Inside the disabled zone: after its opening tag, before the live region that follows it.
    const at = out.indexOf(line);
    expect(at).toBeGreaterThan(out.indexOf(zone));
    expect(at).toBeLessThan(out.indexOf('<div id="dz-status"'));
    expect(tag(html(), 'div class="zone')).not.toContain("zone-disabled");
    // The hook mutes the line; only its color changes, so size and position stay the same.
    const { css } = compile(readFileSync(new URL("./Dropzone.svelte", import.meta.url), "utf8"), {
      filename: "Dropzone.svelte",
    });
    expect(css?.code).toMatch(
      /\.zone-disabled\.svelte-[\w-]+ \.on-device:where\(\.svelte-[\w-]+\)\s*\{\s*color:\s*var\(--muted\);?\s*\}/,
    );
  });
});

describe("formatter cache", () => {
  // A fresh module per test, so its cache starts empty.
  const load = async () => {
    vi.resetModules();
    const builds = vi.spyOn(Intl, "NumberFormat");
    const module = await import("./dropzone");
    return { builds, ...module };
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds one formatter per locale and unit", async () => {
    const { builds, formatBytes } = await load();
    formatBytes(1_500_000, "en");
    formatBytes(20_000_000, "en");
    formatBytes(3, "en");
    expect(builds).toHaveBeenCalledTimes(2);
    formatBytes(1_500, "en");
    formatBytes(2_500, "en");
    expect(builds).toHaveBeenCalledTimes(3);
    formatBytes(1_500, "de");
    formatBytes(1_500, "de");
    expect(builds).toHaveBeenCalledTimes(4);
  });

  it("warms all three units, so the next sizes build nothing", async () => {
    const { builds, formatBytes, warmFormatBytes } = await load();
    warmFormatBytes("en");
    expect(builds).toHaveBeenCalledTimes(3);
    expect(formatBytes(512, "en")).toBe("512 bytes");
    expect(formatBytes(1_500, "en")).toBe("1.5 kB");
    expect(formatBytes(20_000_000, "en")).toBe("20 MB");
    warmFormatBytes("en");
    expect(builds).toHaveBeenCalledTimes(3);
  });
});

describe("onFirstIntent", () => {
  it.each(["pointerenter", "focusin", "dragenter", "touchstart"])(
    "calls back once on %s and ignores every later signal",
    (type) => {
      const target = new EventTarget();
      const callback = vi.fn();
      onFirstIntent(target, callback);
      target.dispatchEvent(new Event(type));
      for (const later of ["pointerenter", "focusin", "dragenter", "touchstart", type]) {
        target.dispatchEvent(new Event(later));
      }
      expect(callback).toHaveBeenCalledTimes(1);
    },
  );

  it("listens passively, and the cleanup removes the listeners", () => {
    const target = new EventTarget();
    const listen = vi.spyOn(target, "addEventListener");
    const callback = vi.fn();
    const stop = onFirstIntent(target, callback);
    expect(listen).toHaveBeenCalledTimes(4);
    for (const [, , options] of listen.mock.calls) {
      expect(options).toMatchObject({ passive: true, once: true });
    }
    stop();
    target.dispatchEvent(new Event("pointerenter"));
    expect(callback).not.toHaveBeenCalled();
  });
});
