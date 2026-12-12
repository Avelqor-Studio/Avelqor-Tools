// Registers the days from today calculator's strings (ui.daysfromtoday.en.json) when its state
// module loads, on the server and in the browser. They are tool-only, so they stay out of the
// shared dictionary every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.daysfromtoday.en.json";

addDeferredUi("en", en);
