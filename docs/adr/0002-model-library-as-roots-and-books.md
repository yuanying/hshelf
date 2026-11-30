# 0002. 複数ルートのフォルダと ZIP を本棚で扱う

- Date: 2026-11-29
- Status: Accepted (partially superseded by ADR-0009)

## Context

hshelf 1.x では、名前を付けた複数の画像ディレクトリを入口に、子フォルダへ移動できる。一方、ZIP に入ったページや、画像と子フォルダが混ざった場所を一冊として読む機能はない。新しい本棚でも複数の入口を保ち、画像がフォルダとアーカイブのどちらに置かれていてもページ一覧とリーダーを開けるようにする。

hshelf 2.x では、UTF-8 の指定がなく名前が CP932（Windows の Shift_JIS）の ZIP から、ページが欠落する。また、パス全体を自然順で比べると、ZIP 直下の `cover.png` よりもサブフォルダ内の `ch1/p1.png` が先に来る。

## Decision

1. **ルートと階層。** ルートは名前付きのライブラリの入口で、複数登録できる。各ルートから子フォルダをたどり、同じ階層のフォルダと本を表紙付きの本棚から開く。
2. **フォルダを本として扱う条件。** 直下に対象画像が一枚でもあれば、そのフォルダは本として読める。子フォルダがあれば本棚に並べ、直下の画像は「このフォルダの画像」として一冊にまとめる。子フォルダ内の画像をその一冊のページにはしない。隠しファイルは無視する。ページ列には画像だけを含める。「漫画フォルダ」と「画像フォルダ」は表示ラベルの違いだけで、閲覧できる機能を分けない。
3. **アーカイブとページ順。** `.zip` と `.cbz` を対象とし、アーカイブは本として扱う。有効な UTF-8 の名前はそのまま使う。UTF-8 の指定がなく、UTF-8 として不正な名前だけを CP932 として読み直す。読み直せない名前は無視する。画像は階層ごとに、直下の画像を自然順に並べてから、サブフォルダを自然順でたどり、一つのページ列にする。アーカイブを読む責務は一か所にまとめる。フォルダの画像も自然順にし、たとえば `p1`、`p2`、`p10` の順で読む。
4. **読めないページ。** 画像の拡張子が付いた HTML など、ページ一覧の取得時に画像として認識できないファイルが混ざっていても、本は開けるようにする。フォルダとアーカイブのどちらでも、そのページは除かず、元の順番と番号で読めないことを示す。リーダーでは見開きに組み込まず、単独で表示する。本自体を開けない場合は、従来どおり失敗とする。

### 本 ADR で決定しないこと

- 本のページから表紙を選ぶ規則は ADR-0003 の Decision 項 2（表紙と再利用）、フォルダ階層の探索は ADR-0011 の Decision 項 1（表紙の探索）で扱う。
- 自然順の同順位の扱いやアーカイブ読み取り API の形は、hshelf 2.0.0 のライブラリ実装で扱う。

## Consequences

利用者は既存のフォルダ階層を保ったまま、ZIP に入ったページも読める。漫画かどうかを判定する規則が不要になり、画像と子フォルダが混在していても画像が読めなくならない。一方で、混在したフォルダでは子フォルダと「このフォルダの画像」が別の項目になる。アーカイブでは、直下の表紙画像がサブフォルダ内の画像に埋もれなくなる。既存のアーカイブでは、ページ番号や本棚に出る表紙が変わることがある。UTF-8 の指定がなく、CP932 と UTF-8 の両方として読める名前は UTF-8 を優先する。

読めないページも 1 ページ分の停止位置を使うが、後続のページ番号と読みかけ位置はずれない。

## Alternatives Considered

- **画像しかないフォルダだけを本とみなす。** 子フォルダや非画像ファイルが混ざるだけで画像を本として読めなくなるため採らない。
- **RAR や 7z も初版から読む。** 必要なのは ZIP と CBZ であり、ZIP はページを個別に取り出せる。必要になったときにアーカイブ読み取りの境界で形式を追加する余地だけ残す。

## Related ADRs

- Superseded in part by: [ADR-0009 フォルダのページ列に動画を含める](0009-include-videos-in-folder-books.md)。対象はDecision 項 2（フォルダを本として扱う条件）のうち、フォルダを画像だけで本と判定し、直下のページ列を画像に限る方針。
- Related: [ADR-0001 hshelf 2.0.0 を Go と Preact で書き直す](0001-rewrite-as-go-and-preact.md)
- Related: [ADR-0003 サムネイルと表紙を要求時に生成してキャッシュする](0003-cache-thumbnails-and-covers-on-demand.md)
- Related: [ADR-0005 フラグと環境変数で設定し Go から直接配信する](0005-configure-and-serve-directly.md)
- Related: [ADR-0006 共通の基準高さでページを横に並べる](0006-lay-out-reader-pages-at-a-shared-height.md)
- Related: [ADR-0011 表紙を先頭のフォルダの枝で探し、探索結果を覚える](0011-find-covers-down-the-first-folder-branch.md)

## References

- [`internal/library/archive.go`](../../internal/library/archive.go) の `openArchive` と `compareArchivePaths`、[`internal/library/library.go`](../../internal/library/library.go) の `visiblePath` と `visibleName`（2026-11-30 確認）
- 合成 ZIP の回帰テスト [`internal/library/archive_test.go`](../../internal/library/archive_test.go) の `TestArchivePageNames` と `TestArchiveOrdersDirectImagesFirstThenCh1Ch1ExtraCh2Ch10`（2026-11-30 確認）
- [`cmd/hshelf/library_test.go`](../../cmd/hshelf/library_test.go) の `TestBookKeepsAnUnreadablePageAtItsOriginalIndex`。中身が HTML の `.jpg` が 1 枚あると、修正前の API は本全体に 422 を返した（2026-11-30 確認）。
- hshelf 書き直しのタスク記録「現在地」「背景」、設計の決定「決定」のアーカイブ形式・本とみなす条件（2026-11-29 確認）
- [hshelf 1.x の README](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/README.md)の「設定」（2026-11-29 確認）
- [案 C の `mocks/mock.js`](https://github.com/yuanying/hshelf/blob/dc957a3838071dca096eced51de8b3ce429cdd42/mocks/mock.js)の `works`、`roots`、`shelf`、`readable`（2026-11-29 確認）。モックはラベルに応じて見開きの可否を分けているが、本実装の分類は設計の決定に従う。
