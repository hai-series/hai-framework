# 贡献指南

面向在 hai-framework 仓库中维护框架包、示例应用、CLI 模板和文档的贡献者。从根目录 `AGENTS.md` 找到适用规范，提交时说明影响到的调用方和验证结果。[仓库开发规范](../../../.agents/instructions/workspace.md)

<a id="public-contracts"></a>

## 找到契约及调用方

从包的公开导出、配置 Schema 或模板入口定位实际消费点。例如在仓库根执行 `rg -n 'FeedbackListInput' packages apps docs/usage`，找到反馈列表的输入类型、调用代码和使用文档。

有生命周期的模块沿初始化依赖和关闭顺序检查。HTTP 工厂、适配器和纯函数按各自的公开契约检查。返回 `HaiResult` 的操作需要调用方检查 `success`，并处理预期的业务失败。[模块规范](../../../.agents/instructions/module-conventions.md)

## 说明影响并同步资料

配置、行为和输入输出、核心逻辑、表或缓存结构、类型或模块边界的变更，先给出具体方案、调用影响和验证范围，取得维护者明确确认后再实施。改动落实到受影响的调用方、示例、模板、文档及相关语言版本。[变更确认流程](../../../.agents/skills/hai-change-plan/SKILL.md) · [模块文档规范](../../../.agents/instructions/module-documentation.md)

## 验证改动

以调用方可观察的结果选择检查。比如改变反馈列表的默认分页大小，用同一批数据验证省略 `pageSize` 和显式指定两条路径，说明已有页面和模板是否需要调整。涉及权限、写入或外部操作时，覆盖拒绝和恢复路径。[验证与结果记录](verification.md) · [权限与恢复审查](security-review.md)

[生产发布检查](verification.md#production-release)

<a id="design-history"></a>

## 回溯设计和发布记录

按实际使用的版本核对公开类型、使用参考和发布产物。用 `git log -- <路径>` 查询变更，再用 `git show <提交>` 查看当时的设计与证据。CI 阶段、结果复用和发布验收见仓库维护规范。[仓库 CI](../../../.agents/instructions/ci.md)
