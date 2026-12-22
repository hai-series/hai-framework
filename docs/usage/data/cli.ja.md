# @h-ai/cli データ構造

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.ja.md)

[最小例](../function/cli.ja.md#quick-start) · [API 一覧](../function/cli.ja.md#api-reference) · [設定](../configuration/cli.ja.md)

`orders` のビルドが終わったら、端末に表示されたディレクトリーから配布するファイルを探せます。ここではイメージを作り、その同じファイルをデプロイ時に選びます。CLI はビルド成果物をディスクに書き、デプロイ計画や事前確認レポートを端末に出力します。注文などの業務データはアプリのモジュールが保存します。CLI 自身のデータベーステーブルとキャッシュキーは 0 件です。

<a id="files"></a>

## ファイルと成果物

### 今回のビルドで作られたファイルを探す

まず [サンプルプロジェクトに 2 つのイメージを設定](../configuration/cli.ja.md#image-build-example) します。`orders/` で以下を POSIX シェルから実行します。`>` は、通常は端末に出る JSON を、ここでは `.hai/build-receipt.json` に保存します。

```sh
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

ビルドが成功すると、下のようなファイルができます。`build-orders-image-…/` は 1 回のビルド用のフォルダーで、このページでは「バッチ」と呼びます。2 つの `.tar` は、別のマシンに渡せるイメージファイルです。`manifest.json` にはバージョン、ファイル名、コピーを確認するハッシュが記録されます。

```text
orders/.hai/
├── build-receipt.json
└── build/docker/
    ├── latest
    └── build-orders-image-20261130-101300-a17f4d-1.2.3/
        ├── manifest.json
        ├── serv-1.2.3.tar
        └── web-1.2.3.tar
```

成功後に JSON の `artifactDir` から今回のディレクトリーを取得し、マニフェストを開きます。

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
cat "$batch_dir/manifest.json"
```

`latest` は図のフォルダー名を保存するテキストファイルです。次のビルドが成功すると、新しいフォルダーを指します。確認済みのイメージを配布するには、ビルド結果から取得した `batch_dir` を使います。同じアプリバージョン `1.2.3` のビルドも区別できます。

### 各コマンドが書き込むファイル

| パスまたは記録 | 書き込み元 | 読み取りと保持 |
| --- | --- | --- |
| ソース、`package.json`、該当する場合は `pnpm-workspace.yaml` | `create` が生成し、`add` が依存宣言と catalog を、`generate` がアプリのひな型を追加 | プロジェクトのバージョン管理に含める。ロックファイルは選択したパッケージマネージャーが管理 |
| `hai.json`、`config/_<module>.yml`、`.env*` | `create` が初期ファイルを生成し、`add` と `init` が不足項目を補う。デプロイウィザードも選択した環境に保存できる | アプリとデプロイツールが必要な設定を読む。公開用の例と秘密の上書きは別ファイル |
| `AGENTS.md`、`.agents/skills/`、各開発ツールの参照ファイル | `create`、`add`、`init` | 開発ツールがプロジェクトルートから読み取る。追加・初期化時は既存のカスタマイズを保持 |
| `<context>/images/dependencies/` | イメージビルドが利用する依存関係の入力を複製 | Dockerfile がソースのコピー前に依存関係を導入する際に使用し、ビルドホストが管理 |
| `.hai/build/docker/<batch>/` | イメージビルド | `manifest.json` とイメージの tar を保存。デプロイ時に選択したディレクトリーから読み、ダイジェストを検証 |
| `.hai/build/app/<platform>/<variant>/<batch>/`、`.hai/build/desktop/<platform>/<variant>/<batch>/` | ネイティブのビルド | 対象プラットフォームと種類のインストーラー、マニフェストを保存 |
| イメージまたはネイティブバッチの親の `latest` | バッチの公開に成功したときに CLI が書き込む | 相対バッチディレクトリー名を 1 行で保持。各成功バッチはディレクトリー単位で選択・保存できる |
| デプロイ計画とアップグレードの事前確認レポート | `hai deploy --plan` と `hai upgrade` が stdout に出力 | リダイレクトで保存可能。デプロイを実行すると別途、処理の記録が作成される |

<a id="project-files"></a>

### プロジェクトファイルの配置と管理

`hai add ai --no-install` の変更先は、`orders/` から実行すると確認できます。`packages/orders-serv/package.json` には `@h-ai/ai` の依存宣言、`packages/orders-serv/config/_ai.yml` には設定、ルートの `.agents/skills/` には AI のガイドがあります。`hai add deploy` では、デプロイツールの依存宣言と `hai.json` の `deploy` はルートに置かれます。API テンプレートのサービスは `apps/<name>-serv/` にあり、サービス固有の YAML と環境ファイルもそこに置きます。 [プロジェクトの種類から設定を探す](../configuration/cli.ja.md#configuration-entry)

<a id="example-data"></a>

## イメージのバッチ、マニフェスト、ビルド結果

`orders` の一式を配布済みで、今回は Web だけをビルドするなら、`PUBLIC_BASE_PATH=/orders hai build --target image --images web --json` を使います。今回のディレクトリーには `web-1.2.3.tar` と `manifest.json` が入ります。`images` で今回のイメージを、`primaryService` と `hasWeb` でプロジェクト全体の構成を確認します。

| マニフェストの項目 | 型と値 | 確認内容 |
| --- | --- | --- |
| `version` | 数値の定数 `5` | イメージマニフェストの形式 |
| `appVersion`、`buildId` | 文字列 | ルートのマニフェストで設定したアプリバージョンと今回のビルド ID |
| `source.commit` | Git のコミット SHA または `unknown` | ビルド時に特定したソースのリビジョン |
| `source.dirty` | `true`、`false`、`null` | プロジェクトやビルド入力に未コミットの変更があったか。判定できない場合は `null` |
| `primaryService` | `serv` または `web` | プロジェクト全体の主ロール。`serv` が設定されていれば `serv` |
| `partial` | 真偽値 | プロジェクトで設定したロールの一部だけをビルドしたか |
| `hasWeb`、`webBasePath` | 真偽値と文字列 | プロジェクト全体の Web 構成と公開パス。空文字列はドメイン直下 |
| `servContainerPort`、`webContainerPort` | 省略可。`1` から `65535` の整数 | プロジェクトで指定した内部ポート。部分ビルドでも保持 |
| `images` | ロールが重複しない 1〜2 項目 | 実際に書き出したイメージ。各項目に `name`、相対ファイル名 `file`、バッチの `imageRef`、16 進数 64 桁の `sha256` を含む。CLI は `linux/amd64` などの `platform` と、設定済みの場合は `containerPort` も記録 |

バッチの保存先は `.hai/build/docker/build-<プロジェクト>-image-<buildId>/` です。`buildId` はビルドホストの現地時刻 `YYYYMMDD-HHmmss`、ランダムな 6 桁の 16 進数、アプリバージョンを組み合わせます。ビルドや `latest` の更新に失敗すると、CLI は今回の成果物の片付けを試みます。以前に成功したバッチは引き続き選べます。

次は `orders` 版 `1.2.3` の部分ビルドです。コミットとダイジェストは文書用のサンプル値です。デプロイでは実際のアーカイブの SHA-256 を検証します。

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-101530-4c92ae-1.2.3",
  "source": {
    "commit": "0123456789abcdef0123456789abcdef01234567",
    "dirty": false
  },
  "partial": true,
  "hasWeb": true,
  "webBasePath": "/orders",
  "servContainerPort": 3000,
  "webContainerPort": 8080,
  "images": [
    {
      "name": "web",
      "file": "web-1.2.3.tar",
      "imageRef": "localhost/hai-orders-web:20261130-101530-4c92ae-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 8080
    }
  ]
}
```

`appVersion: "1.2.3"` は `orders/package.json` のバージョンで、`version: 5` はマニフェスト形式の番号です。`partial: true` と `images` が `web` の 1 件だけであることから、今回は Web だけを含むと分かります。全体の配布が済んだサーバーでこのバッチを Web 更新に使えます。`source.dirty: false` はビルド時に未コミットの変更が見つからなかったことを示します。

先ほどのビルド結果には専用の形式番号 `schemaVersion: 1` があります。次は Web だけをビルドした回の絶対パスの抜粋です。完全な出力には上の `manifest` も入ります。

```json
{
  "schemaVersion": 1,
  "artifactDir": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3",
  "manifestPath": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3/manifest.json"
}
```

自動化では `artifactDir` を記録して今回のバッチを選択します。TypeScript SDK を使う場合は、信頼できるプロジェクトパスと想定ロールに照らし、ビルド結果、保存済みマニフェスト、tar のダイジェストを確認できます。 [プログラムから成果物を検証する](../function/deploy.ja.md#programmatic-release-verification)

<a id="native-artifacts"></a>

## ネイティブインストーラーのマニフェスト

`orders` の Windows デスクトップ版を渡す場合は、[Tauri プロジェクトとビルドツール](../configuration/cli.ja.md#native-build-example) を準備した Windows x64 ホストの `orders/` で実行します。

```sh
hai build --target desktop --platform windows --arch x64
```

端末に表示されるパスが、配布するインストーラーの場所です。`.hai/build/desktop/windows/release/` から今回のバッチを探し、`manifest.json` の `files` でも確認できます。下の `file` はバッチからの相対パスで、ファイル名は `orders-windows-x64-release-1.2.3-setup.exe` です。

成果物は対象、プラットフォーム、`debug` または `release` ごとに保存されます。`manifest.json` の `kind` は `app` または `desktop`、`platform` はプラットフォームです。Desktop には `arch` もあります。`buildId`、`appVersion`、`commit` が今回のビルドを識別します。`files[].file` はバッチからの相対パスです。インストーラーファイルには `sha256` が付き、ディレクトリー形式の macOS `.app` では相対パスが記録されます。

次はサンプルのパスとダイジェストを使った Windows インストーラーの抜粋です。

```json
{
  "kind": "desktop",
  "platform": "windows",
  "arch": "x64",
  "variant": "release",
  "files": [
    {
      "file": "apps/orders-desktop/nsis/orders-windows-x64-release-1.2.3-setup.exe",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

<a id="deployment-records"></a>

## デプロイ計画と配布記録

使用するイメージと公開ポートをデプロイ前に確認するには、`orders/` で下を実行します。上の 2 イメージ分のビルド結果を使い、先に [テスト環境を設定](../configuration/cli.ja.md#deploy-environment-example) します。`--plan` は計画を出力するだけです。

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
hai deploy packages/orders-serv --env test --plan --artifact-dir "$batch_dir"
```

`environment` が `test`、`artifact.directory` が確認済みのバッチ、`target.hostPort` が公開したいポートであることを確認します。テスト用のポートを `18080` に変えた場合、計画でも `18080` になります。`serviceDir` は `orders/packages/orders-serv` を指します。

`hai deploy --plan` の `root` はプロジェクトルート、`serviceDir` は調査したアプリパッケージです。`environment` は対象環境、`configuration.files` と `configuration.environmentKeys` はファイルと変数名です。コンテナーでは成果物、配布先、選択と保持の対象サービス、リリースの基準も表示されます。次は Web の部分更新の計画を抜粋した例です。

本番の Web だけを更新する場合は、前の Web 専用バッチを指定し、`--services web --plan --inspect-remote` を追加します。すでに全体を配布済みで、API とデータベースを残す場合の計画は次のようになります。項目は抜粋です。

```json
{
  "projectName": "orders-prod",
  "environment": "prod",
  "serviceDir": "/workspace/orders/packages/orders-serv",
  "artifact": {
    "version": "1.2.3",
    "buildId": "20261130-101530-4c92ae-1.2.3",
    "verified": true
  },
  "selected": ["web"],
  "retained": ["serv", "db"],
  "baseline": { "required": true, "state": "verified", "release": "orders-prod-42" }
}
```

この計画では `selected` の `web` が置き換わり、`retained` の `serv` と `db` が残ります。`artifact.verified: true` はローカルファイルの検証済みを表します。`baseline` は更新で引き継ぐサーバー上の既存リリースです。`verified` は条件に合うリリースがある、`not-inspected` はリモートを未確認、`missing` は対象なし、`unavailable` は確認できなかったという意味です。

`artifact.verified` はローカルの成果物の検証結果です。リモートの確認状態は `baseline.state` に記録され、`not-inspected`、`verified`、`missing`、`unavailable` のいずれかです。`--plan --inspect-remote` でリモートを確認します。実際のデプロイ時にも条件を検証します。オフライン配布はアーカイブ、適用用スクリプト、対象ファイルを出力します。アプリのバージョンが `1.2.3` で `--output .hai/orders-test.tar` を指定すると、CLI は `.hai/orders-test-1.2.3/orders-test-1.2.3.tar` の絶対パスを表示します。SSH デプロイの各手順と最終結果はリモートに保持され、端末に表示されたデプロイ ID で確認できます。 [デプロイ成果物、手順と結果](deploy.ja.md)

<a id="upgrade-report"></a>

## アップグレードの事前確認レポート

たとえばチームが選んだ `1.2.3` に `orders` を更新する準備として、`hai upgrade 1.2.3` で公開済みのパッケージとプロジェクトの依存関係を照らし合わせます。レポートは端末に出ます。このバージョンは説明用で、実際は公開済みの正確なバージョンを指定します。

| 項目 | データと読み方 |
| --- | --- |
| `version`、`releaseComplete`、`modified` | 指定した厳密なバージョン、確認したリリースが揃っているか、プロジェクトを変更したか。`modified` は常に `false` |
| `releases[]` | パッケージ名、利用可否、問題の一覧。`release-or-artifact-unavailable` はレジストリーまたは公開物の確認エラー |
| `drift[]` | 依存元の `package.json` ごとのパッケージ、解決された宣言、インストール済みバージョン（取得できた場合）、問題の一覧。`declared-version-drift`、`installed-version-drift`、`not-installed`、`lock-version-drift` を含む |
| `skills[]` | テンプレート Skill の名前と状態。`missing` はローカルにファイルがなく、`current` は対象リリースと同一、`customized-or-older` は内容に差分がある |
| `dirtyFiles[]`、`customizations` | Git の状態行と検出した overrides、patches の名前。事前にローカルの変更を確認できる |

次は架空の対象バージョンを使い、公開が揃っていても依存関係に差分がある場合を示した抜粋です。

```json
{
  "version": "1.2.3",
  "releaseComplete": true,
  "modified": false,
  "drift": [
    {
      "package": "@h-ai/core",
      "source": "packages/orders-serv/package.json",
      "declared": "1.2.2",
      "installed": "1.2.2",
      "issues": ["declared-version-drift", "installed-version-drift", "lock-version-drift"]
    }
  ]
}
```

`releaseComplete` が `true` の場合、終了コードが成功でも依存関係の差分が記録されます。`drift` を確認して更新対象のワークスペースを決めます。 [アップグレード事前確認コマンド](../function/cli.ja.md#diagnostics)
