import { useLayoutEffect, useRef } from "preact/hooks";
import { api, ApiError, type Book, type BookRef } from "./api";

export function bookTitle(book: Book, ref: BookRef) {
  if (!ref.images) return book.title;
  return book.pages.some(page => page.kind === "video") ? "このフォルダの画像・動画" : "このフォルダの画像";
}

const writes = new Map<string, Promise<void>>();

export async function readBookSettings(book: BookRef, signal: AbortSignal) {
  await writes.get(book.path);
  const direct = { path: book.path, images: "direct" } as const;
  try {
    return { target: direct, state: await api.reading(direct, signal) };
  } catch (error) {
    if (book.images || !(error instanceof ApiError) || error.status !== 404) throw error;
    return { target: book, state: await api.reading(book, signal) };
  }
}

function writePosition(path: string, page: number, onFailure: () => void) {
  const previous = writes.get(path);
  const write = (previous ? previous.then(() => api.setPosition(path, page)) : api.setPosition(path, page))
    .catch(onFailure);
  writes.set(path, write);
  void write.then(() => { if (writes.get(path) === write) writes.delete(path); });
}

export function usePositionWriter(path: string, onError: (failed: boolean) => void) {
  const pending = useRef<{ page: number; timer: number } | undefined>(undefined);
  const active = useRef(true);

  function flush() {
    if (!pending.current) return;
    const { page, timer } = pending.current;
    pending.current = undefined;
    window.clearTimeout(timer);
    if (active.current) onError(false);
    writePosition(path, page, () => { if (active.current) onError(true); });
  }

  useLayoutEffect(() => {
    active.current = true;
    window.addEventListener("pagehide", flush);
    return () => {
      active.current = false;
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [path]);

  return (page: number) => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = { page, timer: window.setTimeout(flush, 250) };
  };
}
