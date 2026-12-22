# @h-ai/datapipe

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

数据处理管线模块，提供文本清洗（clean）、分块（chunk）和可组合管线（pipeline）功能。纯函数模块，无需初始化。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/datapipe
```

[依赖与接入顺序](../../docs/usage/function/datapipe.md#module-dependencies) · [清洗长文本并切成便于检索的片段](../../docs/usage/function/datapipe.md#quick-start)

## 配置清单

本模块没有独立的运行配置文件。文件归属见[配置说明](../../docs/usage/configuration/datapipe.md)，调用参数或响应结构见[参考页](../../docs/usage/function/datapipe.md#call-options)。

## 功能说明

| 任务         | 调用入口            | 专节                                                    |
| ------------ | ------------------- | ------------------------------------------------------- |
| 清洗 HTML    | `datapipe.clean`    | [用法](../../docs/usage/function/datapipe.md#cleaning)  |
| 把文本分块   | `datapipe.chunk`    | [用法](../../docs/usage/function/datapipe.md#chunking)  |
| 串联处理步骤 | `datapipe.pipeline` | [用法](../../docs/usage/function/datapipe.md#pipelines) |

[全部接口、参数与示例](../../docs/usage/function/datapipe.md#api-reference)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/datapipe.md)，了解清洗结果、文本块与应用侧存储责任。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/datapipe test
```

源码示例区分无需生命周期的纯函数、同步 HaiResult 与异步管线；类型检查方法见[模块 JSDoc 约定](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## 许可证

Apache-2.0
