# 0004. 読み方をルートから継承し SQLite に保存する

- Date: 2026-11-29
- Status: Accepted

## Context

iPad と Mac で同じ本を読み、綴じ方向、表紙の組み方、読みかけの位置を引き継ぎたい。ライブラリは読み取り専用で、案 C のモックのようにブラウザ内だけに保存すると端末間で共有できない。モックではダイアログが閉じた後に保存する処理が、直後に別画面へ移動する操作と競合した。

## Decision

1. **読み方の継承。** 綴じ方向と表紙を単独で表示するかは、項目ごとに設定する。本やフォルダに個別設定がなければ、最も近い上位フォルダの設定を使う。ルートの設定がその配下のデフォルトで、別の共通設定層は作らない。ルートも未設定なら組み込みの既定値である左綴じ・表紙単独を使う。個別設定を解除すると継承に戻る。リーダーから綴じ方向や見開きの組み始めを変える操作は、開いている本だけに適用する。
2. **保存先と読みかけ位置。** 読み方と読みかけの位置をサーバー側の SQLite に永続化し、端末間で共有する。SQLite は pure Go の modernc 実装を使い、書き込み可能なデータディレクトリに置く。ライブラリのマウントは読み取り専用とし、サーバーは 1 レプリカを前提とする。
3. **保存と画面の切り替え。** 読み方を保存する操作では、保存が完了してから、その値を使う画面遷移と再描画を行う。ダイアログが閉じたかどうかを保存完了の条件にはしない。

### 本 ADR で決定しないこと

- SQLite のテーブルや、本と読みかけ位置を関連付ける永続 ID の形式は、hshelf 2.0.0 の永続化実装で扱う。
- 表紙の設定がページ配置に与える効果は ADR-0006 の Decision 項 3（組み方と各ページの寸法）で扱う。

## Consequences

ルートやフォルダで一度設定すれば、必要な本だけを個別に上書きできる。保存直後にリーダーを開いても古い設定で描画されない。端末間共有の代わりに、サーバーに永続ディスクが要る。水平にレプリカを増やす構成には、状態の保存方式を見直さずには移行できない。

## Alternatives Considered

- **ブラウザ内だけに保存する。** モックには十分だが、iPad と Mac で設定と位置を共有できない。
- **画像と同じフォルダに保存する。** ライブラリの読み取り専用マウントを維持できないため採らない。

## Related ADRs

- Related: [ADR-0005 フラグと環境変数で設定し Go から直接配信する](0005-configure-and-serve-directly.md)
- Related: [ADR-0006 共通の基準高さでページを横に並べる](0006-lay-out-reader-pages-at-a-shared-height.md)
- Related: [ADR-0008 テストを刷新し CI とイメージ発行の契約を保つ](0008-preserve-ci-and-image-release-contract.md)

## References

- hshelf 書き直しの設計の決定「決定」の読み方の設定・読みかけ位置の保存先（2026-11-29 確認）
- [案 C の `mocks/c/reading.mjs`](https://github.com/yuanying/hshelf/blob/dc957a3838071dca096eced51de8b3ce429cdd42/mocks/c/reading.mjs)の `resolveReading` と `createReadingSettings`、[継承テスト](https://github.com/yuanying/hshelf/blob/dc957a3838071dca096eced51de8b3ce429cdd42/mocks/c/reading.test.mjs)（2026-11-29 確認）
- [モックの保存順の修正](https://github.com/yuanying/hshelf/commit/dc957a3838071dca096eced51de8b3ce429cdd42)（2026-11-29 確認）
