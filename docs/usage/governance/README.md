# 维护公共契约

维护框架时，从调用方会感受到的变化出发。比如订单运营台读到一项新的筛选字段，服务端、客户端契约、生成模板、默认配置和示例可能都要一起更新。

<a id="public-contracts"></a>

## 找到契约及调用方

读当前项目的 `AGENTS.md`，再核对公开导出、Schema、消费点、已有测试和文档。

```sh
# 在框架仓库根目录定位一个真实的公共类型及调用方。
rg -n 'FeedbackListInput' packages apps docs/usage
# 找出脚手架和指南里相关的权限示例。
rg -n 'feedback:read' packages/cli/templates docs/usage
```

先看公开出口和实际执行分支。有生命周期的模块要核对初始化和清理。HTTP 工厂、适配器和纯函数按自己的契约检查。遇到 `HaiResult`，确认调用方判断 `success` 并保留可恢复的业务提示。 [工作规范](../../../.agents/instructions/workspace.md) · [模块文档规范](../../../.agents/instructions/module-documentation.md)

## 说明影响并同步资料

框架、应用或 CLI 模板变更如果涉及配置、功能及输入输出、核心逻辑、表或缓存结构、类型或模块边界，先说明具体方案、影响和验证方式，等维护者明确确认。比如改变反馈列表的分页默认值，就要说明现有调用不传 `pageSize` 时会少看到哪些记录，以及模板和帮助文档要怎样同步。 [变更确认流程](../../../.agents/skills/hai-change-plan/SKILL.md)

对照这份示例写同步记录。

```text
契约 = 反馈列表的分页默认值      # 核对 Schema 以及实际读库条件
调用方 = 未显式传 pageSize 的页面 # 查模板、示例应用和 SDK 调用
验证 = 默认分页与显式分页        # 在同一批数据上检查两条路径
资料 = README、配置和 API 示例   # 更新适用的语言与说明
```

变更与正文同步后，沿涉及的用户路径验证，记录未覆盖的环境和调用方。启用权限校验、数据写入或外部操作时，额外检查拒绝和恢复。 [权限审查](security-review.md) · [验证记录](verification.md)

<a id="design-history"></a>

## 回溯设计和发布记录

当前使用方式以公开类型、当版指南和发布产物为准。要追溯某个文件或能力的动机，可用 `git log -- <路径>`，再用 `git show <提交>` 查看当时的设计与证据。CI 阶段、复用条件和发布验收保存在仓库维护规范中。 [仓库 CI](../../../.agents/instructions/ci.md)
