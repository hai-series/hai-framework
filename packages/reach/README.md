# @h-ai/reach

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

用户触达模块，支持同时注册多个 Provider（邮件、短信、API 回调等），通过模板绑定 Provider 实现按场景路由发送。内置免打扰（DND）机制，支持通过配置文件定义模板。

[框架首页](../../README.md) · [@h-ai/cache](../cache/README.md) · [@h-ai/core](../core/README.md) · [@h-ai/reldb](../reldb/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/reach
```

[依赖与接入顺序](../../docs/usage/function/reach.md#module-dependencies) · [用 console 渠道试发通知并检查回执](../../docs/usage/function/reach.md#quick-start)

## 配置清单

生成的项目在 `config/_reach.yml` 中设置发送渠道、模板、免打扰时段和重试规则。应用启动代码读取该文件，把配置对象传给 `reach.init(config)`。

在[模块配置清单](../../docs/usage/configuration/reach.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

`queue.concurrency` 控制单节点延迟消息投递并发。共享锁只合并过期记录维护，数据库按行领取。按副本总数核算供应商配额，结果未知时先查回执。

渠道关闭失败时 `reach.close()` 会拒绝。再次调用只重试尚未释放的渠道。

| 任务                 | 调用入口                     | 专节                                                |
| -------------------- | ---------------------------- | --------------------------------------------------- |
| 发送一条通知         | `reach.send`                 | [用法](../../docs/usage/function/reach.md#sending)  |
| 查看延迟与重试       | `reach.queue.get`            | [用法](../../docs/usage/function/reach.md#queue)    |
| 核对不确定的投递结果 | `reach.queue.resolveUnknown` | [用法](../../docs/usage/function/reach.md#recovery) |

[全部接口、参数与示例](../../docs/usage/function/reach.md#api-reference)

## 数据结构

通知和模板的正文、队列的 `vars_json` 和 `extra_json` 使用 `LONGTEXT`。升级前请[核对已有列宽](../../docs/usage/getting-started/build.md#stored-text-and-time)。

查看[数据结构](../../docs/usage/data/reach.md)，了解通知任务、结果、死信、幂等记录和共享锁。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/reach typecheck
pnpm --filter @h-ai/reach lint
pnpm --filter @h-ai/reach build
pnpm --filter @h-ai/reach test
```

跨库时间、长正文和队列回归用例 `tests/reach-repository-send-log-databases.test.ts` 通过 Testcontainers 启动隔离 PostgreSQL 16.15 / MySQL 8.4.11，并在结束时清理容器；须提供可用的 Docker API。使用 Podman 时，将 `DOCKER_HOST` 指向其兼容 socket；rootless 环境可按 Testcontainers 要求设置 `TESTCONTAINERS_RYUK_DISABLED=true`。

## 许可证

Apache-2.0
