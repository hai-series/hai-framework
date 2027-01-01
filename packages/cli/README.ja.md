# @h-ai/cli

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

`hai` でアプリ作成、モジュール追加、コード生成、Web/API/ネイティブ成果物の構築と配布を行います。全体の手順は[利用ガイド](../../docs/usage/README.ja.md)を参照してください。

[フレームワークのホーム](../../README.ja.md)

## クイックスタート

開発環境に CLI を追加します。

```sh
pnpm add -g @h-ai/cli@latest
```

Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` と pnpm `>=12.31.0` を使います。インストール後に `hai --version`、公開タグの確認には `pnpm view @h-ai/cli@latest version` を実行します。PowerShell では `pnpm.cmd` を使います。

[依存関係と導入順序](../../docs/usage/function/cli.ja.md#module-dependencies) · [Web サイトを生成して起動する](../../docs/usage/function/cli.ja.md#quick-start)

## 設定一覧

生成したサービスは `config/_core.yml` の `tracing` と `telemetry` を使います。W3C ヘッダーは自動で伝播し、トレースの送信は既定で無効です。 [分散トレーシング](../../docs/usage/operations/tracing.ja.md)

実行時のオプションは CLI で指定します。ビルドと配布の設定はプロジェクトの `hai.json` に保存します。

生成されたプロジェクトの `.env.example` で実行時の変数を確認できます。キャッシュを使う SvelteKit では共有状態に関するテスト用フラグも記載されます。本番にデプロイする前に解除してください。

フルスタックプロジェクトでは、選択したモバイルアプリとデスクトップアプリの各ディレクトリに、公開可能な接続設定だけを記載した `.env.example` が生成されます。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/cli.ja.md)を参照してください。

## 機能

| 操作                           | 入口         | 詳細                                                          |
| ------------------------------ | ------------ | ------------------------------------------------------------- |
| アプリを作成                   | `hai create` | [使い方](../../docs/usage/function/cli.ja.md#projects)        |
| 管理画面と共通テーブルの設定   | `hai create` | [使い方](../../docs/usage/function/cli.ja.md#admin-templates) |
| 宣言済みモジュールの設定を補完 | `hai init`   | [使い方](../../docs/usage/function/cli.ja.md#projects)        |
| Hai にモジュールを追加         | `hai add`    | [使い方](../../docs/usage/function/cli.ja.md#projects)        |
| 配布物をビルド                 | `hai build`  | [使い方](../../docs/usage/function/cli.ja.md#builds)          |

[全 API・引数・利用例](../../docs/usage/function/cli.ja.md#api-reference)

生成したプロジェクトの開発規約は `AGENTS.md` から確認できます。ルートで `pnpm lint` を実行すると、ESLint の前に `check:app` が実行されます。子パッケージの lint だけではファイル間の検査が抜けます。`pnpm check:app --base origin/main` で未追跡のソースを含む対象パッケージを検査し、全体の検査では基準を省略します。[アプリの検査と指摘への対応](../../docs/usage/function/cli.ja.md#app-checks)も参照してください。

## データ構造

モジュール独自のデータベーステーブルは作成しません。

生成プロジェクト、設定、ビルドキャッシュ、配布記録については[データ構造](../../docs/usage/data/cli.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

倉庫根で現在のソースを使います。

```sh
pnpm --filter @h-ai/cli typecheck
pnpm --filter @h-ai/cli lint
pnpm --filter @h-ai/cli build
node packages/cli/dist/index.js create ../my-app
pnpm --filter @h-ai/cli test
pnpm check:skills
pnpm --filter @h-ai/cli test:scaffold-gates
pnpm --filter @h-ai/cli test:deploy-gates
```

スキャフォールドのゲートでは、生成されたプロジェクトの依存関係の導入、コンパイル、テスト、ブラウザー操作を実行します。ダウンロード元のテストと配布ゲートには Podman または Docker が必要です。Linux のゲートは既定で ONNX の CPU ランタイムを使用します。`ONNXRUNTIME_NODE_INSTALL_CUDA` で CUDA のバージョンを選択できます。

ブラウザーテストにはローカルの Google Chrome を使用します。`pnpm --filter @h-ai/cli exec playwright install chrome` でシステムの Chrome を用意できます。Linux では Bubblewrap で Playwright のキャッシュにある Chrome for Testing を今回のテストプロセスから利用できます。

```sh
pnpm --filter @h-ai/cli exec playwright install chromium
chrome=$(pnpm --filter @h-ai/cli exec node --input-type=module -e 'import { chromium } from "playwright"; process.stdout.write(chromium.executablePath())')
bwrap --bind / / --dev-bind /dev /dev --proc /proc --tmpfs /opt \
  --ro-bind "$(dirname "$chrome")" /opt/google/chrome \
  -- pnpm --filter @h-ai/cli test:scaffold-gates
```

Linux のコンテナーブリッジでダウンロード先の名前解決ができない場合は、`HAI_CLI_DOWNLOAD_GATE_NETWORK=host` を設定し、ダウンロード元テストのビルドにホストネットワークを使います。`CI=true` を設定すると、このテストは公式の配布元を使用します。ルートの `pnpm e2e` はこのネットワーク設定を CLI のひな形テストだけに渡します。`test:scaffold-gates` を直接実行する場合にも指定できます。

リポジトリの SSH デプロイテストでは、ホストとビルドコンテナの両方からアクセスできる npm レジストリを `HAI_DEPLOY_E2E_NPM_MIRROR` で指定できます。テストはインストールコマンドと CLI の `--npm-registry` にこの値を渡し、初回ビルド、差分ビルド、オフラインパッケージの作成に使用します。未設定時は既定のレジストリを使います。

`--generate` と `--i18n` で、生成ルートと端末の表示言語を個別に検証できます。テスト用バックエンドはユーザー設定から分離されます。本番データ、外部プロバイダー、実機の操作はそれぞれの環境で検証します。Windows のネイティブゲートには Rust/MSVC と `HAI_CLI_NATIVE_BUILD=1` が必要です。

## ライセンス

Apache-2.0
