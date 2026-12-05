// The site chrome's behavior (header disclosures and search; theme toggles), started
// when the browser is idle so it does not run before the page's main content paints (LCP). The
// header, theme and install-event code are static imports; Share and Install (app-actions) load as a
// dynamic chunk from the idle callback. Everything it enhances works or holds its space without it:
// links, native disclosures, and theme toggles that stay invisible (space reserved) until revealed.
import "./install-event";
import { initHeader } from "./header";
import { initTheme } from "./theme";

// Share and Install start here too: they are hidden or hold their space until they run.
const start = () => {
  initHeader();
  initTheme();
  // A separate chunk: it stays out of the initial JS budget.
  void import("./app-actions").then((actions) => actions.initAppActions());
};

if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 1500 });
else setTimeout(start, 200);
