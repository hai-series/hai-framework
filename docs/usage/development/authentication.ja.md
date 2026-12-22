# ログインと認可

担当者はログイン後、自分の注文を参照できます。サポート担当者は許可された注文を取り消す前に、本人確認も行います。IAM は本人確認、ルートのガードは操作権限、注文サービスは対象の注文を扱えるかを確認します。

<a id="sign-in-page"></a>

## ログインとログアウトをつなぐ

生成したアプリには標準ログインがあります。独自ホストでは RelDB、Cache、IAM の順に初期化し、各結果が成功してから次へ進みます。`iam.getPublicConfig()` で取得できた公開設定だけを `AuthPanel` に渡します。独立 API では API Client の認証アクション、同一サイトの SvelteKit アプリでは Kit の認証アクションを使えます。メールコードや LDAP を有効にする前に、通知チャネルやディレクトリサービスを確認します。

![管理画面の左右分割されたログインページ](../images/auth-login-split.png)

テストアカウントでログイン、再読み込み、ログアウトを試します。ログアウト時はサーバーの終了処理を呼んでからクライアントの状態を片付けます。別々のブラウザーコンテキストで、ポリシーどおりにセッションが無効になるか確認します。[IAM API](../function/iam.ja.md) · [認証設定](../configuration/identity.ja.md) · [ブラウザーと API のセッション](../function/api-client.ja.md)

<a id="check-permissions"></a>
<a id="resource-authorization"></a>

## 操作権限と注文へのアクセスをサーバーで確認する

[注文概要の契約](frontend-backend.ja.md#choose-host)を同じディレクトリの `orders-contract.mts` に保存します。例は API サーバーで使い、アプリ自身の `findInScope` を注入します。検索はテナントと所有者で結果を絞ります。例ではアプリ内の IAM ユーザー ID は一意で、テナントはアプリのクエリコンテキストから取得します。他人の注文と存在しない注文には同じ結果を返します。

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { type ServContext, serv } from '@h-ai/serv'
import { contract } from './orders-contract.mjs'

type Order = { id: string, ownerId: string, status: 'pending' | 'paid' | 'shipped' }

export function createOrdersProcedures(findInScope: (userId: string, orderId: string) => Promise<Order | null>) {
  return serv.implement(contract).context<ServContext>()
    .route('orders.summary').permission('orders:read')
    .handle(async ({ input, context }) => {
      // ユーザー ID と注文 ID を渡す。利用範囲外の注文にも同じ「見つからない」結果を返す。
      const order = await findInScope(context.session.userId, input.orderId)
      if (!order)
        return core.err(HaiCommonError.NOT_FOUND)
      // 契約で公開する状態だけを返す。
      return core.ok({ status: order.status })
    })
    .build()
}
```

Serv の `auth.iam` には初期化済み IAM を指定します。同等の信頼できる検証器は `auth.verifyToken` に設定できます。SvelteKit の `+server.ts` では処理を `kit.handler` で包み、 `kit.guard.require(event.locals.session && { ...event.locals.session }, 'orders:read')` と同じ業務クエリを使えます。取消時に再認証を求める場合、権限と対象注文を確認した後、セッションと操作にひも付いた一度限りの証明を消費します。[Serv の認可](../function/serv.ja.md#authentication) · [Kit の再認証ガード](../function/kit.ja.md#kit-sensitive-guard)

Serv の取消処理で、操作権限と対象注文へのアクセスを確認してから呼びます。IAM に機密操作 `orders.cancel` を登録し、一度限りの証明を `X-Hai-Reauthentication` リクエストヘッダーで渡します。

```ts
import type { HaiResult } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { type AuthenticatedServContext, serv } from '@h-ai/serv'

export async function confirmCancellation(
  context: AuthenticatedServContext,
  commitCancellation: () => Promise<HaiResult<{ cancelled: boolean }>>,
) {
  // 現在のセッションと orders.cancel 用の証明を確認する。失敗時は注文を変更しない。
  const proof = await serv.guard.requireSensitive(iam, context, 'orders.cancel')
  if (!proof.success)
    return proof
  // 認可済みの取消を処理し、トランザクション内で注文の状態も再確認する。
  return commitCancellation()
}
```

<a id="change-initial-password"></a>

## 初回のパスワード変更と旧セッションを確認する

初期資格情報としてマークされたパスワードをテスト担当者に発行します。初回ログイン時に現在のパスワードを再利用できないことを確認し、次にポリシーを満たす別のパスワードを入力します。変更後に別のブラウザーで旧セッションを確認し、新しいパスワードでログインします。既存アカウントに初回変更を求めるかは、資格情報の状態で決まります。

![390 ピクセル幅の初回変更画面。古いパスワードの再利用は拒否される](../images/auth-initial-password-390.png)

<a id="check-session-limits"></a>

公開前に、次の利用者や条件で API を確認します。

| 確認内容 | 期待する結果 |
| --- | --- |
| 未ログインと権限のないアカウントで別々に検索する | 未認証と権限不足を判別できる |
| 読取権限を持つ利用者が別アカウントの注文を検索する | 注文の内容は表示されない |
| 取消権限があり、再認証の証明が期限切れまたは消費済み | 注文は元の状態を保つ |
| セッション上限に達してから別のブラウザーでログインする | 上限を超えるログインは拒否される。許可済みセッションを一つ終了して再試行できる |

[アカウント、ロックアウト、接続元のポリシー](../configuration/identity.ja.md)
