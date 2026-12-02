# 設計と検証の記録

[保守と検証](README.ja.md) · [简体中文](engineering-notes.md) · [English](engineering-notes.en.md)

実際の設定や配備には利用ガイドを使います。以下は設計の判断、調査、検証環境を振り返るための記録です。設計書には当時の目標が残っています。数値と結果の対象は各記録のコミット、バージョン、検証環境です。リポジトリにある記録は中国語です。

## 現在の保守手順

| やりたいこと | 参照先 |
| --- | --- |
| CI の段階、結果の再利用、公開と Pages の成果物を確認する | [CI の段階と再利用](../../ci.md) |
| エージェント、ツール、ワークスペース、プロジェクトセッションを接続する | [Agent ワークスペース](../development/agent.md) · [ACP の接続](../development/ai-acp.ja.md) · [ツールと成果物のワークスペース](../../tools-platform-guide.md) |
| 認可されたタスク向けに二重の Rootless Podman を設定する | [ノード設定と検証](../development/ai-acp.ja.md#nested-rootless-podman) |

## テーマ別の記録

| テーマ | 設計と調査 | 実装と検証 |
| --- | --- | --- |
| マルチユーザー ACP | [全体設計](../../acp-multi-user-platform-plan.md) · [実行と認可の設計](../../acp-platform-runtime-design.md) · [呼び出しオプションの草案](../../acp-call-options.md) | [実装記録](../../acp-platform-tasks.md) · [動作レビューと再検証](../../acp-runtime-review.md) |
| ACP の起動と容量 | [起動時間の調査](../../acp-startup-investigation.md) · [リソースとイメージの評価](../../acp-capacity-evaluation.md) | 実測値、推定値、追加検証を各記録で区別しています |
| エージェントの会話とチャート | [会話内チャートの設計](../../agent-genui-implementation-plan.md) | [Agent ワークスペースの実装](../../agent-workspace-plan.md) · [チャートのタスク](../../agent-genui-tasks.md) · [天気とチャートの実測](../../tasks/agent-genui-T001-weather.md) |
| ツールと成果物のワークスペース | [機能調査](../../codex-capabilities-and-tools-plan.md) | [ツールプラットフォームのタスクと検証](../../tools-platform-tasks.md) |
| 管理コンテナのテスト | [二重 Rootless Podman の設計](../../harness-container-execution-plan.md) | [タスク一覧](../../harness-container-tasks.md) · [固定ノードの PoC](../../tasks/harness-container-T001-poc.md) · [Runner の統合](../../tasks/harness-container-T002-managed.md) · [アプリでの試験導入](../../tasks/harness-container-T003-pilot.md) |
