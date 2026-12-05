// Copy link and Share: copies the page URL without its fragment, or opens the device share
// sheet where navigator.share exists. Nothing is sent anywhere by this script.

import { shareUrl } from "./share-url";

const pageUrl = () => shareUrl(location.href);

for (const root of document.querySelectorAll<HTMLElement>("[data-copy-link]")) {
  const status = root.querySelector<HTMLElement>("[data-status]");
  const copy = root.querySelector<HTMLButtonElement>("[data-copy]");
  const share = root.querySelector<HTMLButtonElement>("[data-share]");
  const say = (text: string) => {
    if (status) status.textContent = text;
  };
  root.hidden = false;
  copy?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pageUrl());
      say(root.dataset["done"] ?? "");
    } catch {
      say(root.dataset["failed"] ?? "");
    }
  });
  if (share && typeof navigator.share === "function") {
    share.hidden = false;
    share.addEventListener("click", () => {
      navigator.share({ title: document.title, url: pageUrl() }).catch(() => {
        // Closing the share sheet rejects; nothing to report.
      });
    });
  }
}
