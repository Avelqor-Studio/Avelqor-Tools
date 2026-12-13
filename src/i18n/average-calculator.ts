// Registers the average calculator's strings (ui.average.en.json) when its state module loads, on
// the server and in the browser. They are tool-only, so they stay out of the shared dictionary
// every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.average.en.json";

addDeferredUi("en", en);
