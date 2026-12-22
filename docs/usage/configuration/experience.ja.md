# 決済とネイティブアプリ

[简体中文](experience.md) · [English](experience.en.md) · [日本語](experience.ja.md) · [設定一覧](README.ja.md)

[決済先を設定する](#payments) · [実機で確認する](#device)

<a id="payments"></a>

## 決済先を設定する

認証情報はサーバーの `_payment.yml` で扱います。Stripe の前に共通 RelDB を初期化します。WeChat は JSAPI、Alipay はモバイル Web、Stripe は決済ページを使います。履行前に通知、加盟店、注文、金額を検証します。

Stripe のテスト用キーと本番用キーを分けます。注文を履行する前に確定した決済結果の注文番号、通貨、金額を確認します。

```yaml schema=@h-ai/payment:PaymentConfigSchema
stripe:
  secretKey: ${STRIPE_SECRET_KEY}
  webhookSecret: ${STRIPE_WEBHOOK_SECRET}
  successUrl: https://shop.example.invalid/payment/success
  cancelUrl: https://shop.example.invalid/payment/cancel
  webhookToleranceSeconds: 300
```

WeChat では加盟店 ID とアプリ ID の組み合わせを確認し、サーバーの通知先 URL を設定します。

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

Alipay ではアプリと販売者が選択した環境に対応しているか確認します。テスト通知を再送し、履行レコードが 1 件のままであることを確認します。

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

[payment](payment.ja.md)

<a id="device"></a>

## 実機で確認する

`capacitor.config.ts` と実機から到達できる API URL を確認します。`PUBLIC_` と `VITE_` に秘密を含めません。プラグインを同期し、権限と保存、プッシュを実機で確認します。

[capacitor](capacitor.ja.md) · [ui](ui.ja.md)
