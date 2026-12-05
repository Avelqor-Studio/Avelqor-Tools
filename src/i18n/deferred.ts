// Registers the deferred UI strings (ui.deferred.en.json) when a lazily loaded chunk imports this
// module, so they never weigh on the shared chunk of every island page.
import { addDeferredUi } from "./index";
import en from "./ui.deferred.en.json";

addDeferredUi("en", en);
