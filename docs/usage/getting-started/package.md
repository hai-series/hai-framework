# 在现有项目接入一个包

[简体中文](package.md) · [English](package.en.md) · [日本語](package.ja.md)

以下操作只需要一个 Node.js 工程。以缓存用户名为例，先验证进程内读写，再决定是否需要共享存储。

<a id="memory"></a>

## 读回 Alice

1. 在项目根目录运行 `pnpm add @h-ai/cache`
2. 把[最小示例](../function/cache.md#quick-start) 的 TypeScript 代码存为 `cache-demo.mts`，运行 `node cache-demo.mts`。
3. 确认输出 `Alice`。把读取的键改为 `user:2`，应输出 `cache miss`。未命中时 `success` 为 `true`，`data` 为 `null`。

<a id="share"></a>

## 两个进程需要看见同一条记录时

内存后端在 `cache.close()` 后丢弃数据。将两个进程的 `cache.init()` 都切到同一套 [Redis 连接](../configuration/cache.md#configuration-fields)，保持 `keyPrefix` 一致。单次 [`cache.kv.set`](../function/cache.md#values) 的 `ex: 3600` 以秒计。仅让第一个进程写入，在一小时内用第二个进程读取并确认 `Alice`。

[按任务选择其他包](../reference/README.md)
