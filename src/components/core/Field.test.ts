import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Field from "./Field.svelte";

type Props = Parameters<typeof render<typeof Field>>[1]["props"];

const html = (props: Props, idPrefix?: string): string =>
  render(Field, idPrefix === undefined ? { props } : { props, idPrefix }).body;
const first = (markup: string, pattern: RegExp): string => pattern.exec(markup)?.[0] ?? "";
const attr = (markup: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(markup)?.[1];
const input = (markup: string): string => first(markup, /<input[^>]*>/);
const formats = [
  { value: "jpg", label: "JPG" },
  { value: "png", label: "PNG", disabled: true },
];

describe("Field", () => {
  it("ties a visible label to the control", () => {
    const out = html({ type: "text", label: "Title" });
    const id = attr(input(out), "id");
    expect(id).toMatch(/^field-/);
    expect(out).toMatch(new RegExp(`<label class="label[ "][^>]*for="${id}"[^>]*>Title`));
    expect(input(out)).toContain('type="text"');
    expect(input(out)).not.toContain("aria-describedby");
    expect(input(out)).not.toContain("aria-invalid");
  });

  it("links the hint and the error and marks the control invalid", () => {
    const hinted = html({ type: "text", label: "A", id: "a", hint: "Help" });
    expect(attr(input(hinted), "aria-describedby")).toBe("a-hint");

    const out = html({ type: "text", label: "A", id: "a", hint: "Help", error: "Wrong" });
    expect(attr(input(out), "aria-describedby")).toBe("a-hint a-error");
    expect(attr(input(out), "aria-invalid")).toBe("true");
    expect(out).toMatch(/<p id="a-hint" class="hint[ "][^>]*>Help<\/p>/);
    expect(out).toMatch(/<p id="a-error" class="error[ "][^>]*aria-live="polite"[^>]*>.*Wrong/s);
  });

  it("keeps an empty polite live region for errors", () => {
    const region = first(html({ type: "text", label: "A", id: "a" }), /<p id="a-error"[^>]*>/);
    expect(region).toContain("error-empty");
    expect(region).toContain('aria-live="polite"');
  });

  it("marks required fields natively with an aria-hidden asterisk", () => {
    const out = html({ type: "text", label: "A", required: true });
    expect(input(out)).toMatch(/\srequired/);
    expect(out).toMatch(/<span class="required[ "][^>]*aria-hidden="true"[^>]*>\*<\/span>/);
    expect(html({ type: "text", label: "A" })).not.toContain("required");
  });

  it("uses $props.id(): stable for the same prefix, unique across components", () => {
    const id = (prefix: string) => attr(input(html({ type: "text", label: "A" }, prefix)), "id");
    expect(id("s1")).toBe(id("s1"));
    expect(id("s1")).not.toBe(id("s2"));
    expect(attr(input(html({ type: "text", label: "A", id: "own" })), "id")).toBe("own");
  });

  it("renders number, color, time, date, textarea and checkbox controls", () => {
    const number = input(html({ type: "number", label: "N", value: 4, min: 1 }));
    expect(number).toContain('type="number"');
    expect(number).toContain('min="1"');
    expect(number).toContain('value="4"');
    expect(input(html({ type: "color", label: "C" }))).toContain('type="color"');
    const time = input(html({ type: "time", label: "Start", value: "09:30" }));
    expect(time).toContain('type="time"');
    expect(time).toContain('value="09:30"');
    const date = input(
      html({ type: "date", label: "Born", value: "1990-05-15", min: "0001-01-01" }),
    );
    expect(date).toContain('type="date"');
    expect(date).toContain('value="1990-05-15"');
    expect(date).toContain('min="0001-01-01"');

    const textarea = first(
      html({ type: "textarea", label: "T", id: "t", hint: "H" }),
      /<textarea[^>]*>/,
    );
    expect(textarea).toContain('rows="3"');
    expect(attr(textarea, "aria-describedby")).toBe("t-hint");

    const checkbox = html({ type: "checkbox", label: "Keep", id: "k", checked: true, error: "E" });
    expect(input(checkbox)).toContain('type="checkbox"');
    expect(input(checkbox)).toMatch(/\schecked/);
    expect(attr(input(checkbox), "aria-invalid")).toBe("true");
    expect(checkbox).toMatch(/<label[^>]*for="k"[^>]*>Keep/);
  });

  it("renders select options with the current value", () => {
    const out = html({ type: "select", label: "Format", id: "f", options: formats, value: "jpg" });
    expect(first(out, /<select[^>]*>/)).toContain('id="f"');
    expect(out).toMatch(/<option value="jpg"[^>]*selected[^>]*>JPG<\/option>/);
    expect(out).toMatch(/<option value="png"[^>]*disabled[^>]*>PNG<\/option>/);
  });

  it("renders radio options as a labelled radiogroup with one name", () => {
    const out = html({
      type: "radio",
      label: "Format",
      id: "r",
      options: formats,
      value: "jpg",
      hint: "Pick one",
      error: "Required",
      required: true,
    });
    const group = first(out, /<div[^>]*role="radiogroup"[^>]*>/);
    expect(attr(group, "aria-labelledby")).toBe("r-label");
    expect(attr(group, "aria-describedby")).toBe("r-hint r-error");
    expect(attr(group, "aria-invalid")).toBe("true");
    expect(attr(group, "aria-required")).toBe("true");
    expect(out).toMatch(/<div id="r-label" class="label[ "][^>]*>Format/);
    expect(out).not.toMatch(/<fieldset|<legend/);
    const radios = out.match(/<input[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expect(attr(radio, "name")).toBe("r");
      expect(radio).toMatch(/\srequired/);
    }
    expect(radios[0]).toMatch(/\schecked/);
    expect(radios[1]).toMatch(/\sdisabled/);
  });

  it("disables every radio of a disabled group", () => {
    const out = html({ type: "radio", label: "Format", id: "d", options: formats, disabled: true });
    expect(attr(first(out, /<div[^>]*role="radiogroup"[^>]*>/), "aria-disabled")).toBe("true");
    const radios = out.match(/<input[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    for (const radio of radios) expect(radio).toMatch(/\sdisabled/);
  });

  it("renders a segmented radiogroup with the same native radios", () => {
    const out = html({
      type: "radio",
      label: "Format",
      id: "s",
      options: formats,
      value: "jpg",
      segmented: true,
    });
    const group = first(out, /<div[^>]*role="radiogroup"[^>]*>/);
    expect(attr(group, "class")).toMatch(/\bsegmented\b/);
    const radios = out.match(/<input[^>]*>/g) ?? [];
    expect(radios.map((radio) => attr(radio, "type"))).toEqual(["radio", "radio"]);
    expect(radios[0]).toMatch(/\schecked/);
    expect(out).not.toContain("segmented=");
  });

  it("hands id and aria attributes to a custom control", () => {
    const control = createRawSnippet(
      (
        attrs: () => {
          id: string;
          "aria-describedby": string | undefined;
          "aria-invalid": "true" | undefined;
        },
      ) => ({
        render: () =>
          `<input type="range" id="${attrs().id}" aria-describedby="${attrs()["aria-describedby"]}" aria-invalid="${attrs()["aria-invalid"]}">`,
      }),
    );
    const out = html({ label: "Volume", id: "v", hint: "H", error: "E", control });
    expect(out).toMatch(/<label class="label[ "][^>]*for="v"[^>]*>Volume/);
    expect(out).toContain(
      '<input type="range" id="v" aria-describedby="v-hint v-error" aria-invalid="true">',
    );
  });
});
