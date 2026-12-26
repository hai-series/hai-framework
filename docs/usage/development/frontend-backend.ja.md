# 画面と API

最初は数件の注文を使い、番号で検索できるようにします。その後に一覧、ページ送り、状態による絞り込みを追加します。フォームは条件を集め、HTTP 層は入力と本人情報を検証し、注文サービスが取得できるレコードを判断します。

<a id="choose-host"></a>

## HTTP リクエストをどこで受け取るか

| アプリの構成 | 接続方法 | 選ぶ場面 |
| --- | --- | --- |
| 管理画面と API を同時に公開する | SvelteKit のファイルルートを使い、`hooks.server.ts` で Kit を設定する | 画面、セッション、業務ルートを同じサイトで提供する |
| Web、モバイル、デスクトップで API を共用する | API Contract で定義し、Serv で公開して各端末の API Client から呼ぶ | サービスとクライアントを個別に公開する |
| 独立 API と SvelteKit 管理画面が既にある | 契約を共通にし、必要なホストに処理を組み込む | クライアントを段階的に移行する |

両方から読み込める TypeScript パッケージに `@h-ai/api-contract` と `zod@^4` を追加し、次の例を `orders-contract.mts` に保存します。サーバーは同じスキーマでクエリと戻り値を検証し、ブラウザーはその契約から型付きクライアントを作ります。

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

export const contract = apiContract.create({
  orders: {
    // 空でない注文 ID を受け取り、状態だけを返す。
    summary: apiContract.route({ method: 'GET', path: '/orders/summary' })
      .input(z.object({ orderId: z.string().min(1).max(80) }))
      .output(apiContract.haiResultSchema(z.object({
        status: z.enum(['pending', 'paid', 'shipped']),
      }))),
  },
})
```

クライアントが注文 ID を指定しても、サーバーは認証済みセッションからユーザー ID を取得し、そのユーザーが参照できる注文を検索します。二つの確認事項は[ログインと認可](authentication.ja.md#resource-authorization)を参照してください。[Serv の組み込み](../function/serv.ja.md) · [Kit の組み込み](../function/kit.ja.md) · [API Client](../function/api-client.ja.md)

標準 IAM ルートを提供する同一オリジンのアプリで使います。起動時に `ordersApi.init({ baseUrl: '/api/v1', auth: {} })` を呼んで結果を確認します。`apiClient.createAuthActions(ordersApi)` に同じインスタンスを渡してログインし、アプリを破棄するときに `ordersApi.close()` を呼びます。

```ts
import { apiClient } from '@h-ai/api-client'
import { apiContract } from '@h-ai/api-contract'
import { contract } from './orders-contract.mjs'

// 業務契約に標準 IAM ルートを追加し、ログインと注文検索で同じクライアントを使う。
export const ordersApi = apiClient.create({ ...contract, iam: apiContract.iam })

export function readOrderStatus(orderId: string) {
  // 契約に従い orderId を送る。呼び出し側で success を確認してから data.status を読む。
  return ordersApi.orders.summary({ orderId })
}
```

<a id="ui"></a>

## 再試行できる検索画面

`OrderQuery.svelte` に保存します。ページは翻訳した `fieldLabel` と `submitLabel` を渡し、`onsearch` を宣言済みの注文 API に接続します。リクエスト状態はページで管理し、検索中は `pending` を渡します。

```svelte
<script lang="ts">
  import { FormField, FormLayout, Input } from '@h-ai/ui'

  let {
    fieldLabel,
    submitLabel,
    pending = false,
    onsearch,
  }: {
    fieldLabel: string
    submitLabel: string
    pending?: boolean
    onsearch: (orderId: string) => void
  } = $props()
  let orderId = $state('')

  function submit(event: SubmitEvent) {
    event.preventDefault()
    // 親ページで注文を検索する。失敗時に再試行できるよう、入力は保持する。
    const query = orderId.trim()
    if (!pending && query)
      onsearch(query)
  }
</script>

<form onsubmit={submit}>
  <FormLayout columns={1}>
    <FormField label={fieldLabel} for="order-id">
      <Input id="order-id" bind:value={orderId} maxlength={80} required />
    </FormField>
  </FormLayout>
  <button type="submit" disabled={pending}>{submitLabel}</button>
</form>
```

一覧では `CrudPage` で条件、ページ送り、データ状態を扱います。条件を入力しているうちは下書きとし、Enter または検索ボタンで送信します。ページを変えても前回送信した条件を使います。失敗時は条件と再試行をその場に残し、ルートレイアウトの `ToastContainer` で通知します。公開可能な業務エラーを `ui.notifyError(error)` に渡すと追跡 ID を保持できます。

SvelteKit ではルートの load に任せます。クライアント単体では `ui.createCrudController` か既存の共有状態に統一し、マウント時の二重取得を防ぎます。業務サービスは `src/server/modules/<分野>` に配置し、入力検証と認可を経て呼び出します。`pnpm check:app` を実行し、初回表示、絞り込み、ページ移動のリクエスト件数と内容、3 言語の通知を確認します。

![管理画面のコンポーネント例。検索失敗と再試行ボタンが見える](../images/ui-list-error.png)

<a id="code-workspace"></a>

長い調査レポートには `CodeWorkspace` を使い、サーバーが許可したファイルを表示できます。アクセスと読み込みの中止はホスト、ツリー、タブ、選択範囲はコンポーネントが担当します。集計画面には `MetricCard`、`DashboardGrid`、`ReportCard` を組み合わせます。[画面とワークスペースのコンポーネント](../function/ui.ja.md)

## 実際の公開経路を確認する

- ブラウザーに設定するアドレスからヘルスチェックを開き、プロキシ、パス、ポートを確認します。ログイン後、許可済みの注文、他人の注文、不正な検索条件を試します。
- オリジンをまたぐ Cookie には、明示的な許可元と credentials 設定が必要です。クライアント IP を報告できるプロキシと受理するヘッダーを確認します。
- タイムアウト、ネットワークの切断、該当なし、再試行を確認します。書き込みボタンを二度押してデータベースを調べ、固定の業務 ID で二重送信を扱えることを確かめます。

[HTTP 設定](../configuration/http.ja.md) · [アクセス・制限・リクエスト暗号化](../configuration/request-access.ja.md) · [公開とロールバック](../operations/deployment.ja.md)
