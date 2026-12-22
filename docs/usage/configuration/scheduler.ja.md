# @h-ai/scheduler 設定

[简体中文](scheduler.md) · [English](scheduler.en.md) · [日本語](scheduler.ja.md) · [README](../../../packages/scheduler/README.ja.md)

[最小例](../function/scheduler.ja.md#quick-start) · [API 一覧](../function/scheduler.ja.md#api-reference) · [データ構造](../data/scheduler.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-entry"></a>

## 設定の読み込み

`config/_scheduler.yml` を読み込み、Scheduler の初期化前に RelDB に接続します。Scheduler にはデータベースが必要です。同じ環境の各スケジューラープロセスは同じデータベースを使用します。

<a id="configuration-fields"></a>

## 設定一覧

| 項目 | 型と単位 | 省略時 | 用途 |
| --- | --- | --- | --- |
| `enableDb` | `true` のみ | `true` | 初期化済みの RelDB に実行状態を記録します。 |
| `tickInterval` | 整数、100〜2147483647 ミリ秒 | `1000` | 期限の来たタスクを探す間隔です。 |
| `leaseMs` | 整数、1000〜86400000 ミリ秒 | `300000` | 取得、更新ごとのリース期間です。 |
| `nodeId` | 空でない文字列 | UUID を自動生成 | 調査時に実行ノードを識別します。 |
| `retentionDays` | 正の整数、日 | 期間制限なし | 各試行の開始時刻 `started_at` を基準に古いログを削除します。 |
| `maxLogs` | 正の整数、件 | 件数制限なし | 全タスクを通して `started_at`、`id` の降順で最新 N 件を残します。 |

ログの保存後、`hai_scheduler_logs` に対して日数、件数の順に制限を適用します。30 日間、最大 1000 件なら、直近 30 日間に 1200 件あった場合は最新 1000 件が残ります。タスク定義と[実行記録](../data/scheduler.ja.md#table-hai-scheduler-executions)は保持されます。

<a id="execution-lease"></a>

### 実行リースのしくみ

共有データベースには、各実行の担当ノードと実行権の期限が記録されます。`leaseMs: 60000` の場合、ノードは取得時に 60 秒の実行権を得ます。処理中は約 20 秒ごとに更新し、更新が成功するたびにその時点から 60 秒後まで期限が延びます。

ノードが更新できなくなると、他のノードは最後のリースが失効した後のスキャンでその実行を確認します。開始前のタスクは再取得できます。開始済みのタスクを引き継げるのは、冪等性が宣言され、試行回数が残っている場合です。それ以外は `unknown` となり、外部での結果を確認します。実行権を失ったノードは最終結果を確定できません。

たとえば 12:00:00 に取得し、12:00:20 の更新後にノードが停止すると、条件を満たした実行は 12:01:20 以降に引き継げます。リースを短くすると停止を早く検出できる一方、DB の一時的な障害やプロセスの停止でも実行権を失いやすくなります。更新が続く限り、タスクはリース期間を超えて実行できます。API と JavaScript ハンドラーの各試行の制限時間は、それぞれの `timeout` で設定します。

<a id="configuration-examples"></a>

## 設定例

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
tickInterval: 1000
leaseMs: 300000
nodeId: orders-scheduler-east
retentionDays: 30
```

### 開発環境の実行履歴を少量に抑える

`config/_scheduler.yml` に記述します。実行履歴は最大 200 件、保存期間は 7 日です。2 つの制限はそれぞれ適用されます。タスク名、Cron、タイムゾーン、処理関数はアプリから登録します。

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-dev
tickInterval: 1000
maxLogs: 200
retentionDays: 7
```

### 複数プロセスでスケジュール用 DB を共有する

各プロセスは同じ DB に接続し、`nodeId` は別々にします。別ノードなら `orders-scheduler-west` などを指定します。実行待ちを 1 秒ごとに確認し、上記の 60 秒リースで実行担当を調整します。

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-scheduler-east
enableDb: true
tickInterval: 1000
leaseMs: 60000
retentionDays: 30
```
