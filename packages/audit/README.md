# @h-ai/audit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

统一审计日志模块，在 Node.js 服务端记录、查询、清理与统计审计事件。Audit 使用 `@h-ai/reldb` 持久化数据，可按需接入私有归档与告警。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md) · [@h-ai/reldb](../reldb/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/audit @h-ai/reldb
```

[依赖与接入顺序](../../docs/usage/function/audit.md#module-dependencies) · [记录订单创建事件并查回该记录](../../docs/usage/function/audit.md#quick-start)

## 配置清单

生成的项目在 `config/_audit.yml` 中设置审计采集、保留期限、备份和告警。应用启动时把配置传给 `audit.init(config)`。共享数据库的实例使用相同的留存配置，修改后协调重启。

在[模块配置清单](../../docs/usage/configuration/audit.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

HTTP 审计中的 `requestId` 标识单次请求。跨服务检索使用 `traceId`，它来自当前 OpenTelemetry Span。

`audit.list({ search })` 与 `audit.countByOutcome({ search })` 在数据库内检索资源名、动作和结果代码。关键词与范围、时间及其他精确条件同时生效。

| 任务         | 调用入口              | 专节                                               |
| ------------ | --------------------- | -------------------------------------------------- |
| 写入订单事件 | `audit.log`           | [用法](../../docs/usage/function/audit.md#events)  |
| 按条件查询   | `audit.list`          | [用法](../../docs/usage/function/audit.md#queries) |
| 核验归档     | `audit.backup.verify` | [用法](../../docs/usage/function/audit.md#backups) |
| 检查告警条件 | `audit.checkAlerts`   | [用法](../../docs/usage/function/audit.md#alerts)  |

[全部接口、参数与示例](../../docs/usage/function/audit.md#api-reference)

## 数据结构

RelDB 保存事件和告警领取，私有 Storage 保存归档。数据库触发器根据配置保护未到期的记录。数据库以 Unix 毫秒存储事件时间，接口返回 `Date`。参见[数据结构](../../docs/usage/data/audit.md)。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/audit test
```

审计源码示例明确先初始化 RelDB、检查审计写入结果，再按依赖反序检查关闭结果；参见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## 许可证

Apache-2.0
