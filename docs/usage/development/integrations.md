# 支付、通知与原生端

运营台的业务状态已经能更新后，可以接入付款、发货通知和移动设备。这三条链路都有自己的可观察结果。到账由服务端确认，收件由渠道或设备核实，手机端的展示来自应用当前订单状态。

[确认支付](#confirm-payment) · [发送通知](#shipping-notification) · [真机推送](#native-push)

<a id="confirm-payment"></a>

## 确认到账后才安排履约

服务端从数据库读取订单金额与币种，再为微信、支付宝或 Stripe 创建支付请求。浏览器或 App 调起渠道页面，用户返回后重新向后端查单。下例放在支付宝通知的 POST 路由，Payment 已按服务端配置初始化。其他渠道的应答格式以各自参考为准。

```ts
import { type HaiResult } from '@h-ai/core'
import { payment, type PaymentNotifyResult } from '@h-ai/payment'

export async function handleAlipay(
  request: Request,
  recordVerified: (event: PaymentNotifyResult) => Promise<HaiResult<void>>,
) {
  // 直接读取渠道发送的原始正文，由框架验签并解析。
  const verified = await payment.handleNotify('alipay', {
    body: await request.text(),
    headers: Object.fromEntries(request.headers),
  })
  if (!verified.success)
    return new Response('fail', { status: 400 })

  // 应用成功提交订单状态和唯一履约记录后才确认通知。
  const recorded = await recordVerified(verified.data)
  return recorded.success
    ? new Response('success')
    : new Response('fail', { status: 500 })
}
```

`recordVerified` 由应用实现。在一个数据库事务中核对商户、订单、金额和币种，按渠道与商户范围内的事件 ID 去重，条件更新订单并写入唯一履约任务。检测到已提交的重复通知时返回成功。仓库或发货接口用稳定任务 ID 去重。用沙箱分别验证成功通知、重复通知、金额不符和回跳早于通知。 [支付渠道配置](../configuration/payment.md) · [支付通知和可运行的事务示例](../function/payment.md)

<a id="shipping-notification"></a>

## 订单已发货后通知买家

在订单状态提交后，让应用已有的待发送任务调用 Reach。使用 `config/_reach.yml` 中名为 `email` 的渠道，启动时初始化 Reach。本地可以把同名渠道设成 `console`，生产再接 SMTP。下例中的主题与正文是样例，业务应用从翻译或 Reach 模板读取文案。

本地可以把配置和调用一起验证。生产环境需要换成真实发送渠道。

```yaml schema=@h-ai/reach:ReachConfigSchema
providers:
  # 与下方代码使用同一个渠道名。本地能检查调用路径，实际邮件在切换 SMTP 后验证。
  - name: email
    type: console
```

```ts
import { reach } from '@h-ai/reach'

export function sendShippingUpdate(to: string, orderId: string) {
  // 收件地址由应用从订单和用户偏好中读取，email 是配置中的渠道名。
  return reach.send({
    provider: 'email',
    to,
    subject: 'Your order has shipped',
    body: `Order ${orderId} has shipped.`,
  })
}
```

先判断 `success`。即时受理时通过 `data.messageId` 向渠道核对，延迟发送时用 `data.queueId` 查看队列记录，二者按实际返回处理。先保留发货更新，再用同一业务任务编号补发。 [Reach 配置](../configuration/reach.md) · [通知队列和投递结果](../function/reach.md)

<a id="native-push"></a>

## 在真实设备上接收推送

面向 Android/iOS 时，在原生工程完成推送服务配置和插件安装后，让用户通过明确的开启通知操作触发注册。下面的 `signal` 由页面或宿主管理，在页面离开时可以取消等待。

```ts
import { capacitor } from '@h-ai/capacitor'

export function registerOrderPush(signal: AbortSignal) {
  // Android/iOS 原生壳调用。成功后把 data.token 交给服务端登记，避免写入日志。
  return capacitor.push.register({ signal })
}
```

后端令牌绑定到当前账号对应的设备记录，注销时撤销绑定。先拒绝一次授权，确认页面仍可查看订单，再授权并从真实渠道发一条通知。点击通知后校验目标订单的访问权限。桌面壳和 Web 继续使用同一个业务契约，按宿主能力提供通知入口。 [Capacitor 推送配置](../configuration/capacitor.md) · [注册与监听 API](../function/capacitor.md)
