// Keeps the browser's install prompt event from the moment the page loads. Chromium fires
// beforeinstallprompt once per page load, often before the idle callback that starts the rest of
// src/scripts/app-actions.ts (a separate chunk, so it stays out of the per-page initial JS
// budget). This part stays tiny for the same reason: it stores the event on window and tells
// app-actions.ts, which reads it from there.
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  (window as { installEvent?: Event }).installEvent = event;
  dispatchEvent(new Event("installevent"));
});
