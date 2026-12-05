// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import Field from "./Field.svelte";

// A select the user changed before its part hydrated keeps the choice. Hydration runs the
// Field while the server's select is still in the document; here a select with the same id
// stands in for it.
describe("Field select (in the browser)", () => {
  const options = [
    { value: "USD", label: "US dollar" },
    { value: "EUR", label: "Euro" },
  ];
  let component: ReturnType<typeof mount> | undefined;

  afterEach(() => {
    if (component) void unmount(component);
    component = undefined;
    document.body.replaceChildren();
  });

  function serverSelect(value: string): void {
    const select = document.createElement("select");
    select.id = "currency";
    select.innerHTML = options
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join("");
    select.value = value;
    document.body.append(select);
  }

  function mountField(): { value: string } {
    const bound = { value: "USD" };
    const target = document.createElement("div");
    document.body.append(target);
    component = mount(Field, {
      target,
      props: {
        type: "select",
        label: "Currency",
        id: "currency",
        options,
        get value() {
          return bound.value;
        },
        set value(next: string) {
          bound.value = next;
        },
      },
    });
    flushSync();
    return bound;
  }

  it("takes the choice the user made in the server markup", () => {
    serverSelect("EUR");
    expect(mountField().value).toBe("EUR");
  });

  it("keeps the bound value when the server select still shows it", () => {
    serverSelect("USD");
    expect(mountField().value).toBe("USD");
  });

  it("keeps the bound value without server markup", () => {
    expect(mountField().value).toBe("USD");
  });
});
