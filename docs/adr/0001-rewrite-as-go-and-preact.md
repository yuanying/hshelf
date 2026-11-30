# 0001. hshelf 2.0.0 を Go と Preact で書き直す

- Date: 2026-11-29
- Status: Accepted (partially superseded by ADR-0009 and ADR-0010)

## Context

hshelf 1.x は Sinatra と Mithril でフォルダ内の画像を一覧・閲覧する Web アプリで、サムネイル生成に ImageMagick、画像閲覧に PhotoSwipe を使う。2.0.0 ではブラウザでフォルダとコミックアーカイブを同じ本棚から読み、リーダーの表示や読み方を切り替えられるようにする。既存のアプリ内データや API との互換性は要件ではない。一方、コンテナイメージの利用者とリリースの自動化は同じリポジトリとイメージ名を前提にしている。

## Decision

1. **製品の境界。** 同じリポジトリ `yuanying/hshelf` で Web アプリとして全面的に書き直し、新メジャー版 2.0.0 を `ghcr.io/yuanying/hshelf` に出す。複数ルートをたどる閲覧機能は残すが、旧設定ファイル、`APHRAEL_CONFIG`、同名 `.mp4` へのリンク、アプリ内データは引き継がない。稼働中の本番環境の切り替えはこの書き直しの範囲外とする。
2. **サーバー。** Go を使い、フロントエンドのビルド成果物を埋め込んだ単一バイナリで配布する。アーカイブと JPEG・PNG の読み取りには標準ライブラリを使い、WebP には `golang.org/x/image` を使う。画像の縮小で繰り返し待たせないよう、生成結果をキャッシュする。
3. **ブラウザ。** 案 C「資料室」を採用する。本棚では表紙、種類、ページ数を見比べやすくまとめ、そこからページ一覧とリーダーを開く。UI は Preact と TypeScript で実装する。ページ配置・ジェスチャー・設定の継承の判定は UI から分離し、副作用のない TypeScript ロジックとする。

### 本 ADR で決定しないこと

- リーダーの寸法と操作は ADR-0006 の Decision 項 1（表示と停止単位）から項 4（綴じ方向と位置の維持）で、戻り方は ADR-0007 の Decision 項 1（操作パネルと戻り先）で扱う。

## Consequences

サーバーはフロントエンドの配信に別プロセスを必要としない。ブラウザ側の UI 依存を Preact に絞り、依存更新と脆弱性対応の対象を減らす。設定ダイアログなど状態を持つ画面は Preact が描画し、配置や継承は DOM なしで検証できる。旧データや設定は自動では持ち越せず、利用者は 2.0.0 用の設定を用意する必要がある。

## Alternatives Considered

- **旧スタックの段階的更新。** 旧実装の設定や API を温存する価値より、本棚とリーダーを全面的に見直し、実行時の依存を減らすことを優先した。
- **DOM を直接更新するモックの構成。** 画面の試作には使えたが、設定と表示を同期させる箇所が増えるため、本実装では Preact で表示状態を管理する。
- **案 D「Astryx 書架」。** 種類別バッジのある表紙カードと比較し、フォルダを切り替えながら項目の情報を並べて比較できる案 C を選んだ。

## Related ADRs

- Superseded in part by: [ADR-0009 フォルダのページ列に動画を含める](0009-include-videos-in-folder-books.md)。対象はDecision 項 1（製品の境界）のうち、同名 MP4 を引き継がない方針。
- Superseded in part by: [ADR-0010 本棚とリーダーに「朝と潮の書架」を採用する](0010-adopt-morning-and-tide-stacks.md)。対象は Decision 項 3（ブラウザ）のうち、画面構成に「資料室」を採用した方針。
- Related: [ADR-0002 複数ルートのフォルダと ZIP を本棚で扱う](0002-model-library-as-roots-and-books.md)
- Related: [ADR-0003 サムネイルと表紙を要求時に生成してキャッシュする](0003-cache-thumbnails-and-covers-on-demand.md)
- Related: [ADR-0006 共通の基準高さでページを横に並べる](0006-lay-out-reader-pages-at-a-shared-height.md)
- Related: [ADR-0007 リーダーからページ一覧と本棚に別々に戻る](0007-separate-reader-return-destinations.md)
- Related: [ADR-0008 テストを刷新し CI とイメージ発行の契約を保つ](0008-preserve-ci-and-image-release-contract.md)

## References

- hshelf 書き直しのタスク記録「現在地」「背景」、設計の決定「決定」のサーバー言語・ブラウザ側の作り、「coordinator が決めた補足」のリリース番号（2026-11-29 確認）
- [hshelf 1.x の README](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/README.md)のアプリ説明と「設定」（2026-11-29 確認）
- [hshelf デザインモック](https://github.com/yuanying/hshelf/blob/dc957a3838071dca096eced51de8b3ce429cdd42/mocks/README.md)の「採用案と比較案」（2026-11-29 確認）
