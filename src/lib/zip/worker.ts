// The ZIP Worker: the only module that loads fflate. Started by createZip.
import { serve } from "../worker/protocol";
import { buildZip } from "./core";
import type { ZipOps } from "./limits";

serve<ZipOps>({
  zip: async ({ files }, { signal, progress }) => ({
    outcome: await buildZip(files, { signal, progress }),
  }),
});
