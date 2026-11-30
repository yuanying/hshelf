# 0009. フォルダのページ列に動画を含める

- Date: 2026-11-29
- Status: Accepted

## Context

hshelf 1.x は、画像と同じディレクトリにある同名の MP4 を画像のページから開けた。2.0.0 はその再生機能を引き継がず、ページ列には画像だけを含めた。ライブラリには対応する画像がない動画もあるため、同名画像へのリンクだけを戻しても動画を本棚から見つけられない。

## Decision

1. **フォルダのページ列。** 直下に対象の画像か動画が一つでもあるフォルダは、本として読める。同じディレクトリで拡張子を除いた名前が一致するときは、動画と画像を一つのページにし、画像を表紙とサムネイルに使う。対応する画像がなければ動画を一つのページとし、画像と同じ自然順に並べる。対象の動画形式は MP4 と MOV とする。
2. **表紙とサムネイル。** 対応する画像がないか読めない動画は、動画からフレームを取り出して表示する。画像が読めない場合も、動画を元のページ番号で開ける。動画も本の表紙にできる。ADR-0003 の Decision 項 1（生成と保存）と項 2（表紙と再利用）にある生成の制限とキャッシュの再利用条件を動画にも適用する。フレームを取り出せないときは、動画のアイコンを表示する。フレーム生成に渡す入力は、ライブラリルート内で開いた動画だけに限り、外部のファイルやネットワークを参照させない。
3. **再生。** リーダーで元の動画を配信し、シークできるようにする。サーバーで再生用の変換はしない。ブラウザで再生できなくても元ファイルをダウンロードできる。ZIP と CBZ 内の動画は対象外とする。圧縮されたメンバーのシークやフレーム生成には、一時展開か別の配信方法が必要になるためである。

### 本 ADR で決定しないこと

- フレームの位置、生成コマンドの設定、対応拡張子の表記は README の「動画」で扱う。

## Consequences

画像付きの動画は従来の画像を変えずに再生でき、画像のない動画も本棚とページ一覧で見つかる。フレームの初回生成には待ち時間が生じる。再生できるコーデックはブラウザによって異なるが、変換の処理と変換済み動画の保管は不要になる。

## Alternatives Considered

- **1.x と同じく画像からのリンクだけを戻す。** 画像のない動画を開けないため採らない。
- **動画をブラウザで再生できる形式に変換する。** 再生互換性は上がるが、元の動画をそのまま読める環境にも変換の計算時間と保存先が必要になるため採らない。

## Related ADRs

- Supersedes in part: [ADR-0001 hshelf 2.0.0 を Go と Preact で書き直す](0001-rewrite-as-go-and-preact.md) の Decision 項 1（製品の境界）のうち、同名 MP4 を引き継がない方針
- Supersedes in part: [ADR-0002 複数ルートのフォルダと ZIP を本棚で扱う](0002-model-library-as-roots-and-books.md) の Decision 項 2（フォルダを本として扱う条件）のうち、フォルダを画像だけで本と判定し、直下のページ列を画像に限る方針
- Supersedes in part: [ADR-0003 サムネイルと表紙を要求時に生成してキャッシュする](0003-cache-thumbnails-and-covers-on-demand.md) の旧 Decision 項 2（表紙と再利用）のうち、表紙の対象を画像に限っていた方針

## References

- [`cmd/hshelf/video_test.go`](../../cmd/hshelf/video_test.go) の `TestVideoWithUnreadablePosterKeepsItsVideoLink`。修正前は対応する画像が読めないと、動画もリーダーから開けなかった（2026-11-30 確認）。
- [hshelf 1.0.4 の `lib/aphrael/image.rb`](https://github.com/yuanying/hshelf/blob/ca6b1b16c8b2673f463fe03731c1eb509a24cafa/lib/aphrael/image.rb) の `has_movie?` と `movie_path`（2026-11-29 確認）
- [hshelf 1.0.4 の `app/client/js/views/images.js`](https://github.com/yuanying/hshelf/blob/ca6b1b16c8b2673f463fe03731c1eb509a24cafa/app/client/js/views/images.js) の `addCaptionHTMLFn` と `movieUrl`（2026-11-29 確認）
- [README の「動画」](../../README.md#動画)
