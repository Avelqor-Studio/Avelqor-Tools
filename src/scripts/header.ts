// Header behavior, progressive: every control works as a link,
// a native disclosure or a native popover without this script.
// - Disclosures ([data-disclosure] details: the Tools menu, the category accordions, the theme
//   menu): one open at a time; Escape closes the open one and returns focus to its summary; a click
//   outside closes it. From 48rem the Tools menu ([data-hover]) also opens on mouse hover after a
//   short intent delay, closes when the mouse leaves it unless it was clicked open, and closes when
//   focus leaves it. Below 48rem the category accordions of the mobile sheet take Escape only.
// - Menu (below 48rem): a native popover; focus goes back to the Menu button when it closes.
// - Search: the trigger link opens the search dialog instead of the directory; "/" opens it from
//   outside a text field, or focuses the page's own search field ([data-search-primary]) when the
//   page has one. Escape, Close and a backdrop click return focus to the trigger. The results
//   behavior (./search.ts) loads on first use: the trigger's hover or focus starts it.

const DESKTOP = "(min-width: 48rem)";
const OPEN_DELAY = 150;
const CLOSE_DELAY = 250;

function initDisclosures(): void {
  const all = [...document.querySelectorAll<HTMLDetailsElement>("details[data-disclosure]")];
  const desktop = matchMedia(DESKTOP);
  // Menus the mouse opened; a click on their summary keeps them open instead of closing them.
  const hovered = new WeakSet<HTMLDetailsElement>();
  const timers = new WeakMap<HTMLDetailsElement, number>();
  const later = (details: HTMLDetailsElement, open: boolean, delay: number) => {
    clearTimeout(timers.get(details));
    timers.set(
      details,
      window.setTimeout(() => {
        if (open && !details.open) hovered.add(details);
        if (open || hovered.has(details)) details.open = open;
      }, delay),
    );
  };

  for (const details of all) {
    details.addEventListener("toggle", () => {
      if (!details.open) {
        hovered.delete(details);
        return;
      }
      for (const other of all) {
        if (other !== details && other.open && !other.contains(details)) other.open = false;
      }
    });
    if (!details.hasAttribute("data-hover")) continue;
    const mouse = (event: PointerEvent) => event.pointerType === "mouse" && desktop.matches;
    details.addEventListener("pointerenter", (event) => {
      if (mouse(event)) later(details, true, OPEN_DELAY);
    });
    details.addEventListener("pointerleave", (event) => {
      if (mouse(event)) later(details, false, CLOSE_DELAY);
    });
    details.querySelector("summary")?.addEventListener("click", (event) => {
      clearTimeout(timers.get(details));
      if (hovered.has(details)) {
        event.preventDefault();
        hovered.delete(details);
      }
    });
    details.addEventListener("focusout", (event) => {
      const next = event.relatedTarget;
      if (desktop.matches && next instanceof Node && !details.contains(next)) details.open = false;
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    // The innermost open disclosure that holds focus, else any open one. Only rendered ones: an
    // accordion left open in the closed phone sheet must not take the key.
    const open = all.filter((details) => details.open && details.offsetParent !== null);
    const target =
      open.reverse().find((details) => details.contains(document.activeElement)) ?? open[0];
    if (target) {
      event.preventDefault();
      target.open = false;
      target.querySelector("summary")?.focus();
    }
  });
  document.addEventListener("click", (event) => {
    for (const details of all) {
      if (details.hasAttribute("data-hover") && !desktop.matches) continue;
      if (details.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    }
  });
}

// The phone menu is a native popover; Chromium returns focus to the Menu button when it closes,
// WebKit leaves it on the page. Done here for every engine: only when focus would be lost.
function initMenu(): void {
  const nav = document.getElementById("site-nav");
  const button = document.querySelector<HTMLElement>('[popovertarget="site-nav"]');
  nav?.addEventListener("toggle", (event) => {
    const lost = document.activeElement === document.body || nav.contains(document.activeElement);
    if ((event as ToggleEvent).newState === "closed" && lost) button?.focus();
  });
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

function initSearch(): void {
  const dialog = document.querySelector<HTMLDialogElement>("dialog[data-search-dialog]");
  const input = dialog?.querySelector<HTMLInputElement>("[data-search-input]");
  if (!dialog || !input) return;
  const triggers = [...document.querySelectorAll<HTMLAnchorElement>("[data-search-open]")];
  let opener: HTMLElement | null = null;
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    void import("./search").then((search) => search.initSearchResults(dialog, input));
  };

  const open = (from: HTMLElement | null) => {
    opener = from;
    load();
    dialog.showModal();
    // In the same task as the user's action, so a phone shows its keyboard.
    input.focus();
    input.select();
  };

  for (const trigger of triggers) {
    trigger.setAttribute("role", "button");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.addEventListener("pointerenter", load);
    trigger.addEventListener("focus", load);
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      open(trigger);
    });
    trigger.addEventListener("keydown", (event) => {
      // A link is activated by Enter only; as a button it also answers Space.
      if (event.key === " ") {
        event.preventDefault();
        open(trigger);
      }
    });
  }

  dialog.querySelector("[data-search-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    (opener ?? triggers.find((trigger) => trigger.offsetParent !== null))?.focus();
  });
  dialog.addEventListener("click", (event) => {
    // A click on the backdrop lands on the dialog element itself.
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTextField(event.target) || dialog.open) return;
    event.preventDefault();
    const primary = document.querySelector<HTMLInputElement>("[data-search-primary]");
    if (primary && primary.offsetParent !== null) primary.focus();
    else open(triggers.find((trigger) => trigger.offsetParent !== null) ?? null);
  });
}

/** Wires the header; src/scripts/chrome.ts calls it when the browser is idle. */
export function initHeader(): void {
  initDisclosures();
  initMenu();
  initSearch();
}
