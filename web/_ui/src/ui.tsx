import type { ComponentProps } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ApiError, type NamedPath } from "./api";
import { shelfHref } from "./routes";

export function Link(props: ComponentProps<"a">) {
  return <a {...props} data-route />;
}

const icons = {
  up: "M12 19V6m0 0-6 6m6-6 6 6",
  back: "M19 12H5m0 0 6-6m-6 6 6 6",
  left: "m14 6-6 6 6 6",
  right: "m10 6 6 6-6 6",
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm5-2 4.5 4.5",
  tiles: "M4 4h7v16H4zM13 4h7v16h-7z",
  grid: "M4 4h4v6H4zM10 4h4v6h-4zM16 4h4v6h-4zM4 14h4v6H4zM10 14h4v6h-4zM16 14h4v6h-4z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  book: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zm0 13a3 3 0 0 1 3-3h11",
  tune: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  shrink: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  bookmark: "M7 3h10v18l-5-4-5 4z",
  warn: "M12 4 2.5 20h19zM12 10v4m0 3h.01",
  check: "m5 12 5 5 9-10",
} as const;

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

export function Breadcrumbs({ parents, current }: { parents: NamedPath[]; current: string }) {
  const list = useRef<HTMLOListElement>(null);
  const parent = parents.at(-1);
  // On a narrow screen the trail is one scrolling line; keep its end (where you are) in view.
  useLayoutEffect(() => {
    if (list.current) list.current.scrollLeft = list.current.scrollWidth;
  }, [current]);
  return (
    <div className="trail">
      <Link className="trail-up" href={parent ? shelfHref(parent.path) : "/"} aria-label={`上の階層（${parent?.name ?? "本棚"}）へ`}>
        <Icon name="up" />
      </Link>
      <nav aria-label="パンくず">
        <ol className="breadcrumbs" ref={list}>
          <li><Link href="/">本棚</Link></li>
          {parents.map(crumb => <li key={crumb.path}><Link href={shelfHref(crumb.path)}>{crumb.name}</Link></li>)}
          <li aria-current="page">{current}</li>
        </ol>
      </nav>
    </div>
  );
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

export function Progress({ page, total }: { page: number; total: number }) {
  return <span className="progress" aria-hidden="true"><span style={{ width: `${Math.min(100, ((page + 1) / Math.max(total, 1)) * 100)}%` }} /></span>;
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
