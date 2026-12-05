// The URL Share and Copy link send: this page without its fragment, which can hold a tool's inputs
// (share links) and is the user's data, not something to hand to a share target.
export function shareUrl(href: string): string {
  const url = new URL(href);
  url.hash = "";
  return url.href;
}
