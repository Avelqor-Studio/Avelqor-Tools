import { describe, expect, it } from "vitest";
import { serializeData } from "./serialize";

describe("serializeData", () => {
  it("escapes characters that could end the script element", () => {
    const value = { name: "</script><!-- & \u2028" };
    const json = serializeData(value);
    expect(json).not.toMatch(/[<>&\u2028]/);
    expect(JSON.parse(json)).toEqual(value);
  });
});
