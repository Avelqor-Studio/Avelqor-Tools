// Registers the dividend calculator's strings (ui.dividend.en.json) when its state module loads,
// on the server and in the browser. They are tool-only, so they stay out of the shared dictionary
// every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.dividend.en.json";

addDeferredUi("en", en);
