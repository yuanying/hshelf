import type { BookRef } from "./api";

// 栞: このブラウザで開いた本と、最後に見ていたページ。API は既読の一覧を返さないので、
// 一覧に出す「読みかけ」はここ（localStorage）にあるものだけで作る。
export type Bookmark = {
  path: string;
  direct: boolean;
  title: string;
  shelf: string;
  cover: string | null;
  page: number;
  total: number;
  at: number;
};

const key = "hshelf.bookmarks.v1";
const limit = 60;

function isBookmark(value: unknown): value is Bookmark {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.path === "string" && typeof item.direct === "boolean" && typeof item.title === "string" &&
    typeof item.shelf === "string" && (typeof item.cover === "string" || item.cover === null) &&
    typeof item.page === "number" && typeof item.total === "number" && typeof item.at === "number";
}

export function loadBookmarks(): Bookmark[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter(isBookmark) : [];
  } catch {
    return [];
  }
}

export function bookmarkRef(mark: Bookmark): BookRef {
  return mark.direct ? { path: mark.path, images: "direct" } : { path: mark.path };
}

export function isFinished(mark: Bookmark) {
  return mark.page >= mark.total - 1;
}

export function saveBookmark(mark: Omit<Bookmark, "at">) {
  try {
    const others = loadBookmarks().filter(item => item.path !== mark.path || item.direct !== mark.direct);
    localStorage.setItem(key, JSON.stringify([{ ...mark, at: Date.now() }, ...others].slice(0, limit)));
  } catch {
    // Private browsing or a full quota: the bookmark strip is a convenience, so reading goes on without it.
  }
}

export function removeBookmark(mark: Bookmark) {
  try {
    localStorage.setItem(key, JSON.stringify(loadBookmarks().filter(item => item.path !== mark.path || item.direct !== mark.direct)));
  } catch {
    // See saveBookmark.
  }
}

// The book the reader or its page list last showed, so that the shelf can point at it on the way back.
let lastOpened: string | undefined;
export function noteOpened(ref: BookRef) { lastOpened = ref.path + (ref.images ? "?direct" : ""); }
export function takeOpened() {
  const value = lastOpened;
  lastOpened = undefined;
  return value;
}
