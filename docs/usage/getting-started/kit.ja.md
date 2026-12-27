# ログインして注文を処理する

[チュートリアル目次](tutorial.ja.md) · [前の章](serv.ja.md)

前章で注文 API を接続しました。次はテンプレートのログイン、セッション更新、暗号化済みクライアントを利用して画面を作ります。フルスタックのフロントエンドは Vite と Svelte、バックエンドは Serv です。画面は共有パッケージに置くので、モバイルやデスクトップにも再利用できます。

<a id="orders-console-iam"></a>

## メニュー項目と翻訳を追加する

パスはすべて `packages/order-console-shared/` からの相対パスです。

- `src/lib/stores/management-store.svelte.ts` の `canOpenPage()` の権限表に `orders: 'orders:read',` を加えます。
- `src/lib/components/AppShell.svelte` の `primary` 配列に次の項目を追加します。

  ```ts
  {
    id: 'orders',
    label: m.nav_orders(),
    icon: 'icon-[tabler--list-details]',
  },
  ```

- 以下の項目を既存のメッセージ JSON に追加します。3 言語でキーを揃え、`messages/zh-CN.json` と `messages/en-US.json` には各言語の値を入れます。このチュートリアルの言語切り替えで訳文を確認できます。

`messages/ja-JP.json`

```json
{
  "nav_orders": "注文",
  "order_label": "注文",
  "order_customer": "顧客名",
  "order_amount": "注文金額",
  "order_id": "注文 ID",
  "order_search": "直近20件を注文IDの末尾・顧客名・商品で検索",
  "order_number_invalid": "1 から 10000000 までの整数を入力してください",
  "order_invalid": "注文内容を確認してください",
  "order_failed": "注文の処理に失敗しました",
  "order_product": "商品",
  "order_quantity": "数量",
  "order_amount_hint": "整数の分で入力します。12.50 元なら 1250",
  "order_created": "注文日時"
}
```

<a id="order-page"></a>

## 注文画面を作る

`src/lib/pages/orders.svelte` を作成すると、テンプレートが `#/orders` に登録します。`ui.defineCrud` で項目と API を定義し、`ui.createCrudController` で検索条件と読み込み状態を管理します。`CrudPage` が作成ダイアログ、一覧、詳細表示、ページ送りを提供します。画面幅が狭いときは同じ検索結果をカードで表示します。

