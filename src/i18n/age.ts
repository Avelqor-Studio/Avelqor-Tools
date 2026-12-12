// Registers the age calculator's strings (ui.age.en.json) when its state module loads, on the
// server and in the browser. They are tool-only, so they stay out of the shared dictionary every
// island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.age.en.json";

addDeferredUi("en", en);
