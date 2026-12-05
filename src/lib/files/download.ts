// Saves a Blob as a download under `name`, without any request: an object URL clicked
// through a temporary link.

/**
 * The object URL is revoked this long after the click. Revoking at once can cancel the download
 * in some browsers; a large ZIP may take a while to be handed over, so the wait is generous. The
 * cost is the Blob staying in memory that long. Heuristic, not measured.
 */
export const REVOKE_AFTER_MS = 30_000;

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
