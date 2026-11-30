import { useCallback, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api, type Book, type BookRef } from "./api";
import { bookTitle, readBookSettings } from "./book-reading";
import { bookAncestors, readerHref, shelfHref, type Route } from "./routes";
import { Artwork, Link, RequestMessage, TitleText, TopBar, useRequest } from "./ui";

function pageNumber(index: number) {
  return String(index + 1).padStart(3, "0");
}

function bookKind(ref: BookRef) {
  if (ref.images) return "このフォルダの画像";
  const extension = /\.(cbz|zip)$/i.exec(ref.path)?.[1];
  return extension ? extension.toUpperCase() : "漫画フォルダ";
}

function stats(book: Book) {
  const wide = book.pages.filter(page => page.kind !== "unreadable" && page.width > page.height).length;
  const videos = book.pages.filter(page => page.kind === "video").length;
  const broken = book.pages.filter(page => page.kind === "unreadable").length;
  return [`${book.pages.length} ページ`, wide && `横長 ${wide}`, videos && `動画 ${videos}`, broken && `読めない ${broken}`]
    .filter(Boolean).join(" · ");
}

function navigateTo(href: string) {
  history.pushState(null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function PageList({ book, bookRef, from }: { book: Book; bookRef: BookRef; from?: number }) {
  const previous = useRef<HTMLAnchorElement>(null);
  const { path, images } = bookRef;
  const reading = useRequest(useCallback(signal => readBookSettings({ path, images }, signal), [path, images]));
  const saved = reading.kind === "ready" ? reading.value.state.position?.page : undefined;
  const markedPage = from ?? saved;
  const [jump, setJump] = useState("");
  useLayoutEffect(() => {
    if (from !== undefined) previous.current?.scrollIntoView({ block: "center" });
  }, [book, from]);

  const parents = bookAncestors(bookRef);
  const parent = parents.at(-1);
  const first = book.pages[0];
  const title = bookTitle(book, bookRef);
  const total = book.pages.length;

  function openJump(event: SubmitEvent) {
    event.preventDefault();
    const number = Number(jump);
    if (!Number.isInteger(number) || number < 1 || number > total) return;
    navigateTo(readerHref(bookRef, book.pages[number - 1].index));
  }

  return (
    <>
      <TopBar parents={parents} current={title} />
      <div className="book-layout">
        <aside className="book-panel" aria-labelledby="book-title">
          <div className="book-cover">{first ? <Artwork src={first.thumb} /> : <Artwork src={null} />}</div>
          <div className="book-info">
            <p className="kicker">{bookKind(bookRef)}</p>
            <h1 id="book-title"><TitleText text={title} /></h1>
            <p className="book-stats">{stats(book)}</p>
            {saved !== undefined && total > 0 && (
              <div className="book-progress">
                <span>前回 {Math.min(saved, total - 1) + 1} / {total} ページ
                  {markedPage === saved && <button type="button" className="link-button"
                    onClick={() => previous.current?.scrollIntoView({ block: "center", behavior: "smooth" })}>一覧で見る ↓</button>}
                </span>
                <span className="meter" aria-hidden="true"><span style={{ width: `${Math.min(1, (saved + 1) / total) * 100}%` }} /></span>
              </div>
            )}
            <div className="book-actions">
              {saved !== undefined && first && <Link className="action primary wide" href={readerHref(bookRef)}>続きから読む</Link>}
              {first && <Link className={`action wide${saved === undefined ? " primary" : ""}`} href={readerHref(bookRef, first.index)}>最初から読む</Link>}
              <Link className="action ghost wide" href={parent ? shelfHref(parent.path) : "/"}>
                <span aria-hidden="true">←</span> 作品一覧へ
              </Link>
            </div>
            {total > 1 && (
              <form className="jump" onSubmit={openJump}>
                <label htmlFor="jump-page">ページを指定して開く</label>
                <div className="jump-row">
                  <input id="jump-page" type="number" inputMode="numeric" min={1} max={total} placeholder={`1–${total}`}
                    value={jump} onInput={event => setJump(event.currentTarget.value)} />
                  <button type="submit" className="action">開く</button>
                </div>
              </form>
            )}
          </div>
        </aside>
        <section className="book-pages" aria-labelledby="pages-title">
          <h2 id="pages-title" className="section-head">ページ一覧 <span>{total}</span></h2>
          {total > 0 ? (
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
                      className={`thumb thumb-${page.kind}`}
                      aria-label={`ページ ${number}${current ? "、直前のページ" : ""}${wide ? "、横長" : ""}${kindLabel ? `、${kindLabel}` : ""}`}
                      aria-current={current ? "true" : undefined}
                      ref={current ? previous : undefined}
                    >
                      <Artwork src={page.kind === "unreadable" ? null : page.thumb} />
                      {page.kind === "video" && <span className="play-mark" aria-hidden="true">▶</span>}
                      {page.kind === "unreadable" && <span className="thumb-broken" aria-hidden="true">読めない画像</span>}
                      {current && <span className="thumb-flag">直前のページ</span>}
                      <span className="thumb-caption">{number}</span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : <p className="notice">この本にはページがありません。</p>}
        </section>
      </div>
    </>
  );
}

export function BookScreen({ route }: { route: Extract<Route, { kind: "book" }> }) {
  const { path, images } = route.book;
  const state = useRequest(useCallback(signal => api.book({ path, images }, signal), [path, images]));
  if (state.kind !== "ready") {
    return <><TopBar parents={bookAncestors(route.book)} current={path.split("/").at(-1)} /><RequestMessage state={state} label="本" /></>;
  }
  return <PageList book={state.value} bookRef={route.book} from={route.from} />;
}
