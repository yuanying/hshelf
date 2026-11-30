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
type PageImage = { width: number; height: number; image: string };
export type Page = { index: number; name: string; thumb: string } & (
  | { kind: "unreadable" }
  | (PageImage & ({ kind: "image" } | { kind: "video"; video: string }))
);
export type Book = { path: string; title: string; pages: Page[] };

export type ReadingValues = { direction: "ltr" | "rtl"; coverAlone: boolean };
export type ReadingOverrides = { [K in keyof ReadingValues]: ReadingValues[K] | null };
export type ReadingState = {
  effective: ReadingValues;
  source: Record<keyof ReadingValues, string | null>;
  own: ReadingOverrides;
  position: { page: number; updatedAt: string } | null;
};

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
  if (!isRecord(value) || !isCount(value.index) || typeof value.name !== "string" || typeof value.thumb !== "string") return false;
  return value.kind === "unreadable" || (
    isCount(value.width) && value.width > 0 && isCount(value.height) && value.height > 0 &&
    typeof value.image === "string" && (value.kind === "image" || (value.kind === "video" && typeof value.video === "string"))
  );
}

function isBook(value: unknown): value is Book {
  return isRecord(value) && isPath(value.path) && typeof value.title === "string" && isListOf(value.pages, isPage);
}

function isDirection(value: unknown): value is ReadingValues["direction"] {
  return value === "ltr" || value === "rtl";
}

function isReadingState(value: unknown): value is ReadingState {
  if (!isRecord(value)) return false;
  const { effective, source, own, position } = value;
  return isRecord(effective) && isDirection(effective.direction) && typeof effective.coverAlone === "boolean" &&
    isRecord(source) && (source.direction === null || isPath(source.direction)) &&
    (source.coverAlone === null || isPath(source.coverAlone)) &&
    isRecord(own) && (own.direction === null || isDirection(own.direction)) &&
    (own.coverAlone === null || typeof own.coverAlone === "boolean") &&
    (position === null || (isRecord(position) && isCount(position.page) && typeof position.updatedAt === "string"));
}

function targetUrl(endpoint: string, { path, images }: BookRef) {
  return `/api/${endpoint}${encodeLibraryPath(path)}${images ? "?images=direct" : ""}`;
}

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  if (!response.ok) throw new ApiError(response.status);
  return response;
}

async function readJSON<T>(url: string, accepts: (value: unknown) => value is T, options?: RequestInit): Promise<T> {
  const response = await request(url, options);
  const value: unknown = await response.json();
  if (!accepts(value)) throw new Error(`Invalid API response: ${url}`);
  return value;
}

function putJSON(data: object): RequestInit {
  return { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}

export const api = {
  async roots(signal?: AbortSignal) {
    const result = await readJSON("/api/roots", (value): value is { roots: Root[] } =>
      isRecord(value) && isListOf(value.roots, isRoot), { signal });
    return result.roots;
  },
  entries(path: string, signal?: AbortSignal) {
    return readJSON(targetUrl("entries", { path }), isShelf, { signal });
  },
  book(book: BookRef, signal?: AbortSignal) {
    return readJSON(targetUrl("books", book), isBook, { signal });
  },
  reading(target: BookRef, signal?: AbortSignal) {
    return readJSON(targetUrl("reading", target), isReadingState, { signal });
  },
  setReading(target: BookRef, overrides: Partial<ReadingOverrides>) {
    return readJSON(targetUrl("reading", target), isReadingState, putJSON(overrides));
  },
  async setPosition(path: string, page: number) {
    await request(targetUrl("position", { path }), { ...putJSON({ page }), keepalive: true });
  },
};
