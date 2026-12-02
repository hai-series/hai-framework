# T001 · 对话内图表与天气验收

这份记录保存提交 `588da5ba` 的真实数据、浏览器和图表验收。当前入口见[工作台功能手册](../usage/function/agent.md)。

- [任务清单](../agent-genui-tasks.md) · [已确认实施方案](../agent-genui-implementation-plan.md)
- 状态为已完成。首次实施，无前置任务。
- 独立分支为 `codex/agent-genui/t001-weather`，集成分支为 `main`。
- 复用现有 ACP、Runner、MCP、`/api/workspace` 与 `@h-ai/ui` 图表。图表工具和目录留在 Agent。天气是 Skill 的一个实例，数据读取使用已授权的通用能力。
- A1–A3 覆盖投影、持久化、权限、工具失败及既有交互。A4 与 V1–V4 使用 DeepSeek Harness、真实天气源、用户提供的经营数据和浏览器。
- 补充确认统一使用 `@h-ai/ui/ag-ui`，并给出柱状图、折线图和表格的真实回复示例。

## 首次实施

- 框架提交为 `dda9d0d30835f126ddb9989979f1493b23aa5334`，Agent 提交为 `c1e85cc7edac726cd5e9806fa2f628c54fd4b0a7`。
- Red 确认超过五页时终态无法恢复完整混排，瞬时事件读取失败会结算空内容。修复后，Agent 的归档、工具授权、设置和任务提交共 37 个定向用例通过。ACP 平台 5 个用例与 UI 图表加载 1 个用例通过。
- `@h-ai/ai`、`@h-ai/ui` 和 Agent 的定向 typecheck、lint、build 通过。`check:skills`、`check:readme`、`check:api`、391 个文档配置样例和冻结锁文件检查通过。CLI 的 API、Fullstack 与 H5 生成工程分别通过 AI/IAM 绑定的类型与 lint 门禁。
- 使用 A2UI 上游 `ccb58b75697926a2dbbb61b5d861f7a4e4889434` 的 1.0 Schema 离线验证 Catalog 与实际 `createSurface`，验证外部数据绑定会被拒绝。已核对 `@h-ai/ui/ag-ui` 打包后的导入。
- Chromium 固定数据回归 2 个用例通过，覆盖实时投影、历史恢复、柱图 Tooltip 和原有 ACP 控件。全库 `check:jsdoc` 报告已有文档缺项。本轮 ACP 与 AG-UI 入口没有新增诊断。

## 真实浏览器验收

2026 年 11 月 30 日使用 Podman 中的 DeepSeek Harness `0.2.1-rc.5` 和 `deepseek-flash`。从注册、任务设置及选用 Skill 开始，经真实模型、MCP 调用和 Agent 页面完成以下验收。

| 用例 | 观察结果 | 截图 |
| --- | --- | --- |
| 上海天气 | MET Norway Locationforecast 同轮返回 HTTP 200。当前估计和未来 72 小时的 12 个采样点与原始响应一致。文字、图、建议按顺序显示，键盘切换及鼠标提示可用。390×844 的新页面从历史恢复，末端标签保留在图表卡内，历史重开没有再次提交。 | `01-weather-desktop.png`、`02-weather-bar.png`、`03-weather-mobile-history.png` |
| 仓库出库量 | 同一 Skill 处理用户输入的 20、30、24 件。柱状与折线保持相同数据，Markdown 明细表逐行一致。窄屏刷新后恢复默认柱状图和表格。 | `04-business-data.png`、`05-business-line-table.png` |
| 地点和来源故障 | 地点缺失时真实模型发出追问。明确地点后，授权 MCP 服务受控返回 HTTP 503，助手说明查询失败并保留文字回复。 | 自动化断言 |

截图与 `weather-source-verification.json` 保存在本地 `apps/agent/test-results/genui-acceptance/`。验收借助仅在测试中配置的通用只读 MCP 数据服务。它读取公共天气原始响应，提供按时间采样的视图，测试读取同轮原始响应独立核对。

## 集成与推送

- 本地 `main` 合并提交为 `588da5ba73dec97014202c2e3fa585ab54df226f`。合并后的文件树与任务分支一致。集成后核对定向 typecheck、lint、build 的缓存输入一致，重新运行 Agent 的 37 个用例和真实天气浏览器用例，均通过。
- 远端任务分支已核对为 `origin/codex/agent-genui/t001-weather`，提交为 `4c2069a100aab2561027172f9f786a38cd521c39`。
