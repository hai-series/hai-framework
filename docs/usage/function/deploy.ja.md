# @h-ai/deploy API リファレンス

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/deploy.ja.md) · [データ構造](../data/deploy.ja.md)

[プロジェクトを識別](#lifecycle) · [計画と配布物を確認](#read-only-plan) · [アプリをデプロイ](#delivery)

`@h-ai/deploy` は Node.js 上で、アプリの依存関係とデプロイ環境を調べ、ビルド済み成果物を検査します。Docker 用の配布物を作成するか、ビルド済みの Vercel アプリを公開します。計画、パッケージ作成、実行、検証は担当者を分けて進められます。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js | SDK と CLI を実行 | SDK と CLI | 対応バージョン（`^22.23.4`、`^24.22.1`、`^26.12.1`）を使用し、操作端末に Deploy をインストール |
| `@h-ai/core`、`@h-ai/api-contract`、`@h-ai/crypto` | 設定解決、診断、配布契約、管理対象の入口 | Deploy と一緒に導入 | Deploy が呼び出すため、そのまま SDK の補助機能を利用可 |
| pnpm ロックファイル | 実際のインポーターから実行時依存関係とアダプターを検出 | スキャン、計画、配布 | 依存関係を先にインストールし、対象のワークスペースインポーターを含む `pnpm-lock.yaml` を用意 |
| `@h-ai/cli` | イメージのビルド、プロジェクト設定の読み込み、対話ウィザード | `hai build` と `hai deploy` を使う場合 | 生成済みプロジェクトの CLI を使うか、必要に応じて導入 |
| Docker または Podman、パッケージ作成ツール、OpenSSH | イメージのエクスポート、tar の作成、SSH での配布 | Docker のビルドとパッケージ作成、およびオンライン実行とリモート確認 | 操作端末のエンジンを起動し `tar` を用意。オンライン配布には SSH アカウント、ホスト鍵、接続設定を用意。POSIX 転送スクリプトは `mktemp` と `sha256sum` または `shasum`、PowerShell は `Get-FileHash` も使用 |
| ターゲットの Linux エンジンと Compose | コンテナのインポート、起動、ヘルスチェック、回復 | Docker リリースを適用する場合 | ローカルの Docker Compose v2、または Podman と podman-compose 1.6.0 以降に加え、`sh`、`tar`、`sha256sum`、`awk`、`curl`、`flock`、`mktemp`、`-m` に対応する GNU `realpath` と `-T` に対応する GNU `mv` を用意。書き込み可能なディレクトリとエンジン権限も必要 |
| Vercel とクラウドサービスのアカウント | ビルド済みアプリの公開やミドルウェアの準備 | 対象プラットフォームやプロビジョナーを使う場合 | 認証情報を先に準備。Vercel 上の SvelteKit では `@sveltejs/adapter-vercel` を設定してアプリをビルド |

<a id="quick-start"></a>

## クイックスタート

依存関係をインストール済みの pnpm プロジェクトで `pnpm add -D @h-ai/deploy` を実行します。例を `scan-release.mts` に保存し、`node scan-release.mts` で実行します。ワークスペースでは、`node scan-release.mts packages/orders-serv` のようにサービスディレクトリを渡します。

```ts
import { deploy } from '@h-ai/deploy'

const appDir = process.argv[2] ?? process.cwd()
// サービスの依存関係と設定をスキャンし、成功時に必要なサービスを出力する。
const scanned = await deploy.scan(appDir)
if (!scanned.success)
  throw new Error(scanned.error.message, { cause: scanned.error })
process.stdout.write(JSON.stringify(scanned.data.requiredServices) + '\n')
```

PostgreSQL を使う注文バックエンドの結果は、例えば `["db"]` になります。読み取り専用のスキャンは直接呼び出せます。SDK で公開する場合はターゲットを初期化し、処理後にモジュールを閉じます。 [スキャン結果](../data/deploy.ja.md#scan-plan-records)

<a id="api-reference"></a>

## API リファレンス

<a id="lifecycle"></a>

### プロジェクトをスキャンしてターゲットを初期化する

ワークスペースではサービスディレクトリから依存関係と設定を読み、プロジェクトルートの `package.json.name` から公開時の名前を得ます。ロックファイルの実行時依存関係からミドルウェアを検出し、ビルド依存関係もアダプターの判定に使用します。ローカル SQLite、メモリー、無効化したバックエンドはアプリ設定に従います。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.scan(appDir, options?)` | 依存関係、環境、ミドルウェアを読む | `appDir` はサービスディレクトリ。`options.environment` を明示すると対象の環境ファイルが必要。省略時は `prod` を参照。`options.envDir` で既定の環境ディレクトリを上書き | `Promise<HaiResult<ScanResult>>` | `await deploy.scan(appDir, { environment: 'test' })` |
| `deploy.normalizeProjectName(name)` | イメージとデプロイリソースの名前を正規化 | `name` はプロジェクトルートのパッケージ名。npm スコープ付きも可 | `string`。スコープを除き小文字に正規化。有効な文字が残らなければ例外 | `deploy.normalizeProjectName('@demo/orders')` |
| `DeployConfigSchema.safeParse(input)` | プロバイダー、プロビジョナー、コンテナの設定を検証 | 親キーを除いた `deploy` オブジェクト | Zod の結果。成功値には既定値が入る | `DeployConfigSchema.safeParse(configInput)` |
| `ProviderConfigSchema.safeParse(input)` | デプロイ先と公開入口の設定を単独で検証 | `provider` オブジェクト全体 | Zod の結果。成功値は解析済みのターゲット | `ProviderConfigSchema.safeParse(configInput.provider)` |
| `deploy.init(config)` | ターゲットを検証してワークフローを準備し、設定済みプロバイダーとプロビジョナーを認証 | `DeployConfigInput` が必須。既定値は設定ページを参照 | `Promise<HaiResult<void>>`。初期化失敗時は、使用可能だった以前の設定を保持 | `await deploy.init(configInput)` |
| `deploy.config` | 使用中の解析済み設定を読む | 読み取り専用プロパティ | `DeployConfig` または `null`。認証情報を含む場合がある | `deploy.config?.provider.type` |
| `deploy.isInitialized` | 利用可能なワークフローがあるか調べる | 読み取り専用プロパティ | `boolean` | `if (deploy.isInitialized) { /* ... */ }` |
| `deploy.close()` | 現在のワークフローを解除 | 引数なし。進行中の処理の完了後に呼ぶ | `Promise<void>`。開始済みの処理は個別に完了 | `await deploy.close()` |

`deploy.config` は独立したコピーです。ポートやサービス設定を書き換えても現在の配備先は変わりません。切り替える場合は新設定で `deploy.init()` を呼びます。

#### 利用例：サーバーに接続せず SDK のターゲットを確認する

注文プロジェクトのオフラインパッケージに必要な設定を確認します。ウィザードから得た候補を `input` に渡します。この例の Docker は SSH なしで初期化できます。クラウドアカウントを設定した場合、`init()` は対応するサービスに接続することがあります。

```ts
import { DeployConfigSchema, deploy } from '@h-ai/deploy'

export async function inspectTarget(input: unknown) {
  // 既定値を適用し、無効な場合は Zod の問題箇所を返す。
  const parsed = DeployConfigSchema.safeParse(input)
  if (!parsed.success)
    return { issues: parsed.error.issues.map(issue => issue.path.join('.')) }
  // 解析済みの設定で初期化し、失敗を確認する。
  const initialized = await deploy.init(parsed.data)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // 初期化状態とプロバイダー種別を読み取る。
    return { initialized: deploy.isInitialized, provider: deploy.config?.provider.type }
  }
  finally {
    // 今回のワークフローを閉じる。close はデータを返さない。
    await deploy.close()
  }
}
```

HTTP オフラインパッケージの設定では `{ initialized: true, provider: 'docker-ssh' }` が返ります。本番コードでは、信頼できる設定から実際の接続情報を読み取ります。 [HTTP オフラインパッケージの設定](../configuration/deploy.ja.md#offline-http)

<a id="delivery"></a>

### ビルド済み成果物を計画・パッケージ化・公開する

Docker は CLI の `image` 成果物、Vercel はバージョン `3` の `.vercel/output` を使います。SDK の計画と配布はビルド済み成果物を入力に取ります。ビルドと公開を一度に行うには `hai deploy --build` を使います。CLI はその実行のビルドレシートからバッチを選びます。 [CLI のビルドとデプロイのオプション](cli.ja.md#deployments)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.createDeploymentPlan(appDir, input, options?)` | サービス範囲、対象、成果物、基準点を読み取り専用で確認 | `appDir` はサービスディレクトリ、`input` は対象設定。`options` には下表の環境・成果物・範囲の指定と `inspectRemote`（既定は `false`）を渡せる | `Promise<HaiResult<…>>`。パスと変数名を含む。リモート確認に失敗した場合の基準点は `unavailable` | `await deploy.createDeploymentPlan(appDir, input, { artifactDir })` |
| `deploy.deployApp(appDir, options?)` | 必要なミドルウェアを準備し、Docker パッケージを配布するか Vercel 出力をアップロード | 事前に `init`。`appDir` はサービスディレクトリ。`options` は下表を参照 | `Promise<HaiResult<DeployResult>>`。成功時は `ready`、`packaged`、`building`。未初期化や適用失敗はエラー | `await deploy.deployApp(appDir, { artifactDir, bundleOnly: true })` |

##### SDK のデプロイオプション

| フィールド | 既定値と適用条件 | 用途 |
| --- | --- | --- |
| `environment`、`envDir` | 初期化時のモードと自動検出した環境ディレクトリ | 呼び出し時のモードまたは環境ディレクトリを指定。モードを明示した場合は対応ファイルが必要 |
| `artifactDir` | Docker で省略時はプロジェクトの `.hai/build/docker/latest` が指すバッチ | 検証するイメージバッチのディレクトリを指定 |
| `selectedServices` | 完全な成果物では該当する全サービス。部分ビルドでは収録イメージのロール | Docker で `['web']` など空でないサービス一覧を指定。部分更新には成功済みの全体リリースが必要 |
| `serviceModes` | `default`、`custom`、`keep`。各項目の既定値は `default` | 環境変数の接頭辞またはサービス名で指定。接頭辞が優先。未選択やスキップ対象のミドルウェアは既存接続を保持 |
| `skipMiddleware` | `false` | ミドルウェアのプロビジョニングと選択を省略。アプリには依存先への接続が引き続き必要 |
| `runtime` | `auto`、`docker`、`podman` | 依存イメージの準備に使う操作端末のエンジン。ターゲットは `provider.remote.runtime` で指定 |
| `imageSource`、`proxy` | 公式イメージの参照と継承プロキシ | 不足している依存イメージの準備に使用。 [ダウンロード設定](#download-settings) |
| `bundleOnly` | `false`。Docker のみ | ターゲットへ SSH 接続せず、ローカルのパッケージを作成 |
| `output` | 既定はプロジェクト、デプロイ ID、バージョンを含む `.tar.gz` | Docker アーカイブの場所と名前。`.tar` と `.tar.gz` を使用可。結果から最終パスを取得。同名の配布ディレクトリがあればエラー |
| `onProgress` | 任意 | 到達した `packaging`、`preflight`、`images`、`dependencies`、`start`、`https`、`health`、`complete` を通知。進捗はコールバック、最終状態は結果から取得 |

<a id="detailed-workflow"></a>
<a id="read-only-plan"></a>

#### 利用例：読み取り専用のデプロイ計画を確認する

注文サービスの完全なイメージバッチと `.env.test` を用意します。計画は実行時と同じ成果物、サービス選択、ボリュームの定義を検査します。論理ボリューム一覧には保持する既存のボリュームを含め、全体構成の宣言が表示されます。

```sh
mkdir -p .hai
hai build --target image --json > .hai/orders-build.json &&
  artifact_dir=$(node -p "require('./.hai/orders-build.json').artifactDir") &&
  hai deploy --env test --plan --artifact-dir "$artifact_dir"
```

プロジェクトルートでインストール済みの `hai` または `pnpm exec hai` を使用します。`projectName` が `orders-test` であることを確認し、`serviceDir`、`artifact.buildId`、`selected`、`retained` を確認します。既存の SSH 設定でリモートの基準点を参照するには、同じ計画コマンドに `--inspect-remote` を追加します。既定ではローカルの入力のみを確認します。リモート確認は `current` と成功リリースの Compose 定義を読み取ります。部分更新の実行時にも基準点を検査します。 [計画のフィールド](../data/deploy.ja.md#scan-plan-records)

<a id="offline-delivery"></a>

#### 利用例：隔離されたホスト向けにパッケージを作る

ビルド端末にある完全な成果物を使用します。作成側でエンジンと依存イメージを、ターゲット Linux でエンジンと公開用ポート `8080` を準備します。図の成果物とアーカイブの準備は依頼側、インポートと検査はターゲットスクリプトが行います。計画時には既存の成果物を使います。

![Docker の計画からパッケージ作成、起動、検査、失敗時の回復確認までの手順](../images/function-deploy-delivery.ja.svg)

```ts
import { deploy } from '@h-ai/deploy'

export async function packageOrders(appDir: string, artifactDir: string, output: string) {
  // HTTP 8080 のターゲットを初期化する。オフライン用なので SSH は任意。
  const initialized = await deploy.init({
    environment: 'test',
    provider: { type: 'docker-ssh', expose: { hostPort: 8080 } },
  })
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // test 用のバッチを確認してパッケージを作る。失敗したら配布を止める。
    const packaged = await deploy.deployApp(appDir, { artifactDir, bundleOnly: true, output })
    if (!packaged.success)
      throw new Error(packaged.error.message, { cause: packaged.error })
    if (packaged.data.status !== 'packaged' || !packaged.data.bundlePath)
      throw new Error('Expected a deployment bundle')
    return { id: packaged.data.deploymentId, path: packaged.data.bundlePath }
  }
  finally {
    // 今回使用したワークフローを閉じる。
    await deploy.close()
  }
}
```

前の例の `artifactDir` と、例として `.hai/orders-test.tar` のようなローカル出力名を指定します。成功したら、戻り値が示すディレクトリ全体を引き渡します。端末間で通信できる場合、Linux または macOS で `deploy.sh`、Windows で `deploy.ps1` を実行すると転送と起動が行われます。隔離されたホストには承認済みの媒体で転送し、ターゲットで `APPLY.txt` の手順に沿って適用します。CLI では `hai deploy --env test --yes --bundle-only --artifact-dir "$artifact_dir"` で同様の配布物を作れます。 [パッケージの内容](../data/deploy.ja.md#deployment-bundle) · [オフライン配布と対象要件（中国語）](../configuration/delivery.ja.md#offline)

<a id="online-delivery"></a>

#### 利用例：全体を公開した後、Web だけを更新する

選んだモードのホストと認証を設定します。上記の計画で成果物を確認し、`hai deploy --env test --yes --artifact-dir "$artifact_dir"` を実行します。初回は完全なイメージと全体範囲で公開します。成功後に返された URL とアプリのヘルスチェックを開きます。ブラウザーアプリだけを更新する場合は `hai build --target image --images web --json` でビルドし、そのバッチを `--services web` で計画して公開します。デプロイのプロジェクト、公開入口の構成、Web のパス、既存依存先を維持します。コンテナ構成、TLS モード、マウントパスを変える場合は全体を公開します。

Serv と Web の両方がある場合は、同一オリジンの API プロキシを使用します。適用時にプロキシと実行時ファイルを確定します。アプリのマイグレーション、外部データ、データボリュームはミドルウェアの運用担当者が管理します。失敗時の回復ではデプロイが管理する設定とサービスを戻します。サーバーが `current` を更新した後に公開 HTTP 検査が失敗することもあります。その場合はデプロイ ID で照会します。 [運用と回復（中国語）](../operations/deployment.ja.md) · [レシートで確認する](#programmatic-release-verification)

<a id="vercel-delivery"></a>

#### 利用例：ビルド済み Vercel サイトをアップロードする

設定済みのアダプターでサイトをビルドし、`.env.prod` と非公開トークンを用意します。CLI では `hai deploy --env prod --plan` で成果物を検証し、`hai deploy --env prod --yes` で配布します。SDK では同じターゲットで初期化し、`deploy.deployApp(appDir)` を呼びます。`ready` はプラットフォームの準備完了です。`building` の場合はデプロイ ID で照会を続けます。プラットフォームが終端エラーを返すと、利用できる ID が保持されます。変数の同期が途中で失敗した場合は、既に保存された変数とリソースをプラットフォームで確認します。 [Vercel 設定](../configuration/deploy.ja.md#vercel-prebuilt) · [結果と状態](../data/deploy.ja.md#deployment-results)

<a id="provisioning"></a>

### クラウドリソースを個別に準備する

`deployApp` はスキャン結果、サービスの選択、`default` モードから今回のプロビジョニング範囲を決めます。個別に準備する場合は呼び出し元がプロジェクト名とサービス範囲を指定し、新規作成または再利用の結果を確認します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.provisionAll(projectName, services?)` | 初期化済みのプロビジョナーを実行 | `projectName` はリソースの名前に使う。`services` は `ServiceType[]`。省略すると設定済みの全件、`[]` なら実行対象なし | `Promise<HaiResult<ProvisionResult[]>>`。失敗時に処理済みまたは要確認のリソースが含まれる場合がある | `await deploy.provisionAll('orders-prod', ['db'])` |

#### 利用例：注文の本番環境の PostgreSQL を事前に準備する

Neon の認証情報を `services.db` に設定し、初期化後にデータベースだけを要求します。本番アカウントに接続し、リソースを作成する場合があります。返された接続情報は非公開で保存し、識別子でプラットフォームの状態を確認します。 [クラウドプロビジョナーの設定](../configuration/deploy.ja.md#services)

```ts
import { type DeployConfigInput, deploy } from '@h-ai/deploy'

export async function provisionDatabase(input: DeployConfigInput) {
  // 指定された設定でプロビジョナーを初期化し、認証する。
  const initialized = await deploy.init(input)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // orders-prod の db を準備する。失敗時は確認用の回復記録を抽出する。
    const provisioned = await deploy.provisionAll('orders-prod', ['db'])
    if (!provisioned.success)
      return { code: provisioned.error.code, recovery: deploy.getDeployRecovery(provisioned.error) }
    // 各結果には接続情報が含まれる。呼び出し元で非公開の領域に保存する。
    return { resources: provisioned.data }
  }
  finally {
    // プロビジョニングで使ったワークフローを閉じる。
    await deploy.close()
  }
}
```

<a id="credentials"></a>

### 操作端末の認証情報を管理する

認証情報ファイルは操作端末で実行するユーザーのものです。プロジェクト固有の秘密は、選んだモードの非公開環境ファイルからも渡せます。ローカルの認証情報 API は初期化前に使用できます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.credentials.getPath()` | 認証情報のファイル位置を確認 | 引数なし | `string`。現在のユーザーの `~/.hai/credentials.yml` | `deploy.credentials.getPath()` |
| `deploy.credentials.load()` | 保存済み認証情報でプロセスの未設定値を補う | 引数なし。既にある変数とその親の上書き値を優先 | `HaiResult<string[]>`。成功時はファイルで認識したキーの一覧 | `deploy.credentials.load()` |
| `deploy.credentials.save(key, value)` | ローカル認証情報を 1 件保存 | `key` は `HAI_DEPLOY_*` 名、`value` は運用者から受け取った文字列 | `HaiResult<void>` | `deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)` |
| `deploy.credentials.saveAll(entries)` | 複数の認証情報をファイルに統合 | `entries` は `HAI_DEPLOY_*` 名を使う `Record<string, string>` | `HaiResult<void>`。他の認証情報は保持 | `deploy.credentials.saveAll(entries)` |

#### 利用例：次回の CLI 実行に向けてトークンを保存する

非公開の入力から実際のトークンを受け取り、`deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)` を呼びます。成功するとローカルファイルと現在のプロセス環境を更新します。複数の認証情報を更新する場合は `saveAll(entries)` を呼びます。POSIX では置換ファイルの権限は `0600` です。新しい CLI プロセスは配布時に認証情報を読み、プロジェクトやプロセスにある値を優先します。失敗時は `getPath()` で位置を確かめ、権限や YAML の形式を確認します。 [記録形式と優先順位](../data/deploy.ja.md#environment-records)

<a id="environments"></a>

### デプロイ環境を読み込み・統合・保存する

補助関数は、呼び出し元が指定したディレクトリとモードで環境変数を扱います。`hai.json` のセクションや実行時設定の YAML を読み込めます。`values` や接続オブジェクトには秘密値が入る場合があるため、診断には必要なフィールドだけを使います。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.loadDeploymentEnvironment(options)` | 指定モードの変数を読み取る | `options.environment`、`envDir` は必須。`requireFile` の既定値は `true`。`false` でモードファイルの省略を許可 | `HaiResult<DeploymentEnvironment>` | `deploy.loadDeploymentEnvironment({ environment: 'test', envDir })` |
| `deploy.mergeEnvironmentLayers(layers, prefix?)` | 取得元ごとに環境変数を統合 | `layers` は優先度の低い順の変数マップ。`prefix` の省略時はすべて、指定時は同名キーとアンダースコアで続く子項目を対象 | 統合した `Record<string, string>` | `deploy.mergeEnvironmentLayers([base, overrides], 'HAI_DB')` |
| `deploy.loadDeploymentConfig(name, path, values)` | 設定を読み取り、上書き値を解決 | モジュールの `name`、JSON または YAML の `path`、変数マップ `values` は必須。JSON では同名のトップレベルセクションを選択 | `HaiResult<Record<string, unknown>>`。呼び出し元で対応するスキーマを使って検証 | `deploy.loadDeploymentConfig('deploy', configPath, environment.values)` |
| `deploy.saveDeploymentEnvironment(environment, values, options?)` | 選んだモードに変数を保存 | 環境スナップショット `environment` と変数オブジェクト `values` は必須。`options` は下表 | `HaiResult<string[]>`。成功時は保存したキーの一覧 | `deploy.saveDeploymentEnvironment(environment, { HAI_DB_HOST: 'db.intranet.example' })` |
| `deploy.saveMiddlewareEnvironment(environment, options)` | 選んだミドルウェアへの接続を保存 | 環境スナップショット、サービスディレクトリ、バックエンド、設定位置が必須。`options` は下表 | `HaiResult<string[]>`。接続全体を渡すと該当モードの既存接続を置換 | `deploy.saveMiddlewareEnvironment(environment, { appDir, requirement, backend: 'postgresql', configuration })` |

<a id="deployment-environment-options"></a>

##### 保存オプション

| フィールド | 既定値と適用条件 | 用途 |
| --- | --- | --- |
| `saveDeploymentEnvironment.options.private` | `false` | 既定では認識した秘密値を非公開ファイルへ分配。`true` の場合は今回の全値を `.env.<mode>.local` に保存 |
| `saveDeploymentEnvironment.options.replace` | 空の配列 | 保存前にモードの共有ファイルと非公開ファイルから、指定項目とアンダースコアで続く子項目を削除 |
| `saveMiddlewareEnvironment.options.appDir`、`requirement`、`backend` | 必須 | サービスディレクトリ、スキャン結果のミドルウェア要件、選んだバックエンド |
| `saveMiddlewareEnvironment.options.configuration`、`updates` | 任意。クラウド準備前は接続を省略可 | 接続全体と同時に保存する追加変数。LDAP を無効にするときは既存接続を保持 |

後続の環境ファイルの書き込みに失敗したら、置換済みの環境ファイルと除外規則を逆順で復元します。復元が完了しない場合は `error.ext?.rollbackIncomplete` を確認します。残した非公開のコピーは手動確認に使えます。`saveMiddlewareEnvironment` は環境の保存前にアプリの YAML に設定ノードを追加することがあります。失敗時は対象の YAML と環境ファイルを確認します。 [保存と復元の記録](../data/deploy.ja.md#environment-records)

#### 利用例：テスト環境に既存のデータベースのホスト名を設定する

注文プロジェクトの環境ディレクトリを使い、他の接続設定を `.env.test` に用意します。テスト用のホスト名を保存し、認証情報は非公開設定または秘密値の注入で渡します。

```ts
import { deploy } from '@h-ai/deploy'

export function setTestDatabaseHost(envDir: string) {
  // .env.test と上書き値を読む。モードファイルがなければ失敗を返す。
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!loaded.success)
    return loaded
  // 共有レイヤーにホスト名を保存する。成功値は保存済みキーの一覧。
  const saved = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB_HOST: 'db.intranet.example' })
  if (!saved.success)
    return saved
  return saved.data
}
```

成功時は `['HAI_DB_HOST']` が得られます。環境を読み直して有効なホスト名を確認し、計画でアプリ、ミドルウェア、設定ファイルを確認します。公開済みアプリの実行時設定は対応するリリースを適用して更新します。 [変数の取得元と設定が有効になる時点](../configuration/deploy.ja.md#configuration-sources)

<a id="middleware-fields"></a>

### ミドルウェア接続の選択を検証する

スキャン結果からデータベース、キャッシュ、オブジェクトストレージ、メール、SMS、ベクトルストア、LDAP を調べます。ウィザードの `default` は各モジュールの既定処理と利用可能なプロビジョナー、`custom` は明示した接続、`keep` はモードに設定済みの接続を使います。フォームにも同じ検証を組み込めます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `DEPLOY_MIDDLEWARE` | サービス別のバックエンドと項目を調べる | `db`、`cache`、`storage`、`email`、`sms`、`vecdb`、`ldap` で参照 | `Record<ServiceType, MiddlewareBackend[]>`。項目、プロビジョナー、コンテナのサポートを含む | `DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')` |
| `deploy.describeMiddlewareBackend(backend)` | バックエンドの用途を表示する | カタログ項目または `purpose` を含むオブジェクト | 現在の言語の用途説明 | `deploy.describeMiddlewareBackend(backend)` |
| `deploy.canKeepMiddleware(requirement, backend, environment)` | モードが選択中のバックエンドを維持できるか確認 | スキャン要件、カタログ項目、環境スナップショットが必須 | `boolean`。明示的な設定と必要な接続値から判定 | `deploy.canKeepMiddleware(requirement, backend, environment)` |
| `deploy.validateMiddlewareField(options)` | 接続フォームの入力を検査 | 入力文字列 `value`、項目定義 `field`、バックエンド `backend` | `boolean` | `deploy.validateMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |
| `deploy.parseMiddlewareField(options)` | フォーム入力を設定値に変換 | 検査と同じ引数に任意の `managed`（既定は `false`）を追加可 | `HaiResult<unknown>`。項目の型に変換。許容される空の入力は `undefined` | `deploy.parseMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |

<a id="middleware-field-options"></a>

##### 項目定義

`MiddlewareField.name` は項目名、`defaultValue` はフォームの既定値です。`required`、`secret`、`managed` は必須、非公開、ターゲットで確定する値を表します。`kind` は `port`、`boolean`、`number`、`url` のいずれかです。ポートは 1–65535、数値では `minimum` と `maximum` を指定できます。`managed: true` にすると、管理対象の秘密が未生成でも解析できます。接続を保持するには、選んだモードでバックエンドと必要な公開項目を明示します。秘密値は統合済みの環境からも取得できます。

#### 利用例：PostgreSQL の接続ポートを解析する

カタログから PostgreSQL の項目定義を読み、運用者の入力を確認します。`5432` は数値の `5432` に変換され、`70000` は項目エラーになります。他の接続項目もカタログの定義に従って解析します。

```ts
import { DEPLOY_MIDDLEWARE, deploy } from '@h-ai/deploy'

export function parsePostgresPort(value: string) {
  // PostgreSQL の接続フォーム用のポート制約を読み取る。
  const backend = DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')
  const field = backend?.fields.find(item => item.name === 'port')
  if (!backend || !field)
    throw new Error('PostgreSQL port field is unavailable')
  // 対応するバックエンドで入力を解析する。範囲外なら項目エラーを返す。
  const parsed = deploy.parseMiddlewareField({ value, field, backend: backend.backend })
  if (!parsed.success)
    return parsed
  return parsed.data
}
```

<a id="download-settings"></a>

### イメージの取得元とダウンロードプロキシを選ぶ

ここでの設定は、操作端末でイメージを準備する子プロセスで使います。コンテナエンジンのプルとプロキシにはエンジン自身の設定が適用されます。CLI はプロジェクトの既定値とコマンドの上書きを解決して Deploy に渡します。 [CLI のダウンロード設定](../configuration/cli.ja.md#download-settings)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.resolveImageReference(reference, source?)` | イメージ参照を選択した取得元に変換 | `reference` は元の参照。`source.type` は `official`（既定）、`cn`、`custom` | `string`。無効な入力や必要なマッピングの不足は `Error` を送出 | `deploy.resolveImageReference('nginx:1.28', source)` |
| `deploy.resolveDownloadProxy(config?)` | ダウンロード用の環境変数を作る | `config.mode` は `inherit`（既定）、`system`、`custom`、`none` | 大文字と小文字の変数を含む `Record<string, string>`。無効な設定やシステムプロキシを取得できない場合は `Error` を送出 | `deploy.resolveDownloadProxy({ mode: 'none' })` |

イメージ参照は `nginx:1.28` のように 1 件だけ指定します。元の参照とミラーへの変換結果のいずれも、先頭のハイフン、空白、空のパス要素は使用できません。パッケージ作成時にはローカルキャッシュを調べる前に元の参照を検証します。

`cn` には Docker Hub と GHCR のマッピングがあります。`custom` の `registries` は元のレジストリーホストごとに、HTTPS のミラーホストと任意のパスを指定します。`inherit` は大文字の変数を優先し、`system` は Windows または macOS の静的設定を読みます。`custom` の `url` は認証情報を含まない HTTP(S) のプロキシです。`none` はプロキシ変数を空にします。任意の `bypass` はカンマ区切りで、プロキシを使うモードに適用されます。

#### 利用例：今回のパッケージ作成だけ社内ミラーに直接接続する

```ts
import { deploy } from '@h-ai/deploy'

// Docker Hub の公式参照に library を補い、内部ミラーに変換する。
const image = deploy.resolveImageReference('nginx:1.28', {
  type: 'custom',
  registries: { 'docker.io': 'mirror.example.com/docker.io' },
})
// 直接接続するダウンロード用子プロセスのプロキシ変数を空にする。
const environment = deploy.resolveDownloadProxy({ mode: 'none' })
process.stdout.write(JSON.stringify({ image, noProxy: environment.NO_PROXY }) + '\n')
```

例は `mirror.example.com/docker.io/library/nginx:1.28` と空の `noProxy` を出力します。例のホストをビルドネットワークから接続できるミラーに置き換えます。解決済みの値をダウンロードコマンドに渡すか、取得元の設定を `deployApp` に渡します。

<a id="artifacts-recovery"></a>

### 成果物のダイジェストと失敗情報を確認する

ビルドマニフェストと tar の内容を個別に検査します。業務操作の失敗は `HaiResult` で受け取ります。`success` を確認して `error.code` や `error.message` を読み、結果の状態を調べる場合は回復記録を参照します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `DeploymentArtifactSchema.safeParse(input)` | イメージマニフェストの構造を検査 | マニフェストの候補オブジェクト | Zod の結果。成功で構造の有効性を確認 | `DeploymentArtifactSchema.safeParse(manifest)` |
| `deploy.artifactChecksum(file, signal?)` | ファイルをストリームで読み SHA-256 を計算 | ローカルファイルパスと任意の `AbortSignal` | `Promise<string>`。読み取り失敗や中断は例外 | `await deploy.artifactChecksum(bundlePath)` |
| `deploy.readDeploymentArtifact(directory, signal?)` | マニフェストと同じ場所のイメージ tar を検査 | バッチディレクトリと任意の `AbortSignal` | `Promise<DeploymentArtifact>`。ファイル不足、無効な構造、ダイジェスト不一致は例外 | `await deploy.readDeploymentArtifact(artifactDir)` |
| `HaiDeployError` | 安定したエラーコードで失敗を判定 | `CONFIG_ERROR`、`NOT_INITIALIZED`、`REMOTE_COMMAND_FAILED`、`HEALTH_CHECK_FAILED` などの公開定義 | 各定義に `code` などのフィールドがある | `error.code === HaiDeployError.CONFIG_ERROR.code` |
| `deploy.getDeployCommandState(error)` | ローカルとリモートのコマンド状態を取り出す | 失敗側の `HaiError` | `DeployCommandState` または `undefined` | `deploy.getDeployCommandState(result.error)` |
| `deploy.getDeployRecovery(error)` | プロビジョニングやデプロイの回復情報を取り出す | 失敗側の `HaiError` | `DeployRecoveryInfo` または `undefined` | `deploy.getDeployRecovery(result.error)` |

#### 利用例：引き渡し前にイメージバッチを再検査する

ビルドレシートの `artifactDir` を渡して `await deploy.readDeploymentArtifact(artifactDir)` を呼び、`buildId` とアプリのロールを配布記録と照合します。読み取りやダイジェストの検査が失敗したら引き渡しを止め、成果物の取得元を確認します。アーカイブの保存後は `artifactChecksum(file)` でハッシュを再確認できます。

コマンドが失敗したら、エラーから実行状態を読みます。ローカルプロセスが終了してリモートが `unknown` の場合、`resultFile` から同じデプロイ ID を照会します。サーバーが完了していて公開検査が失敗した場合は、実際の入口から DNS、ポート、ヘルスチェックを確認します。プロビジョニングエラーの `unknown` リソースは識別子で照会します。 [中断と終端の記録](../data/deploy.ja.md#execution-state)

<a id="programmatic-release-verification"></a>

### レシートを使って段階的に実行・検証する

ビルド、パッケージ作成、転送、検証を別に行う自動化では、信頼できるプロジェクトの情報でビルドレシートを確認し、開始前にパッケージとターゲットを保存します。Docker SSH ターゲットで Docker または Podman を明示し、登録済みのホスト鍵を含む `knownHostsFile` の絶対パスで厳格に照合します。鍵認証では `identityFile` の絶対パスも渡します。実行側は登録済みの鍵でホストを照合します。接続前にターゲット、デプロイ ID、パッケージとイメージの絶対パスおよびハッシュを保存します。検証側は同じ記録を使用します。 [レシート、アーカイブ、結果のフィールド](../data/deploy.ja.md#artifact-manifest)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `deploy.buildReceipt(projectDir, projectName, manifest)` | CLI のイメージビルドと同じ形式のレシートを作成 | プロジェクトディレクトリ、ルートパッケージ名、完全なマニフェストが必須 | `HaiResult<BuildReceipt>`。成功値はプロジェクトから計算した絶対パスとマニフェスト | `deploy.buildReceipt(projectDir, 'orders', manifest)` |
| `deploy.verifyBuildReceipt(stdout, expected)` | CLI レシートとディスク上の成果物を検査 | `stdout` は 1 行の JSON レシート。`expected` は信頼できるプロジェクトとビルド要求から設定 | `Promise<HaiResult<BuildReceipt>>`。パス、ビルド元の条件、マニフェスト、イメージのハッシュを検査 | `await deploy.verifyBuildReceipt(stdout, expected)` |
| `deploy.executeBundle(input, options?)` | 登録済みのパッケージを確認し、アップロードして一度適用 | `input` は `DeployBundleExecution`。`options.signal` でローカル処理をキャンセル可 | `Promise<HaiResult<{ deploymentId: string }>>`。SSH が中断された場合は元の ID で確認 | `await deploy.executeBundle(input, { signal })` |
| `deploy.verifyDeployment(input, options?)` | ID でターゲット、公開入口、実行中のイメージを検査 | `input` は `DeployReleaseVerification`。`options.signal` で照会をキャンセル可 | `Promise<HaiResult<DeployReleaseVerificationResult>>`。`pending_verify`、`failed`、`succeeded`、`restored` のいずれか | `await deploy.verifyDeployment(input, { signal })` |

##### レシートとリリースの入力

| 入力 | 必須条件、既定値、用途 |
| --- | --- |
| `BuildReceiptExpectation.projectDir`、`projectName` | 必須。信頼できるプロジェクトルートの絶対パスとパッケージ名 |
| `BuildReceiptExpectation.appVersion`、`sourceCommit`、`cleanSource`、`platform`、`imageRoles`、`complete` | バージョン、コミット、クリーンな作業ツリー、プラットフォーム、イメージロールの完全一致、全体ビルドの条件。省略した条件は適用しない |
| `BuildReceiptExpectation.signal`、`onIdentified` | 任意のキャンセルと登録コールバック。パスと基本的な同一性の検査後に今回のバッチを登録できる。`false` でレシートを拒否。ファイルの検査はその後 |
| `DeployBundleExecution.deploymentId`、`bundlePath`、`bundleSha256`、`target` | 必須。パッケージのデプロイ ID、保存済みの非公開アーカイブの絶対パスと SHA-256、`projectName` と解析済み `provider` を含む固定ターゲット |
| `DeployReleaseVerification.target`、`release`、`previous` | 固定ターゲットと今回の確定済み記録は必須。更新時には回復を確認する以前の記録を渡せる。各記録は `deploymentId` と `images` を持ち、各イメージは `role`、`reference`、`archivePath`、`archiveSha256` を持つ |
| `DeployReleaseVerification.healthUrl`、`caFile`、`prepareImages` | `healthUrl` は必須。登録した公開オリジンと実際のヘルスパスを使用。認証情報、クエリ、フラグメントは不可。`caFile` は任意の HTTPS プライベート CA ファイルの絶対パス。任意のコールバックは実際に検証する ID の非公開イメージを準備 |

#### 利用例：一度起動して同じデプロイ ID で検証する

注文リリースの自動化は、`hai build --target image --json` でレシートを受け取ります。上の手順でパッケージを作り、`artifactChecksum(bundlePath)` で得た非公開アーカイブのハッシュを保存します。パッケージ作成時に固定のエンジンと SSH ターゲットを渡し、実行記録と一致させます。下図の入力を呼び出し元が管理する非公開ストレージに保存し、実行と検証の両方に渡します。ターゲットはファイルロックを使って公開と回復を実行し、その後に検証側が公開入口を独立して確認します。

![呼び出し元が入力を保存し、ターゲットがロック内で適用し、検証側が同じ ID で結果、公開入口、イメージを確認する](../images/function-deploy-release-verification.ja.svg)

```ts
import type { DeployBundleExecution, DeployReleaseVerification } from '@h-ai/deploy'
import { join } from 'node:path'
import { deploy } from '@h-ai/deploy'

export async function freezeImages(stdout: string, projectDir: string, deploymentId: string) {
  // orders の完全な Linux バックエンドを検査してから、アーカイブのパスを登録する。
  const verified = await deploy.verifyBuildReceipt(stdout, {
    projectDir,
    projectName: 'orders',
    complete: true,
    imageRoles: ['serv'],
    platform: 'linux/amd64',
  })
  if (!verified.success)
    throw new Error(verified.error.message, { cause: verified.error })
  return {
    deploymentId,
    images: verified.data.manifest.images.map(image => ({
      role: image.name,
      reference: image.imageRef,
      archivePath: join(verified.data.artifactDir, image.file),
      archiveSha256: image.sha256,
    })),
  }
}

export async function launchPersistedBundle(input: DeployBundleExecution, signal?: AbortSignal) {
  // 登録済みアーカイブをアップロードする。SSH 失敗時は元の ID と確認済みコマンド状態を保持する。
  const launched = await deploy.executeBundle(input, { signal })
  if (!launched.success) {
    const state = deploy.getDeployCommandState(launched.error)
    return { deploymentId: input.deploymentId, errorCode: launched.error.code, state }
  }
  return { deploymentId: launched.data.deploymentId }
}

export async function checkPersistedRelease(input: DeployReleaseVerification, signal?: AbortSignal) {
  // 同じ ID のサーバー結果、公開ヘルスチェック、稼働イメージを確認する。無効な入力はエラーになる。
  const checked = await deploy.verifyDeployment(input, { signal })
  if (!checked.success)
    throw new Error(checked.error.message, { cause: checked.error })
  return checked.data
}
```

`freezeImages` の結果を `release` として保存します。初回は `pending_verify` の場合があります。元の ID を保持して読み取り専用の検証を続けます。ターゲットは実行済みとして記録した ID の再適用を拒否します。`succeeded` の `proof` は今回のリリース、`restored` の `proof` は入力で指定した以前のリリースを示します。実行や検証のキャンセル時にも記録を残すと、別のプロセスから照会を続けられます。確認後は保存方針に沿って一時アーカイブやログを整理し、現在のリリース、回復、マウントで参照中のファイルを保持します。 [独立した検証結果](../data/deploy.ja.md#verification-result)
