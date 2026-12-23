# @h-ai/tools-runner 設定

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.ja.md)

[最小例](../function/tools-runner.ja.md#quick-start) · [API 一覧](../function/tools-runner.ja.md#api-reference) · [データ構造](../data/tools-runner.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-fields"></a>

<a id="configuration-entry"></a>

## 設定の読み込み

Tools Runner に専用の設定ファイルはありません。設定は 3 層に分かれます:

| 設定する内容 | 書く場所 | 読む側 |
| --- | --- | --- |
| サービス ID、ツール集合、有効範囲、認可方針、期限 | アプリコードの `toolsRunner.createService(...)` 引数 | Tools Runner が作成時に検証し、投入と実行のたびに `createTools`、`enabled`、`authorize` を呼ぶ |
| コンテナージョブが使う Runner 環境、出網代理 | `toolsRunner.createJobTools(...)` の `environments` と `browserProxy` | ジョブファクトリが定義と環境対応を作り、実行ノードが環境能力を再確認する |
| ジョブの保存先、実行プロセス、資源量 | ホストの RelDB と Runner 設定（`runner.init`） | Runner が待機、取得、コンテナー、保持期間を管理する |

アプリの設定ファイル（YAML や環境変数）は値を読み出してファクトリへ渡すだけです。典型的な分担:

```text
config/_runner.yml       → RelDB + Runner（ノード、役割、環境、実行枠、保持期間）
アプリ起動コード          → toolsRunner.createService / createJobTools の引数
アプリの業務設定          → ワークベンチの有効範囲（groups/tools/exclude）、身元の取得元、ファイルアクセス
```

サービス引数の変更はサービス再作成（プロセス再起動）が必要で、Runner 設定の変更は Runner の再起動が必要です。両方を変える場合はサービス、Runner の順に止め、RelDB → Runner → サービスの順に起動します。

## 設定一覧

### サービスファクトリの引数

| 項目 | 必須・既定値 | 作用 |
| --- | --- | --- |
| `id` | 必須、1〜60 文字の英数字・アンダースコア・ピリオド・ハイフン | Runner 種別 `hai.tools.<id>.v1` になる。同じサービスは全ノードで同じ ID |
| `runner` | 必須 | 初期化済み Runner。サービスのライフサイクルは管理しない |
| `createTools` | 必須 | 呼び出しごとにツール集合（`tools`、任意の `groups`、`environments`）を返す。投入と実行の両方で使う |
| `enabled` | 必須 | `ToolSelection`（`groups`/`tools`/`exclude`）またはそれを返す関数。和集合から除外を引き、`{}` は全停止 |
| `authorize` | 必須 | `{ context, name, input, phase }` を受け取り、`phase` は `submit` か `execute`。両方が許可したときだけ実行 |
| `runTimeoutMs` | `300000` ミリ秒、1〜86400000 | 準備と実行の期限 |
| `queueTimeoutMs` | `300000` ミリ秒、1〜86400000 | Runner の待機期限 |

### ジョブ環境の紐づけ

`createJobTools.environments` の左側がジョブ種別、右側が Runner 環境 ID です。対応するキー（ネットワーク作業では `browserProxy`）がないツールはカタログに出ません。

| 環境キー | ツール | Runner 環境の要件 |
| --- | --- | --- |
| `documents` | `documents_extract`、`documents_generate` | `documents.extract` / `documents.generate` 能力、`offline` |
| `office` | `office_convert`、`office_recalculate` | `office.convert` / `office.recalculate` 能力、`offline` |
| `ocr` | `ocr_recognize` | `ocr.recognize` 能力、`offline` |
| `browser` | `browser_navigate` | `browser.navigate` 能力、`internal`、`browserProxy` 必須 |
| `web` | `web_capture` | `web.capture` 能力、`internal`、`browserProxy` 必須 |
| `preview` | `preview_build` | `preview.build` 能力、`offline` |
| `video` | `video_render` | `video.render` 能力、`offline` |

`browserProxy` は `http://IPv4:ポート` のみ受け付け、`0.0.0.0`、ループバック、マルチキャスト、リンクローカルを拒否します。Web URL は最大 2048 Unicode 文字、HTTPS、ASCII DNS 名、既定ポートのみで、`localhost` などのローカル接尾辞を拒否します。

### Runner 側で揃える設定

コンテナージョブツールは Runner のノードと環境に依存します。次の設定は一致するか能力要件を満たす必要があります:

| Runner 設定 | Tools Runner との関係 |
| --- | --- |
| `executor` | API ノードは `false` で投入のみ、実行ノードは `true` でツールジョブを取得 |
| `nodeId` | 実行ノードごとに一意で再起動後も安定。`unknown` ジョブの照合に必要 |
| `environments[].id` | `createJobTools.environments` の右側と一致 |
| `environments[].image` | 固定イメージ ID。文書・Office・OCR・Web・プレビュー・動画のイメージは[作業イメージ](../../../packages/tools/jobs/README.md#镜像清单) |
| `environments[].capabilities` | 対応する操作名を含む。含まないと実行時に `FORBIDDEN` |
| `environments[].networkPolicy` | 文書系は `offline`、`web`/`browser` は `internal` とネットワーク名 |
| `environments[].resources` | 1 ジョブのコンテナー上限。ツールジョブは `capacityClass: 'tool'` として `toolCapacity` に計上 |
| `hostToolMaxRunning` | 各実行ノードのホストツールの同時実行数。通常ジョブ、コンテナーツールとは別枠 |
| `toolCapacity`、`toolMaxRunning` | ツールジョブのノード合計と同時実行数。環境資源が実行枠を超えると取得できない |
| `capacity`、`maxRunning` | ACP Worker などの通常の Runner ジョブが使う |
| `retentionMs` | 確定済みツールジョブ、イベント、冪等キーの保持期間 |
| `leaseMs`、`pollMs` | ツールジョブのリースとポーリング間隔 |

全項目は [Runner 設定](runner.ja.md#configuration-fields)、[コンテナー環境](runner.ja.md#コンテナーエンジンと実行環境)、[ツール実行枠](runner.ja.md#ツールジョブのリソース) を参照してください。

<a id="configuration-examples"></a>

## 設定例

<a id="local-service"></a>

### ローカルで合計サービスを動かす

YAML は不要です。Runner は既定の SQLite インメモリと既定の実行枠を使い、サービスはファクトリ引数で定義します。下の `sum` と `service` は[クイックスタート](../function/tools-runner.ja.md#service-example)の定義を引き継ぎます。

```ts
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

await reldb.init({ type: 'sqlite', database: ':memory:' })
await runner.init({ nodeId: 'sum-demo' }) // executor の既定値は true
const service = toolsRunner.createService({
  id: 'sum-demo',
  runner,
  createTools: () => ({ tools: [sum] }),
  enabled: { tools: ['sum'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'sum',
})
```

`catalog()` が `sum` を返し、`invoke({ name: 'sum', input: { a: 2, b: 3 } })` が `5` を返せば成功です。RelDB や Runner が未初期化ならサービス作成が失敗するので、返ったエラーを修正します。

<a id="job-environments"></a>

### agent ワークベンチで文書・Web・動画ツールを有効にする

**Runner 設定**（`config/_runner.yml`、実行ノード）:

```yaml schema=@h-ai/runner:RunnerConfigSchema
nodeId: agent-worker-1
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: docs-offline
    image: sha256:0000000000000000000000000000000000000000000000000000000000000000
    capabilities: [documents.extract, documents.generate, office.convert, office.recalculate, ocr.recognize]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: preview-offline
    image: sha256:1111111111111111111111111111111111111111111111111111111111111111
    capabilities: [preview.build]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: web-internal
    image: sha256:2222222222222222222222222222222222222222222222222222222222222222
    capabilities: [web.capture, browser.navigate, video.render]
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 2, memoryMiB: 1024, pids: 256, scratchMiB: 256 }
```

イメージの仮値をローカル ID に置き換えます。API ノードは同じ `environments` を使い、`executor` を `false` にします。

**agent アプリ設定**（`config/_agent.yml`）:

```yaml
workbench:
  tools: ${HAI_AGENT_WORKBENCH_TOOLS:true}
  selection:
    groups: [documents, web, video]
  environments:
    documents: docs-offline
    office: docs-offline
    ocr: docs-offline
    preview: preview-offline
    web: web-internal
    browser: web-internal
    video: web-internal
  browserProxy: ${HAI_AGENT_WORKBENCH_BROWSERPROXY}
```

`workbench.environments` の値は Runner の `environments[].id` と一致させます。ネットワーク作業には `HAI_AGENT_WORKBENCH_BROWSERPROXY`（`http://IPv4:ポート`）が必要です。

**ファクトリの組み立て**（アプリコード）: `workbench`、`allowed`、`files` はアプリの設定とファイル実装が提供します。全体の組み立ては[ワークベンチの利用例](../function/tools-runner.ja.md#agent-workbench)を参照してください。

```ts
import { toolsRunner } from '@h-ai/tools-runner'

const service = toolsRunner.createService({
  id: 'agent',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: workbench.environments,
    browserProxy: workbench.browserProxy,
  }),
  enabled: () => workbench.selection,
  authorize: ({ context, name }) => allowed(context, name),
  runTimeoutMs: 1_200_000,
})
```

**確認方法**: `catalog({ scope })` に選択したツール（`documents_extract`、`preview_build`、`web_capture` など）が出ること。`documents_extract` を投入すると状態が `queued → running → succeeded` と進み、`output` に抽出テキストが入ります。ツールが出ない場合は、`workbench.selection`、`environments` のキー一致、Runner 環境の能力、ネットワーク作業の代理の有無を順に確認します。

### 複数ノードでの本番運用

- API ノード: `executor: false` で投入と照会のみ。実行ノードと同じ `environments` が必要です（投入時に資源を検証し環境ハッシュを計算するため）。
- 実行ノード: `executor: true`、コンテナーエンジンとイメージを用意。`nodeId` は一意で安定させる。
- すべてのノード: 同じ RelDB、同じサービス `id`、`enabled`、`authorize`、`runTimeoutMs`。
- `toolCapacity` は「環境資源 × 期待並列数」で設定します。環境資源が実行枠を超えるとそのジョブは永遠に取得できません。
- 停止順: `service.close()` → `runner.close()` → `reldb.close()`。

## 反映と確認

1. Runner を動かすプロセスを再起動し、`runner.init` の成功と `runner.isExecutor` が役割に合うことを確認します。
2. サービスを作り直し、`createService` の成功を確認します。失敗時は `HaiToolsError` に従って引数か登録の競合を修正します。
3. `catalog()` で有効範囲どおりのツールが出るか確認します。起動時には `runner.environment(id)` で作業環境の存在を確認できます。
4. 実際のツール呼び出しを 1 件投入し、終了状態まで進むことを確認します。`queued` のままなら環境能力と実行枠、実行失敗なら `tool-error` イベントと Runner ログを見ます。
5. 複数 API ノードでは、同じ冪等キーで 2 つのノードから `find` し、同じ受領情報が返ることを確認します。
