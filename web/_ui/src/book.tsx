import { useCallback, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { api, type Book, type BookRef } from "./api";
import { bookTitle, readBookSettings } from "./book-reading";
import { noteOpened, saveBookmark } from "./bookmarks";
import { bookAncestors, readerHref, shelfHref, type Route } from "./routes";
import { restoreScroll } from "./scroll-memory";
import { Artwork, Breadcrumbs, Icon, Link, Progress, RequestMessage, useRequest } from "./ui";

function pageNumber(index: number) {
  return String(index + 1).padStart(3, "0");
}

function PageList({ book, bookRef, from }: { book: Book; bookRef: BookRef; from?: number }) {
  const previous = useRef<HTMLAnchorElement>(null);
  const { path, images } = bookRef;
  const reading = useRequest(useCallback(signal => readBookSettings({ path, images }, signal), [path, images]));
  const saved = reading.kind === "ready" ? reading.value.state.position?.page : undefined;
  const markedPage = from ?? saved;
  const parents = bookAncestors(bookRef);
  const parent = parents.at(-1);
  const first = book.pages[0];
  const total = book.pages.length;
  const title = bookTitle(book, bookRef);

  useLayoutEffect(() => {
    noteOpened(bookRef);
    if (from !== undefined) previous.current?.scrollIntoView({ block: "center" });
    else restoreScroll();
  }, [book, from]);
  useEffect(() => {
    // The server knows the position even when another device wrote it; keep this browser's bookmark in step.
    if (saved !== undefined && first) {
      saveBookmark({ path, direct: images === "direct", title, shelf: parent?.name ?? "", cover: first.thumb, page: saved, total });
    }
  }, [saved]);

  return (
    <>
      <Breadcrumbs parents={parents} current={title} />
      <header className="book-hero">
        <span className="cover">{first ? <Artwork src={first.thumb} /> : <Artwork src={null} />}</span>
        <div className="book-info">
          <h1>{title}</h1>
          <p className="book-sub">
            <span>{total} ページ</span>
            {saved !== undefined && total > 0 && <span className="mark"><Icon name="bookmark" />{saved + 1} ページ目まで</span>}
          </p>
          {saved !== undefined && total > 0 && <Progress page={saved} total={total} />}
          <div className="book-actions">
            {saved !== undefined && first && <Link className="btn primary" href={readerHref(bookRef)}>続きから読む</Link>}
            {first && <Link className={saved === undefined ? "btn primary" : "btn"} href={readerHref(bookRef, first.index)}>最初から読む</Link>}
            <Link className="btn quiet" href={parent ? shelfHref(parent.path) : "/"}>作品一覧</Link>
          </div>
        </div>
      </header>
      {total > 0 ? (
        <>
          <div className="section-title">
            <h2>ページ一覧</h2>
            {markedPage !== undefined && (
              <button type="button" className="btn quiet small"
                onClick={() => { previous.current?.scrollIntoView({ block: "center", behavior: "smooth" }); previous.current?.focus({ preventScroll: true }); }}>
                <Icon name="bookmark" />直前のページへ
              </button>
            )}
          </div>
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
                    className={`thumb${page.kind === "unreadable" ? " thumb-broken" : ""}`}
                    aria-label={`ページ ${number}${current ? "、直前のページ" : ""}${wide ? "、横長" : ""}${kindLabel ? `、${kindLabel}` : ""}`}
                    aria-current={current ? "true" : undefined}
                    ref={current ? previous : undefined}
                  >
                    {page.kind === "unreadable"
                      ? <span className="artwork art-broken" aria-hidden="true"><Icon name="warn" />読めない画像</span>
                      : <Artwork src={page.thumb} />}
                    {page.kind === "video" && <span className="play-mark" aria-hidden="true">▶</span>}
                    {current && <span className="thumb-mark"><Icon name="bookmark" />直前のページ</span>}
                    <span className="thumb-caption">{number}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </>
      ) : <p className="notice empty">この本にはページがありません。</p>}
    </>
  );
}

export function BookScreen({ route }: { route: Extract<Route, { kind: "book" }> }) {
  const { path, images } = route.book;
  const state = useRequest(useCallback(signal => api.book({ path, images }, signal), [path, images]));
  if (state.kind !== "ready") {
    return <><header className="shelf-head"><h1>ページ一覧</h1></header><RequestMessage state={state} label="本" /></>;
  }
  return <PageList book={state.value} bookRef={route.book} from={route.from} />;
}
