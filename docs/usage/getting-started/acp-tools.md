# 接入 AI 与可授权工具

[教程目录](tutorial.md) · [上一步](develop.md)

拿前面真实录入的订单做一次问答。用订单号定位金额，工具读取数据库，模型负责表达答案。先不接模型，单独验证工具和权限，再决定是否需要长任务或 ACP。

<a id="order-tool"></a>

## 先把业务查询做成工具

在根目录运行下面的命令，把模块加到服务包 `order-console-serv`。然后新建 `packages/order-console-serv/src/server/order-tool.ts`。这里沿用本教程同一个团队共享订单的约定。

```sh
# 安装 Tools 后，在服务端注册读工具。
pnpm exec hai add tools -C packages/order-console-serv
```

```ts
import type { ServSession } from '@h-ai/serv'
import { core, HaiCommonError } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { tools } from '@h-ai/tools'
import { z } from 'zod'

export const orderAmount = tools.define({
  name: 'order_amount',
  description: 'Look up the amount of a single order in fen (1/100 of a yuan)',
  parameters: z.object({
    id: z.uuid(),
  }).strict(),
  resultHandler: async ({ id }) => {
    // 模型只看到 ID 和金额。按订单 ID 查询，客户名不进入结果。
    const order = await reldb.sql.get<{ amountCents: number }>(
      'SELECT amount_cents AS "amountCents" FROM orders WHERE id = ?',
      [id],
    )
    if (!order.success)
      return order
    return order.data === null
      ? core.err(HaiCommonError.NOT_FOUND)
      : core.ok({ id, amountCents: order.data.amountCents })
  },
})

export function createOrderToolRegistry(session: ServSession) {
  // 会话由应用认证后传入。模型参数中没有身份或权限字段。
  const registry = tools.createRegistry({
    authorize: ({ toolName }) => toolName === 'order_amount'
      && core.auth.matchPermission('orders:read', session.permissions),
  })
  const registered = registry.register(orderAmount)
  return registered.success
    ? core.ok(registry)
    : registered
}
```

在开发环境的已授权 handler 或集成测试里调用下面的代码。用页面中实际存在的 UUID。用另一位没有 `orders:read` 的会话重试，应得到授权失败。未登录请求先在 HTTP 边界拒绝。

```ts
// 已认证的 session 来自服务端上下文，orderId 是已创建的订单号。
const registered = createOrderToolRegistry(session)
if (!registered.success)
  return registered
return registered.data.execute('order_amount', { id: orderId })
```

<a id="order-chat"></a>

## 让模型调用同一个工具

这个示例使用支持工具调用的远程测试模型。在工程根目录安装 AI。下面的 POSIX shell 命令跳过可选 CUDA 下载，适用于这个远程模型示例。

```sh
# 安装到 API 服务包，Linux 和 macOS 在这次安装时跳过可选 CUDA 下载。
ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm exec hai add ai -C packages/order-console-serv
```

在服务包的 `config/_ai.yml` 选择实际可用的 `llm.model` 和对应 `llm.baseUrl`。把 `HAI_AI_LLM_APIKEY` 放在工程根目录的 `.env.dev.local`。添加模块只会准备依赖和配置，下面的接线要加到服务包的 `src/server/infrastructure/runtime.ts`。

导入 `ai` 和 `AIConfigSchema`（`@h-ai/ai`），在 `core.init` 的 `configSchemas` 中加入 `ai: AIConfigSchema`。把下面一项放进 `core.module.createRuntime` 的数组中，放在 RelDB 初始化项之后、启动 HTTP 服务之前。运行时会处理初始化失败和关闭顺序。

```ts
{
  name: 'ai',
  // 使用经过 Core 加载和校验的服务端配置。
  start: () => ai.init(AIConfigSchema.parse(core.config.getOrThrow('ai'))),
  close: () => ai.close(),
},
```

把下列函数放入 `packages/order-console-serv/src/server/order-chat.ts`。第一轮要求模型选择订单工具，第二轮只解释工具回执。接口只返回答案文本，浏览器按普通文本展示。

```ts
import type { ServSession } from '@h-ai/serv'
import { ai } from '@h-ai/ai'
import { core, HaiCommonError } from '@h-ai/core'
import { createOrderToolRegistry } from './order-tool.js'

export async function answerOrderQuestion(session: ServSession, question: string) {
  const registered = createOrderToolRegistry(session)
  if (!registered.success)
    return registered

  const modelTools = ai.tools.adapt(registered.data)
  const messages = [
    { role: 'system' as const, content: 'Use the tool for order amounts. Never guess a missing amount.' },
    { role: 'user' as const, content: question },
  ]
  const answer = await ai.llm.chat({
    messages,
    tools: modelTools.getDefinitions(),
    tool_choice: {
      type: 'function',
      function: { name: 'order_amount' },
    },
  })
  if (!answer.success)
    return answer
  const reply = answer.data.choices[0]?.message
  // 必须有查询才能继续；工具未被调用时返回失败。
  if (!reply?.tool_calls?.length)
    return core.err(HaiCommonError.INTERNAL_ERROR)

  // 执行时再次经过工具授权。把结果交给第二次模型调用。
  const output = await modelTools.executeAll(reply.tool_calls)
  if (!output.success)
    return output
  const explained = await ai.llm.chat({
    messages: [
      ...messages,
      reply,
      ...output.data,
    ],
  })
  if (!explained.success)
    return explained
  const text = explained.data.choices[0]?.message.content?.trim()
  return text
    ? core.ok({ answer: text })
    : core.err(HaiCommonError.INTERNAL_ERROR)
}
```

在 `orders-contract.ts` 的 `ordersContract` 增加 `ask`，使用 `POST /orders/ask`，输入为 `z.object({ question: z.string().trim().min(1).max(400) })`，输出为 `apiContract.haiResultSchema(z.object({ answer: z.string() }))`。在 `orders-procedures.ts` 导入 `answerOrderQuestion`，把下列步骤加在 `.build()` 之前。

```ts
// 只有通过 orders:read 检查的会话才能发起对话。
.route('ask')
.permission('orders:read')
.handle(({ input, context }) => answerOrderQuestion(context.session, input.question))
```

重启后，在测试页面中用初始化好的 `managementApi.orders.ask({ question })` 调用接口。用可读订单的账号提问“订单 <订单详情里的完整 UUID> 金额是多少？”，核对工具返回数据库中的 1250 分。不存在的订单会产生工具错误回执；没有权限的账号应在接口入口收到 403。按请求 ID 核对服务端记录，或在集成测试观察注册器，确认真实调用发生。 [AI 模型配置](../configuration/ai.md) · [模型工具接口](../function/ai.md#model-tools)

<a id="order-agent"></a>

## 需要持久任务或 ACP 时

耗时的导出或凭证分析可以改成 Runner 任务。Tools Runner 注册相同工具，并保存受理回执。使用可信身份生成 `scope`，在提交与执行时重新授权；用订单 ID 或已授权的附件 ID 描述任务输入。客户端用回执查进度，刷新后只读取自己的任务。

当订单助手要运行在独立的 ACP Agent 中时，在宿主使用 `ai.tools.createBroker({ service, url })` 将经过授权的工具服务作为 MCP 暴露。由 ACP 策略在本轮绑定当前身份和允许的工具，结束后撤销。先验收 Agent 仅看到 `order_amount`、只得到金额、过期绑定无法重用，再接长任务。 [持久化工具服务](../function/tools-runner.md#quick-start) · [ACP 接入](../development/ai-acp.md)

[下一章把订单运营台交给测试环境](build.md)
