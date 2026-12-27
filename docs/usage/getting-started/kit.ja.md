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
  "order_customer": "顧客の表示名",
  "order_amount": "金額（セント）",
  "order_create": "注文を登録",
  "order_empty": "注文はまだありません",
  "order_failed": "注文の操作を完了できませんでした"
}
```

<a id="order-page"></a>

## 注文画面を作る

`src/lib/pages/orders.svelte` を作成します。テンプレートはこのディレクトリを読み取り、`#/orders` を自動で登録します。このコンポーネントはフォームと直近 20 件を保持します。画面遷移とログインはテンプレートが担当します。

```svelte
<script lang="ts">
  import type { Order } from 'order-console-contract'
  import type { ManagementStore } from '../stores/management-store.svelte.js'
  import { Button } from '@h-ai/ui'
  import { onMount } from 'svelte'
  import { managementApi } from '../api/api-client.js'
  import * as m from '../paraglide/messages.js'

  const { store }: { store: ManagementStore } = $props()
  let orders = $state<Order[]>([])
  let customer = $state('')
  let amountCents = $state<number | undefined>(undefined)
  let loading = $state(true)
  let saving = $state(false)
  let failed = $state(false)

  async function refresh() {
    loading = true
    try {
      // 型付きクライアントがトークン、暗号化、失敗時の結果を処理する。
      const result = await managementApi.orders.list()
      failed = !result.success
      if (result.success)
        orders = result.data
    }
    catch {
      failed = true
    }
    finally {
      loading = false
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving || amountCents === undefined)
      return
    saving = true
    try {
      const result = await managementApi.orders.create({ customer, amountCents })
      failed = !result.success
      if (result.success) {
        // 失敗時は入力を保持し、成功が確認できたら一覧を更新する。
        orders = [result.data, ...orders].slice(0, 20)
        customer = ''
        amountCents = undefined
      }
    }
    catch {
      failed = true
    }
    finally {
      saving = false
    }
  }

  onMount(() => { void refresh() })
</script>

{#if store.hasPermission('orders:create')}
  <form class="flex flex-wrap items-end gap-3" onsubmit={submit}>
    <label class="grid gap-1">
      <span>{m.order_customer()}</span>
      <input class="input" name="customer" bind:value={customer} maxlength="80" required />
    </label>
    <label class="grid gap-1">
      <span>{m.order_amount()}</span>
      <input class="input" name="amountCents" type="number" bind:value={amountCents}
        min="1" max="10000000" step="1" required />
    </label>
    <Button type="submit" variant="primary" disabled={saving || loading}>{m.order_create()}</Button>
  </form>
{/if}

{#if failed}
  <p role="alert">{m.order_failed()}</p>
  <Button onclick={refresh} disabled={saving || loading}>{m.home_refresh()}</Button>
{/if}
{#if loading}
  <p role="status">{m.home_loading()}</p>
{:else if orders.length}
  <ul class="grid gap-2">
    {#each orders as order (order.id)}
      <li class="rounded-box bg-base-100 p-3">
        {order.customer} · {order.amountCents} <span class="break-all text-sm">{order.id}</span>
      </li>
    {/each}
  </ul>
{:else if !failed}
  <p>{m.order_empty()}</p>
{/if}
```

<a id="verify-orders"></a>

## 注文の登録と読み取りを試す

実行中の開発サービスを停止して `pnpm typecheck` と `pnpm dev` を実行します。起動の前にメッセージファイルがコンパイルされます。

2 つのロールのパスワードは、プロジェクトルートの `.env.dev.local` にあります。業務担当者は `HAI_BUSINESS_OPERATOR_PASSWORD`、監査担当者は `HAI_AUDIT_ADMIN_PASSWORD` を使います。別々のブラウザーセッションでログインすると個別に確認できます。

1. `business_operator` でログインし、「注文」を開きます。初回の一覧は空です。顧客名に「デモ顧客」、金額に `1250` を入力します。画面に注文 ID と金額が表示されます。
2. ページを再読み込みし、アプリを再起動しても注文が残ることを確認します。金額を空欄にすると、フォームが入力を求めます。サーバーも金額の範囲を検証します。
3. `audit_admin` に切り替えると、注文を確認できますが登録ボタンは表示されません。サーバー側も確認するには、監査担当者のテストセッションで初期化済みの `managementApi.orders.create({ customer: 'Demo', amountCents: 1250 })` を直接呼び出して、`success: false` と `error.httpStatus === 403` を確認します。
4. 別のブラウザーセッションで `/#/orders` を開くと、ログイン画面が表示されます。

![保存した注文 4 件のうち、最後に登録した 1250 セントの注文が先頭に表示されています。](../images/fullstack-order.ja-JP.png)

先に `success` を確認します。暗号化された応答が HTTP 200 でも、`result.error.httpStatus` が権限エラーを示す場合があります。初期化済みの `managementApi` をインポートしたテストコードから呼び出します。

<a id="orders-sveltekit"></a>

## 既存の SvelteKit プロジェクトで使う

注文サービスはそのまま使います。`+page.server.ts` で一覧を取得し、action から書き込みます。どちらもサーバー側で Kit と IAM を使って権限を確認します。フォームの拡張、Hook、リクエストガードは開発ガイドを参照してください。

[次の章で注文の監査記録とバックグラウンド処理を追加する](develop.ja.md) · [Kit API](../function/kit.ja.md) · [フロントエンド・バックエンド・API 認可](../development/README.ja.md)
