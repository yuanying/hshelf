import { useCallback, useState } from "preact/hooks";
import { api, type Entry } from "./api";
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

function EntryCard({ entry }: { entry: Entry }) {
  const folder = entry.kind === "folder";
  const unreadable = entry.kind === "archive" && entry.error === "unreadable";
  const label = entryLabel(entry);
  const href = folder
    ? shelfHref(entry.path)
    : bookHref({ path: entry.path, images: entry.kind === "folder-images" ? "direct" : undefined });
  const contents = (
    <>
      <span className="tile-cover"><Artwork src={entry.cover} /></span>
      <span className="tile-info">
        <strong>{entry.name}</strong>
        <span className="tile-meta">
          {label !== entry.name && <span className="badge">{label}</span>}
          {unreadable
            ? <span className="unreadable">開けないアーカイブ</span>
            : "pageCount" in entry && <span>{entry.pageCount} ページ</span>}
        </span>
      </span>
    </>
  );
  return <li>{unreadable ? <div className="tile">{contents}</div> : <Link className="tile" href={href}>{contents}</Link>}</li>;
}

function Folder({ path }: { path: string }) {
  const [settings, setSettings] = useState(false);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<"covers" | "names">("covers");
  const state = useRequest(useCallback(signal => api.entries(path, signal), [path]));
  if (state.kind !== "ready") {
    return <><h1>{path.split("/").at(-1) ?? path}</h1><RequestMessage state={state} label="フォルダ" /></>;
  }

  const { breadcrumbs, entries } = state.value;
  const title = breadcrumbs.at(-1)?.name ?? path.split("/").at(-1) ?? path;
  const needle = query.trim().normalize("NFKC").toLocaleLowerCase();
  const visible = needle ? entries.filter(entry => entry.name.normalize("NFKC").toLocaleLowerCase().includes(needle)) : entries;
  return (
    <>
      <Breadcrumbs parents={breadcrumbs.slice(0, -1)} current={title} />
      <header className="section-head">
        <div>
          <p className="eyebrow">02 / Shelf</p>
          <h1>{title}</h1>
        </div>
        <button type="button" className="action" onClick={() => setSettings(true)}>このフォルダ以下の読み方</button>
      </header>
      {settings && <ReadingDialog target={{ path }} title={title} scope="folder" onClose={() => setSettings(false)} />}
      <div className="shelf-tools">
        <label className="search"><span aria-hidden="true">⌕</span><input type="search" aria-label="この棚を名前で絞り込む"
          placeholder="この棚を名前で絞り込む" value={query} onInput={event => setQuery(event.currentTarget.value)} /></label>
        <div className="segmented" role="group" aria-label="表示形式">
          <button type="button" aria-pressed={layout === "covers"} onClick={() => setLayout("covers")}>表紙</button>
          <button type="button" aria-pressed={layout === "names"} onClick={() => setLayout("names")}>名前</button>
        </div>
      </div>
      <div className="section-rule">
        <h2>フォルダの中身</h2>
        <span role="status">{needle ? `${visible.length} / ` : ""}{entries.length} 項目</span>
      </div>
      {visible.length > 0
        ? <ul className={`shelf-grid ${layout}`} role="list" aria-label="フォルダの中身">{visible.map(entry => <EntryCard key={entry.path} entry={entry} />)}</ul>
        : <p className="notice">{needle ? "名前が一致する項目がありません。" : "表示できるフォルダや本がありません。"}</p>}
    </>
  );
}

function Collections() {
  const roots = useRequest(api.roots);
  return (
    <>
      <header className="collection-head">
        <p className="eyebrow">01 / Library index</p>
        <h1>コレクション</h1>
        <p className="subtitle">読むものを探す。眺める棚をひらく。</p>
      </header>
      <div className="section-rule">
        <h2>登録されている棚</h2>
        {roots.kind === "ready" && <span>{roots.value.length} 棚</span>}
      </div>
      {roots.kind !== "ready" ? <RequestMessage state={roots} label="コレクション" /> : roots.value.length > 0 ? (
        <ul className="collection-grid" role="list" aria-label="コレクション">
          {roots.value.map((root, index) => (
            <li key={root.path}>
              <Link className="collection" href={shelfHref(root.path)}>
                <span className="collection-cover">
                  <span className="collection-no" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <Artwork src={root.cover} />
                </span>
                <span className="collection-label"><strong>{root.name}</strong><span aria-hidden="true">↗</span></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="notice">ルートが登録されていません。</p>}
    </>
  );
}

export function Library({ path }: { path?: string }) {
  return path ? <Folder key={path} path={path} /> : <Collections />;
}
