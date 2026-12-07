// Registers the Australian take-home pay calculator's own strings (ui.takehome-au.en.json) when its
// state module loads, on the server and in the browser. The strings it shares with the UK
// calculator (ui.takehome.en.json) come from ./take-home. Tool-only, so both stay out of the shared
// dictionary every island page loads.
import "./take-home";
import { addDeferredUi } from "./index";
import en from "./ui.takehome-au.en.json";

addDeferredUi("en", en);
