# @h-ai/payment

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A unified payment module for WeChat Pay, Alipay, and Stripe, with provider-based server processing and payment initiation across clients.

[Framework home](../../README.en.md) · [@h-ai/audit](../audit/README.en.md) · [@h-ai/core](../core/README.en.md)

## Quick Start

Install the package in the project that uses it.

```sh
pnpm add @h-ai/payment
```

Use test credentials for the selected provider. Initialize RelDB first when using Stripe.

[Dependencies and setup order](../../docs/usage/function/payment.en.md#module-dependencies) · [Create and query an order with test merchant settings](../../docs/usage/function/payment.en.md#quick-start)

## Configuration Reference

Generated projects define the accounts and server-side credentials for each payment channel in `config/_payment.yml`. At startup, the application reads the file and passes the settings object to `payment.init(config)`.

See the [configuration reference](../../docs/usage/configuration/payment.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

`hai add payment` adds payment and database dependencies, configuration examples, and the payment skill. Define payment routes in the application and read the amount, owner, and payable state from the application order.

[Browse the API list](../../docs/usage/function/payment.en.md#api-reference) for entry points, inputs, results and examples.

WeChat Pay and Alipay API responses are signature-verified. Stripe notifications are checked against the Checkout Session stored in the shared database. Use a plain-text acknowledgement for Alipay notifications. [Notification integration example](../../docs/usage/function/payment.en.md#alipay-notification-ack)

- Close unpaid orders the current session can manage through the shared HTTP contract. [Optional HTTP contracts](../../docs/usage/function/payment.en.md#http-contract-extensions)

## Data Structures

See the [data reference](../../docs/usage/data/payment.en.md) for provider state, merchant order mappings and notification idempotency.

## Development and Testing

Run these commands from the repository root.

```bash
pnpm --filter @h-ai/payment typecheck
pnpm --filter @h-ai/payment lint
pnpm --filter @h-ai/payment build
pnpm --filter @h-ai/payment test
node scripts/check-module-jsdoc.mjs --package payment
pnpm --filter @h-ai/payment exec vitest run tests/payment-provider-alipay.test.ts tests/payment-provider-wechat.test.ts tests/payment-provider-stripe.test.ts
```

Declaration examples use the actual `@h-ai/payment` / `@h-ai/payment/client` entries and distinguish configuration input from parsed output, and `HaiResult.success` from confirmed payment or refund status. Signing, protocol parsing, and durable operation helpers are marked as internal context and are not application deep-import APIs. Run `node scripts/check-module-jsdoc.mjs --package payment` to check coverage and example types. It does not execute real payments, network calls, device bridges, or fulfillment; verify those integrations separately. See the [module JSDoc guide](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## License

Apache-2.0
