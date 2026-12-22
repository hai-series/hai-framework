# Payments and native apps

[简体中文](experience.md) · [English](experience.en.md) · [日本語](experience.ja.md) · [Configuration index](README.en.md)

[Configure payment providers](#payments) · [Test on a device](#device)

<a id="payments"></a>

## Configure payment providers

Keep credentials in server settings for `_payment.yml`. Initialize the shared RelDB before Stripe. Use JSAPI for WeChat, mobile web for Alipay and hosted checkout for Stripe. Verify the notification, merchant, order and amount before fulfillment.

For Stripe, keep test and production keys separate. Check the order number, currency and amount in the confirmed payment result before fulfillment.

```yaml schema=@h-ai/payment:PaymentConfigSchema
stripe:
  secretKey: ${STRIPE_SECRET_KEY}
  webhookSecret: ${STRIPE_WEBHOOK_SECRET}
  successUrl: https://shop.example.invalid/payment/success
  cancelUrl: https://shop.example.invalid/payment/cancel
  webhookToleranceSeconds: 300
```

For WeChat, verify the merchant and application IDs together and configure the notification URL for the server.

```yaml schema=@h-ai/payment:PaymentConfigSchema
wechat:
  mchId: example-merchant
  appId: example-app
  apiV3Key: ${WECHAT_API_V3_KEY}
  serialNo: example-merchant-certificate-serial
  privateKey: ${WECHAT_MERCHANT_PRIVATE_KEY}
  platformKeys:
    example-trusted-platform-serial: ${WECHAT_PLATFORM_PUBLIC_KEY}
```

For Alipay, verify that the application and seller correspond to the selected environment. Replaying a test notification should leave one fulfillment record.

```yaml schema=@h-ai/payment:PaymentConfigSchema
alipay:
  appId: example-app
  sellerId: example-seller
  privateKey: ${ALIPAY_PRIVATE_KEY}
  alipayPublicKey: ${ALIPAY_PUBLIC_KEY}
  returnUrl: https://shop.example.invalid/payment/result
  signType: RSA2
  sandbox: true
```

[payment](payment.en.md)

<a id="device"></a>

## Test on a device

Check `capacitor.config.ts` and use an API URL reachable from the device. Keep secrets out of `PUBLIC_` and `VITE_`. Sync plugins, check platform permissions, then test persistence and push on real hardware.

[capacitor](capacitor.en.md) · [ui](ui.en.md)
