# @h-ai/crypto

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

加密模块，提供非对称加密、哈希、对称加密与密码哈希能力。

[框架首页](../../README.md) · [@h-ai/cache](../cache/README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/crypto
```

[依赖与接入顺序](../../docs/usage/function/crypto.md#module-dependencies) · [初始化后执行加解密并检查结果](../../docs/usage/function/crypto.md#quick-start)

## 配置清单

本模块没有独立的运行配置文件。文件归属见[配置说明](../../docs/usage/configuration/crypto.md)，调用参数或响应结构见[参考页](../../docs/usage/function/crypto.md#call-options)。

## 功能说明

传输校时错误通过 `TransportTimeError.traceId` 保留服务端链路编号，值为非全零的 32 位小写十六进制字符串。

| 任务           | 调用入口                        | 专节                                                  |
| -------------- | ------------------------------- | ----------------------------------------------------- |
| 准备运行环境   | `crypto.init`                   | [用法](../../docs/usage/function/crypto.md#lifecycle) |
| 校验密码       | `crypto.password.verify`        | [用法](../../docs/usage/function/crypto.md#passwords) |
| 接入客户端传输 | `crypto.transport.createClient` | [用法](../../docs/usage/function/crypto.md#transport) |

[全部接口、参数与示例](../../docs/usage/function/crypto.md#api-reference)

## 数据结构

传输状态统一使用 `@h-ai/cache`：有限期公钥、原子防重放记录和共享分钟配额；生产使用 Redis。Crypto 不创建数据库表。

[传输状态](../../docs/usage/data/crypto.md#transport-state)

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/crypto test
```

## 许可证

Apache-2.0
