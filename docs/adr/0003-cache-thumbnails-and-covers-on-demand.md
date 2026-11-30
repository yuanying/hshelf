# 0003. サムネイルと表紙を要求時に生成してキャッシュする

- Date: 2026-11-29
- Status: Accepted (partially superseded by ADR-0009 and ADR-0011)

## Context

hshelf 1.x は画像を縮小してサムネイルをキャッシュする。2.0.0 でもページ一覧にはサムネイル、本棚には本の表紙が要る。対象は読み取り専用のライブラリに置いた画像とアーカイブで、同じパスの元ファイルが差し替わることも扱う。

## Decision

1. **生成と保存。** サムネイルと表紙は、必要になったときだけ生成する。生成結果は書き込み可能なキャッシュディレクトリに置き、元画像やアーカイブには書き込まない。サーバー全体で同時生成数に上限を設ける。
2. **表紙と再利用。** 本の表紙には自然順で最初の読めるページを使う。読めない画像のサムネイルは代替アイコンを表示し、表紙の候補からは外す。表紙にできるページがなければ、表紙の取得は従来どおり失敗とする。キャッシュの同一性は対象のパスと、元ファイルの更新時刻・サイズで判断する。

### 本 ADR で決定しないこと

- サムネイルの寸法・エンコード形式、キャッシュの掃除、同時生成数の具体値は hshelf 2.0.0 の画像配信実装で扱う。

## Consequences

表示していない本やページの縮小は不要で、起動時にライブラリ全体を処理する仕組みも要らない。同じ画像を再表示するときは生成済みの結果を使える。初めて表示するページ一覧や本棚では生成を待つ場合があるが、個人ライブラリではその待ち時間を許容する。読み取り専用の画像ルートとは別に、キャッシュの書き込み先が必要になる。先頭の画像が読めない本でも後続のページを表紙にできるが、その分だけ表紙の候補を多く調べる。

## Alternatives Considered

- **登録時や定期実行で全件を事前生成する。** 初回表示の待ち時間は減るが、閲覧しない画像まで走査・生成する仕組みが要る。必要になったものだけ処理する方を選んだ。

## Related ADRs

- Superseded in part by: [ADR-0009 フォルダのページ列に動画を含める](0009-include-videos-in-folder-books.md)。対象は旧 Decision 項 2（表紙と再利用）のうち、表紙の対象を画像に限っていた方針。
- Superseded in part by: [ADR-0011 表紙を先頭のフォルダの枝で探し、探索結果を覚える](0011-find-covers-down-the-first-folder-branch.md)。対象は Decision 項 2（表紙と再利用）のうち、既存の本のページだけでは表紙が見つからない場合の扱い。生成キャッシュの同一性は変えない。
- Related: [ADR-0001 hshelf 2.0.0 を Go と Preact で書き直す](0001-rewrite-as-go-and-preact.md)
- Related: [ADR-0002 複数ルートのフォルダと ZIP を本棚で扱う](0002-model-library-as-roots-and-books.md)
- Related: [ADR-0005 フラグと環境変数で設定し Go から直接配信する](0005-configure-and-serve-directly.md)

## References

- [`cmd/hshelf/preview_test.go`](../../cmd/hshelf/preview_test.go) の `TestCoverUsesCenterOfTheFirstReadablePageInNaturalOrder` と `TestUnreadableThumbnailReturnsPlaceholderArtwork`。修正前の API は、先頭の画像が読めない本の表紙と、読めない画像のサムネイルに 422 を返した（2026-11-30 確認）。
- hshelf 書き直しの設計の決定「決定」のサムネイル・表紙の生成、読み方設定・読みかけ位置の保存先（2026-11-29 確認）
- [hshelf 1.x の README](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/README.md)の「設定」とサムネイルの説明（2026-11-29 確認）
