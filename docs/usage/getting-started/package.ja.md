# 既存プロジェクトにパッケージを追加する

[简体中文](package.md) · [English](package.en.md) · [日本語](package.ja.md)

Node.js のプロジェクトで、まずユーザー名をプロセス内に保存して読み出します。その結果を確認してから共有の必要性を判断します。

<a id="memory"></a>

## Alice を読み出す

1. プロジェクトのルートで実行します `pnpm add @h-ai/cache`
2. [最小例](../function/cache.ja.md#quick-start) の TypeScript を `cache-demo.mts` に保存し、`node cache-demo.mts` を実行します。
3. 出力は `Alice` です。読み取り側だけを `user:2` にすると `cache miss` になります。未登録時も `success: true` で `data: null` です。

<a id="share"></a>

## 複数のプロセスで共有する

メモリ上のキーは `cache.close()` で消えます。両方の `cache.init()` に同じ [Redis 接続](../configuration/cache.ja.md#configuration-fields)を設定し、`keyPrefix` も揃えます。[`cache.kv.set`](../function/cache.ja.md#values) の `ex: 3600` の単位は秒です。片方だけで書き込み、1 時間以内にもう片方で `Alice` を読み取ります。

[別のパッケージを選ぶ](../reference/README.ja.md)
