# @h-ai/storage

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

对象存储模块，提供统一 `storage` 访问入口，支持 S3 兼容存储与本地文件系统。

[框架首页](../../README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/storage
```

[依赖与接入顺序](../../docs/usage/function/storage.md#module-dependencies) · [把文本写入临时目录，再按对象键读回](../../docs/usage/function/storage.md#quick-start)

## 配置清单

生成的项目在 `config/_storage.yml` 中设置本地目录或 S3 兼容存储的连接参数。应用启动代码读取该文件，把配置对象传给 `storage.init(config)`。

在[模块配置清单](../../docs/usage/configuration/storage.md)中查阅配置入口、默认值、取值限制和生效条件。

S3 每次请求尝试的连接超时为 5 秒，套接字连续空闲 60 秒后超时。持续传输和 SDK 重试可能使总耗时更长。支持 `signal` 的操作可传入 `AbortSignal` 提前取消。写入超时后应先核对对象状态，再决定是否重试。

## 功能说明

前缀删除失败时，`error.ext.deletePrefix` 记录已完成的页数和已确认的删除数量。

| 任务             | 调用入口                 | 专节                                                     |
| ---------------- | ------------------------ | -------------------------------------------------------- |
| 按对象键上传     | `storage.file.put`       | [用法](../../docs/usage/function/storage.md#files)       |
| 枚举文件         | `storage.dir.list`       | [用法](../../docs/usage/function/storage.md#directories) |
| 只读文件属性     | `storage.file.head`      | [用法](../../docs/usage/function/storage.md#files)       |
| 签发临时上传地址 | `storage.presign.putUrl` | [用法](../../docs/usage/function/storage.md#signed-urls) |

[全部接口、参数与示例](../../docs/usage/function/storage.md#api-reference)

<a id="存储输入约束与跨端能力"></a>

[存储输入约束与跨端能力](../../docs/usage/function/storage.md#存储输入约束与跨端能力)

<a id="api-概览"></a>

[API 概览](../../docs/usage/function/storage.md#api-概览)

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/storage.md)，了解本地文件和 S3 对象、键、元数据与生命周期。

本地存储的 `file.put()` 和 `file.copy()` 在调用时复制传入的 `contentType` 和 `metadata`。修改原选项不会改变本次写入或回执。复制时省略的字段沿用源文件对应版本的值。

Windows 本地存储从 1.0.0-rc.4 起更改了元数据文件名。升级前请按[迁移步骤](../../docs/usage/data/storage.md#windows-metadata)用旧版导出已有对象。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/storage test
```

S3 集成测试需要可用的 Docker 或兼容运行时；同一套初始化、文件、目录、预签名及真实 HTTP 上传下载用例分别在 MinIO 和 RustFS 上运行，不跳过容器启动失败。

- MinIO：[`ghcr.io/coollabsio/minio:RELEASE.2025-10-15T17-29-55Z`](https://github.com/coollabsio/minio)，从上游源码构建的社区镜像。
- RustFS：[`ghcr.io/rustfs/rustfs:1.0.1`](https://github.com/rustfs/rustfs)，官方镜像。

容器使用临时生成的测试凭据，等待服务就绪后通过 S3 API 建桶；最后一个租约释放时移除容器及匿名卷。

源码 JSDoc 遵循[统一规范](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)：公开示例使用实际发布入口，内部示例在原模块作用域检查。构建后执行 `pnpm check:jsdoc --package storage`；示例编译不代替真实后端行为验证。

真实 Chrome 回归：先安装可用的 Chrome，设置 `HAI_STORAGE_RUN_BROWSER_GATES=1` 后执行 `pnpm --filter @h-ai/storage exec vitest run tests/storage-client-browser.test.ts`。该门禁实际发送 HTTP PUT 并检查原生取消和监听清理；缺少浏览器会失败。

## 许可证

Apache-2.0
