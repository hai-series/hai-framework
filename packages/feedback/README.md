# @h-ai/feedback

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

用户提交反馈并在同一份反馈下与处理人员交流。首帖可以保存截图、近期日志、操作回放和录屏。双方可在回复和补充请求中发送文字、图片和文件，处理人员可更新状态。

[框架首页](../../README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/feedback @h-ai/reldb
```

[依赖与接入顺序](../../docs/usage/function/feedback.md#module-dependencies) · [在内存 SQLite 中提交一条反馈并验证授权拒绝](../../docs/usage/function/feedback.md#quick-start)

## 配置清单

应用连接 RelDB 后加载 `config/_feedback.yml` 并初始化 Feedback。文件提供应用标识、发送与采集上限和保留期限。 [配置](../../docs/usage/configuration/feedback.md)

## 功能说明

服务端日志摘录在有活动 Span 时包含 `traceId` 和 `spanId`。按请求排除本次反馈日志时仍使用 `requestId`。

用 `feedback.list` 和 `feedback.listMine` 的 `search` 搜索首帖正文，用 `startTime` 和 `endTime` 限定首帖提交时间。传入 Unix 毫秒，包含起点，排除终点。服务端在当前账号可读范围内按相同条件分页和计数。

编辑后使用新 UUID。只有原请求才能用同一 UUID 重试。保留期从数据库记录的最后活动算起。

| 任务               | 调用入口              | 专节                                                  |
| ------------------ | --------------------- | ----------------------------------------------------- |
| 创建反馈并保留编号 | `feedback.submit`     | [用法](../../docs/usage/function/feedback.md#reports) |
| 补充说明与附件     | `feedback.addMessage` | [用法](../../docs/usage/function/feedback.md#reports) |
| 更新处理状态       | `feedback.setStatus`  | [用法](../../docs/usage/function/feedback.md#reports) |

[全部接口、参数与示例](../../docs/usage/function/feedback.md#api-reference)

## 数据结构

关系库存储反馈、消息和附件。每次提交原子保存正文、文件和相关状态变更。 [数据结构](../../docs/usage/data/feedback.md)

## 开发测试

从仓库根目录运行以下命令。

```bash
pnpm --filter @h-ai/feedback typecheck
pnpm --filter @h-ai/feedback lint
pnpm --filter @h-ai/feedback build
pnpm --filter @h-ai/feedback test
```

## 许可证

Apache-2.0
