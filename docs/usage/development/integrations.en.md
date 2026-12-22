# Payments, notifications, and native apps

Once the console can update order state, connect payments, shipping updates, and mobile devices. Verify payment on the server, delivery with the channel or device, and the mobile view with the app's current order state.

[Confirm payment](#confirm-payment) · [Send a notification](#shipping-notification) · [Push to a device](#native-push)

<a id="confirm-payment"></a>

## Fulfill only after confirming payment

Read the order amount and currency on the server before creating a request for WeChat Pay, Alipay, or Stripe. Let the browser or app open checkout. When the user returns, fetch the order status from your backend. Mount this example on Alipay's notification POST route after initializing Payment with your server configuration. Other providers have their own acknowledgment formats.

```ts
import { type HaiResult } from '@h-ai/core'
import { payment, type PaymentNotifyResult } from '@h-ai/payment'

export async function handleAlipay(
  request: Request,
  recordVerified: (event: PaymentNotifyResult) => Promise<HaiResult<void>>,
) {
  // Read the original provider payload for signature verification and parsing.
  const verified = await payment.handleNotify('alipay', {
    body: await request.text(),
    headers: Object.fromEntries(request.headers),
  })
  if (!verified.success)
    return new Response('fail', { status: 400 })

  // Acknowledge only after the application commits the order and unique fulfillment record.
  const recorded = await recordVerified(verified.data)
  return recorded.success
    ? new Response('success')
    : new Response('fail', { status: 500 })
}
```

Your app implements `recordVerified`. In one database transaction, verify the merchant, order, amount, and currency, deduplicate the event by provider and merchant, conditionally update the order, and queue a unique fulfillment job. A duplicate of a committed event can be acknowledged successfully. Let the warehouse or shipping API deduplicate by the stable job ID. Use the sandbox to test a successful notification, a duplicate, an amount mismatch, and a checkout return before the notification. [Payment provider configuration](../configuration/payment.en.md) · [Payment notifications and runnable transaction example](../function/payment.en.md)

<a id="shipping-notification"></a>

## Notify the buyer after shipment

Once the order update commits, let the app's pending notification job call Reach. Add a provider named `email` in `config/_reach.yml` and initialize Reach at startup. Use the `console` provider type locally, then connect SMTP in production. The subject and body below are examples. Use localized copy or a Reach template in your application.

Use this configuration to exercise the code locally. Production requires a real delivery provider.

```yaml schema=@h-ai/reach:ReachConfigSchema
providers:
  # Use the same provider name as the code below. This exercises the local path. Test delivery after switching to SMTP.
  - name: email
    type: console
```

```ts
import { reach } from '@h-ai/reach'

export function sendShippingUpdate(to: string, orderId: string) {
  // Get the address from the order and notification preferences. email is the configured provider name.
  return reach.send({
    provider: 'email',
    to,
    subject: 'Your order has shipped',
    body: `Order ${orderId} has shipped.`,
  })
}
```

Check `success` first. If the provider accepts a direct send, use `data.messageId` when supplied to check with the provider. For a deferred send, use `data.queueId` to find its queue record. Keep the shipping update and retry delivery under the same application job ID. [Reach configuration](../configuration/reach.en.md) · [Notification queue and delivery results](../function/reach.en.md)

<a id="native-push"></a>

## Receive push on a real device

Configure the push service and install the plugin in your native Android or iOS project. Trigger registration when the user chooses to enable notifications. The page or native host owns `signal` so it can stop waiting when the user leaves.

```ts
import { capacitor } from '@h-ai/capacitor'

export function registerOrderPush(signal: AbortSignal) {
  // Run in the Android/iOS native shell. Send data.token to your backend on success and keep it out of logs.
  return capacitor.push.register({ signal })
}
```

On the backend, bind the token to a device record for the current account. Remove the binding at sign-out. Reject permission once and confirm the user can still view orders. Then grant it and send a notification through your real provider. When the user taps it, verify access to the destination order. Desktop and web clients keep using the same business contract and show notifications according to their host capabilities. [Capacitor push configuration](../configuration/capacitor.en.md) · [Registration and listeners](../function/capacitor.en.md)