一覧とモバイルのカードには注文 ID の末尾 6 文字を表示します。完全な ID はデスクトップの詳細画面で確認できます。末尾は重複するため、識別や認可には使えません。直近 20 件を注文 ID、顧客名、商品で検索し、初期状態では 1 ページに 10 件表示します。全履歴はサーバーで絞り込みとページ分割を行い、該当する総件数も返します。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Card, CrudPage, ui } from '@h-ai/ui'
  import { OrderInputSchema } from 'order-console-contract'
  import { MediaQuery } from 'svelte/reactivity'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'
  import { getLocale } from '../paraglide/runtime.js'

  const { store }: { store: ManagementStore } = $props()
  const compact = new MediaQuery('(max-width: 767px)')

  const currency = new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'CNY' })
  const dateTime = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'short', timeStyle: 'short' })

  function maskOrderId(id: unknown) {
    return `•••• ${String(id).slice(-6).toUpperCase()}`
  }

  function amount(value: unknown) {
    return currency.format(Number(value) / 100)
  }

  function orderedAt(value: unknown) {
    return dateTime.format(new Date(String(value)))
  }

  const crud = ui.defineCrud<Order>({
    name: 'orders',
    label: m.order_label,
    searchPlaceholder: m.order_search,
    fields: [
      {
        id: 'id',
        label: m.order_id,
        type: 'text',
        inCreate: false,
        width: '10rem',
      },
      {
        id: 'customer',
        label: m.order_customer,
        type: 'text',
        validation: { required: true, max: 80 },
      },
      {
        id: 'product',
        label: m.order_product,
        type: 'text',
        validation: { required: true, max: 80 },
      },
      {
        id: 'quantity',
        label: m.order_quantity,
        type: 'number',
        align: 'right',
        width: '6rem',
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.quantity.safeParse(value).success
            ? undefined
            : m.order_number_invalid(),
        },
      },
      {
        id: 'amountCents',
        label: m.order_amount,
        type: 'number',
        align: 'right',
        width: '9rem',
        hint: m.order_amount_hint,
        render: amount,
        validation: {
          required: true,
          validate: value => OrderInputSchema.shape.amountCents.safeParse(value).success
            ? undefined
            : m.order_number_invalid(),
        },
      },
      {
        id: 'createdAt',
        label: m.order_created,
        type: 'datetime',
        inCreate: false,
        render: orderedAt,
      },
    ],
    api: {
      async list(params, options) {
        const result = await managementApi.orders.list(undefined, { signal: options?.signal })
        if (!result.success)
          throw new Error(m.order_failed(), { cause: result.error })

        const term = String(params.search ?? '').trim().toLowerCase()
        const rows = result.data.filter(order =>
          order.id.includes(term) || order.customer.toLowerCase().includes(term)
          || order.product.toLowerCase().includes(term))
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
>
  {#snippet tableCell(row, key)}
    {#if key === 'id'}
      <span class="font-mono">{maskOrderId(row.id)}</span>
    {:else if key === 'amountCents'}
      {amount(row[key])}
    {:else if key === 'createdAt'}
      {orderedAt(row[key])}
    {:else}
      <span class="block truncate">{row[key]}</span>
    {/if}
  {/snippet}
</CrudPage>

{#snippet orderCard(row: Record<string, unknown>)}
  <Card bordered shadow={false}>
    <p class="text-sm">{m.order_id()} {maskOrderId(row.id)}</p>
    <strong>{row.customer}</strong>
    <p>{row.product} × {row.quantity}</p>
    <p>{m.order_amount()} · {amount(row.amountCents)}</p>
    <p class="text-sm">{m.order_created()} · {orderedAt(row.createdAt)}</p>
  </Card>
{/snippet}
```

<a id="verify-orders"></a>

## 注文の登録と読み取りを試す

実行中の開発サービスを停止して `pnpm typecheck`、`pnpm lint`、`pnpm dev` を実行します。起動の前にメッセージファイルがコンパイルされます。

2 つのロールのパスワードは、プロジェクトルートの `.env.dev.local` にあります。業務担当者は `HAI_BUSINESS_OPERATOR_PASSWORD`、監査担当者は `HAI_AUDIT_ADMIN_PASSWORD` を使います。別々のブラウザーセッションでログインすると個別に確認できます。

1. `business_operator` でログインし、「注文」で「作成」を選びます。顧客名に「デモ顧客」、商品に「方眼ノート」、数量に `1`、注文金額に `1250` 分を入力します。送信後、先頭行に 12.50 元と注文日時が表示されます。詳細で注文 ID の末尾 6 文字が先頭列と一致することを確認します。
2. ページの再読み込みとアプリの再起動後に、顧客名で検索して注文が残っていることを確認します。もう一度「作成」を開き、金額が空欄の場合と `1.5` の場合に送信できないことを確認します。サーバーも金額を検証します。
3. `audit_admin` に切り替えると、注文を確認できますが「作成」ボタンは表示されません。サーバー側も確認するには、監査担当者のテストセッションで初期化済みの `managementApi.orders.create({ customer: 'Demo', product: 'Notebook', quantity: 1, amountCents: 1250 })` を直接呼び出して、`success: false` と `error.httpStatus === 403` を確認します。
4. 別のブラウザーセッションで `/#/orders` を開くと、ログイン画面が表示されます。

![先頭列は注文 ID の末尾 6 文字で、顧客名、商品、数量、注文金額、注文日時が続きます。先頭の注文は 12.50 元の方眼ノートです。](../images/fullstack-order.ja-JP.png)

先に `success` を確認します。暗号化された応答が HTTP 200 でも、`result.error.httpStatus` が権限エラーを示す場合があります。初期化済みの `managementApi` をインポートしたテストコードから呼び出します。

<a id="orders-sveltekit"></a>

## 既存の SvelteKit プロジェクトで使う

注文サービスはそのまま使います。`+page.server.ts` で一覧を取得し、action から書き込みます。どちらもサーバー側で Kit と IAM を使って権限を確認します。フォームの拡張、Hook、リクエストガードは開発ガイドを参照してください。

[次の章で注文の監査記録とバックグラウンド処理を追加する](develop.ja.md) · [Kit API](../function/kit.ja.md) · [フロントエンド・バックエンド・API 認可](../development/README.ja.md)
