import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import { api, type Book, type BookRef } from "./api";
import { bookTitle, readBookSettings } from "./book-reading";
import { bookAncestors, readerHref, shelfHref, type Route } from "./routes";
import { Artwork, Breadcrumbs, Link, RequestMessage, useRequest } from "./ui";

function pageNumber(index: number) {
  return String(index + 1).padStart(3, "0");
}

function PageList({ book, bookRef, from }: { book: Book; bookRef: BookRef; from?: number }) {
  const previous = useRef<HTMLAnchorElement>(null);
  const { path, images } = bookRef;
  const reading = useRequest(useCallback(signal => readBookSettings({ path, images }, signal), [path, images]));
  const saved = reading.kind === "ready" ? reading.value.state.position?.page : undefined;
  const markedPage = from ?? saved;
  useLayoutEffect(() => {
    if (from !== undefined) previous.current?.scrollIntoView({ block: "center" });
  }, [book, from]);

  const parents = bookAncestors(bookRef);
  const parent = parents.at(-1);
  const first = book.pages[0];
  const title = bookTitle(book, bookRef);

  return (
    <>
      <header className="page-head">
        <Breadcrumbs parents={parents} current={title} />
        <div className="page-heading">
          <div className="page-title">
            <h1>ページ一覧</h1>
            <span>{book.pages.length} ページ</span>
          </div>
          <div className="page-actions">
            <Link className="action" href={parent ? shelfHref(parent.path) : "/"}>作品一覧</Link>
            {saved !== undefined && first && <Link className="action primary" href={readerHref(bookRef)}>続きから読む</Link>}
            {first && <Link className={saved === undefined ? "action primary" : "action"} href={readerHref(bookRef, first.index)}>最初から読む</Link>}
          </div>
        </div>
      </header>
      {book.pages.length > 0 ? (
        <ol className="thumb-grid" role="list" aria-label="ページ一覧">
          {book.pages.map(page => {
            const current = page.index === markedPage;
            const wide = page.kind !== "unreadable" && page.width > page.height;
            const number = pageNumber(page.index);
            const kindLabel = page.kind === "video" ? "動画" : page.kind === "unreadable" ? "読めない画像" : "";
            return (
              <li key={page.index} className={wide ? "thumb-wide" : undefined}>
                <Link
                  href={readerHref(bookRef, page.index)}
                  className="thumb"
                  aria-label={`ページ ${number}${current ? "、直前のページ" : ""}${wide ? "、横長" : ""}${kindLabel ? `、${kindLabel}` : ""}`}
                  aria-current={current ? "true" : undefined}
                  ref={current ? previous : undefined}
                >
                  <Artwork src={page.thumb} />
                  {page.kind === "video" && <span className="play-mark" aria-hidden="true">▶</span>}
                  <span className="thumb-caption">{number}{current ? " · 直前のページ" : ""}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : <p className="notice page-head">この本にはページがありません。</p>}
    </>
  );
}

export function BookScreen({ route }: { route: Extract<Route, { kind: "book" }> }) {
  const { path, images } = route.book;
  const state = useRequest(useCallback(signal => api.book({ path, images }, signal), [path, images]));
  if (state.kind !== "ready") {
    return <div className="page-head"><h1>ページ一覧</h1><RequestMessage state={state} label="本" /></div>;
  }
  return <PageList book={state.value} bookRef={route.book} from={route.from} />;
}
