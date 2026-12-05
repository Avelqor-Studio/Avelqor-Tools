// Registers the profit margin and markup pages' strings (ui.margin.en.json) when their
// shell's module loads, on the server and in the browser. They are tool-only, so they stay out
// of the shared dictionary every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.margin.en.json";

addDeferredUi("en", en);
