import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api, type Entry, type Root } from "./api";
import { ReadingDialog } from "./reading-dialog";
import { loadRecent, usePreference, type RecentBook } from "./recent";
import { bookHref, readerHref, shelfHref } from "./routes";
import { Artwork, Link, RequestMessage, TitleText, TopBar, useRequest } from "./ui";

function entryLabel(entry: Entry) {
  switch (entry.kind) {
    case "folder": return "フォルダ";
    case "book-folder": return "漫画フォルダ";
    case "folder-images": return "このフォルダの画像";
    case "archive": return entry.name.toLowerCase().endsWith(".cbz") ? "CBZ" : "ZIP";
  }
}

function Card({ entry }: { entry: Entry }) {
  const folder = entry.kind === "folder";
  const unreadable = entry.kind === "archive" && entry.error === "unreadable";
  const label = entryLabel(entry);
  const href = folder
    ? shelfHref(entry.path)
    : bookHref({ path: entry.path, images: entry.kind === "folder-images" ? "direct" : undefined });
  const contents = (
    <>
      <span className="item-cover">
        <Artwork src={entry.cover} />
        {unreadable && <span className="item-broken" aria-hidden="true">×</span>}
      </span>
      <span className="item-info">
        <strong>{entry.kind === "archive" ? <TitleText text={entry.name} /> : entry.name}</strong>
        <span className="item-meta">
          {label !== entry.name && <span className={`kind kind-${entry.kind}`}>{label}</span>}
          {unreadable
            ? <span className="unreadable">開けないアーカイブ</span>
            : "pageCount" in entry && <span className="pages">{entry.pageCount} ページ</span>}
        </span>
      </span>
    </>
  );
  return (
    <li className={`item item-${entry.kind}${unreadable ? " is-unreadable" : ""}`}>
      {unreadable ? <div className="item-link">{contents}</div> : <Link className="item-link" href={href}>{contents}</Link>}
    </li>
  );
}

const sorts = ["api", "name", "pages"] as const;
const views = ["covers", "list"] as const;
type Sort = typeof sorts[number];
const collator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase();
}

function arrange(entries: Entry[], query: string, sort: Sort) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const matched = words.length ? entries.filter(entry => words.every(word => normalize(entry.name).includes(word))) : entries;
  if (sort === "api") return matched;
  const pages = (entry: Entry) => "pageCount" in entry ? entry.pageCount : -1;
  // フォルダは常に先に置き、本の中だけを並べ替える。
  return [...matched].sort((a, b) =>
    Number(b.kind === "folder") - Number(a.kind === "folder") ||
    (sort === "pages" ? pages(b) - pages(a) : 0) ||
    collator.compare(a.name, b.name));
}

function summary(entries: Entry[]) {
  const folders = entries.filter(entry => entry.kind === "folder").length;
  const broken = entries.filter(entry => entry.kind === "archive" && entry.error === "unreadable").length;
  const books = entries.length - folders;
  return [folders && `フォルダ ${folders}`, books && `本 ${books}`, broken && `開けない ${broken}`].filter(Boolean).join(" · ");
}

