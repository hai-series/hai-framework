# @h-ai/vecdb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

向量数据库模块，通过统一的 `vecdb` 对象访问 LanceDB、pgvector、Qdrant、Chroma。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/vecdb
```

[依赖与接入顺序](../../docs/usage/function/vecdb.md#module-dependencies) · [用本地向量库写入一条记录并搜索](../../docs/usage/function/vecdb.md#quick-start)

## 配置清单

生成的项目在 `config/_vecdb.yml` 中设置向量数据库的类型和连接参数。应用启动代码读取该文件，把配置对象传给 `vecdb.init(config)`。

在[模块配置清单](../../docs/usage/configuration/vecdb.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

| 任务               | 调用入口                  | 专节                                                   |
| ------------------ | ------------------------- | ------------------------------------------------------ |
| 指定维度与距离度量 | `vecdb.collection.create` | [用法](../../docs/usage/function/vecdb.md#collections) |
| 写入带元数据的向量 | `vecdb.vector.upsert`     | [用法](../../docs/usage/function/vecdb.md#vectors)     |
| 召回文档编号       | `vecdb.vector.search`     | [用法](../../docs/usage/function/vecdb.md#vectors)     |

[全部接口、参数与示例](../../docs/usage/function/vecdb.md#api-reference)

## 数据结构

查看[数据结构](../../docs/usage/data/vecdb.md)，了解集合、向量、元数据、过滤条件与各 Provider 的物理结构。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/vecdb test
```

> pgvector / Qdrant 测试需要 Docker。

源码 JSDoc 遵循[统一规范](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)：公开示例使用实际发布入口，内部示例在原模块作用域检查。构建后执行 `pnpm check:jsdoc --package vecdb`；示例编译不代替真实后端行为验证。

## 许可证

Apache-2.0
