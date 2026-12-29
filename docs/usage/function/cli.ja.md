# @h-ai/cli API リファレンス

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/cli.ja.md) · [データ構造](../data/cli.ja.md)

[アプリを作成](#projects) · [配布物をビルド](#builds)

`hai` は、プロジェクトの作成、アプリケーションのひな型生成、ビルド、指定した成果物のデプロイに使うコマンドです。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js `^22.23.4 \|\| ^24.22.1 \|\| ^26.12.1` | CLI と生成スクリプトの実行 | すべてのコマンド | 最初に対応範囲の Node.js を用意 |
| pnpm 12.11.2 | CLI の導入、API と Fullstack のワークスペース管理 | このページの導入手順、ワークスペースの生成、または `hai deploy` | Node.js の後に導入。`hai deploy` を使うプロジェクトでは pnpm を選択。デプロイ前にルートで `pnpm install` を実行し、対象パッケージを `pnpm-lock.yaml` に含める |
| npm または Yarn Classic | 選択したパッケージマネージャーで単一パッケージのアプリを管理 | `create -p npm` または `create -p yarn` で単一パッケージのアプリを作成する場合 | 先に選択したツールを用意し、生成されたスクリプトを使う |
| プロジェクトの依存関係とビルドツール | 対象パッケージの `compile` スクリプトやルーティングの利用 | ローカル起動、コンパイル、生成コードの組み込み | 依存関係をインストール。ジェネレーターは対象パッケージの依存宣言を参照する |
| Podman または Docker | イメージのビルドと書き出し、オフラインパッケージ用イメージの準備、コンテナー内の Android ビルド | 対応するコンテナー作業を行う場合 | 先にローカルエンジンを起動。必要に応じてダウンロード元とプロキシを設定 |
| Capacitor または Tauri のプロジェクトと各プラットフォームのツール | ネイティブインストーラーの生成 | `build --target app` または `desktop` | プロジェクトのパスを確認し、対象に応じて Android SDK、Xcode、または Rust と Tauri 用のツールを用意 |
| `@h-ai/deploy` と対象環境 | 計画の確認、オフラインパッケージの作成、対象環境へのデプロイ | `--plan` を含む `hai deploy` | 作成時にデプロイツールを含めるか、`hai add deploy` を実行して依存関係を導入。環境ファイル、成果物、必要な認証情報を用意 |

<a id="quick-start"></a>

## クイックスタート

新しいプロジェクトを置くディレクトリーを用意します。ここでは pnpm で CLI を導入し、紹介サイト `storefront` を作成して開発サーバーを起動します。Windows PowerShell では `pnpm.cmd` を使います。

```sh
# npm の latest タグが指す CLI を導入します。インストールに失敗すると終了コードは非ゼロになります。
pnpm add -g @h-ai/cli@latest
# PATH 上の hai のバージョンを確認します。
hai --version
# website の既定設定で storefront を作成し、依存関係を導入します。
hai create storefront --type website --package-manager pnpm --defaults --no-git
cd storefront
# 開発サーバーを起動し、端末に表示されたローカル URL を開きます。
pnpm dev
```

導入後に `hai` が見つからない場合は、pnpm のグローバル実行ファイルのディレクトリーを PATH に追加します。`create --defaults` は、同名の作成先がある場合にエラーを返します。

<a id="機能"></a>

<a id="api-reference"></a>

## API リファレンス

<a id="projects"></a>

### プロジェクトを作成・補完する（`hai create`、`hai add`、`hai init`）

`create` で構成を選びます。既存の Hai プロジェクトでは、`add` で依存関係と設定を追加し、`init` で宣言済みモジュールの不足ファイルを補います。生成済みの API または Fullstack のルートで実行すると、モジュールの依存宣言と YAML はサービスパッケージに書き込まれます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `hai create [name] [options]` | プロジェクトを生成 | `name` は作成先の名前。省略した値は対話または `--defaults` で設定 | 作成先と起動コマンドを表示。引数、生成、Git、インストールのエラーでは終了コードが非ゼロ | `hai create orders --type fullstack --frontends web --defaults --no-install --no-git` |
| `hai add [module] [options]` | モジュールの依存関係と設定を追加 | `module` はモジュール ID。省略時は一覧から選択。既定で依存関係を導入 | 追加した依存関係と支援ファイルを表示。未知のモジュール、無効なプロジェクト、インストールのエラーでは終了コードが非ゼロ | `hai add ai --no-install` |
| `hai init [options]` | 宣言済みモジュールの設定と AI ガイドを補完 | 既定で不足ファイルを補う。`--force` でモジュール YAML を再生成 | ファイルの状態と追加項目を表示。プロジェクトやファイルのエラーでは終了コードが非ゼロ | `hai init` |

<a id="cli-projects-arguments"></a>

##### 作成と導入のオプション

| 引数 | 対象 | 既定値と制約 |
| --- | --- | --- |
| `[name]` | `create` | 小文字の英字、数字、ハイフン。`--defaults` で省略すると `my-app` |
| `--type <type>` | `create` | `admin`、`website`、`h5`、`api`、`mobile-app`、`fullstack`。`--defaults` で省略すると `admin` |
| `--frontends <targets>` | `create` の Fullstack テンプレート | `web`、`app`、`desktop`、`miniapp` のカンマ区切り。既定は `web,app,desktop`。`miniapp` は雛形のパッケージを生成 |
| `-p, --package-manager <pm>` | `create` | `pnpm`、`npm`、`yarn`。API と Fullstack は pnpm。単一パッケージでは現在のディレクトリーで検出したものを使用し、検出できない場合は npm |
| `--defaults` | `create` | 省略した入力に既定値を使う。作成先が存在する場合はエラー。対話モードでは確認してから置換できる |
| `--no-install` | `create`、`add` | ファイルや依存宣言を先に書き、インストールを省略。あとでワークスペースのルートから導入できる |
| `--no-deploy` | `create` | デプロイツールと初期 `hai.json.deploy` を省略。ビルド設定は生成される |
| `--no-git`、`--git-remote <url>` | `create` | 既定で Git を初期化。`origin` を設定する場合は HTTPS URL または `git@host:path` を渡す |
| `[module]` | `add` | `iam`、`db`（別名 `reldb`）、`cache`、`ai`、`storage`、`crypto`、`kit`、`ui`、`deploy`、`vecdb`、`datapipe`、`tools`、`reach`、`feedback`、`scheduler`、`audit`、`payment`、`capacitor`、`api-client` |
| `-f, --force` | `init` | 対象パッケージで認識されたモジュールの YAML を再生成。デプロイ設定と AI ガイドは不足分を補う |

| テンプレート | 生成される構成 |
| --- | --- |
| `admin` | ログイン画面と管理ページを持つ SvelteKit アプリ |
| `website` | 静的ビルドにも対応する SvelteKit の紹介サイト |
| `h5` | モバイルブラウザー向けの SvelteKit アプリ |
| `api` | 共有契約と独立した Serv アプリを持つ pnpm ワークスペース |
| `mobile-app` | 独立した API と接続する Svelte、Vite、Capacitor クライアント |
| `fullstack` | 契約、Serv、共有 UI、および選択した Web、App、Desktop を含む pnpm ワークスペース |

<a id="app-checks"></a>

#### アプリの検査と指摘への対応

プロジェクトルートの `AGENTS.md` から共通規約を確認します。CLI は構成に応じて `.agents/skills/` にガイドを配置します。たとえば `mobile-app` にはブラウザーの公開設定を扱う `hai-core` と認証の型を扱う `hai-api-contract` が含まれます。利用できる機能は対象パッケージの依存関係、開発依存関係、有効な設定から判断します。

ソースを変更したらルートで `pnpm lint` を実行します。ESLint の前に `check:app` が依存方向、翻訳、一覧の構成、通知を検査します。変更対象に絞る場合は `pnpm check:app --base origin/main` の基準にローカルで参照できるコミットを指定します。リソースや共通設定の変更時は検査範囲が広がります。

- `ERROR` と `REVIEW` はどちらも検査失敗になります。契約パッケージからサービスの実装を再エクスポートしたり、文字列リテラルの `import()` で読み込んだりすると `ARCH001` が出ます。実装はサービスに置き、契約には共有する型と操作を宣言します。
- `core.i18n.createMessageGetter` に同じパッケージの `messages/` の言語別 JSON を渡した場合、文字列リテラルで指定したキーが見つからないと `I18N004` が出ます。3 言語のリソースと呼び出し元を照合します。動的なパスや言語キー、画面操作は実行して確認します。
- 各 `REVIEW` に対処し、`.agents/skills/hai-app-create/coding.md` に従って `ALLOWED` の理由を記した 1 行を確認します。修正後にルートの lint を再実行します。既存プロジェクトの更新時は同じバージョンのテンプレートから `scripts/check-app.mjs` とルートのスクリプトをマージします。`hai init` は既存のカスタムガイドを保持します。

<a id="admin-templates"></a>

#### 管理画面のテンプレート

`admin` のホームにはアプリのバージョンと実行環境が表示されます。外観の設定は `/admin/settings`、言語の設定は `/admin/settings?section=language` から開けます。認証が有効な場合はアカウントを確認し、ログアウトできます。`website` の連絡先にはメッセージ受付の状況を表示します。`h5` と `mobile-app` ではサンプルタスクの詳細表示、完了、未完了の絞り込みができます。再読み込みすると進捗をリセットします。`fullstack` の検索失敗時は前回の結果と明示し、行操作を無効にします。失敗時の条件で再試行できます。

`fullstack` の Web、App、Desktop はユーザー一覧と監査画面を共有します。検索成功後に該当件数を確認し、条件を個別に解除できます。監査画面では直近 7 日間の集計を確認し、現在のページまたは選択した記録を古い順に読めます。詳細とバックアップには既存の権限が適用されます。

各クライアントはオリジン、プロジェクト、リソースごとに列設定と並べ替えを保存します。初回の検索前に[保存した並べ替えを検証](ui.ja.md#table-sort-storage)します。検索条件をリセットすると列の配置を保ったまま作成日時の降順に戻ります。行データと選択状態は保存せず、端末間の同期も行いません。

#### 利用例：モジュールと設定を補完する

`storefront` と同じ親ディレクトリーに `orders` を作ります。まず生成したファイルを確認し、依存関係の導入は後から行います。

![プロジェクト生成から依存関係の導入までの流れ](../images/function-cli-create.ja.svg)

```sh
# Web を選んだ Fullstack ワークスペースを作成します。生成に失敗した場合は同じ名前で再試行できます。
hai create orders --type fullstack --frontends web --defaults --no-install --no-git
cd orders
# AI の依存宣言と不足ファイルを追加します。packages/orders-serv/package.json を確認します。
hai add ai --no-install
# 宣言済みのモジュールを調べ、設定と AI ガイドの不足分を補います。
hai init
```

モジュールの YAML は `packages/orders-serv/config/`、本番環境ファイルはプロジェクトのルートに置かれます。テンプレートに全体がコメント化された YAML がある場合、`add` はそのまま保持します。AI を利用するにはサービスの起動処理で初期化し、必要な設定を有効にします。作成後にインストールが失敗した場合は生成先で再試行できます。`add` が途中で失敗した場合は同じコマンドで不足分を補えます。 [生成ファイルの配置と管理](../data/cli.ja.md#project-files)

汎用プロジェクトで `@h-ai/tools` または `@h-ai/tools-runner` を直接の依存関係に指定すると、`hai init` はツール定義と永続ジョブのガイドを `.agents/skills/hai-tools/` に配置します。両方を指定してもガイドは共通です。再実行すると、編集済みのファイルを保持したまま不足分を補います。

<a id="scaffolding"></a>

### ページ、API、データのひな型を生成する（`hai generate`）

ジェネレーターは対象パッケージの構成と依存宣言に従って出力します。端末には新規ファイルと更新したエントリーポイントが表示されます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `hai generate [type] [name] [options]`（`hai g`） | 指定した種類のひな型を生成 | `type` と `name` は省略時に対話入力。出力先の既定は種類に応じて決まる | ファイル一覧を表示。対象、依存関係、ファイルの衝突で終了コードが非ゼロ | `hai generate migration add-orders -w orders-serv` |
| `hai g:page <name> [options]` | ページの生成 | `name` が必須。`--workspace` を指定可能 | ページとサーバーの `load` を書き込む | `hai g:page pricing` |
| `hai g:component <name> [options]` | Svelte コンポーネントの生成 | `name` が必須。`--workspace` を指定可能 | コンポーネントファイルを書き込む | `hai g:component order-list` |
| `hai g:api <name> [options]` | API のひな型を生成 | `name` が必須。`--workspace` を指定可能 | SvelteKit のルートを書き込むか、Serv の契約と procedure を更新 | `hai g:api purchase-orders -w orders-serv` |
| `hai g:model <name> [options]` | Zod モデルの生成 | `name` が必須。`--workspace` を指定可能 | モデルと作成・更新用のスキーマを書き込む | `hai g:model order -w orders-serv` |

<a id="cli-scaffolding-arguments"></a>

##### 生成オプション

| 引数 | 既定値と制約 |
| --- | --- |
| `[type]` | `page`、`component`、`api`、`model`、`migration` |
| `[name]` | 先頭は英字。英数字を使用し、語の間は単一の `-` または `_` で区切る。例は `order-item` |
| `-w, --workspace <name>` | パッケージ名か、ワークスペースのルートからの相対パス。現在のパッケージが対応していれば優先。ルートからの実行で候補が複数あるときは指定が必要。`pnpm-workspace.yaml` の除外ルールが適用される |
| `-o, --output <path>` | 通常の `generate` で利用可能。相対パスは対象パッケージを基準とし、出力先はワークスペース内。SvelteKit のページと API は `src/routes` の配下。Serv API の出力先は固定 |
| `-f, --force` | 通常の `generate` で利用可能。生成先のファイルを上書きできる。Serv の集約ファイルはマーカーと書き込み時の内容チェックが必要 |

| 種類と実行環境 | 対象パッケージの条件 | 既定の出力 |
| --- | --- | --- |
| `page`（SvelteKit） | 既定のファイルルートを使用 | `src/routes/<name>/+page.svelte`、`+page.server.ts` |
| `component`（Svelte または SvelteKit） | 対応するフロントエンド依存を宣言 | `src/lib/components/<PascalCase>.svelte` |
| `api`（SvelteKit） | 既定のファイルルートを使用し、`@h-ai/kit` と `zod` を宣言 | `src/routes/api/<name>/+server.ts` にサンプルの GET と POST |
| `api`（Serv） | サービスが対応する契約パッケージを一つ参照。契約パッケージが `@h-ai/api-contract` と `zod` を宣言し、入口に `@hai-generator` マーカーがある | 契約の `src/<name>-contract.ts` とサービスの `src/server/procedures/<name>-procedures.ts`。既存の集約ファイルも更新 |
| `model` | Hai の対象パッケージが `zod` を宣言 | `src/lib/models/<name>.ts` |
| `migration` | Hai の対象パッケージが `@h-ai/reldb` を宣言 | `migrations/<Unix ミリ秒>_<snake_case>.ts` に `up` と `down` |

#### 利用例：静的ページと注文サービスの骨格を追加する

```sh
# storefront の中で /pricing ページと load のひな型を作成します。
hai g:page pricing
# ページで読み込める OrderList.svelte を生成します。
hai g:component order-list
```

```sh
# orders のルートで購買注文の契約と procedure を作成し、入口を更新します。
hai g:api purchase-orders -w orders-serv
# 同じサービスパッケージにモデルとマイグレーションを生成します。
hai g:model order -w orders-serv
hai generate migration add-orders -w orders-serv
```

ページの `load` はサイトとともにプリレンダリングできます。フォーム送信を扱う場合は SSR ルートに action を追加します。マイグレーションを実行する場合はアプリケーションで RelDB を初期化し、対象関数の `HaiResult` を確認します。書き込み前にファイルの衝突を検出します。途中で失敗した場合は変更したファイルの復旧を試み、復旧時のエラーも報告します。

<a id="builds"></a>

### コンパイルとパッケージ化を行う（`hai build`）

コンパイルは現在のパッケージの `compile` を実行します。イメージとネイティブのビルドはプロジェクトルートの `hai.json.build` を読み、バッチ単位で配布できる成果物を作ります。 [ビルド設定と例](../configuration/cli.ja.md#haijson)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `hai build [options]` | ソースのコンパイル、イメージまたはネイティブインストーラーの生成 | `--target` の既定は `compile`。イメージ、App、Desktop はそれぞれのオプションを使用 | コンパイル出力はプロジェクトの設定に従う。イメージは JSON のビルド結果を出力可能。ネイティブはパスを表示。失敗時は終了コードが非ゼロ | `hai build --target image --json` |

<a id="cli-builds-arguments"></a>

##### ビルドとパッケージ化のオプション

| オプション | 既定値と適用範囲 |
| --- | --- |
| `--target <target>` | `compile`、`image`、`app`、`desktop` |
| `--images <names>` | `image` 用。設定済みの `serv`、`web` をカンマで区切る。既定では設定済みの全ロールをビルド |
| `--concurrency <count>` | `image` 用。`1` または `2`、既定は `2` |
| `--json` | `image` 用。対話なしでビルドし、stdout に 1 行の JSON を出力。進捗とエラーは stderr に出力 |
| `--runtime <runtime>` | イメージとコンテナー内 Android ビルドで使用。`auto` は Podman、Docker の順に確認。Android は指定時にコンテナーを使用 |
| `--network <network>` | イメージとコンテナー内 Android ビルドで使用。エンジンに渡し、省略時はエンジンの既定値 |
| `--platform <platform>` | `app` は `android` または `ios` が必須。`desktop` は `windows`、`linux`、`macos` のうち、実行ホストと一致する値を使用 |
| `--arch <arch>` | `desktop` 用。`x64` または `arm64`、既定はホストのアーキテクチャ |
| `--debug` | `app` または `desktop` 用。デバッグ版を生成。既定はリリース版 |
| `-y, --yes` | ダウンロード元とプロキシの対話を省略し、未設定項目には既定値を使用 |
| ダウンロード設定 | イメージとコンテナー内 Android ビルドでは次の表を使用 |

<a id="download-switches"></a>

##### ダウンロード元とプロキシのオプション

| オプション | 値と動作 |
| --- | --- |
| `--image-source <source>`、`--image-mirrors <mappings>` | `official`、`cn`、`custom`。マッピングは `元レジストリ=ミラー[/パス]` のカンマ区切り |
| `--npm-source <source>`、`--npm-registry <url>` | `official`、`cn`、`custom`。カスタム値は `https://npm.example.com/` などの HTTP(S) レジストリ URL |
| `--proxy-mode <mode>`、`--proxy-url <url>` | `inherit`、`system`、`custom`、`none`。カスタムではビルド環境から到達できる HTTP(S) アドレスを指定 |
| `--proxy-bypass <hosts>` | プロキシを経由しないアドレスのカンマ区切り |
| `--no-http-proxy` | 今回のダウンロードでプロキシを無効にする。`--proxy-mode none` と同じ |

コマンドで指定しなかった項目はプロジェクトの保存値から読み込みます。初回の対話選択で `hai.json` に既定値を保存できます。 [ダウンロード設定の既定値と制約](../configuration/cli.ja.md#download-settings)

#### 利用例：静的ホスティング用のサイトをビルドする

`storefront` でページを生成し、依存関係を導入しておきます。POSIX シェルでは下記のように `/storefront` を設定します。PowerShell ではビルド前に `$env:HAI_BUILD_STATIC = '1'` と `$env:PUBLIC_BASE_PATH = '/storefront'` を設定します。

```sh
# サイトをプリレンダリングし、build/pricing/index.html と静的アセットを生成します。
HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/storefront hai build --target compile
```

`build/` 全体を対応する公開パスに配置し、`/storefront/pricing/` を直接開いて再読み込みできることを確認します。実行時のサービスに依存するルートが混在する場合は静的ビルドがエラーを返します。SSR でビルドするか、対象ルートを調整します。

#### 利用例：イメージのバッチとネイティブインストーラーを作る

`orders` のルートで依存関係をインストールし、生成されたイメージ設定を使います。Web の公開パスは `/orders` にします。データの例と合わせる場合は、ルートの `package.json.version` を `1.2.3` に設定します。

```sh
# Git の除外対象にビルド結果の保存先を作り、serv と web をビルドします。
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

`artifactDir` から今回のバッチを選び、`manifest.json` でアーカイブ、ソース情報、SHA-256 を確認します。ビルドに失敗した場合、CLI は今回の出力の回収を試みます。以前に成功したバッチはディレクトリーから選択できます。 [ビルド結果とマニフェスト](../data/cli.ja.md#example-data)

ネイティブの例は作成時に `app` と `desktop` を選んだプロジェクトのルートで実行します。Android の例ではローカルエンジン、Desktop の例では Windows x64 と Tauri のツールが必要です。

```sh
# Android のデバッグ APK を出力します。
hai build --target app --platform android --runtime auto --debug
# Windows x64 ホストで NSIS インストーラーを作成します。
hai build --target desktop --platform windows --arch x64
```

端末に表示されたインストーラーのパスを確認します。iOS では macOS 上の Xcode を使い、対象に合わせて署名を設定します。 [ネイティブビルドの準備](../getting-started/build.ja.md#native-builds)

<a id="deployments"></a>

### 計画を確認してアプリをデプロイする（`hai deploy`）

計画と実行で同じ `appDir`、環境、成果物ディレクトリーを使います。コンテナー構成では SSH で直接デプロイする方法と、ビルドホストでオフライン用の配布ディレクトリーを作る方法を選べます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `hai deploy [appDir] [options]` | 計画、パッケージ化、デプロイ | `appDir` の既定は現在のディレクトリー。ワークスペースでは対象サービスパッケージを指定。環境は `--env` または対話で選択 | 計画は JSON。オフラインではパッケージのパスと手順を表示。直接デプロイでは結果とデプロイ ID を表示。失敗時は終了コードが非ゼロ | `hai deploy packages/orders-serv --env test --plan` |

<a id="cli-deployments-arguments"></a>

##### デプロイオプション

| オプション | 既定値と適用範囲 |
| --- | --- |
| `[appDir]` | `--cwd` が基準。単一パッケージでは現在のディレクトリーを使い、API と Fullstack では実際のサービスパッケージを指定 |
| `--env <environment>`、`--env-dir <path>` | 既存の `.env.<environment>` を選択。非対話時は `--env` が必須。`--env-dir` で環境ファイルのディレクトリーを変更 |
| `--plan`、`--inspect-remote` | `--plan` は読み取り専用の計画を出力。`--inspect-remote` を併用すると、既存の SSH 設定でリモートのリリース基準を読み取る |
| `--artifact-dir <path>`、`--build` | 既存の成果物を選択するか、今回のビルド結果からバッチを選択。併用不可。両方を省略すると既定のイメージ成果物ディレクトリー内の `latest` を使用 |
| `--services <names>` | Docker SSH 用。`serv`、`web` や設定済みミドルウェアのサービス名をカンマで区切る。部分更新は事前に全体のデプロイが成功していることが必要 |
| `--skip-middleware` | ミドルウェアの設定と払い出しを省略。アプリイメージだけの更新では既存の接続を利用 |
| `--bundle-only`、`--output <path>` | Docker SSH で `--bundle-only` を指定するとオフラインパッケージを生成。`--output` は `--cwd` を基準にした出力名で、拡張子は `.tar` または `.tar.gz`。既定は `.tar.gz` |
| `-y, --yes` | 設定済みの配布先と接続を用い、対話を省略。非対話で配布を実行する場合に必須。`--plan` はそのまま実行可能 |
| `--runtime <runtime>` | ローカルのビルド・梱包エンジン。`auto`、`podman`、`docker`。リモートはデプロイ設定で選択 |
| `--concurrency`、`--network`、`--npm-source`、`--npm-registry` | `--build` と併用し、ビルド段階に渡す |
| `--image-source`、`--image-mirrors` とプロキシのオプション | Docker SSH でのビルドと依存イメージ取得には[ダウンロードオプション](#download-switches)を使用。計画では既存設定と成果物を読み取る |

`--plan` と `--build`、`--bundle-only`、`--output`、一時的なダウンロード設定を組み合わせるとエラーになります。`vercel` ではあらかじめ生成したプラットフォーム用成果物を使います。SvelteKit は対応する adapter が必要です。SSH での部分更新、イメージの同時ビルド、オフラインパッケージには `docker-ssh` を使います。 [デプロイの対象と環境設定](../configuration/deploy.ja.md)

#### 利用例：指定したイメージをオフライン配布用にまとめる

`orders` のルートで行います。依存関係を導入して pnpm のロックファイルを作り、テスト環境とミドルウェアの接続を準備します。先にすべてのロールのイメージをビルドしてください。 [テスト環境の設定例](../configuration/cli.ja.md#deploy-environment-example)

```sh
# 成功したビルドの .hai/build-receipt.json から成果物ディレクトリーを読み取ります。
artifact_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
# サービス、環境、設定と成果物のバージョンを JSON で確認します。
hai deploy packages/orders-serv --env test --plan --artifact-dir "$artifact_dir"
# 手動配布に使うディレクトリーとアーカイブをローカルに作ります。
hai deploy packages/orders-serv --env test --yes --bundle-only --artifact-dir "$artifact_dir" --output .hai/orders-test.tar
```

計画の `serviceDir`、`artifact.buildId`、`selected` を確認します。表示されたアーカイブを同じディレクトリーのスクリプトと一緒に配布します。SSH で直接デプロイする場合は接続を設定して、`--bundle-only` と `--output` を省略します。 [オフラインパッケージとリモート記録](../data/cli.ja.md#deployment-records)

<a id="delivery-flow"></a>

Docker SSH の計画と実行で同じビルド結果を利用できます。次のどちらの配布方法でも、検証済みの成果物から始めます。

```text
ビルド結果の artifactDir
    ↓
--plan  成果物と対象サービスを検証
    ├─ --bundle-only  アーカイブとスクリプトを生成
    └─ SSH  対象にデプロイし、deploymentId と結果を記録
```

#### 利用例：既存リリースの Web コンテナーだけを更新する

対象ホストで同じプロジェクトの全体デプロイが成功していることを確認します。同じ環境と公開パスを使い、その環境の SSH 接続を設定してから `orders` のルートで実行します。

```sh
# 既存の /orders を維持し、Web ロールだけをビルドします。
PUBLIC_BASE_PATH=/orders hai build --target image --images web --json > .hai/web-receipt.json
web_artifact_dir=$(node -p "require('./.hai/web-receipt.json').artifactDir")
# リモートのリリース基準と選択した Web コンテナーを読み取り専用で確認します。
hai deploy packages/orders-serv --env prod --plan --inspect-remote --services web --artifact-dir "$web_artifact_dir"
# 計画を確認した後に Web の部分更新を行います。
hai deploy packages/orders-serv --env prod --yes --services web --artifact-dir "$web_artifact_dir"
```

`baseline.state` が `verified` なら、`baseline.release` で確認したリリース ID を参照できます。`missing` または `unavailable` の場合は、全体デプロイの状態と接続設定を確認します。実行が中断した場合は、表示されたデプロイ ID と結果ファイルでリモートの状態を確認してから次の操作を決めます。 [デプロイ手順、ヘルスチェック、復旧](../operations/deployment.ja.md)

<a id="diagnostics"></a>

### ヘルプを表示しアップグレードを事前確認する（`hai --help`、`hai --version`、`hai upgrade`）

インストール済みの CLI で使えるオプションはヘルプで確認できます。アップグレード前には対象バージョンの公開状況、依存関係、テンプレート Skills を調べます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `hai [command] --help` | コマンドの使い方を表示 | 省略時は全体のヘルプ。`-h` と同じ | コマンドとオプションの一覧 | `hai deploy --help` |
| `hai --version` | PATH 上の CLI のバージョンを表示 | `-V` と同じ | バージョンと実行環境を表示 | `hai --version` |
| `hai upgrade <version> [options]` | 公開状況とプロジェクトの差分を読み取り専用で調べる | 厳密なバージョンが必須。`--cwd` で対象を指定。HTTPS の npm レジストリを使用 | JSON の事前確認レポート。必要な公開物が欠けると終了コードは `1`。依存関係の差分はフィールドに記録 | `hai upgrade "$target_version"` |

<a id="cli-diagnostics-arguments"></a>
<a id="command-options"></a>

##### 共通オプションと終了コード

| オプションまたは結果 | 説明 |
| --- | --- |
| `-C, --cwd <path>` | 作業対象のディレクトリーを選択。既定は現在のディレクトリー |
| `-v, --verbose` | 対応するコマンドで詳細な出力を有効にする |
| `<version>` | レジストリにある厳密なバージョン。プレリリースの接尾辞も指定できる。タグや範囲を指定するとエラー |
| 非ゼロの終了コード | 端末の診断を確認。自動処理ではビルド結果、計画、レポートを使う前に終了コードを確認 |

#### 利用例：CLI のバージョンと公開状況を確認する

対象プロジェクトのルートで行います。例では `latest` の実際のバージョンを取得します。チームで決めた厳密なバージョンも指定できます。

```sh
# CLI のバージョンと deploy のオプションを確認します。
hai --version
hai deploy --help
# 公開済みのバージョンを取得し、事前確認レポートを保存します。
target_version=$(pnpm view @h-ai/cli@latest version)
mkdir -p .hai
hai upgrade "$target_version" > .hai/upgrade-report.json
```

まず `releaseComplete` と `releases` を確認し、`drift`、`skills`、`customizations` で依存関係とカスタマイズを点検します。`modified: false` は事前確認でプロジェクトが変更されていないことを示します。レポートを確認してから設定の移行と依存関係の更新を行います。 [事前確認レポートの項目](../data/cli.ja.md#upgrade-report) · [アップグレード手順](../getting-started/build.ja.md#upgrade)
