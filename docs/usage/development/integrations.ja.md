# 決済・通知・ネイティブアプリ

注文の状態を更新できたら、決済、出荷通知、モバイル端末をつなぎます。入金はサーバー、通知の配信はプロバイダーや実機、モバイル画面の表示はアプリの現在の注文状態に基づいて確認します。

[入金確認](#confirm-payment) · [発送通知](#shipping-notification) · [実機へのプッシュ](#native-push)

<a id="confirm-payment"></a>

## 入金確認後に出荷を手配する

サーバーで金額と通貨を DB から取得して、WeChat Pay、Alipay、Stripe の決済リクエストを作ります。ブラウザーやアプリから決済画面を開き、戻ったらバックエンドで注文状態を再取得します。例は Payment を初期化した後、Alipay 通知の POST ルートに置きます。ほかのプロバイダーでは各社の応答形式を使います。

```ts
import { type HaiResult } from '@h-ai/core'
import { payment, type PaymentNotifyResult } from '@h-ai/payment'

export async function handleAlipay(
  request: Request,
  recordVerified: (event: PaymentNotifyResult) => Promise<HaiResult<void>>,
) {
  // プロバイダーの元の本文を読み、署名検証と解析に渡す。
  const verified = await payment.handleNotify('alipay', {
    body: await request.text(),
    headers: Object.fromEntries(request.headers),
  })
  if (!verified.success)
    return new Response('fail', { status: 400 })

  // 注文の状態と一意な出荷記録をアプリがコミットしてから応答する。
  const recorded = await recordVerified(verified.data)
  return recorded.success
    ? new Response('success')
    : new Response('fail', { status: 500 })
}
```

`recordVerified` はアプリが実装します。一つのトランザクションで加盟店、注文、金額、通貨を確認し、プロバイダーと加盟店の範囲でイベントを重複排除し、条件付きで注文を更新して一意な出荷ジョブを作ります。既に確定したイベントは再送時も成功で応答できます。倉庫側でも固定のジョブ ID で重複を処理します。サンドボックスで正常通知、重複、金額不一致、通知より先に画面へ戻る場合を試します。[決済プロバイダーの設定](../configuration/payment.ja.md) · [決済通知と実行可能なトランザクション例](../function/payment.ja.md)

<a id="shipping-notification"></a>

## 出荷後に購入者へ知らせる

注文更新を確定した後、アプリの送信待ちジョブから Reach を呼びます。`config/_reach.yml` に `email` という名前のプロバイダーを設定し、起動時に初期化します。同じ名前でローカルでは `console`、本番では SMTP を使えます。例の件名と本文はサンプルです。実際のアプリでは翻訳文字列か Reach テンプレートを使います。

この設定でローカルの処理を確認できます。本番では実際の配信プロバイダーに切り替えます。

```yaml schema=@h-ai/reach:ReachConfigSchema
providers:
  # 次のコードと同じプロバイダー名を使う。ローカルで呼び出し経路を確認し、SMTP に切り替えて配信を試す。
  - name: email
    type: console
```

```ts
import { reach } from '@h-ai/reach'

export function sendShippingUpdate(to: string, orderId: string) {
  // 注文と通知設定から宛先を取得する。email は設定上のプロバイダー名。
  return reach.send({
    provider: 'email',
    to,
    subject: 'Your order has shipped',
    body: `Order ${orderId} has shipped.`,
  })
}
```

先に `success` を確認します。即時受理で `data.messageId` が返れば送信先への照会に使い、遅延配信では `data.queueId` でキューを調べます。出荷状態は保存したまま、同じ業務ジョブ ID で配信を再試行します。[Reach の設定](../configuration/reach.ja.md) · [通知キューと配信結果](../function/reach.ja.md)

<a id="native-push"></a>

## 実機でプッシュ通知を受ける

Android または iOS のプロジェクトで通知サービスを設定し、プラグインを導入します。利用者が通知を有効にする操作を選んだら、登録を開始します。`signal` を画面やホストで管理すると、画面を離れた場合に待機を中止できます。

```ts
import { capacitor } from '@h-ai/capacitor'

export function registerOrderPush(signal: AbortSignal) {
  // Android/iOS のネイティブアプリで実行する。成功時の data.token をサーバーに登録し、ログには出さない。
  return capacitor.push.register({ signal })
}
```

サーバーで現在のアカウントの端末レコードにトークンを関連付け、ログアウトで解除します。一度権限を拒否しても注文を参照できることを確認し、次に許可して実際のプロバイダーから通知を送ります。通知を押したときは遷移先の注文へのアクセスを確認します。デスクトップと Web は共通の業務契約を使い、ホストが対応する通知手段を表示します。[Capacitor のプッシュ設定](../configuration/capacitor.ja.md) · [登録とリスナーの API](../function/capacitor.ja.md)
