# 工程设计与验收记录

[维护与验收](README.md) · [English](engineering-notes.en.md) · [日本語](engineering-notes.ja.md)

开发和部署按使用手册的版本与步骤操作。下列记录用于回溯设计决策、调查结果和验收环境。设计稿写的是当时的目标，数据和结论以记录内的提交、版本与测试环境为准。

## 当前维护入口

| 任务 | 使用说明 |
| --- | --- |
| 查看仓库的 CI、缓存复用、发布与 Pages 制品 | [CI 阶段与结果复用](../../ci.md) |
| 接入 Agent、工具、工作区与工程会话 | [Agent 工作台](../development/agent.md) · [ACP 接入](../development/ai-acp.md) · [Tools 与成果工作台](../../tools-platform-guide.md) |
| 配置获授权任务的双层 Rootless Podman | [节点配置与运行验收](../development/ai-acp.md#nested-rootless-podman) |

## 按主题回溯

| 主题 | 设计与调查 | 实施与验收 |
| --- | --- | --- |
| ACP 多用户运行 | [总体方案](../../acp-multi-user-platform-plan.md) · [运行与授权设计](../../acp-platform-runtime-design.md) · [调用参数草案](../../acp-call-options.md) | [实施记录](../../acp-platform-tasks.md) · [运行审查与复测](../../acp-runtime-review.md) |
| ACP 启动与容量 | [启动耗时调查](../../acp-startup-investigation.md) · [资源与镜像评估](../../acp-capacity-evaluation.md) | 实测、估算和待测项在各记录中标出 |
| Agent 对话和图表 | [对话内图表设计](../../agent-genui-implementation-plan.md) | [Agent 工作台实施](../../agent-workspace-plan.md) · [图表任务](../../agent-genui-tasks.md) · [天气与图表实测](../../tasks/agent-genui-T001-weather.md) |
| 工具与成果工作台 | [能力调研](../../codex-capabilities-and-tools-plan.md) | [工具平台任务与验收](../../tools-platform-tasks.md) |
| 受管容器测试 | [双层 Rootless Podman 方案](../../harness-container-execution-plan.md) | [任务总表](../../harness-container-tasks.md) · [固定节点 PoC](../../tasks/harness-container-T001-poc.md) · [Runner 接入](../../tasks/harness-container-T002-managed.md) · [应用试点](../../tasks/harness-container-T003-pilot.md) |
