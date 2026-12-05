// Registers the inflation calculator's strings (ui.inflation.en.json) when its shell's
// module loads, on the server and in the browser. They are tool-only, so they stay out of the
// shared dictionary every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.inflation.en.json";

addDeferredUi("en", en);
