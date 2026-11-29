import { useCallback, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api, type BookRef, type ReadingOverrides, type ReadingState } from "./api";
import { RequestMessage, useRequest } from "./ui";

const directionNames = { ltr: "左綴じ", rtl: "右綴じ" };
const coverName = (alone: boolean) => alone ? "表紙を単独にする" : "表紙から見開きにする";

type Props = {
  target: BookRef;
  title: string;
  scope: "book" | "folder";
  initial?: ReadingState;
  onSaved?: (state: ReadingState) => void;
  onClose: () => void;
};

export function ReadingDialog({ target, title, scope, initial, onSaved, onClose }: Props) {
  const { path, images } = target;
  const dialog = useRef<HTMLDialogElement>(null);
  const state = useRequest(useCallback(signal => initial
    ? Promise.resolve(initial)
    : api.reading({ path, images }, signal), [initial, path, images]));
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  const saving = status === "saving";
  const name = scope === "folder" ? "このフォルダ" : "この本";

  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  function describe(state: ReadingState, field: keyof ReadingOverrides, value: string) {
    if (state.own[field] !== null) return `${name}で設定（${value}）`;
    return `継承中：${state.source[field] ?? "組み込みの既定値"}（${value}）`;
  }

  async function save(event: SubmitEvent, current: ReadingState) {
    event.preventDefault();
    if (saving || !(event.currentTarget instanceof HTMLFormElement)) return;
    const form = new FormData(event.currentTarget);
    const direction = form.get("direction");
    const cover = form.get("coverAlone");
    const overrides: ReadingOverrides = {
      direction: direction === "rtl" || direction === "ltr" ? direction : null,
      coverAlone: cover === "" ? null : cover === "true",
    };
    const patch: Partial<ReadingOverrides> = {};
    if (overrides.direction !== current.own.direction) patch.direction = overrides.direction;
    if (overrides.coverAlone !== current.own.coverAlone) patch.coverAlone = overrides.coverAlone;
    if (Object.keys(patch).length === 0) {
      dialog.current?.close();
      return;
    }
    setStatus("saving");
    try {
      const saved = await api.setReading(target, patch);
      if (dialog.current) {
        onSaved?.(saved);
        dialog.current.close();
      }
    } catch {
      setStatus("failed");
    }
  }

  return (
    <dialog
      ref={dialog}
      className="reading-dialog"
      aria-labelledby="reading-title"
      onCancel={event => { if (saving) event.preventDefault(); }}
      onClose={onClose}
    >
      <h2 id="reading-title">{scope === "folder" ? "このフォルダ以下の読み方" : "この本の読み方"}</h2>
      <p>{title} {scope === "folder" ? "と、個別設定のない配下のフォルダ・本に適用" : "だけに適用"}</p>
      {state.kind === "ready" ? (
        <form onSubmit={event => { void save(event, state.value); }}>
          <fieldset disabled={saving}>
            <legend className="visually-hidden">読み方</legend>
            <label htmlFor="reading-direction">綴じ方向</label>
            <select id="reading-direction" name="direction" defaultValue={state.value.own.direction ?? ""} aria-describedby="direction-source">
              <option value="">{state.value.own.direction === null ? "継承する" : "継承に戻す"}</option>
              <option value="ltr">左綴じ</option>
              <option value="rtl">右綴じ</option>
            </select>
            <small id="direction-source">{describe(state.value, "direction", directionNames[state.value.effective.direction])}</small>
            <label htmlFor="reading-cover">表紙</label>
            <select id="reading-cover" name="coverAlone" defaultValue={String(state.value.own.coverAlone ?? "")} aria-describedby="cover-source">
              <option value="">{state.value.own.coverAlone === null ? "継承する" : "継承に戻す"}</option>
              <option value="true">表紙を単独にする</option>
              <option value="false">表紙から見開きにする</option>
            </select>
            <small id="cover-source">{describe(state.value, "coverAlone", coverName(state.value.effective.coverAlone))}</small>
          </fieldset>
          {status === "failed" && <p role="alert">読み方を保存できませんでした。もう一度お試しください。</p>}
          <div className="reading-dialog-actions">
            <button className="action" type="button" disabled={saving} onClick={() => dialog.current?.close()}>閉じる</button>
            <button className="action primary" type="submit" disabled={saving}>{saving ? "保存中…" : "保存"}</button>
          </div>
        </form>
      ) : (
        <>
          <RequestMessage state={state} label="読み方" />
          <button className="action" type="button" onClick={() => dialog.current?.close()}>閉じる</button>
        </>
      )}
    </dialog>
  );
}
