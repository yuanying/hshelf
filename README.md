# hshelf

hshelf は、画像フォルダやコミックアーカイブをブラウザで読むための Web アプリです。2.0.0 は Go と Preact で書き直しています。本棚とページ一覧は、開発用の合成ライブラリで試せます。Go サーバーのライブラリ API とリーダーは準備中です。

## 開発と起動

Go と Node.js 24 が必要です。Go のバージョンは [go.mod](go.mod) を参照してください。

```sh
npm --prefix web/_ui ci
make build
./bin/hshelf
```

ブラウザで <http://127.0.0.1:9292/> を開くと本棚の画面が表示されます。`GET /healthz` は `200 ok` を返します。Go は Vite のビルド成果物を埋め込むため、Go のコマンドを直接実行する場合も先に `make web` を実行してください。

### 合成ライブラリで画面を試す

```sh
npm --prefix web/_ui ci
npm --prefix web/_ui run dev -- --mode fake-library
```

Vite が表示した URL を開いてください。「Comics」の「北窓の観測記.cbz」でページ一覧とリーダーから戻る動きを確認できます。「Gallery」の「Series #1」には、子フォルダと「このフォルダの画像」があります。この API は Vite の開発サーバーだけで動き、実ファイルは読みません。

### 設定

| フラグ | 環境変数 | 既定値 |
| --- | --- | --- |
| `--root Name=Path` | `HSHELF_ROOTS`。例: `["Comics=/library/comics","Gallery=/library/gallery"]` | 登録なし |
| `--cache DIR` | `HSHELF_CACHE` | `./cache` |
| `--data DIR` | `HSHELF_DATA` | `./data` |
| `--listen ADDR` | `HSHELF_LISTEN` | `127.0.0.1:9292`。コンテナ内では `0.0.0.0:9292` |

フラグは対応する環境変数より優先します。`--root` を一つでも指定すると `HSHELF_ROOTS` 全体を置き換えます。複数のルートにはフラグを繰り返すか、環境変数に JSON 配列を指定してください。ルートの名前は URL の一つの区間になり、重複できません。パスは存在するディレクトリを指定してください。`--cache` と `--data` は後続の機能で使うディレクトリです。この版では作成も書き込みもしません。

1.x の YAML、`APHRAEL_CONFIG`、Unix ソケットは使いません。Go が TCP で直接配信するため、nginx によるファイル配信は不要です。本番入口での認可は [ADR-0005](docs/adr/0005-configure-and-serve-directly.md) に従います。

### 合成サンプルでコンテナを起動する

[samples の手順](samples/README.md#generate-the-library)で `/tmp/hshelf-library` を生成してから実行してください。合成サンプルはライブラリルートとして登録できますが、まだ一覧には表示されません。

```sh
docker build --platform linux/amd64 --target test .
docker build --platform linux/amd64 -t hshelf:dev .
docker run --rm --platform linux/amd64 -p 127.0.0.1:9292:9292 \
  -v /tmp/hshelf-library:/library:ro hshelf:dev --root Samples=/library
```

別のターミナルで `curl -fsS http://127.0.0.1:9292/healthz` と `curl -fsS http://127.0.0.1:9292/` を実行すると、それぞれ `ok` と SPA の HTML が返ります。実行用コンテナは非 root ユーザーで動きます。

## テスト

```sh
npm --prefix web/_ui ci
make test lint
```

`make test` は `go test ./...`、`npm --prefix web/_ui test`、`node --test .github/release/plan.test.mjs` を実行します。`make lint` は `gofmt` の差分がないこと、`go vet ./...`、`npm --prefix web/_ui run typecheck`（`tsc --noEmit`）、`npm --prefix web/_ui run lint` を確認します。ターゲット一覧は `make help` を実行してください。

## リリース

イメージは `ghcr.io/yuanying/hshelf`（linux/amd64）です。PR ではテストとビルドだけを実行します。`main` への push は `:main` を発行し、タグのなくなった古いイメージを掃除します。`vX.Y.Z` タグは `:X.Y.Z`、`:X.Y`、`:latest` を発行します。イメージには OCI の `org.opencontainers.image.source` と `org.opencontainers.image.revision` が付きます。

週次と脆弱性修正のマージ時に自動パッチを判定します。条件を満たした場合はイメージを発行してからタグを付けます。詳しくは [ADR-0008](docs/adr/0008-preserve-ci-and-image-release-contract.md) を参照してください。
