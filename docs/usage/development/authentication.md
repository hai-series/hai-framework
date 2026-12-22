# 登录与授权

运营人员登录后可以查看自己的订单。客服账号可以取消已授权的订单，但取消前还要确认当前操作者身份。这里有三次判断。IAM 验证来人是谁，接口守卫检查操作权限，订单服务确认这一次访问的资源范围。

<a id="sign-in-page"></a>

## 接上登录与退出

生成工程已接好标准登录。自定义宿主按 RelDB、Cache、IAM 的顺序初始化；每一步成功后再继续。登录页面只接收 `iam.getPublicConfig()` 的成功结果，将公开策略交给 `AuthPanel`。独立 API 使用 API Client 的认证动作，SvelteKit 同站点应用可用 Kit 的认证动作。允许邮箱验证码或 LDAP 登录时，先确认通知渠道或目录服务已经能用。

![管理台登录页的分栏布局](../images/auth-login-split.png)

用测试账号完成登录、刷新和退出。退出时先调用服务端注销，再清理客户端状态。打开多个浏览器上下文，验证退出后的会话是否按配置失效。 [IAM API](../function/iam.md) · [身份配置](../configuration/identity.md) · [浏览器与 API 会话](../function/api-client.md)

<a id="check-permissions"></a>
<a id="resource-authorization"></a>

## 把操作权限与订单范围写进服务端

将[订单摘要契约](frontend-backend.md#choose-host)放在同目录的 `orders-contract.mts` 中。下例放在 API 服务端，由应用传入自己的 `findInScope`。该查询应同时用租户和所有者约束可见订单。这里假定 IAM 用户 ID 在应用中唯一，租户边界由应用附加到查询上下文。接口默认对别人的订单和不存在的订单返回同一个结果。

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { type ServContext, serv } from '@h-ai/serv'
import { contract } from './orders-contract.mjs'

type Order = { id: string, ownerId: string, status: 'pending' | 'paid' | 'shipped' }

export function createOrdersProcedures(findInScope: (userId: string, orderId: string) => Promise<Order | null>) {
  return serv.implement(contract).context<ServContext>()
    .route('orders.summary').permission('orders:read')
    .handle(async ({ input, context }) => {
      // 把当前用户和订单编号一起交给查询，处理其他账号订单时返回同样的未找到结果。
      const order = await findInScope(context.session.userId, input.orderId)
      if (!order)
        return core.err(HaiCommonError.NOT_FOUND)
      // 契约只公开状态，不返回订单归属或会话。
      return core.ok({ status: order.status })
    })
    .build()
}
```

用 `auth.iam` 给 Serv 装配已初始化的 IAM，也可以通过 `auth.verifyToken` 使用等价的可信会话验证器。在 SvelteKit 的 `+server.ts` 中用 `kit.handler` 包装处理函数，再用 `kit.guard.require(event.locals.session && { ...event.locals.session }, 'orders:read')` 保护同一操作，并在业务层执行同一个订单查询。若取消订单需要二次认证，先验证操作权限和订单范围，再消费与当前会话及操作绑定的一次性凭据。 [Serv 授权](../function/serv.md#authentication) · [Kit 敏感操作守卫](../function/kit.md#kit-sensitive-guard)

把下例放在 Serv 取消订单的处理函数中，在操作权限和订单归属已确认后调用。应用在 IAM 登记敏感操作 `orders.cancel`，通过 `X-Hai-Reauthentication` 请求头传入取得的一次性凭据。

```ts
import type { HaiResult } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { type AuthenticatedServContext, serv } from '@h-ai/serv'

export async function confirmCancellation(
  context: AuthenticatedServContext,
  commitCancellation: () => Promise<HaiResult<{ cancelled: boolean }>>,
) {
  // 检查与当前会话及 orders.cancel 绑定的证明。失败时保留订单状态。
  const proof = await serv.guard.requireSensitive(iam, context, 'orders.cancel')
  if (!proof.success)
    return proof
  // 继续执行已授权的取消，事务内仍要校验订单状态。
  return commitCancellation()
}
```

<a id="change-initial-password"></a>

## 验证首次改密和旧会话

为测试员工发放标记为初始凭据的密码。首次登录时，先尝试重复原密码，再输入符合策略的不同密码。改密成功后从另一浏览器验证旧会话，并用新密码重新登录。已有账号是否进入首次改密取决于凭据状态。

![390 像素下重复原密码被拒绝](../images/auth-initial-password-390.png)

<a id="check-session-limits"></a>

上线前各用一种身份检查接口结果。

| 验证用例 | 预期 |
| --- | --- |
| 游客和登录后没有权限的账号分别查询订单 | 得到未认证与未授权两个不同结果 |
| 有查询权限，输入另一个用户的订单编号 | 订单字段保持不可见 |
| 有取消权限，二次认证已过期或已消费 | 订单保持原状态 |
| 达到终端会话配额后另开浏览器 | 额外登录按策略拒绝，退出获准会话后可以再试 |

[账号、锁定与来源策略](../configuration/identity.md)
