# @h-ai/cache

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

统一缓存模块，通过 `cache` 对象提供 KV / Hash / List / Set / ZSet / 分布式锁 操作，支持内存与 Redis 两种后端。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/cache
```

[依赖与接入顺序](../../docs/usage/function/cache.md#module-dependencies) · [用内存缓存保存并读回一个显示名](../../docs/usage/function/cache.md#quick-start)

## 配置清单

生成的项目在 `config/_cache.yml` 中设置后端类型和 Redis 连接参数。应用启动代码读取该文件，把配置对象传给 `cache.init(config)`。

在[模块配置清单](../../docs/usage/configuration/cache.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

Redis 错误诊断从活动 Span 关联 `traceId`。没有链路时省略此字段，`requestId` 只用于定位请求。

Redis 断线后后台退避重连。离线请求快速失败，未确认的命令不会自动重放。业务写入结果不明时先核对幂等记录。

| 任务             | 调用入口                  | 专节                                                    |
| ---------------- | ------------------------- | ------------------------------------------------------- |
| 设置值和过期秒数 | `cache.kv.set`            | [用法](../../docs/usage/function/cache.md#values)       |
| 区分命中与过期   | `cache.kv.get`            | [用法](../../docs/usage/function/cache.md#values)       |
| 协调并发写入     | `cache.lock.acquire`      | [用法](../../docs/usage/function/cache.md#locks)        |
| 从 Redis 续读    | `cache.createRedisReplay` | [用法](../../docs/usage/function/cache.md#redis-replay) |

`keyPrefix` 由 Redis 连接读取。单次写入的 `ex` 以秒计。条件写入未生效时，检查 `success` 后还要看 `data` 是否为 `false`。

[全部接口、参数与示例](../../docs/usage/function/cache.md#api-reference)

## 数据结构

查看[数据结构](../../docs/usage/data/cache.md)，了解Redis/内存的数据类型、键、TTL 和锁所有者。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/cache test
```

> Redis 集成测试需要可用的 Docker API，例如 Docker 或已启用 Docker 兼容 API 的 Podman。

公开契约与内部结构均提供可类型检查的示例；见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## 许可证

Apache-2.0
