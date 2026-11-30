// Where each visited URL was scrolled to, so that the browser's Back returns to the same spot in a long shelf
// even though the list is fetched again.
const scrolls = new Map<string, number>();
let pending: number | undefined;

export function leavePage(href: string, back?: string) {
  scrolls.set(href, window.scrollY);
  pending = back === undefined ? undefined : scrolls.get(back);
}

export function restoreScroll() {
  if (pending === undefined) return false;
  window.scrollTo(0, pending);
  pending = undefined;
  return true;
}
