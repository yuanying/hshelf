import { encodeLibraryPath, isPathSegment, type BookRef, type NamedPath } from "./api";

export type Route =
  | { kind: "roots" }
  | { kind: "shelf"; path: string }
  | { kind: "book"; book: BookRef; from?: number }
  | { kind: "reader"; book: BookRef; page?: number }
  | { kind: "not-found" };

function parsePage(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return;
  const index = Number(value);
  return Number.isSafeInteger(index) ? index : undefined;
}

export function parseRoute(url: URL): Route {
  if (url.pathname === "/") return { kind: "roots" };
  const [, view, ...parts] = url.pathname.split("/");
  let segments: string[];
  try {
    segments = parts.map(decodeURIComponent);
  } catch {
    return { kind: "not-found" };
  }
  if (segments.length === 0 || !segments.every(isPathSegment)) return { kind: "not-found" };

  const path = `/${segments.join("/")}`;
  if (view === "shelf") return { kind: "shelf", path };
  const book: BookRef = url.searchParams.get("images") === "direct" ? { path, images: "direct" } : { path };
  if (view === "book") return { kind: "book", book, from: parsePage(url.searchParams.get("from")) };
  if (view === "read") {
    const value = url.searchParams.get("page");
    const page = parsePage(value);
    if (value === null || page !== undefined) return { kind: "reader", book, page };
  }
  return { kind: "not-found" };
}

export function shelfHref(path: string) {
  return `/shelf${encodeLibraryPath(path)}`;
}

function bookRouteHref(view: "book" | "read", book: BookRef, page?: { key: "from" | "page"; index: number }) {
  const query = new URLSearchParams();
  if (book.images) query.set("images", book.images);
  if (page) query.set(page.key, String(page.index));
  return `/${view}${encodeLibraryPath(book.path)}${query.size ? `?${query}` : ""}`;
}

export function bookHref(book: BookRef, from?: number) {
  return bookRouteHref("book", book, from === undefined ? undefined : { key: "from", index: from });
}

export function readerHref(book: BookRef, page?: number) {
  return bookRouteHref("read", book, page === undefined ? undefined : { key: "page", index: page });
}

export function bookAncestors(book: BookRef): NamedPath[] {
  const names = book.path.slice(1).split("/");
  if (!book.images) names.pop();
  let path = "";
  return names.map(name => ({ name, path: path += `/${name}` }));
}
