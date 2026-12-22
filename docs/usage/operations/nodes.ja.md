# ローリング更新で Runner ノードをドレインする

[简体中文](nodes.md) · [English](nodes.en.md) · [日本語](nodes.ja.md)

**実行 DB の事前確認**　`hai_runner_executions` に `execution_token` と `manual_retention` が必要です。初期化では不足したテーブルを作成しますが、既存テーブルに列は追加しません。新しい DB に切り替える前に旧ジョブを完了させ、照合用に旧 DB を保持します。同じ DB を使う API と実行プロセスのバージョンを揃えます。 [`hai_runner_executions`](../data/runner.ja.md#table-hai-runner-executions)

新しいノードの心拍を確認し、旧プロセスの `nodeId` と `generation` を控えます。再起動すると世代は変わります。

実行プロセスで `await runner.drain()` の成功と `runner.isDraining` を確認します。取得中の処理は完了でき、以後は制御メッセージのみ受け付けます。待機資源を解放し、リース更新、取消、確定を続けます。`await runner.nodes()` で nodeId と generation を照合し、active が 0 になってから `runner.close()` を呼びます。早く閉じると実行中の処理が取り消されます。slots は同じノードの全世代と未確認の予約を含みます。リース期限を過ぎた心拍の消失だけでは資源解放を確認できません。

## 判定ごとの対応

[判定の例](../function/runner.ja.md#drain) · [心拍の記録](../data/runner.ja.md#table-hai-runner-nodes)

- `waiting` — 旧プロセスを維持し、実行中のジョブを監視します。
- `ready` — 対象世代の Runner を閉じ、結果を確認してから DB 接続を解放します。
- `unknown` — 対象世代が見つかりません。元のプロセスと資源を確認します。実行状態も `unknown` の場合は[元のノードで照合](../function/runner.ja.md#reconciliation)し、再投入の前に業務結果も確認します。
