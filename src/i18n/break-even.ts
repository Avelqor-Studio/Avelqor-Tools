// Registers the break-even calculator's strings (ui.breakeven.en.json) when its state
// module loads, on the server and in the browser. They are tool-only, so they stay out of the
// shared dictionary every island page loads.
import { addDeferredUi } from "./index";
import en from "./ui.breakeven.en.json";

addDeferredUi("en", en);
