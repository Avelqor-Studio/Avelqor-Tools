<!--
  Dropzone part of the dev preview (/dev/components/): PNG or JPEG, up to 3 files of 100 kB per
  add, with a magic-byte check. Used by tests/e2e/dev-dropzone.spec.ts.
-->
<script lang="ts">
  import Dropzone from "../../components/core/Dropzone.svelte";
  import { Upload } from "lucide";

  const PNG = [0x89, 0x50, 0x4e, 0x47];
  const JPEG = [0xff, 0xd8, 0xff];

  let accepted = $state<string[]>([]);

  async function signature(file: File): Promise<boolean> {
    const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const starts = (magic: number[]) => magic.every((byte, i) => bytes[i] === byte);
    return starts(PNG) || starts(JPEG);
  }
</script>

<div class="demo">
  <Dropzone
    icon={Upload}
    label="Choose images"
    hint="PNG or JPEG, up to 3 files of 100 kB. Or drop or paste them here."
    accept={[".png", ".jpg", ".jpeg", "image/png", "image/jpeg"]}
    maxFiles={3}
    maxBytes={100_000}
    {signature}
    onfiles={(files) => (accepted = files.map((file) => file.name))}
  />
  <output data-testid="accepted">Accepted: {accepted.join(", ") || "none"}</output>
  <Dropzone icon={Upload} label="Choose files (disabled)" disabled onfiles={() => {}} />
</div>

<style>
  @layer reset, tokens, base, components, utilities;

  @layer components {
    .demo {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
  }
</style>
