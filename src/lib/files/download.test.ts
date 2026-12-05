// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { REVOKE_AFTER_MS, saveBlob } from "./download";

describe("saveBlob", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clicks a link to an object URL with the file name, and revokes the URL later", () => {
    vi.useFakeTimers();
    const blob = new Blob(["zip"], { type: "application/zip" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test/1");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clicked: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download });
    });

    saveBlob(blob, "İstanbul photos.zip");

    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: "blob:test/1", download: "İstanbul photos.zip" }]);
    vi.advanceTimersByTime(REVOKE_AFTER_MS - 1);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:test/1");
  });
});
