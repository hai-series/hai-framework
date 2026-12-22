# @h-ai/payment

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

统一支付模块，支持微信支付、支付宝和 Stripe，提供 Provider 模式的后端支付处理与浏览器支付调起能力。

[框架首页](../../README.md) · [@h-ai/audit](../audit/README.md) · [@h-ai/core](../core/README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/payment
```

示例需要相应渠道的测试凭据。启用 Stripe 时先初始化 RelDB。

[依赖与接入顺序](../../docs/usage/function/payment.md#module-dependencies) · [用测试商户配置创建并查询订单](../../docs/usage/function/payment.md#quick-start)

## 配置清单

生成的项目在 `config/_payment.yml` 中设置各支付渠道的账号和服务端密钥。应用启动代码读取该文件，把配置对象传给 `payment.init(config)`。

在[模块配置清单](../../docs/usage/configuration/payment.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

| 任务         | 调用入口               | 专节                                                       |
| ------------ | ---------------------- | ---------------------------------------------------------- |
| 创建渠道订单 | `payment.createOrder`  | [用法](../../docs/usage/function/payment.md#orders)        |
| 核验支付通知 | `payment.handleNotify` | [用法](../../docs/usage/function/payment.md#notifications) |
| 查询实际状态 | `payment.queryOrder`   | [用法](../../docs/usage/function/payment.md#orders)        |
| 发起退款     | `payment.refund`       | [用法](../../docs/usage/function/payment.md#refunds)       |

[全部接口、参数与示例](../../docs/usage/function/payment.md#api-reference)

## 数据结构

查看[数据结构](../../docs/usage/data/payment.md)，了解支付渠道状态、商户订单映射与通知幂等记录。

## 开发测试

在仓库根目录执行。

```bash
pnpm --filter @h-ai/payment typecheck
pnpm --filter @h-ai/payment lint
pnpm --filter @h-ai/payment build
pnpm --filter @h-ai/payment test
node scripts/check-module-jsdoc.mjs --package payment
pnpm --filter @h-ai/payment exec vitest run tests/payment-provider-alipay.test.ts tests/payment-provider-wechat.test.ts tests/payment-provider-stripe.test.ts
```

声明中的示例使用真实 `@h-ai/payment` / `@h-ai/payment/client` 入口，区分配置输入与解析输出、`HaiResult.success` 与业务付款/退款状态。内部签名、协议解析和持久操作仓库标注“模块内部上下文”，不能作为应用的深层导入入口。运行 `node scripts/check-module-jsdoc.mjs --package payment` 校验覆盖及示例类型；它不会执行真实支付、网络请求、设备桥接或业务履约，渠道集成仍需对应验收。详见 [模块 JSDoc 规范](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证).

## 许可证

Apache-2.0
