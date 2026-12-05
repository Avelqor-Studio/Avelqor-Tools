// Theme toggles under the theme bootstrap contract (src/config/theme.ts): the stored choice is
// "light" or "dark"; System removes it. Applies the choice to <html data-theme>, keeps every toggle
// on the page in step and reveals them (invisible without JavaScript; they hold their space). Storage errors are
// ignored: the choice then lasts until the page is left.
import { THEME_STORAGE_KEY, type ThemeChoice } from "../config/theme";

function stored(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Blocked storage: the page keeps the choice until it is left.
  }
}

function sync(choice: ThemeChoice): void {
  for (const input of document.querySelectorAll<HTMLInputElement>(
    "[data-theme-toggle] input[type=radio]",
  )) {
    input.checked = input.value === choice;
  }
}

/** Wires the toggles; src/scripts/chrome.ts calls it when the browser is idle. */
export function initTheme(): void {
  sync(stored());
  for (const toggle of document.querySelectorAll<HTMLElement>("[data-theme-toggle]")) {
    toggle.removeAttribute("data-pending");
    toggle.addEventListener("change", (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      const choice = input.value as ThemeChoice;
      apply(choice);
      sync(choice);
    });
  }
}
