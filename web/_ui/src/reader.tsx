import type { TargetedMouseEvent, TargetedPointerEvent } from "preact";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { api, type Book, type BookRef, type Page, type ReadingState } from "./api";
import { bookTitle, readBookSettings, usePositionWriter } from "./book-reading";
import { layoutPages } from "./reader-layout";
import { ReadingDialog } from "./reading-dialog";
import { rememberBook } from "./recent";
import { bookAncestors, bookHref, shelfHref } from "./routes";
import { Link, RequestMessage, TitleText, useRequest } from "./ui";

type Anchor = { kind: "page"; index: number } | { kind: "end" };
type Drag = { id: number; x: number; scrollLeft: number; moved: boolean };
type VideoPage = Extract<Page, { kind: "video" }>;

export function ReaderScreen({ bookRef, page }: { bookRef: BookRef; page?: number }) {
  const { path, images } = bookRef;
  const resource = useRequest(useCallback(async signal => {
    const ref = { path, images };
    const [book, reading] = await Promise.all([api.book(ref, signal), readBookSettings(ref, signal)]);
    return { book, reading };
  }, [path, images]));

  if (resource.kind === "ready" && resource.value.book.pages.length > 0) {
    const { book, reading } = resource.value;
    const savedPage = reading.state.position?.page;
    const firstPage = page ?? savedPage ?? 0;
    return <Reader book={book} bookRef={bookRef} target={reading.target} initial={reading.state}
      firstPage={Math.min(firstPage, book.pages.length - 1)} />;
  }
  return (
    <div className="empty-state">
      <h1>リーダー</h1>
      {resource.kind === "ready"
        ? <p className="notice">この本にはページがありません。</p>
        : <RequestMessage state={resource} label="本" />}
      <Link className="action" href={bookHref(bookRef)}>← ページ一覧</Link>
    </div>
  );
}

