# @h-ai/scheduler

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

用 `scheduler` 定时或手动运行任务。注册时可指定 HTTP 或可信 JavaScript 处理器，应用也可以在初始化时通过 `hooks.onTaskExecute` 接管执行。共享数据库保存定义、执行回执和尝试日志。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md) · [@h-ai/reldb](../reldb/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/scheduler
```

[依赖与接入顺序](../../docs/usage/function/scheduler.md#module-dependencies) · [手动触发日结任务并读取结果](../../docs/usage/function/scheduler.md#quick-start)

## 配置清单

生成的项目在 `config/_scheduler.yml` 中设置任务检查间隔和执行租约时长。应用启动代码读取该文件，把配置对象传给 `scheduler.init(config)`。

在[模块配置清单](../../docs/usage/configuration/scheduler.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

手动重复运行被拒绝时返回 `TASK_ALREADY_RUNNING`，已完成的同键请求仍可取回原回执。

| 任务         | 调用入口                        | 专节                                                            |
| ------------ | ------------------------------- | --------------------------------------------------------------- |
| 登记日结任务 | `scheduler.register`            | [用法](../../docs/usage/function/scheduler.md#task-definitions) |
| 手动执行     | `scheduler.trigger`             | [用法](../../docs/usage/function/scheduler.md#execution)        |
| 补写执行日志 | `scheduler.execution.repairLog` | [用法](../../docs/usage/function/scheduler.md#recovery)         |

[全部接口、参数与示例](../../docs/usage/function/scheduler.md#api-reference)

## 数据结构

查看[数据结构](../../docs/usage/data/scheduler.md)，了解任务、执行日志、分布式租约和恢复状态。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/scheduler test
```

声明旁的 JSDoc 示例从真实公开入口导入，内部仓库、runner、编译器和 cron 工具则明确标注“模块内部上下文”，不代表可从包根导入。示例区分 HaiResult、显式取消异常和 close 的 Promise<void>，并检查业务 status 与日志 persistence；补写日志不会重做业务。维护时运行 `node scripts/check-module-jsdoc.mjs --package scheduler`，同时校验声明覆盖与真实类型；示例编译不代替共享数据库/独立进程验收。

## 许可证

Apache-2.0
