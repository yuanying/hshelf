import { useCallback, useState } from "preact/hooks";
import { api, type Entry, type Root } from "./api";
import { ReadingDialog } from "./reading-dialog";
import { bookHref, shelfHref } from "./routes";
import { Artwork, Breadcrumbs, Link, RequestMessage, useRequest } from "./ui";

function entryLabel(entry: Entry) {
  switch (entry.kind) {
    case "folder": return "フォルダ";
    case "book-folder": return "漫画フォルダ";
    case "folder-images": return "このフォルダの画像";
    case "archive": return entry.name.toLowerCase().endsWith(".cbz") ? "CBZ" : "ZIP";
  }
}

function Card({ item }: { item: Root | Entry }) {
  const entry = "kind" in item ? item : undefined;
  const folder = !entry || entry.kind === "folder";
  const unreadable = entry?.kind === "archive" && entry.error === "unreadable";
  const label = entry ? entryLabel(entry) : "ルート";
  const href = folder
    ? shelfHref(item.path)
    : bookHref({ path: item.path, images: entry.kind === "folder-images" ? "direct" : undefined });
  const contents = (
    <>
      <Artwork src={item.cover} />
      <span className="tile-info">
        <strong>{item.name}</strong>
        <span className="tile-meta">
          {label !== item.name && <span className={`badge${folder ? " folder-type" : ""}`}>{label}</span>}
          {unreadable
            ? <span className="unreadable">開けないアーカイブ</span>
            : entry && "pageCount" in entry && <span>{entry.pageCount} ページ</span>}
        </span>
      </span>
    </>
  );
  return <li>{unreadable ? <div className="tile">{contents}</div> : <Link className="tile" href={href}>{contents}</Link>}</li>;
}

function ShelfHeader({ title, section, count, onSettings }: {
  title: string; section: string; count?: number; onSettings?: () => void;
}) {
  return (
    <header>
      <p className="eyebrow">Library index</p>
      <div className="shelf-heading">
        <h1>{title}</h1>
        {onSettings && <button type="button" className="action" onClick={onSettings}>このフォルダ以下の読み方</button>}
      </div>
      <div className="grid-head">
        <h2>{section}</h2>
        {count !== undefined && <span>{count} 項目</span>}
      </div>
    </header>
  );
}

function Folder({ path }: { path: string }) {
  const [settings, setSettings] = useState(false);
  const state = useRequest(useCallback(signal => api.entries(path, signal), [path]));
  if (state.kind !== "ready") {
    return <><ShelfHeader title={path.split("/").at(-1) ?? path} section="フォルダの中身" /><RequestMessage state={state} label="フォルダ" /></>;
  }

  const { breadcrumbs, entries } = state.value;
  const title = breadcrumbs.at(-1)?.name ?? path.split("/").at(-1) ?? path;
  return (
    <>
      <Breadcrumbs parents={breadcrumbs.slice(0, -1)} current={title} />
      <ShelfHeader title={title} section="フォルダの中身" count={entries.length} onSettings={() => setSettings(true)} />
      {settings && <ReadingDialog target={{ path }} title={title} scope="folder" onClose={() => setSettings(false)} />}
      {entries.length > 0
        ? <ul className="shelf-grid" role="list" aria-label="フォルダの中身">{entries.map(entry => <Card key={entry.path} item={entry} />)}</ul>
        : <p className="notice">表示できるフォルダや本がありません。</p>}
    </>
  );
}

export function Library({ path }: { path?: string }) {
  const roots = useRequest(api.roots);
  const rootPath = path && `/${path.split("/")[1]}`;
  return (
    <div className="shelf-layout">
      <nav className="shelf-sidebar" aria-label="ルート">
        <p className="eyebrow">Library roots</p>
        {roots.kind === "ready"
          ? roots.value.map(root => (
            <Link key={root.path} href={shelfHref(root.path)} aria-current={root.path === rootPath ? "location" : undefined}>
              {root.name}
            </Link>
          ))
          : <RequestMessage state={roots} label="ルート" />}
      </nav>
      <section>
        {path ? <Folder key={path} path={path} /> : (
          <>
            <Breadcrumbs parents={[]} />
            <ShelfHeader title="本棚" section="コレクション" count={roots.kind === "ready" ? roots.value.length : undefined} />
            {roots.kind === "ready" && (
              roots.value.length > 0
                ? <ul className="shelf-grid" role="list" aria-label="コレクション">{roots.value.map(root => <Card key={root.path} item={root} />)}</ul>
                : <p className="notice">ルートが登録されていません。</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
