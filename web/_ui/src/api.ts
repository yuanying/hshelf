export type NamedPath = { name: string; path: string };
export type Root = NamedPath & { cover: string | null };

export type Entry = Root & (
  | { kind: "folder" }
  | { kind: "book-folder" | "folder-images"; pageCount: number }
  | { kind: "archive"; pageCount: number; error?: undefined }
  | { kind: "archive"; pageCount: 0; cover: null; error: "unreadable" }
);

export type Shelf = { path: string; breadcrumbs: NamedPath[]; entries: Entry[] };
export type BookRef = { path: string; images?: "direct" };
export type Page = { index: number; name: string; width: number; height: number; image: string; thumb: string };
export type Book = { path: string; title: string; pages: Page[] };

export function isPathSegment(segment: string): boolean {
  return segment !== "" && segment !== "." && segment !== ".." && !segment.includes("/") && !segment.includes("\0");
}

export function encodeLibraryPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isListOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

function isPath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && value.slice(1).split("/").every(isPathSegment);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNamedPath(value: unknown): value is NamedPath {
  return isRecord(value) && typeof value.name === "string" && isPath(value.path);
}

function isRoot(value: unknown): value is Root {
  return isRecord(value) && (typeof value.cover === "string" || value.cover === null) && isNamedPath(value);
}

function isEntry(value: unknown): value is Entry {
  if (!isRecord(value)) return false;
  const { kind, pageCount, error } = value;
  if (!isRoot(value)) return false;
  switch (kind) {
    case "folder": return true;
    case "book-folder":
    case "folder-images": return isCount(pageCount);
    case "archive":
      return error === undefined ? isCount(pageCount) : error === "unreadable" && pageCount === 0 && value.cover === null;
    default: return false;
  }
}

function isShelf(value: unknown): value is Shelf {
  return isRecord(value) && isPath(value.path) && isListOf(value.breadcrumbs, isNamedPath) && isListOf(value.entries, isEntry);
}

function isPage(value: unknown): value is Page {
  return isRecord(value) && isCount(value.index) && typeof value.name === "string" &&
    isCount(value.width) && isCount(value.height) && typeof value.image === "string" && typeof value.thumb === "string";
}

function isBook(value: unknown): value is Book {
  return isRecord(value) && isPath(value.path) && typeof value.title === "string" && isListOf(value.pages, isPage);
}

async function get<T>(url: string, accepts: (value: unknown) => value is T, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new ApiError(response.status);
  const value: unknown = await response.json();
  if (!accepts(value)) throw new Error(`Invalid API response: ${url}`);
  return value;
}

export const api = {
  async roots(signal?: AbortSignal) {
    const result = await get("/api/roots", (value): value is { roots: Root[] } =>
      isRecord(value) && isListOf(value.roots, isRoot), signal);
    return result.roots;
  },
  entries(path: string, signal?: AbortSignal) {
    return get(`/api/entries${encodeLibraryPath(path)}`, isShelf, signal);
  },
  book(book: BookRef, signal?: AbortSignal) {
    const query = book.images ? "?images=direct" : "";
    return get(`/api/books${encodeLibraryPath(book.path)}${query}`, isBook, signal);
  },
};
