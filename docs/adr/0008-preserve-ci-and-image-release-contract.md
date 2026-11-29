# 0008. テストを刷新し CI とイメージ発行の契約を保つ

- Date: 2026-11-29
- Status: Accepted

## Context

旧サーバーテストは Ruby と ImageMagick で画像の一覧・配信を検証している。Go 化で検証の方法は変わる。案 C の試作では、キー送りでパネルが出る、ドラッグでめくれない、保存直後の画面遷移に新しい設定が反映されない、という三つの振る舞いが壊れたか不安定だった。一方、脆弱性追跡は `:main` とリリース済みのイメージを区別し、OCI ラベルからソースとコミットを特定する。依存更新と脆弱性修正をパッチイメージにする流れも、書き直しとは独立して使われている。

## Decision

1. **振る舞いの検証。** Go のテストで合成画像・ZIP・壊れたアーカイブを生成し、HTTP、本の判定、自然順、キャッシュ、SQLite の振る舞いを検証する。ページ配置と設定の継承は TypeScript の純粋関数として検証する。CI では Playwright の少数の E2E で、キー送りでパネルを出さないこと、ドラッグでめくれること、保存直後の遷移に設定が反映されることを守る。開発・テストでは合成サンプルだけを使う。
2. **CI とイメージ。** main 向け PR でテスト、リント、イメージのビルドを行い、PR からはイメージを発行しない。Go は `gofmt` と `go vet`、TypeScript は `tsc --noEmit` と最小限の ESLint を CI で確認する。マルチステージで Node.js がフロントエンドをビルドし、Go がその成果物を埋め込んだバイナリを作る。実行用イメージには distroless などの最小限のランタイムを使う。対象は `linux/amd64` とし、OCI の `org.opencontainers.image.source` と `org.opencontainers.image.revision` を保つ。
3. **main とタグからの発行。** main への push で `ghcr.io/yuanying/hshelf:main` を発行し、タグがなくなったイメージだけを掃除する。手動の `vX.Y.Z` タグの push で同じイメージ名に `X.Y.Z`、`X.Y`、`latest` を発行する。この契約でのリリースはコンテナイメージと Git タグであり、GitHub Release オブジェクトの作成は要求しない。
4. **自動パッチ。** Renovate と vuln-responder のコミットだけでイメージに届く差分がある場合は、週次でパッチ版を発行する。同じリポジトリの vuln-responder の PR が main にマージされたときも、すぐ同じ条件で判定する。タグから有効な差分がない場合は発行せず、人間の変更が混ざる場合は手動リリースに委ねる。自動発行は同じコミットのイメージをテスト・ビルドして先に発行し、成功した場合だけタグを付ける。判定はアプリの言語に依存しないため、既存の `plan.mjs` を再利用する。CI とリリースの契約を変更する場合は、事前にユーザーの承認を得る。
5. **依存の更新。** Renovate は新しい Go モジュールと npm の依存、ロックファイル、ベースイメージ、GitHub Actions を追跡する。依存リリースから提案までの 2 日待ちと、承認・必須 CI を前提とした自動マージを保つ。

### 本 ADR で決定しないこと

- ランタイムの具体的なベースイメージ、CI のジョブ分割、追加の静的解析ツールは hshelf 2.0.0 のビルドと CI の実装で扱う。

## Consequences

旧ランタイムを外しても、追跡側は同じイメージ名とコミット情報で、main に入った修正とリリースされた修正を区別できる。自動パッチはビルドに失敗したコミットへタグを付けない。ブラウザでしか確かめられない回帰を捕まえる代わりに、CI にブラウザ実行のコストが加わるので、E2E はその種の振る舞いに絞る。実行用イメージから Node.js を外しても、ビルドと既存のリリース判定には必要になる。

## Alternatives Considered

- **純粋関数のテストだけにする。** 配置や継承は確認できるが、フォーカス、ポインター操作、保存と画面遷移の順序はブラウザ上で確かめる必要がある。
- **全シナリオをブラウザで試す。** HTTP やページ順の検証まで E2E にすると遅くなり、失敗原因も切り分けにくい。ブラウザ依存の回帰だけを E2E に残す。
- **メジャー更新に合わせて発行ルールを作り直す。** アプリの言語を変えても既存の判定は使える。イメージタグと自動パッチを変えると追跡や更新の流れに影響するため採らない。

## Related ADRs

- Related: [ADR-0001 hshelf 2.0.0 を Go と Preact で書き直す](0001-rewrite-as-go-and-preact.md)
- Related: [ADR-0004 読み方をルートから継承し SQLite に保存する](0004-persist-and-inherit-reading-state.md)
- Related: [ADR-0007 リーダーからページ一覧と本棚に別々に戻る](0007-separate-reader-return-destinations.md)

## References

- hshelf 書き直しのタスク記録「制約・方針」、設計の決定「決定」のテスト戦略と「coordinator が決めた補足」、現状調査「書き直し後も保つもの」（2026-11-29 確認）
- [イメージ workflow](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/.github/workflows/image.yaml)の `build`、`publish`、`cleanup`、[リリース workflow](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/.github/workflows/release.yaml)の `plan`、`image`、`tag`（2026-11-29 確認）
- [リリース判定](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/.github/release/plan.mjs)の `planRelease` と `outsideRelease`、[Renovate 設定](https://github.com/yuanying/hshelf/blob/3738b4bca7c987f1b3f4b77fda13504e51aaef8e/renovate.json)の `extends` と `lockFileMaintenance`（2026-11-29 確認）
- [モックのブラウザ検証](https://github.com/yuanying/hshelf/blob/dc957a3838071dca096eced51de8b3ce429cdd42/mocks/d-src/tests/experience.mjs)（2026-11-29 確認）
