# hshelf

hshelf は、画像フォルダやコミックアーカイブをブラウザで読むための Web アプリです。2.0.0 は Go と Preact で書き直しています。登録したライブラリの本棚とページ一覧を、表紙とサムネイル付きで表示します。リーダーは横スクロールで、画面が横長なら縦長のページを自動で見開きにします。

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

Vite が表示した URL を開いてください。「Comics」の「北窓の観測記.cbz」でページ一覧とリーダーから戻る動きを確認できます。「Gallery」の「Series #1」には、子フォルダと「このフォルダの画像」があります。この API は Vite の開発サーバーだけで動き、実ファイルは読みません。読み方と読みかけ位置の変更は開発サーバーの再起動で消えます。

### 設定

| フラグ | 環境変数 | 既定値 |
| --- | --- | --- |
| `--root Name=Path` | `HSHELF_ROOTS`。例: `["Comics=/library/comics","Gallery=/library/gallery"]` | 登録なし |
| `--cache DIR` | `HSHELF_CACHE` | `./cache`。コンテナ内では `/tmp/hshelf-cache` |
| `--data DIR` | `HSHELF_DATA` | `./data` |
| `--listen ADDR` | `HSHELF_LISTEN` | `127.0.0.1:9292`。コンテナ内では `0.0.0.0:9292` |

フラグは対応する環境変数より優先します。`--root` を一つでも指定すると `HSHELF_ROOTS` 全体を置き換えます。複数のルートにはフラグを繰り返すか、環境変数に JSON 配列を指定してください。ルートの名前は URL の一つの区間になり、重複できません。パスは存在するディレクトリを指定してください。`--cache` には、ライブラリとは別の、サーバーが書き込めるディレクトリを指定してください。存在しなければ最初の画像生成時に作成します。

1.x の YAML、`APHRAEL_CONFIG`、Unix ソケットは使いません。Go が TCP で直接配信するため、nginx によるファイル配信は不要です。本番入口での認可は [ADR-0005](docs/adr/0005-configure-and-serve-directly.md) に従います。

### 表紙とサムネイル

[ADR-0003](docs/adr/0003-cache-thumbnails-and-covers-on-demand.md) に従い、初回の要求時に JPEG を生成して `--cache` に保存します。元画像には書き込みません。

- サムネイルは縦横比を保ち、長辺を最大 320 px に縮小します。切り抜きません。
- 本の表紙は自然順で最初のページを使います。フォルダとルートでは、直下の画像を優先します。直下に画像がなければ、本棚順で最初のページのある本の表紙を使います。子フォルダの本棚には再帰しません。表紙は中央を 3:4 で切り抜き、最大 288 × 384 px に縮小します。
- 小さい画像は拡大しません。透過部分は白にします。4,000 万画素を超える画像や、先頭 1 MiB で寸法を取得できない画像は縮小できません。元画像の配信にはこの制限を適用しません。

元のパス・ページ・更新時刻・サイズが一致する間は、生成済みの画像を再利用します。アーカイブでは、アーカイブ自体の更新時刻とサイズを使います。同時生成はサーバー全体で 2 件までです。古いキャッシュは自動削除しません。コンテナを作り直してもキャッシュを残すには、コンテナの実行ユーザーが書き込めるボリュームを用意して、そのマウント先を `--cache` に指定してください。

### リーダーの操作

- 横にスワイプするか、マウスでドラッグして読み進めます。画面の左右の端と矢印キーでもページを送れます。`Space` と `PageDown` は次へ、`PageUp` は前へ戻ります。
- 中央を押すと、ページ一覧に戻るリンクとページ位置のスライダーが表示されます。`f` は対応ブラウザでフルスクリーンを切り替えます。`Esc` は全画面や操作パネルを閉じます。
- 本棚では「このフォルダ以下の読み方」で、綴じ方向と表紙の組み方を配下の本に設定できます。リーダーの「この本の読み方」は、開いている本だけに適用します。読みかけの本はページ一覧から「続きから読む」を選べます。

### 読み方と読みかけ位置の保存

サーバーは起動時に `--data` で指定したディレクトリに `reading.sqlite` がなければ作成します。読み方の個別設定と本ごとの読みかけ位置は、ルート名を含むライブラリのパスで保存します。ファイルやフォルダを改名・移動しても、状態は新しいパスに移りません。ライブラリのマウントは読み取り専用のまま使えます。

`/api/reading/{path}?images=direct` は、フォルダの設定を継承しつつ、直下画像の本だけの個別設定を読み書きします。読みかけ位置はクエリなしのパスで保存します。

SQLite への接続はサーバー内で最大 1 本に制限します。読み方の設定、継承元、読みかけ位置は同じトランザクションから取得します。`PUT /api/reading/{path}` は更新をコミットした後に、更新後の状態を返します。

別の接続によるバックアップなどの短いロック競合には、接続ごとに設定した SQLite の busy timeout で最大 5 秒待ちます。これはロック待ちの上限であり、HTTP リクエスト全体のタイムアウトではありません。長くロックされたままなら保存はエラーを返します。ジャーナルモードは変更せず、WAL は有効にしません。

### 運用

本番切替では、`Recreate` で 1 レプリカを運用し、`--data` には既存の NFS を流用せず書き込み可能な永続ディスクを用意し、バックアップはサーバーを停止してから `reading.sqlite` をコピーしてください。

### 合成サンプルでコンテナを起動する

[samples の手順](samples/README.md#generate-the-library)で `/tmp/hshelf-library` を生成してから実行してください。起動したら本棚で `Samples` ルートを開いてください。

```sh
docker build --platform linux/amd64 --target test .
docker build --platform linux/amd64 -t hshelf:dev .
docker run --rm --platform linux/amd64 -p 127.0.0.1:9292:9292 \
  -v /tmp/hshelf-library:/library:ro hshelf:dev --root Samples=/library
```

`curl -fsS http://127.0.0.1:9292/api/entries/Samples/comics` で合成サンプルの本棚を JSON として確認できます。実行用コンテナは非 root ユーザーで動きます。

## テスト

```sh
npm --prefix web/_ui ci
make test lint
```

`make test` は `go test ./...`、`npm --prefix web/_ui test`、`node --test .github/release/plan.test.mjs` を実行します。`make lint` は `gofmt` の差分がないこと、`go vet ./...`、`npm --prefix web/_ui run typecheck`（`tsc --noEmit`）、`npm --prefix web/_ui run lint` を確認します。ターゲット一覧は `make help` を実行してください。

### ブラウザテスト

Python 3 と Pillow 10.1 以上を用意し、先に `npm --prefix web/_ui ci` を実行してください。Playwright は合成サンプルと一時データでビルド済みのサーバーを起動します。

```sh
make build
npm --prefix web/_ui exec -- playwright install --only-shell chromium
npm --prefix web/_ui run test:e2e
```

Linux で Chromium の共有ライブラリが不足する場合は、インストール行に `--with-deps` を追加してください。

## リリース

イメージは `ghcr.io/yuanying/hshelf`（linux/amd64）です。PR ではテストとビルドだけを実行します。`main` への push は `:main` を発行し、タグのなくなった古いイメージを掃除します。`vX.Y.Z` タグは `:X.Y.Z`、`:X.Y`、`:latest` を発行します。イメージには OCI の `org.opencontainers.image.source` と `org.opencontainers.image.revision` が付きます。

週次と脆弱性修正のマージ時に自動パッチを判定します。条件を満たした場合はイメージを発行してからタグを付けます。詳しくは [ADR-0008](docs/adr/0008-preserve-ci-and-image-release-contract.md) を参照してください。
