import type { ComponentProps } from "preact";
import { useEffect, useState } from "preact/hooks";
import { ApiError, type NamedPath } from "./api";
import { shelfHref } from "./routes";

export function Link(props: ComponentProps<"a">) {
  return <a {...props} data-route />;
}

export function Breadcrumbs({ parents, current }: { parents: NamedPath[]; current?: string }) {
  return (
    <nav aria-label="パンくず">
      <ol className="breadcrumbs">
        {current !== undefined && <li><Link href="/">本棚</Link></li>}
        {parents.map(crumb => <li key={crumb.path}><Link href={shelfHref(crumb.path)}>{crumb.name}</Link></li>)}
        <li aria-current="page">{current ?? "本棚"}</li>
      </ol>
    </nav>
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
