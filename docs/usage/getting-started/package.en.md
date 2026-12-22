# Add one package to an existing project

[简体中文](package.md) · [English](package.en.md) · [日本語](package.ja.md)

Start with a Node.js project. Cache one display name locally, then decide whether your processes need shared storage.

<a id="memory"></a>

## Read back Alice

1. In the project root, run `pnpm add @h-ai/cache`
2. Copy the [minimal example](../function/cache.en.md#quick-start) into `cache-demo.mts` and run `node cache-demo.mts`.
3. Expect `Alice`. Change only the read key to `user:2` and expect `cache miss`. A miss returns `success: true` with `data: null`.

<a id="share"></a>

## Share the record across processes

Closing the in-memory backend drops its keys. Point both calls to `cache.init()` at the same [Redis connection](../configuration/cache.en.md#configuration-fields) and use the same `keyPrefix`. Each [`cache.kv.set`](../function/cache.en.md#values) call takes `ex: 3600` in seconds. Write only from the first process and read `Alice` from the second within an hour.

[Choose another package](../reference/README.en.md)
