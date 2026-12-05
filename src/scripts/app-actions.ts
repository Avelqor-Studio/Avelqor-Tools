// Share and Install app. Nothing is sent anywhere: Share hands the page URL
// (without its fragment, which can hold a tool's inputs) to the device share sheet or copies it;
// Install uses the browser's own install prompt, or shows the steps where a page cannot start it.
// There is no service worker: the site installs as a window, it does not work offline.
import { type InstallPlatform, inAppBrowser, installPlatform } from "./install-platform";
import { shareUrl } from "./share-url";

// The browser's install prompt, kept from page load by src/scripts/install-event.ts.
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const heldEvent = () =>
  (window as { installEvent?: Event }).installEvent as InstallPromptEvent | undefined;

const SHOW_MS = 4000;

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
let toastTimer: number | undefined;

const all = <T extends HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];

function isStandalone(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    matchMedia("(display-mode: minimal-ui)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function toast(message: string): void {
  const status = document.querySelector<HTMLElement>("[data-action-status]");
  if (!status || !message) return;
  status.textContent = message;
  status.dataset["visible"] = "";
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    delete status.dataset["visible"];
    status.textContent = "";
  }, SHOW_MS);
}

function initShare(): void {
  const buttons = all<HTMLButtonElement>("[data-share-page]");
  for (const button of buttons) {
    button.removeAttribute("data-pending");
    button.hidden = false;
    button.addEventListener("click", async () => {
      const data = { title: document.title, url: shareUrl(location.href) };
      if (typeof navigator.share === "function") {
        try {
          await navigator.share(data);
        } catch {
          // Closing the share sheet rejects (AbortError); nothing to report.
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(data.url);
        toast(button.dataset["done"] ?? "");
      } catch {
        toast(button.dataset["failed"] ?? "");
      }
    });
  }
}

function showSteps(dialog: HTMLDialogElement, platform: InstallPlatform): void {
  for (const section of dialog.querySelectorAll<HTMLElement>("[data-install-steps]")) {
    section.hidden = section.dataset["installSteps"] !== platform;
  }
}

function initInstall(): void {
  const buttons = all<HTMLButtonElement>("[data-install]");
  const dialog = document.querySelector<HTMLDialogElement>("[data-install-dialog]");
  if (buttons.length === 0 || !dialog) return;
  const platform = installPlatform(navigator.userAgent, navigator.maxTouchPoints);
  const inApp = inAppBrowser(navigator.userAgent, navigator.maxTouchPoints);

  // Chromium ("menu") shows the button only while it holds the browser's prompt: a button
  // that could only list menu steps is not offered. Safari routes ("ios", "mac") always show steps.
  const sync = () => {
    const route = (promptEvent !== null && !inApp) || platform === "ios" || platform === "mac";
    const visible = !installed && !isStandalone() && route;
    for (const button of buttons) button.hidden = !visible;
  };

  const showDialog = () => {
    const kind = platform ?? "menu";
    showSteps(dialog, kind);
    if (!dialog.open) dialog.showModal();
  };

  for (const button of buttons) {
    button.addEventListener("click", async () => {
      if (!promptEvent) {
        if (platform === "ios" || platform === "mac") showDialog();
        return;
      }
      const event = promptEvent;
      promptEvent = null;
      try {
        await event.prompt();
        const { outcome } = await event.userChoice;
        if (outcome === "accepted") installed = true;
      } catch {
        // A prompt that cannot be shown falls back to the steps.
        showDialog();
      }
      sync();
    });
  }

  for (const close of dialog.querySelectorAll<HTMLElement>("[data-install-close]")) {
    close.addEventListener("click", () => dialog.close());
  }
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  window.addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    dialog.close();
    sync();
    toast(dialog.dataset["done"] ?? "");
  });
  matchMedia("(display-mode: standalone)").addEventListener("change", sync);
  promptEvent = heldEvent() ?? null;
  window.addEventListener("installevent", () => {
    promptEvent = heldEvent() ?? null;
    sync();
  });
  sync();
}

export function initAppActions(): void {
  initShare();
  initInstall();
}
