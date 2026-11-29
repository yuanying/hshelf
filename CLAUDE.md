# hshelf の開発

- `cmd/hshelf/` は Go の HTTP サーバーです。`internal/config/` で起動設定を読みます。
- `web/_ui/` は Preact と TypeScript のプロジェクトです。先頭の `_` によって `go test ./...` が npm パッケージの中の Go コードを拾わなくなります。`web/assets.go` は Vite の出力を埋め込みます。
- 設計の決定は [docs/adr/](docs/adr/) にあります。画像を使う検証は [samples/](samples/) の合成データだけで行います。
- `.github/workflows/image.yaml`、`.github/workflows/release.yaml`、`.github/release/plan.mjs` の発行契約は [ADR-0008](docs/adr/0008-preserve-ci-and-image-release-contract.md) に従います。PR からイメージを発行しません。

## 検証

```sh
npm --prefix web/_ui ci
make test lint
docker build --platform linux/amd64 --target test .
docker build --platform linux/amd64 -t hshelf:dev .
```

`make test lint` は Vite のビルド後に `go test ./...`、`go vet ./...`、`gofmt` の差分、フロントの型チェック（`tsc --noEmit`）、ESLint、Vitest、`node --test .github/release/plan.test.mjs` を確認します。起動確認は [README の手順](README.md#合成サンプルでコンテナを起動する)を使ってください。リーダーの操作は、合成サンプルを使う [Playwright のテスト](README.md#ブラウザテスト)で確認できます。
