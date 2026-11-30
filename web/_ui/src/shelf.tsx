import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { api, type Entry, type Root, type Shelf } from "./api";
import { bookmarkRef, isFinished, loadBookmarks, removeBookmark, takeOpened, type Bookmark } from "./bookmarks";
import { ReadingDialog } from "./reading-dialog";
import { bookHref, readerHref, shelfHref } from "./routes";
import { restoreScroll } from "./scroll-memory";
import { Artwork, Breadcrumbs, Icon, Link, Progress, RequestMessage, useRequest } from "./ui";

type View = "large" | "grid" | "list";
type Sort = "default" | "most" | "fewest";
type Kind = "all" | "folder" | "book" | "reading";

const prefsKey = "hshelf.shelf.v1";
const filters = new Map<string, { query: string; kind: Kind }>();

function loadPrefs(): { view: View; sort: Sort } {
  try {
    const value = JSON.parse(localStorage.getItem(prefsKey) ?? "{}") as { view?: unknown; sort?: unknown };
    return {
      view: value.view === "list" || value.view === "large" ? value.view : "grid",
      sort: value.sort === "most" || value.sort === "fewest" ? value.sort : "default",
    };
  } catch {
    return { view: "grid", sort: "default" };
  }
}

function fold(text: string) {
  return text.normalize("NFKC").toLowerCase();
}

function entryLabel(entry: Entry) {
  switch (entry.kind) {
    case "folder": return "フォルダ";
    case "book-folder": return "漫画フォルダ";
    case "folder-images": return "このフォルダの画像";
    case "archive": return entry.name.toLowerCase().endsWith(".cbz") ? "CBZ" : "ZIP";
  }
}

function entryKey(entry: Entry) {
  return entry.path + (entry.kind === "folder-images" ? "?direct" : "");
}

function pagesOf(entry: Entry) {
  return "pageCount" in entry ? entry.pageCount : -1;
}

function EntryCard({ entry, mark, opened }: { entry: Entry; mark?: Bookmark; opened: boolean }) {
  const item = useRef<HTMLLIElement>(null);
  const folder = entry.kind === "folder";
  const unreadable = entry.kind === "archive" && entry.error === "unreadable";
  const label = entryLabel(entry);
  const href = folder
    ? shelfHref(entry.path)
    : bookHref({ path: entry.path, images: entry.kind === "folder-images" ? "direct" : undefined });
  useLayoutEffect(() => {
    if (opened) item.current?.scrollIntoView?.({ block: "center" });
  }, [opened]);

  const contents = (
    <>
      <span className="cover">
        {unreadable ? <span className="artwork art-broken" aria-hidden="true"><Icon name="warn" /></span> : <Artwork src={entry.cover} />}
        {folder && <span className="cover-kind" aria-hidden="true"><Icon name="folder" /></span>}
        {mark && <Progress page={mark.page} total={mark.total} />}
      </span>
      <span className="card-text">
        <strong>{entry.name}</strong>
        <span className="card-meta">
          {entry.kind !== "folder-images" && <span className="badge">{label}</span>}
          {unreadable
            ? <span className="unreadable">開けないアーカイブ</span>
            : "pageCount" in entry && <span>{entry.pageCount} ページ</span>}
          {mark && <span className="mark"><Icon name="bookmark" />{isFinished(mark) ? "読了" : `${mark.page + 1} まで`}</span>}
        </span>
      </span>
    </>
  );
  const className = `card ${folder ? "is-folder" : "is-book"}${unreadable ? " is-broken" : ""}`;
  return (
    <li ref={item} className={opened ? "just-opened" : undefined}>
      {unreadable ? <div className={className}>{contents}</div> : <Link className={className} href={href}>{contents}</Link>}
    </li>
  );
}

function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string; icon?: "tiles" | "grid" | "list" }[]; onChange: (value: T) => void;
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.icon && <Icon name={option.icon} />}{option.label}
        </button>
      ))}
    </div>
  );
}

