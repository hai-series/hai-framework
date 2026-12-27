# ログインして注文を処理する

[チュートリアル目次](tutorial.ja.md) · [前の章](serv.ja.md)

前章で注文 API を接続しました。次はテンプレートのログイン、セッション更新、暗号化済みクライアントを利用して画面を作ります。フルスタックのフロントエンドは Vite と Svelte、バックエンドは Serv です。画面は共有パッケージに置くので、モバイルやデスクトップにも再利用できます。

<a id="orders-console-iam"></a>

## メニュー項目と翻訳を追加する

パスはすべて `packages/order-console-shared/` からの相対パスです。

- `src/lib/stores/management-store.svelte.ts` の `canOpenPage()` の権限表に `orders: 'orders:read',` を加えます。
- `src/lib/components/AppShell.svelte` の `primary` 配列に `{ id: 'orders', label: m.nav_orders(), icon: 'icon-[tabler--list-details]' },` を加えます。運用担当者と監査担当者が注文画面を開けるようになります。
- 以下の項目を既存のメッセージ JSON に追加します。3 言語でキーを揃え、`messages/zh-CN.json` と `messages/en-US.json` には各言語の値を入れます。このチュートリアルの言語切り替えで訳文を確認できます。

`messages/ja-JP.json`

```json
{
  "nav_orders": "注文",
  "order_label": "注文",
  "order_customer": "顧客名",
  "order_amount": "金額（セント）",
  "order_id": "注文 ID",
  "order_search": "直近20件から顧客名・注文IDを検索",
  "order_amount_invalid": "1 から 10000000 までの整数を入力してください",
  "order_invalid": "顧客名と金額を確認してください",
  "order_failed": "注文の処理に失敗しました"
}
```

<a id="order-page"></a>

## 注文画面を作る

`src/lib/pages/orders.svelte` を作成すると、テンプレートが `#/orders` に登録します。`ui.defineCrud` で項目と API を定義し、`ui.createCrudController` で検索条件と読み込み状態を管理します。`CrudPage` が作成ダイアログ、一覧、詳細表示、ページ送りを提供します。画面幅が狭いときは同じ検索結果をカードで表示します。

前章の API が返すのは直近 20 件です。この範囲で顧客名または注文 ID を検索し、初期状態では 1 ページに 10 件表示します。全履歴を検索する場合は、サーバーで絞り込みとページ分割を行い、該当する総件数も返します。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Card, CrudPage, ui } from '@h-ai/ui'
  import { OrderInputSchema } from 'order-console-contract'
  import { MediaQuery } from 'svelte/reactivity'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'

  const { store }: { store: ManagementStore } = $props()
  const compact = new MediaQuery('(max-width: 767px)')
  const crud = ui.defineCrud<Order>({
    name: 'orders',
    label: m.order_label,
    searchPlaceholder: m.order_search,
    fields: [
      {
        id: 'customer',
        label: m.order_customer,
        type: 'text',
        width: '18rem',
        validation: { required: true, max: 80 },
      },
      {
        id: 'id',
        label: m.order_id,
        type: 'text',
        inCreate: false,
      },
      {
        id: 'amountCents',
        label: m.order_amount,
        type: 'number',
        align: 'right',
        width: '12rem',
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.amountCents.safeParse(value).success
            ? undefined
            : m.order_amount_invalid(),
        },
      },
    ],
    api: {
      async list(params, options) {
        const result = await managementApi.orders.list(undefined, { signal: options?.signal })
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })

        const term = String(params.search ?? '').trim().toLowerCase()
        const rows = result.data.filter(order =>
          order.customer.toLowerCase().includes(term) || order.id.includes(term))
        const page = Number(params.page)
        const pageSize = Number(params.pageSize)
        const start = (page - 1) * pageSize
        return {
          items: rows.slice(start, start + pageSize),
          total: rows.length,
          page,
          pageSize,
        }
      },
      async create(values) {
        const input = OrderInputSchema.safeParse(values)
        if (!input.success)
          throw new Error(m.order_invalid())
        const result = await managementApi.orders.create(input.data)
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })
        return result.data
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
</script>

<CrudPage
  {crud}
  data={controller.data}
  nav={controller.nav}
  loading={controller.loading}
  loaded={controller.loaded}
  error={controller.error}
  onRetry={controller.reload}
  showHeader={false}
  permissions={{
    create: store.hasPermission('orders:create'),
  }}
  form={{ variant: 'modal', errorDisplay: 'inline' }}
  pagination={{
    pageSizeOptions: [10, 20],
  }}
  card={compact.current ? orderCard : undefined}
/>

{#snippet orderCard(row: Record<string, unknown>)}
  <Card bordered shadow={false}>
    <strong>{row.customer}</strong>
    <p>{m.order_amount()} · {row.amountCents}</p>
    <p class="break-all text-sm">{m.order_id()} · {row.id}</p>
  </Card>
{/snippet}
```

<a id="verify-orders"></a>

## 注文の登録と読み取りを試す

実行中の開発サービスを停止して `pnpm typecheck` と `pnpm dev` を実行します。起動の前にメッセージファイルがコンパイルされます。

2 つのロールのパスワードは、プロジェクトルートの `.env.dev.local` にあります。業務担当者は `HAI_BUSINESS_OPERATOR_PASSWORD`、監査担当者は `HAI_AUDIT_ADMIN_PASSWORD` を使います。別々のブラウザーセッションでログインすると個別に確認できます。

1. `business_operator` でログインし、「注文」で「作成」を選びます。顧客名に「デモ顧客」、金額に `1250` を入力して送信します。詳細を開き、サーバーが発行した注文 ID と金額を確認します。
2. ページの再読み込みとアプリの再起動後に、顧客名で検索して注文が残っていることを確認します。もう一度「作成」を開き、金額が空欄の場合と `1.5` の場合に送信できないことを確認します。サーバーも金額を検証します。
3. `audit_admin` に切り替えると、注文を確認できますが「作成」ボタンは表示されません。サーバー側も確認するには、監査担当者のテストセッションで初期化済みの `managementApi.orders.create({ customer: 'Demo', amountCents: 1250 })` を直接呼び出して、`success: false` と `error.httpStatus === 403` を確認します。
4. 別のブラウザーセッションで `/#/orders` を開くと、ログイン画面が表示されます。

![新着順の注文一覧。先頭にはデモ顧客の 1250 セントの注文があり、表の上に作成と検索、下にページ送りがあります。](../images/fullstack-order.ja-JP.png)

先に `success` を確認します。暗号化された応答が HTTP 200 でも、`result.error.httpStatus` が権限エラーを示す場合があります。初期化済みの `managementApi` をインポートしたテストコードから呼び出します。

<a id="orders-sveltekit"></a>

## 既存の SvelteKit プロジェクトで使う

注文サービスはそのまま使います。`+page.server.ts` で一覧を取得し、action から書き込みます。どちらもサーバー側で Kit と IAM を使って権限を確認します。フォームの拡張、Hook、リクエストガードは開発ガイドを参照してください。

[次の章で注文の監査記録とバックグラウンド処理を追加する](develop.ja.md) · [Kit API](../function/kit.ja.md) · [フロントエンド・バックエンド・API 認可](../development/README.ja.md)
