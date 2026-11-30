import { useState } from "preact/hooks";
import type { BookRef } from "./api";

// 最近開いた本はブラウザの中だけに持つ。API は既読の一覧を返さないので、
// トップの「続きから」の棚はこの端末で開いた本に限られる。
export type RecentBook = BookRef & { title: string; page: number; total: number; cover: string | null; openedAt: number };

const key = "hshelf.recent";
const limit = 12;

function isRecent(value: unknown): value is RecentBook {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.path === "string" && item.path.startsWith("/") &&
    (item.images === undefined || item.images === "direct") &&
    typeof item.title === "string" && typeof item.page === "number" && typeof item.total === "number" &&
    (typeof item.cover === "string" || item.cover === null) && typeof item.openedAt === "number";
}

export function loadRecent(): RecentBook[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter(isRecent) : [];
  } catch {
    return [];
  }
}

export function rememberBook(book: RecentBook) {
  const others = loadRecent().filter(item => item.path !== book.path || item.images !== book.images);
  try {
    localStorage.setItem(key, JSON.stringify([book, ...others].slice(0, limit)));
  } catch {
    // 保存できなくても読書は続けられる。
  }
}

function readPreference(name: string) {
  try {
    return localStorage.getItem(`hshelf.${name}`);
  } catch {
    return null;
  }
}

// 一覧の並び順や表示の形のように、次に開いたときも同じであってほしい選択を覚える。
export function usePreference<T extends string>(name: string, choices: readonly T[], fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => choices.find(choice => choice === readPreference(name)) ?? fallback);
  return [value, next => {
    setValue(next);
    try {
      localStorage.setItem(`hshelf.${name}`, next);
    } catch {
      // 保存できなければ、この画面のあいだだけ効く。
    }
  }];
}
