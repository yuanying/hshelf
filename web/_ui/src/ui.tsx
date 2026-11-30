import type { ComponentChildren, ComponentProps } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ApiError, type NamedPath } from "./api";
import { shelfHref } from "./routes";
import { ThemeToggle } from "./theme";

export function Link(props: ComponentProps<"a">) {
  return <a {...props} data-route />;
}

export function Breadcrumbs({ parents, current }: { parents: NamedPath[]; current?: string }) {
  const list = useRef<HTMLOListElement>(null);
  // 狭い画面ではパンくずを 1 行で横に流し、いまいる場所（右端）が見えるようにしておく。
  useLayoutEffect(() => {
    if (list.current) list.current.scrollLeft = list.current.scrollWidth;
  }, [parents, current]);
  return (
    <nav aria-label="パンくず" className="crumbs">
      <ol ref={list} className="breadcrumbs">
        {current !== undefined && <li><Link href="/">本棚</Link></li>}
        {parents.map(crumb => <li key={crumb.path}><Link href={shelfHref(crumb.path)}>{crumb.name}</Link></li>)}
        <li aria-current="page">{current ?? "本棚"}</li>
      </ol>
    </nav>
  );
}

// 一覧の 3 画面で共通の上端。ロゴ・ひとつ上へ・パンくずを 1 本にまとめ、スクロールしても残す。
export function TopBar({ parents = [], current, children }: { parents?: NamedPath[]; current?: string; children?: ComponentChildren }) {
  const parent = parents.at(-1);
  const up = current === undefined ? undefined : parent ? shelfHref(parent.path) : "/";
  return (
    <header className="topbar">
      <div className="bar-inner">
        <Link href="/" className="brand" aria-label="hshelf（本棚のトップ）">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">hshelf</span>
        </Link>
        {up && <Link href={up} className="up" title={`ひとつ上へ: ${parent?.name ?? "本棚"}`}>
          <span aria-hidden="true">↑</span><span className="visually-hidden">ひとつ上へ（{parent?.name ?? "本棚"}）</span>
        </Link>}
        <Breadcrumbs parents={parents} current={current} />
        {children}
        <ThemeToggle />
      </div>
    </header>
  );
}

// ZIP / CBZ の拡張子は種類の札で分かるので、名前の中では薄く添えるだけにする。
export function TitleText({ text }: { text: string }) {
  const match = /\.(cbz|zip)$/i.exec(text);
  if (!match) return <>{text}</>;
  return <>{text.slice(0, match.index)}<span className="ext">{match[0]}</span></>;
}

export function Artwork({ src }: { src: string | null }) {
  return src ? <LazyImage key={src} src={src} /> : <ImagePlaceholder />;
}

function LazyImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <ImagePlaceholder />
    : <img className="artwork" src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

function ImagePlaceholder() {
  return <span className="artwork art-placeholder" aria-hidden="true">画像なし</span>;
}

type Resource<T> =
  | { kind: "loading" }
  | { kind: "ready"; value: T }
  | { kind: "error"; notFound: boolean };

export function useRequest<T>(load: (signal: AbortSignal) => Promise<T>): Resource<T> {
  const [resource, setResource] = useState<Resource<T>>({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void load(signal).then(
      value => { if (!signal.aborted) setResource({ kind: "ready", value }); },
      error => {
        if (!signal.aborted) setResource({ kind: "error", notFound: error instanceof ApiError && error.status === 404 });
      },
    );
    return () => controller.abort();
  }, [load]);
  return resource;
}

export function RequestMessage({ state, label }: { state: Exclude<Resource<unknown>, { kind: "ready" }>; label: string }) {
  if (state.kind === "loading") return <p role="status" className="notice">{label}を読み込んでいます…</p>;
  return (
    <p role="alert" className="notice">
      {state.notFound ? `${label}が見つかりません。` : `${label}を読み込めません。ページを再読み込みしてください。`}
    </p>
  );
}
