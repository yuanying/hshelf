import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "./api";
import { BookScreen } from "./book";
import { ReaderScreen } from "./reader";
import { bookHref, parseRoute, readerHref, shelfHref, type Route } from "./routes";
import { leavePage } from "./scroll-memory";
import { Library } from "./shelf";
import { Icon, Link, useRequest } from "./ui";

type CatalogRoute = Exclude<Route, { kind: "reader" }>;

function Catalog({ route, main }: { route: CatalogRoute; main: RefObject<HTMLElement | null> }) {
  const roots = useRequest(api.roots);
  const path = route.kind === "shelf" ? route.path : route.kind === "book" ? route.book.path : undefined;
  const rootPath = path && `/${path.split("/")[1]}`;
  return (
    <>
      <a href="#main" className="skip">本文へ</a>
      <header className="topbar">
        <Link href="/" className="brand" aria-current={route.kind === "roots" ? "page" : undefined}>
          <Icon name="bookmark" /><span>hshelf</span>
        </Link>
        {roots.kind === "ready" && roots.value.length > 0 && (
          <nav className="root-tabs" aria-label="コレクション">
            {roots.value.map(root => (
              <Link key={root.path} href={shelfHref(root.path)} aria-current={root.path === rootPath ? "location" : undefined}>
                {root.name}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main id="main" ref={main} tabIndex={-1} className="catalog">
        {(route.kind === "roots" || route.kind === "shelf") && <Library path={route.kind === "shelf" ? route.path : undefined} roots={roots} />}
        {route.kind === "book" && <BookScreen key={bookHref(route.book)} route={route} />}
        {route.kind === "not-found" && <><h1>ページが見つかりません</h1><p><Link className="btn" href="/">本棚へ戻る</Link></p></>}
      </main>
    </>
  );
}

export function App() {
  const [url, setUrl] = useState(() => new URL(location.href));
  const main = useRef<HTMLElement>(null);
  const current = useRef(url.href);
  const route = parseRoute(url);
  current.current = url.href;

  useEffect(() => {
    history.scrollRestoration = "manual";
    function onPopState() {
      leavePage(current.current, location.href);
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
      leavePage(url.href);
      history.pushState(null, "", next);
      setUrl(next);
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }

  return (
    <div onClick={navigate}>
      {route.kind === "reader"
        ? <main id="main" ref={main} tabIndex={-1}><ReaderScreen key={readerHref(route.book, route.page)} bookRef={route.book} page={route.page} /></main>
        : <Catalog route={route} main={main} />}
    </div>
  );
}
