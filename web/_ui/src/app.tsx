import { useEffect, useRef, useState } from "preact/hooks";
import { BookScreen } from "./book";
import { ReaderScreen } from "./reader";
import { bookHref, parseRoute, readerHref } from "./routes";
import { Library } from "./shelf";
import { Link } from "./ui";

export function App() {
  const [url, setUrl] = useState(() => new URL(location.href));
  const main = useRef<HTMLElement>(null);
  const route = parseRoute(url);

  useEffect(() => {
    function onPopState() {
      setUrl(new URL(location.href));
      main.current?.focus({ preventScroll: true });
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function navigate(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest("a[data-route]");
    if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const next = new URL(link.href);
    if (next.origin !== url.origin || next.hash) return;
    event.preventDefault();
    if (next.href !== url.href) {
      history.pushState(null, "", next);
      setUrl(next);
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }

  return (
    <div onClick={navigate}>
      {route.kind !== "reader" && <>
        <a href="#main" className="skip">本文へ</a>
        <header className="topbar">
          <div className="bar-inner">
            <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span> hshelf</Link>
            <span className="edition">PRIVATE LIBRARY</span>
          </div>
        </header>
      </>}
      <main id="main" ref={main} tabIndex={-1} className={route.kind === "book" ? "page-view" : "catalog-view"}>
        {(route.kind === "roots" || route.kind === "shelf") && <Library path={route.kind === "shelf" ? route.path : undefined} />}
        {route.kind === "book" && <BookScreen key={bookHref(route.book)} route={route} />}
        {route.kind === "reader" && <ReaderScreen key={readerHref(route.book, route.page)} bookRef={route.book} page={route.page} />}
        {route.kind === "not-found" && <><h1>ページが見つかりません</h1><Link href="/">本棚へ戻る</Link></>}
      </main>
    </div>
  );
}
