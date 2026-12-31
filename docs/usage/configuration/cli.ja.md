# @h-ai/cli 設定

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.ja.md)

[最小例](../function/cli.ja.md#quick-start) · [API 一覧](../function/cli.ja.md#api-reference) · [データ構造](../data/cli.ja.md) · [設定項目と担当](#configuration-fields)

生成したサービスは `config/_core.yml` の `tracing` と `telemetry` を使います。W3C ヘッダーは自動で伝播し、トレースの送信は既定で無効です。 [分散トレーシング](../operations/tracing.ja.md)

<a id="configuration-entry"></a>

## 設定の読み込み

`hai create orders --type fullstack --frontends web --defaults` で作るプロジェクトを例にします。このページの「プロジェクトルート」は、2 つの JSON ファイルが並ぶ `orders/` です。

```text
orders/
├── package.json                         アプリ名、バージョン、スクリプト
├── hai.json                             ビルドとデプロイの設定
├── .env.test                            テスト環境の共通設定
├── .env.test.local                      自分で追加するテスト環境の上書き
└── packages/orders-serv/config/_serv.yml  API の実行時設定
```

| やりたいこと | 変更する場所 |
| --- | --- |
| アーカイブの名前にバージョン `1.2.3` を入れる | [`orders/package.json`](#package-json) の `"version"` |
| Web イメージに使う Dockerfile を選ぶ | [`orders/hai.json`](#haijson) の `build.images` で `name` が `web` の項目を探し、その `dockerfile` を変更 |
| テスト環境だけ公開ポートを `18080` に変える | [`orders/.env.test.local`](#deploy-environment-example) のポート設定 |
| 今回の Web ビルドで URL に `/orders` を付ける | [ビルド時](#image-build-example)に `PUBLIC_BASE_PATH=/orders` を指定 |

`hai build` は既定でカレントディレクトリーの `package.json` にある `scripts.compile` を実行します。イメージやモバイル・デスクトップのインストーラーをビルドする場合、最も近い `hai.json` を上にたどって探し、そのディレクトリーをルートにします。`hai deploy packages/orders-serv` はそのサービスパッケージの `pnpm-lock.yaml` 上の依存関係と実行時設定を確認し、ルートの `hai.json` から `deploy` を読みます。

| 生成したプロジェクト | 実行時設定のディレクトリー | 環境ファイルの既定の配置先 |
| --- | --- | --- |
| 単一パッケージのアプリ | ルートの `config/` | プロジェクトルート |
| API ワークスペース | `apps/<name>-serv/config/` | `apps/<name>-serv/` |
| Fullstack ワークスペース | `packages/<name>-serv/config/` | プロジェクトルート |

デプロイでは、対象パッケージに `.env` があればパッケージ内の環境ファイルを使い、省略されていればロックファイルのあるルートを使います。`--env-dir` で上書きでき、相対パスは `--cwd` が基準です。`--env test` には選択したディレクトリーの `.env.test` が必要です。`development` と `production` は `dev` と `prod` に変換されます。`local` と `example` は予約名です。

実行時設定は各ホストとモジュールが読みます。生成プロジェクトでの優先順位は、プロセス環境変数、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML または `hai.json` の基礎設定の順です。秘密値は `.env.<mode>.local` または対象環境のシークレット機能で供給します。変更は次のコマンド実行またはアプリの起動時に読み込まれます。 [環境ファイルと設定のマージ](runtime.ja.md#sources)

キャッシュを使う SvelteKit プロジェクトでは Core の判定に従ってレート制限の保存先を選びます。`.env.example` の `HAI_E2E` と `HAI_E2E_MOCK` はコメントです。分離したテスト環境でのみ、いずれかを `1` に設定するとローカルのバックエンドとメモリ内のレート制限を使用できます。本番へのデプロイ前に両方を解除してください。`NODE_ENV` または `HAI_CORE_ENV` が `production` なら、Kit のログイン Cookie には常に `Secure` が設定されます。

<a id="configuration-fields"></a>

## 設定一覧

<a id="package-json"></a>

### package.json でアプリの名前とバージョンを指定する

`package.json` はパッケージマネージャーが使うファイルで、`hai create` が作成します。下は `orders/package.json` の抜粋です。アプリのバージョンを設定するには、元のファイルで生成時の `0.1.0` を `1.2.3` に変更し、他の項目はそのまま使います。

```json
{
  "name": "orders",
  "version": "1.2.3",
  "packageManager": "pnpm@12.31.0"
}
```

| `package.json` の項目 | この例での用途 |
| --- | --- |
| `name` | プロジェクト名。ビルドとデプロイには有効な名前が必要。`@shop/orders` のような名前もスコープを外すと `orders` になり、イメージ名に `hai-orders-web`、ビルド先の名前に `build-orders-image-…` が付く |
| `version` | アプリのバージョン。イメージとネイティブのビルドには必須。`1.2.3` や `1.2.3-beta.1` など最大 80 文字のセマンティックバージョンを指定すると、Web のアーカイブは `web-1.2.3.tar` になる |
| `packageManager` | 依存関係の導入やスクリプトの実行に使うツール。`pnpm@12.31.0` は pnpm のバージョン `12.31.0` を指す。単一パッケージのアプリは `npm` や `yarn` も選択可能 |

例えば `orders/` で `hai build` を実行すると、pnpm がこのファイルの `scripts.compile` を実行します。CLI はスクリプトを実行するディレクトリーで `pnpm-lock.yaml`、`yarn.lock`、`package-lock.json` の順で探し、その後で `packageManager` を確認します。該当する項目がなくても `pnpm-workspace.yaml` があれば pnpm を使用します。コンパイル時にどれも見つからない場合の既定値も pnpm です。

<a id="haijson"></a>
<a id="プロジェクトの識別子と-haijson"></a>

### hai.json でビルドとデプロイを設定する

この表の項目はすべて `orders/hai.json` に書きます。`build.images[].dockerfile` は、`build` を開いて `images` の一覧から変更したいイメージを選び、その項目の `dockerfile` を編集するという意味です。 [イメージの設定例](#image-build-example)

| パス | 型、既定値、適用条件 | 用途 |
| --- | --- | --- |
| `build.images` | イメージのビルドで必須。1〜2 項目 | API 用と Web 用など、ビルドするイメージを並べる |
| `build.images[].name` | 必須。`serv` または `web`、各ロール最大 1 項目 | `serv` は独立 API。`web` は静的サイトまたは SSR アプリ |
| `build.images[].dockerfile` | 必須。ビルドホストに存在するファイル。相対パスはプロジェクトルートが基準 | 選択したロールのイメージ定義 |
| `build.images[].context` | ディレクトリーのパス。既定は `.`。明示的にプロジェクト外のパスも指定可能 | エンジンが読めるファイルの範囲。管理下のディレクトリーを使い、ignore ファイルで入力を制限 |
| `build.images[].containerPort` | 省略可。`1` から `65535` の整数 | コンテナー内の待ち受けポート。公開ポートは `deploy.provider.expose` で設定 |
| `build.app` | `--target app` で必須。プロジェクト内の既存 Capacitor 工程への相対パスを 1 件以上指定 | Android または iOS の対象。単一パッケージのモバイルアプリは `["."]` を使用可能 |
| `build.desktop` | `--target desktop` で必須。プロジェクト内の既存 Tauri 工程への相対パスを 1 件以上指定 | デスクトップアプリの対象 |
| `deploy` | デプロイで必要。`@h-ai/deploy` の `DeployConfigSchema` がオブジェクトを検証 | 配布先、ホスト、公開ポート、依存サービスを設定。環境ごとに接続設定と認証情報を供給 |

[デプロイ方式の設定とプラットフォームの制約](deploy.ja.md#provider)

<a id="download-settings"></a>

### ダウンロード元とプロキシ

イメージ、コンテナー内の Android ビルド、Docker SSH 用のミドルウェアイメージの準備に使います。コマンドで明示した値は今回の実行に適用されます。初回の対話では未設定の項目を選び、`hai.json` に保存できます。`--yes`、イメージビルドの `--json`、または非対話ターミナルでは保存値と次の既定値を使います。

| パス | 型、既定値、適用条件 | 用途 |
| --- | --- | --- |
| `build.sources.image.type` | `official`（既定）、`cn`、`custom` | `official` は元の参照、`cn` は Docker Hub と GHCR 用の定義済みミラーを使用 |
| `build.sources.image.registries` | `custom` で必須。元のレジストリーホストからミラーへの空でないマッピング | HTTPS の参照を指定。`mirror.example.com/docker.io` のようなパス接頭辞も使える。使用する元レジストリーごとに指定 |
| `build.sources.npm.type` | `official`（既定）、`cn`、`custom` | 既定は `https://registry.npmjs.org`、`cn` は `https://registry.npmmirror.com` |
| `build.sources.npm.registry` | `custom` で必須。HTTP(S) のレジストリー URL。パスも指定可能 | 認証情報、クエリー、フラグメントを含まないアドレスを使用 |
| `build.proxy.mode` | `inherit`（既定）、`system`、`custom`、`none` | 環境変数を継承する、Windows/macOS の静的設定を読む、プロキシを指定する、または無効化。PAC や未対応のプラットフォームでは `system` がエラーになる |
| `build.proxy.url` | `custom` で必須。HTTP(S) プロキシのアドレス | ビルド環境から到達できるホストとポートを使用。認証情報、パス、クエリー、フラグメントを含まない形式。IPv6 アドレスは角括弧で囲む |
| `build.proxy.bypass` | 省略可。カンマ区切りの文字列 | 継承された例外を上書き。`none` の場合は例外も空になる |

`inherit` は `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY` と対応する小文字の変数を読み、大文字を優先します。HTTPS の設定を省略すると HTTP プロキシを使います。Docker や Podman 自体のイメージ取得用プロキシはエンジン側で設定します。 [コマンドで上書きするオプション](../function/cli.ja.md#download-switches)

<a id="build-environment"></a>

### コマンドの環境変数

| 変数 | 既定値と適用範囲 | 用途 |
| --- | --- | --- |
| `HAI_CORE_DEFAULTLOCALE`、`LC_ALL`、`LC_MESSAGES`、`LANG` | 左から最初の空でない値を使用。`zh`、`ja`、`en` はそれぞれ対応言語に、`C` と `POSIX` は英語に対応 | 端末メッセージの言語を選択。生成アプリは独自の言語設定を使用 |
| `HAI_BUILD_STATIC` | 省略または `0` は通常のコンパイル。`1` は website テンプレートの `compile` で有効 | プリレンダリングを有効にし、`build/` に出力 |
| `PUBLIC_BASE_PATH` | 空ならドメイン直下。空でない場合は `/orders` などサイト内の絶対ディレクトリー。`compile`、または Web ロールを持つ `image` で使用 | Web URL の接頭辞。部分ビルドでは既存のデプロイと同じ値を使用。末尾のスラッシュ、クエリー、フラグメント、`.` または `..` のパス要素はエラー |
| `HAI_CORE_NAME`、`HAI_CORE_ENV` | Core 設定と環境ファイルからネイティブ表示名とモードを解決。プロセス環境で上書き可能 | 表示名と読み込む環境を選択。成果物のファイル名はプロジェクトの識別子に基づく |
| `HAI_ANDROID_KEYSTORE`、`HAI_ANDROID_STORE_PASSWORD`、`HAI_ANDROID_KEY_ALIAS`、`HAI_ANDROID_KEY_PASSWORD` | コンテナーで作る Android リリースの署名に必須。ビルドプロセスに渡す | 署名ファイル、別名、パスワードを指定。Debug はデバッグ署名を使用 |
| `CARGO_TARGET_DIR` | 省略可。デスクトップでは既定でネイティブ工程の `src-tauri/target` | Rust のビルド出力ディレクトリーを指定する。相対パスは `src-tauri/` が基準 |
| `npm_config_registry` | `hai upgrade` が読み取る。既定は `https://registry.npmjs.org/` | パスを含められる HTTPS レジストリーを、認証情報のないアドレスで指定。ビルドの npm ダウンロードは `build.sources.npm` で設定 |

単独で実行する `hai build` は、公開用の Web コンパイルとイメージビルドの変数をコマンドの環境から読みます。実行時の `PUBLIC_*` と `VITE_*` はブラウザーから参照できることがあります。アプリの認証情報はサーバー側の秘密設定で管理します。 [ネイティブ表示名と署名の準備](../getting-started/build.ja.md#native-builds)

<a id="configuration-examples"></a>

## 設定例

<a id="image-build-example"></a>

### orders のイメージを設定する

Web を含む Fullstack プロジェクトのルートには `hai.json` があります。既存の `deploy` などを保持し、以下のイメージ設定を `build` に反映します。どちらも実在する Dockerfile を指定してください。

```json
{
  "build": {
    "images": [
      { "name": "serv", "context": ".", "dockerfile": "images/serv.Dockerfile", "containerPort": 3000 },
      { "name": "web", "context": ".", "dockerfile": "images/web.Dockerfile", "containerPort": 8080 }
    ]
  }
}
```

保存後、`orders/` で次のコマンドを POSIX シェルから実行します。今回の Web ビルドの URL に `/orders` が付きます。デプロイ後、トップページは `/orders/` で開きます。

```sh
PUBLIC_BASE_PATH=/orders hai build --target image --json
```

コマンドは JSON を出力します。`manifest.images` に `serv` と `web` があり、ポートがそれぞれ `3000` と `8080`、`manifest.webBasePath` が `/orders` になっていることを確認します。 [イメージマニフェストと出力先](../data/cli.ja.md#example-data)

<a id="native-build-example"></a>

### モバイルとデスクトップの工程を指定する

`orders` の作成時に `app` と `desktop` を選んだ場合は、同じ `hai.json.build` に次の項目を追加します。既存のネイティブプロジェクトを指すパスを指定します。

```json
{
  "app": ["apps/orders-app"],
  "desktop": ["apps/orders-desktop"]
}
```

Android の確認には `hai build --target app --platform android --runtime auto --debug` を使えます。対象と同じプラットフォームのホストで `hai build --target desktop` を実行すると、インストーラーのパスが表示されます。 [ネイティブ成果物の保存先](../data/cli.ja.md#native-artifacts)

<a id="registry-example"></a>

### コンテナのビルドで社内 npm レジストリを使う

前の `build.images` を保持して、`sources` と `proxy` を同じ `build` に反映します。例のアドレスはビルドホストから到達できるレジストリーに置き換えます。

```json
{
  "sources": {
    "npm": { "type": "custom", "registry": "https://npm.example.com/" }
  },
  "proxy": { "mode": "none" }
}
```

次のイメージビルドでは npm のダウンロードがこのレジストリーに直接接続します。一回だけ公式レジストリーに戻す場合は `hai build --target image --yes --npm-source official` を使います。次回オプションを省略すると保存された設定に戻ります。カスタム Dockerfile で既定と異なるレジストリーを使うには、`HAI_NPM_REGISTRY` を宣言して参照するようにします。

<a id="deploy-environment-example"></a>

### test 環境の配布設定を選ぶ

たとえば Web がコンテナー内の `8080` を使い、テストサーバーの公開ポートも既定で `8080` にする場合、`orders/hai.json` の最上位にある `"deploy"` の `"provider"` に `"expose": { "hostPort": 8080 }` を設定します。下の例は、オフライン用の配布物を先に作成する場合の `"deploy"` の値全体です。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "remote": { "runtime": "auto" },
    "expose": { "hostPort": 8080 }
  }
}
```

テストサーバーで `8080` が使用済みなら、`orders/.env.test.local` で `18080` に変更します。CLI が `test` を選べるように、生成済みの `.env.test` を同じディレクトリーに置きます。

```dotenv
HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=18080
```

イメージをビルドしてから `orders/` で次のコマンドを実行すると、直近に成功したビルドを使います。計画で `target.hostPort` が `18080` になることを確認します。Web コンテナー内のポートは `8080` のままです。コマンドの先頭に `HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=28080` を付ければ、その回だけ `28080` を確認できます。

```sh
hai deploy packages/orders-serv --env test --plan
```

SSH で接続する場合は、`HAI_DEPLOY_PROVIDER_SSH_HOST`、`HAI_DEPLOY_PROVIDER_SSH_USERNAME` と認証に必要な項目を非公開の環境ファイルに設定します。対話ウィザードで `HAI_DEPLOY_PROVIDER` 全体を保存すると、同じファイル内にあったその設定の個別の上書き値は削除されます。 [オフライン配布の利用例](../function/cli.ja.md#deployments)
