// The image resizer's Worker: the shared pipeline with the
// resizer's plan and pica. Started by the island on the first file, never on page load.
import { picaResize } from "../../lib/image/pica";
import { serveImage } from "../../lib/image/serve";
import { resizerPlan } from "./pipeline";

serveImage({ plan: resizerPlan, resize: picaResize });