function Contents({ shelf }: { shelf: Shelf }) {
  const { path, entries } = shelf;
  const remembered = filters.get(path);
  const [query, setQuery] = useState(remembered?.query ?? "");
  const [kind, setKind] = useState<Kind>(remembered?.kind ?? "all");
  const [prefs, setPrefs] = useState(loadPrefs);
  const [opened, setOpened] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const marks = useMemo(() => new Map(loadBookmarks().map(mark => [mark.path + (mark.direct ? "?direct" : ""), mark])), []);

  useLayoutEffect(() => {
    const last = takeOpened();
    if (!restoreScroll() && last) setOpened(last);
  }, []);
  useEffect(() => { filters.set(path, { query, kind }); }, [path, query, kind]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  function updatePrefs(patch: Partial<typeof prefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try { localStorage.setItem(prefsKey, JSON.stringify(next)); } catch { /* the choice just lasts for this visit */ }
  }

  const folders = entries.filter(entry => entry.kind === "folder").length;
  const broken = entries.filter(entry => entry.kind === "archive" && entry.error).length;
  const books = entries.length - folders - broken;
  const reading = entries.filter(entry => marks.has(entryKey(entry))).length;
  const shown = useMemo(() => {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const matched = entries.filter(entry => {
      if (kind === "folder" && entry.kind !== "folder") return false;
      if (kind === "book" && entry.kind === "folder") return false;
      if (kind === "reading" && !marks.has(entryKey(entry))) return false;
      const name = fold(entry.name);
      return terms.every(term => name.includes(term));
    });
    // The library order is the server's: folders first, then natural name order. Array.sort is stable, so ties keep it.
    if (prefs.sort === "most") matched.sort((a, b) => pagesOf(b) - pagesOf(a));
    if (prefs.sort === "fewest") matched.sort((a, b) => pagesOf(a) - pagesOf(b));
    return matched;
  }, [entries, query, kind, prefs.sort, marks]);

  if (entries.length === 0) return <p className="notice empty">表示できるフォルダや本がありません。</p>;

  const kinds: { value: Kind; label: string }[] = [
    { value: "all", label: `すべて ${entries.length}` },
    ...(folders > 0 && folders < entries.length ? [
      { value: "folder" as const, label: `フォルダ ${folders}` },
      { value: "book" as const, label: `本 ${books + broken}` },
    ] : []),
    ...(reading > 0 ? [{ value: "reading" as const, label: `栞あり ${reading}` }] : []),
  ];
  const narrowed = shown.length !== entries.length;

  return (
    <>
      <div className="toolbar" role="search">
        <label className="filter">
          <Icon name="search" />
          <input ref={input} type="search" value={query} placeholder="名前で絞り込む" aria-label="名前で絞り込む"
            enterkeyhint="search" autocomplete="off" spellcheck={false} onInput={event => setQuery(event.currentTarget.value)} />
          <span className="result-count" role="status">{narrowed ? `${shown.length} / ${entries.length} 件` : `${entries.length} 件`}</span>
        </label>
        <Segments label="表示" value={prefs.view} onChange={view => updatePrefs({ view })} options={[
          { value: "large", label: "表紙・大", icon: "tiles" },
          { value: "grid", label: "表紙・小", icon: "grid" },
          { value: "list", label: "リスト", icon: "list" },
        ]} />
        <div className="toolbar-chips">
          {kinds.length > 1 && <Segments label="種類" value={kind} options={kinds} onChange={setKind} />}
          <label className="sort">
            <span className="visually-hidden">並び順</span>
            <select value={prefs.sort} onChange={event => updatePrefs({ sort: event.currentTarget.value as Sort })}>
              <option value="default">ライブラリ順</option>
              <option value="most">ページの多い順</option>
              <option value="fewest">ページの少ない順</option>
            </select>
          </label>
        </div>
      </div>
      {shown.length > 0
        ? (
          <ul className={prefs.view === "list" ? "shelf-list" : `shelf-grid${prefs.view === "large" ? " large" : ""}`} role="list" aria-label="フォルダの中身">
            {shown.map(entry => {
              const key = entryKey(entry);
              return <EntryCard key={key} entry={entry} mark={marks.get(key)} opened={key === opened} />;
            })}
          </ul>
        )
        : (
          <p className="notice empty">
            条件に合う項目がありません。{" "}
            <button type="button" className="btn" onClick={() => { setQuery(""); setKind("all"); }}>絞り込みを解除</button>
          </p>
        )}
    </>
  );
}

function Folder({ path }: { path: string }) {
  const [settings, setSettings] = useState(false);
  const state = useRequest(useCallback(signal => api.entries(path, signal), [path]));
  const fallback = path.split("/").at(-1) ?? path;
  if (state.kind !== "ready") {
    return <><header className="shelf-head"><h1>{fallback}</h1></header><RequestMessage state={state} label="フォルダ" /></>;
  }

  const { breadcrumbs } = state.value;
  const title = breadcrumbs.at(-1)?.name ?? fallback;
  return (
    <>
      <Breadcrumbs parents={breadcrumbs.slice(0, -1)} current={title} />
      <header className="shelf-head">
        <h1>{title}</h1>
        <button type="button" className="btn quiet" onClick={() => setSettings(true)}><Icon name="tune" />このフォルダ以下の読み方</button>
      </header>
      {settings && <ReadingDialog target={{ path }} title={title} scope="folder" onClose={() => setSettings(false)} />}
      <Contents shelf={state.value} />
    </>
  );
}

function Resume() {
  const [marks, setMarks] = useState(() => loadBookmarks().filter(mark => !isFinished(mark)).slice(0, 12));
  if (marks.length === 0) return null;
  return (
    <section className="resume" aria-labelledby="resume-title">
      <h2 id="resume-title"><Icon name="bookmark" />続きから読む</h2>
      <ul className="resume-strip" role="list">
        {marks.map(mark => (
          <li key={mark.path + mark.direct}>
            <Link className="resume-card" href={readerHref(bookmarkRef(mark))}>
              <span className="cover"><Artwork src={mark.cover} /><Progress page={mark.page} total={mark.total} /></span>
              <span className="card-text">
                <strong>{mark.title}</strong>
                <span className="card-meta"><span>{mark.shelf}</span><span className="mark">{mark.page + 1} / {mark.total}</span></span>
              </span>
            </Link>
            <button type="button" className="resume-drop" aria-label={`${mark.title} を栞から外す`}
              onClick={() => { removeBookmark(mark); setMarks(marks.filter(item => item !== mark)); }}>×</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RootCard({ root }: { root: Root }) {
  return (
    <li>
      <Link className="root-card" href={shelfHref(root.path)}>
        {root.cover && <span className="root-glow" style={{ backgroundImage: `url("${encodeURI(root.cover)}")` }} aria-hidden="true" />}
        <span className="cover"><Artwork src={root.cover} /></span>
        <span className="root-text">
          <span className="eyebrow">コレクション</span>
          <strong>{root.name}</strong>
        </span>
        <Icon name="right" />
      </Link>
    </li>
  );
}

export function Library({ path, roots }: { path?: string; roots: ReturnType<typeof useRequest<Root[]>> }) {
  if (path) return <Folder key={path} path={path} />;
  return (
    <>
      <header className="shelf-head"><h1>本棚</h1></header>
      <Resume />
      <section aria-labelledby="roots-title">
        <h2 id="roots-title" className="section-title">コレクション{roots.kind === "ready" && <span>{roots.value.length}</span>}</h2>
        {roots.kind !== "ready"
          ? <RequestMessage state={roots} label="コレクション" />
          : roots.value.length > 0
            ? <ul className="root-grid" role="list" aria-label="コレクション">{roots.value.map(root => <RootCard key={root.path} root={root} />)}</ul>
            : <p className="notice empty">ルートが登録されていません。</p>}
      </section>
    </>
  );
}