function Reader({ book, bookRef, target, initial, firstPage }: {
  book: Book;
  bookRef: BookRef;
  target: BookRef;
  initial: ReadingState;
  firstPage: number;
}) {
  const [reading, setReading] = useState(initial);
  const [anchor, setAnchor] = useState<Anchor>({ kind: "page", index: firstPage });
  const [controls, setControls] = useState(false);
  const [settings, setSettings] = useState(false);
  const [playing, setPlaying] = useState<VideoPage>();
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [positionError, setPositionError] = useState(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const surface = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const suppressClick = useRef(false);
  const settleTimer = useRef<number | undefined>(undefined);
  const savePosition = usePositionWriter(book.path, setPositionError);
  const { direction } = reading.effective;
  const rtl = direction === "rtl";
  const title = bookTitle(book, bookRef);
  const parent = bookAncestors(bookRef).at(-1);
  const shelf = parent ? shelfHref(parent.path) : "/";
  const last = book.pages.length - 1;
  const page = anchor.kind === "page" ? anchor.index : last;
  const end = anchor.kind === "end";
  const layout = useMemo(() => layoutPages(
    book.pages.map(item => item.kind === "unreadable" ? { width: 16, height: 9 } : item), viewport, reading.effective,
  ), [book, viewport, reading]);
  const { stops } = layout;
  const active = end ? stops.length : stops.findIndex(stop => stop.pages.includes(page));
  const { width } = viewport;
  const padding = (width - stops[0].width) / 2;
  const offset = rtl ? width : padding;
  const endX = rtl ? 0 : padding + layout.width;
  const count = (stops[active]?.pages ?? [page]).map(index => index + 1).join("–") + ` / ${book.pages.length}`;
  const list = bookHref(bookRef, page);

  function scrollTarget(index: number) {
    const stop = stops[index];
    return stop ? offset + stop.x + (stop.width - width) / 2 : endX;
  }

  function closestStop(scrollLeft: number) {
    let best = active;
    let distance = Math.abs(scrollTarget(active) - scrollLeft);
    for (let index = 0; index <= stops.length; index++) {
      const next = Math.abs(scrollTarget(index) - scrollLeft);
      if (next < distance) {
        best = index;
        distance = next;
      }
    }
    return best;
  }

  function selectPage(next: number) {
    if (next !== page || end) {
      setAnchor({ kind: "page", index: next });
      savePosition(next);
    }
  }

  function goToStop(index: number) {
    const next = Math.max(0, Math.min(index, stops.length));
    if (next === active) {
      if (stage.current) stage.current.scrollLeft = scrollTarget(next);
    } else if (next === stops.length) {
      setAnchor({ kind: "end" });
      savePosition(last);
    } else {
      selectPage(stops[next].pages[0]);
    }
  }

  function dismissControls() {
    if (surface.current?.contains(document.activeElement) && document.activeElement !== surface.current) {
      surface.current.focus({ preventScroll: true });
    }
    setControls(false);
  }

  async function toggleFullscreen() {
    if (!canFullscreen) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await surface.current?.requestFullscreen();
    } catch {
      setCanFullscreen(false);
    }
  }

  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    function measure(element: HTMLDivElement) {
      const { clientWidth: width, clientHeight: height } = element;
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    }
    measure(node);
    const observer = new ResizeObserver(() => measure(node));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (stage.current) stage.current.scrollLeft = scrollTarget(active);
    return () => window.clearTimeout(settleTimer.current);
  }, [layout, active]);

  useEffect(() => {
    rememberBook({ path: bookRef.path, images: bookRef.images, title, page, total: book.pages.length,
      cover: book.pages[0].thumb, openedAt: Date.now() });
  }, [page]);

  useEffect(() => {
    if (firstPage !== initial.position?.page) savePosition(firstPage);
    setCanFullscreen(document.fullscreenEnabled && typeof surface.current?.requestFullscreen === "function");
    function fullscreenChanged() {
      const enabled = document.fullscreenElement === surface.current;
      setFullscreen(enabled);
      if (!enabled) dismissControls();
    }
    document.addEventListener("fullscreenchange", fullscreenChanged);
    return () => document.removeEventListener("fullscreenchange", fullscreenChanged);
  }, []);

  useLayoutEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (settings || playing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === " " && event.target instanceof HTMLButtonElement && event.target.classList.contains("play-mark")) return;
      if (event.key === "Escape") {
        dismissControls();
        if (document.fullscreenElement === surface.current) void document.exitFullscreen().catch(() => {});
        return;
      }
      if (event.key.toLowerCase() === "f" && !event.repeat) {
        void toggleFullscreen();
        return;
      }
      const step = ({ ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, " ": 1, PageDown: 1, PageUp: -1 } as Record<string, number>)[event.key];
      if (typeof step !== "number") return;
      event.preventDefault();
      event.stopPropagation();
      dismissControls();
      goToStop(active + step);
    }
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  });

  function onScroll() {
    window.clearTimeout(settleTimer.current);
    if (drag.current) return;
    settleTimer.current = window.setTimeout(() => {
      if (!stage.current) return;
      const next = closestStop(stage.current.scrollLeft);
      if (next !== active) goToStop(next);
    }, 140);
  }

  function pointerDown(event: TargetedPointerEvent<HTMLDivElement>) {
    suppressClick.current = false;
    if (event.pointerType !== "mouse" || event.button !== 0 ||
      (event.target instanceof Element && event.target.closest("a, button"))) return;
    const element = event.currentTarget;
    window.clearTimeout(settleTimer.current);
    drag.current = { id: event.pointerId, x: event.clientX, scrollLeft: element.scrollLeft, moved: false };
    element.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: TargetedPointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const delta = event.clientX - gesture.x;
    if (!gesture.moved && Math.abs(delta) < 6) return;
    if (!gesture.moved) {
      gesture.moved = true;
      event.currentTarget.classList.add("dragging");
      dismissControls();
    }
    event.currentTarget.scrollLeft = gesture.scrollLeft - delta;
  }

  function finishDrag(event: TargetedPointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = undefined;
    if (!gesture.moved) return;
    suppressClick.current = true;
    const element = event.currentTarget;
    let next = active;
    if (event.type === "pointerup") {
      const delta = event.clientX - gesture.x;
      const nearest = closestStop(element.scrollLeft);
      next = nearest === active && Math.abs(delta) >= Math.min(96, width * .12)
        ? active + ((delta > 0) === rtl ? 1 : -1)
        : nearest;
    }
    element.classList.remove("dragging");
    goToStop(next);
  }

  function clickStage(event: TargetedMouseEvent<HTMLDivElement>) {
    if (suppressClick.current || (event.target instanceof Element && event.target.closest("a, button"))) return;
    const fraction = (event.clientX - event.currentTarget.getBoundingClientRect().left) / width;
    if (fraction > .25 && fraction < .75) setControls(visible => !visible);
    else {
      dismissControls();
      goToStop(active + ((fraction >= .75) !== rtl ? 1 : -1));
    }
  }

  return (
    <section ref={surface} tabIndex={-1} className="reader" aria-label={title}>
      <div ref={stage} className="reader-stage" role="region" aria-label="ページ表示" onScroll={onScroll}
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={finishDrag}
        onPointerCancel={finishDrag} onLostPointerCapture={finishDrag} onClick={clickStage}>
        {width > 0 && (
          <div className="reader-rail" style={{ width: `${padding + layout.width + width}px` }}>
            {stops.map(stop => (
              <div key={stop.pages[0]} className="reader-stop" style={{ left: `${offset + stop.x}px`, width: `${stop.width}px` }}>
                {stop.pages.map(index => {
                  const box = layout.pages[index];
                  const item = book.pages[index];
                  const style = { left: `${box.x - stop.x}px`, width: `${box.width}px`, height: `${box.height}px` };
                  if (item.kind === "unreadable") {
                    return <div key={index} className="reader-sheet unreadable-sheet" style={style}>この画像は読めません</div>;
                  }
                  const visible = stop.pages.includes(page) && !end;
                  const image = {
                    src: item.image, alt: `ページ ${index + 1}: ${item.name}`,
                    loading: visible ? "eager" : "lazy", decoding: "async", draggable: false,
                  } as const;
                  if (item.kind === "image") {
                    return <img key={index} {...image} className="reader-sheet" style={style} />;
                  }
                  return <div key={index} className="reader-sheet video-sheet" style={style}>
                    <img {...image} />
                    <button type="button" className="play-mark" tabIndex={visible ? 0 : -1}
                      aria-label={`ページ ${index + 1} の動画を再生`} onClick={() => setPlaying(item)}>▶</button>
                  </div>;
                })}
              </div>
            ))}
            <section className="reader-stop reader-end" aria-label="読了" inert={!end} style={{ left: `${endX}px`, width: `${width}px` }}>
              <div className="end-card">
                <p className="end-mark" aria-hidden="true">✓</p>
                <h2>読了</h2>
                <p className="end-title">{title}</p>
                <p className="end-pages">{book.pages.length} ページ</p>
                <div className="end-actions">
                  <Link className="action primary" href={bookHref(bookRef, last)}>ページ一覧に戻る</Link>
                  <Link className="action" href={shelf}>本棚に戻る</Link>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
      <button type="button" className="action reader-toggle visually-hidden" aria-expanded={controls}
        onClick={() => setControls(visible => !visible)}>{controls ? "操作パネルを閉じる" : "操作パネルを開く"}</button>
      <header className="reader-overlay reader-top" hidden={!controls}>
        <Link className="rbtn rbtn-back" href={list}>← ページ一覧</Link>
        <h1><TitleText text={title} /></h1>
        <div className="reader-actions">
          <Link className="rbtn" href={shelf}><span aria-hidden="true" className="rbtn-icon">▤</span>作品一覧</Link>
          <button type="button" className="rbtn" onClick={() => setSettings(true)}>
            <span aria-hidden="true" className="rbtn-icon">⚙</span>この本の読み方
          </button>
          {canFullscreen && <button type="button" className="rbtn" onClick={() => void toggleFullscreen()}>
            <span aria-hidden="true" className="rbtn-icon">{fullscreen ? "⤡" : "⤢"}</span>
            {fullscreen ? "フルスクリーンを終了" : "フルスクリーン"}
          </button>}
        </div>
      </header>
      <footer className="reader-overlay reader-bottom" hidden={!controls}>
        <div className="reader-dock">
          <div className="reader-scrubber">
            <button type="button" className="rbtn rbtn-step" aria-label="左へ送る" disabled={rtl ? end : active === 0}
              onClick={() => goToStop(active + (rtl ? 1 : -1))}>←</button>
            <input type="range" min={1} max={book.pages.length} value={page + 1} dir={direction}
              aria-label="ページ位置" aria-valuetext={count} onInput={event => selectPage(Number(event.currentTarget.value) - 1)} />
            <button type="button" className="rbtn rbtn-step" aria-label="右へ送る" disabled={rtl ? active === 0 : end}
              onClick={() => goToStop(active + (rtl ? -1 : 1))}>→</button>
          </div>
          <div className="reader-status">
            <output className="reader-count">{end ? `読了 / ${book.pages.length}` : count}</output>
            <span className="reader-binding">{rtl ? "右綴じ" : "左綴じ"}</span>
            <p className="reader-hint">中央で操作パネル · 左右の端・ドラッグ・矢印キーで送る · F でフルスクリーン</p>
          </div>
          {positionError && <p role="alert" className="reader-error">読みかけ位置を保存できませんでした。</p>}
        </div>
      </footer>
      {settings && <ReadingDialog target={target} title={title} scope="book" initial={reading}
        onSaved={setReading} onClose={() => setSettings(false)} />}
      {playing && <VideoDialog page={playing} onClose={() => setPlaying(undefined)} />}
    </section>
  );
}

function VideoDialog({ page, onClose }: { page: VideoPage; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} className="video-dialog" aria-labelledby="video-title" onClose={onClose}>
      <h2 id="video-title">{page.name}</h2>
      <video controls autoPlay playsInline src={page.video} poster={page.image} onError={() => setFailed(true)} />
      {failed && <p role="status">このブラウザでは動画を再生できません。</p>}
      <form method="dialog" className="video-dialog-actions">
        <a className="action ghost" href={page.video} download>動画をダウンロード</a>
        <button className="action primary" type="submit">閉じる</button>
      </form>
    </dialog>
  );
}
