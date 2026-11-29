# hshelf

hshelf は、画像・動画のフォルダやコミックアーカイブをブラウザで読むための Web アプリです。2.0.0 は Go と Preact で書き直しています。登録したライブラリの本棚とページ一覧を、表紙とサムネイル付きで表示します。リーダーは横スクロールで、画面が横長なら縦長のページを自動で見開きにします。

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
| `--ffmpeg PATH` | `HSHELF_FFMPEG` | `PATH` 上の `ffmpeg`。コンテナ内では `/ffmpeg` |

フラグは対応する環境変数より優先します。`--root` を一つでも指定すると `HSHELF_ROOTS` 全体を置き換えます。複数のルートにはフラグを繰り返すか、環境変数に JSON 配列を指定してください。ルートの名前は URL の一つの区間になり、重複できません。パスは存在するディレクトリを指定してください。`--cache` には、ライブラリとは別の、サーバーが書き込めるディレクトリを指定してください。存在しなければ最初の画像生成時に作成します。

1.x の YAML、`APHRAEL_CONFIG`、Unix ソケットは使いません。Go が TCP で直接配信するため、nginx によるファイル配信は不要です。本番入口での認可は [ADR-0005](docs/adr/0005-configure-and-serve-directly.md) に従います。

### 表紙とサムネイル

[ADR-0003](docs/adr/0003-cache-thumbnails-and-covers-on-demand.md) に従い、初回の要求時に JPEG を生成して `--cache` に保存します。元ファイルには書き込みません。

- サムネイルは縦横比を保ち、長辺を最大 320 px に縮小します。切り抜きません。
- 本の表紙は自然順で最初のページを使います。フォルダとルートでは、直下の画像と動画を優先します。直下にどちらもなければ、本棚順で最初のページのある本の表紙を使います。子フォルダの本棚には再帰しません。表紙は中央を 3:4 で切り抜き、最大 288 × 384 px に縮小します。
- 小さい画像は拡大しません。透過部分は白にします。4,000 万画素を超える画像や、先頭 1 MiB で寸法を取得できない画像は縮小できません。元画像の配信にはこの制限を適用しません。

元のパス・ページ・更新時刻・サイズが一致する間は、生成済みの画像を再利用します。アーカイブでは、アーカイブ自体の更新時刻とサイズを使います。同時生成はサーバー全体で 2 件までです。古いキャッシュは自動削除しません。コンテナを作り直してもキャッシュを残すには、コンテナの実行ユーザーが書き込めるボリュームを用意して、そのマウント先を `--cache` に指定してください。

### 動画

フォルダの `.mp4` と `.mov` を表示します。拡張子の大文字・小文字は問いません。動画しかないフォルダも本として開けます。ZIP と CBZ の中の動画は表示しません。

同じフォルダに同名の画像があれば、画像のページから動画を再生できます。画像がなければ、動画を画像と同じ自然順に並べます。表紙とサムネイルには動画の長さの 10% 付近のフレームを使います。その位置が不明か取り出せないときは、先頭から取得します。

動画を再生するには、リーダーの再生マークを押してください。再生とシークに対応するコーデックはブラウザによって異なります。再生できない場合も「動画をダウンロード」から元ファイルを取得できます。

バイナリを直接起動する場合、フレーム生成には FFmpeg 6.0 以上が必要です。FFmpeg が見つからない場合やフレームを生成できない場合は、動画アイコンを表示します。動画の配信は FFmpeg を必要としません。

コンテナは [mwader/static-ffmpeg](https://github.com/wader/static-ffmpeg) の `ffmpeg` を同梱します。バイナリは [GNU GPL v3 以降](https://www.gnu.org/licenses/gpl-3.0.html) で配布されています。[このリポジトリの Dockerfile](Dockerfile) の `ffmpeg` ステージにあるタグから、同じタグの上流のビルド手順と、対応する [FFmpeg のソース](https://ffmpeg.org/releases/) を確認できます。

設計の理由は [ADR-0009](docs/adr/0009-include-videos-in-folder-books.md) を参照してください。

### リーダーの操作

- 横にスワイプするか、マウスでドラッグして読み進めます。画面の左右の端と矢印キーでもページを送れます。`Space` と `PageDown` は次へ、`PageUp` は前へ戻ります。
- 中央を押すと、ページ一覧に戻るリンクとページ位置のスライダーが表示されます。`f` は対応ブラウザでフルスクリーンを切り替えます。`Esc` は全画面や操作パネルを閉じます。
- 本棚では「このフォルダ以下の読み方」で、綴じ方向と表紙の組み方を配下の本に設定できます。リーダーの「この本の読み方」は、開いている本だけに適用します。読みかけの本はページ一覧から「続きから読む」を選べます。

### 読み方と読みかけ位置の保存

サーバーは起動時に `--data` で指定したディレクトリに `reading.sqlite` がなければ作成します。読み方の個別設定と本ごとの読みかけ位置は、ルート名を含むライブラリのパスで保存します。ファイルやフォルダを改名・移動しても、状態は新しいパスに移りません。ライブラリのマウントは読み取り専用のまま使えます。

`/api/reading/{path}?images=direct` は、フォルダの設定を継承しつつ、直下画像の本だけの個別設定を読み書きします。読みかけ位置はクエリなしのパスで保存します。

SQLite への接続はサーバー内で最大 1 本に制限します。読み方の設定、継承元、読みかけ位置は同じトランザクションから取得します。`PUT /api/reading/{path}` は更新をコミットした後に、更新後の状態を返します。

### 運用

本番切替では、`Recreate` で 1 レプリカを運用し、`--data` には既存の NFS を流用せず書き込み可能な永続ディスクを用意してください。

サーバーの稼働中は [SQLite Online Backup API](https://www.sqlite.org/backup.html) を使って `reading.sqlite` をバックアップできます。読み取りロックのために書き込めない場合、サーバー側の SQLite 接続はロックの解除を最大 5 秒待ちます。ファイルを直接コピーする場合は、サーバーを停止してから行ってください。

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

Python 3 と Pillow 10.1 以上を用意し、先に `npm --prefix web/_ui ci` を実行してください。Playwright は合成サンプルと一時データでビルド済みのサーバーを起動します。[動画の合成サンプル](samples/README.md#e2e-video-fixture)はリポジトリにあるため、ブラウザテストに FFmpeg は不要です。

```sh
make build
npm --prefix web/_ui exec -- playwright install --only-shell chromium
npm --prefix web/_ui run test:e2e
```

Linux で Chromium の共有ライブラリが不足する場合は、インストール行に `--with-deps` を追加してください。

## リリース

イメージは `ghcr.io/yuanying/hshelf`（linux/amd64）です。PR ではテストとビルドだけを実行します。`main` への push は `:main` を発行し、タグのなくなった古いイメージを掃除します。`vX.Y.Z` タグは `:X.Y.Z`、`:X.Y`、`:latest` を発行します。イメージには OCI の `org.opencontainers.image.source` と `org.opencontainers.image.revision` が付きます。

週次と脆弱性修正のマージ時に自動パッチを判定します。条件を満たした場合はイメージを発行してからタグを付けます。詳しくは [ADR-0008](docs/adr/0008-preserve-ci-and-image-release-contract.md) を参照してください。