function Folder({ path }: { path: string }) {
  const [settings, setSettings] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = usePreference<Sort>("shelf.sort", sorts, "api");
  const [view, setView] = usePreference("shelf.view", views, "covers");
  const search = useRef<HTMLInputElement>(null);
  const state = useRequest(useCallback(signal => api.entries(path, signal), [path]));
  const entries = state.kind === "ready" ? state.value.entries : [];
  const shown = useMemo(() => arrange(entries, query, sort), [entries, query, sort]);

  // 「/」で名前の絞り込みへ。数百冊の中から名前で探すときの近道。
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      const target = event.target;
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey ||
        (target instanceof HTMLElement && target.closest("input, select, textarea, dialog"))) return;
      event.preventDefault();
      search.current?.focus();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  const fallbackTitle = path.split("/").at(-1) ?? path;
  if (state.kind !== "ready") {
    return <><TopBar current={fallbackTitle} /><div className="folder-head"><h1>{fallbackTitle}</h1></div><RequestMessage state={state} label="フォルダ" /></>;
  }

  const { breadcrumbs } = state.value;
  const title = breadcrumbs.at(-1)?.name ?? fallbackTitle;
  return (
    <>
      <TopBar parents={breadcrumbs.slice(0, -1)} current={title} />
      <div className="folder-head">
        <div className="folder-title">
          <h1>{title}</h1>
          <p className="folder-summary">{summary(entries) || "空のフォルダ"}</p>
        </div>
        <button type="button" className="action ghost" onClick={() => setSettings(true)}>
          <span aria-hidden="true" className="icon">⚙</span> このフォルダ以下の読み方
        </button>
      </div>
      {settings && <ReadingDialog target={{ path }} title={title} scope="folder" onClose={() => setSettings(false)} />}
      {entries.length > 0 && (
        <div className="toolbar" role="search">
          <label className="filter">
            <span className="visually-hidden">名前で絞り込む</span>
            <span aria-hidden="true" className="filter-icon">⌕</span>
            <input ref={search} type="search" value={query} placeholder="名前で絞り込む" enterKeyHint="search"
              onInput={event => setQuery(event.currentTarget.value)}
              onKeyDown={event => { if (event.key === "Escape") setQuery(""); }} />
            <kbd aria-hidden="true">/</kbd>
          </label>
          <span className="toolbar-count" aria-live="polite">
            {query ? `${shown.length} / ${entries.length} 件` : `${entries.length} 件`}
          </span>
          <label className="sort">
            <span className="visually-hidden">並び順</span>
            <select value={sort} onChange={event => setSort(sorts.find(item => item === event.currentTarget.value) ?? "api")}>
              <option value="api">フォルダの順</option>
              <option value="name">名前順</option>
              <option value="pages">ページの多い順</option>
            </select>
          </label>
          <div className="segmented" role="group" aria-label="表示">
            <button type="button" aria-pressed={view === "covers"} onClick={() => setView("covers")}>
              <span aria-hidden="true">▦</span><span className="seg-label">表紙</span>
            </button>
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              <span aria-hidden="true">☰</span><span className="seg-label">一覧</span>
            </button>
          </div>
        </div>
      )}
      {entries.length === 0
        ? <p className="notice">表示できるフォルダや本がありません。</p>
        : shown.length === 0
          ? <p className="notice">「{query}」を名前に含む項目はありません。</p>
          : <ul className={`items items-${view}`} role="list" aria-label="フォルダの中身">
            {shown.map(entry => <Card key={entry.path} entry={entry} />)}
          </ul>}
    </>
  );
}

function RecentShelf({ books }: { books: RecentBook[] }) {
  return (
    <section className="recent" aria-labelledby="recent-title">
      <h2 id="recent-title">続きから</h2>
      <ul className="recent-list" role="list">
        {books.map(book => {
          const done = Math.min(1, (book.page + 1) / Math.max(1, book.total));
          return (
            <li key={`${book.path}?${book.images ?? ""}`}>
              <Link className="recent-card" href={readerHref({ path: book.path, images: book.images })}>
                <span className="recent-cover"><Artwork src={book.cover} /></span>
                <span className="recent-info">
                  <strong><TitleText text={book.title} /></strong>
                  <span className="recent-page">{book.page + 1} / {book.total} ページ</span>
                  <span className="meter" aria-hidden="true"><span style={{ width: `${done * 100}%` }} /></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Collection({ root }: { root: Root }) {
  return (
    <li>
      <Link className="collection" href={shelfHref(root.path)}>
        <Artwork src={root.cover} />
        <span className="collection-name">{root.name}</span>
      </Link>
    </li>
  );
}

function Roots() {
  const roots = useRequest(api.roots);
  const [recent] = useState(loadRecent);
  return (
    <>
      <TopBar />
      <div className="home">
        {recent.length > 0 && <RecentShelf books={recent.slice(0, 8)} />}
        <section className="collections" aria-labelledby="collections-title">
          <div className="section-head">
            <h1 id="collections-title">コレクション</h1>
            {roots.kind === "ready" && <span>{roots.value.length}</span>}
          </div>
          {roots.kind !== "ready"
            ? <RequestMessage state={roots} label="ルート" />
            : roots.value.length > 0
              ? <ul className="collection-grid" role="list" aria-label="コレクション">
                {roots.value.map(root => <Collection key={root.path} root={root} />)}
              </ul>
              : <p className="notice">ルートが登録されていません。</p>}
        </section>
      </div>
    </>
  );
}

export function Library({ path }: { path?: string }) {
  return path ? <Folder key={path} path={path} /> : <Roots />;
}
