# Add AI and permission-checked tools

[Tutorial contents](tutorial.en.md) · [Previous chapter](develop.en.md)

Ask about an order you entered earlier. Look it up by ID, read the amount through a tool, and let a model phrase the answer. Test the tool and permissions first without a model. Add durable jobs or ACP when the workflow needs them.

<a id="order-tool"></a>

## Turn the lookup into a tool

Run the following command from the project root to add the module to `order-console-serv`. Create `packages/order-console-serv/src/server/order-tool.ts`. The tutorial still assumes that one team shares an order list.

```sh
# Install Tools, then register a read tool on the server.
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
    // Return the ID and amount. Keep the customer name out of the tool result.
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
  // Use a session from trusted application authentication. Model inputs carry no identity or permissions.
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

Run the following in a protected handler or an integration test using a full UUID from the order details. Try a session without `orders:read` and expect an authorization failure. The HTTP boundary rejects unauthenticated requests.

```ts
// The server supplies the authenticated session. orderId identifies an existing order.
const registered = createOrderToolRegistry(session)
if (!registered.success)
  return registered
return registered.data.execute('order_amount', { id: orderId })
```

<a id="order-chat"></a>

## Let a model call the same tool

This example uses a remote test model that supports tool calls. Install AI from the project root. The POSIX shell command below skips the optional CUDA download for this remote model example.

```sh
# Install AI in the API package, skipping the optional CUDA download for this install.
ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm exec hai add ai -C packages/order-console-serv
```

Set `llm.model` and `llm.baseUrl` to an available model and its endpoint in the API package’s `config/_ai.yml`. Put `HAI_AI_LLM_APIKEY` in the project root’s `.env.dev.local`. Adding AI prepares dependencies and configuration. Wire the module into `src/server/infrastructure/runtime.ts` in the API package.

Import `ai` and `AIConfigSchema` from `@h-ai/ai`. Add `ai: AIConfigSchema` to `core.init`’s `configSchemas`. Add the entry below to the `core.module.createRuntime` array after RelDB and before the HTTP server starts. The runtime checks initialization and handles shutdown order.

```ts
{
  name: 'ai',
  // Use the server configuration loaded and validated by Core.
  start: () => ai.init(AIConfigSchema.parse(core.config.getOrThrow('ai'))),
  close: () => ai.close(),
},
```

Put the function below in `packages/order-console-serv/src/server/order-chat.ts`. The first round requires an order tool call. The second round explains the tool result. Return just the answer string and display it as plain text.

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
  // Require a lookup before proceeding. Return a failure if the model omits the call.
  if (!reply?.tool_calls?.length)
    return core.err(HaiCommonError.INTERNAL_ERROR)

  // Execution goes through the tool authorizer again. Give the tool result to the second model call.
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

Add `ask` to `ordersContract` in `orders-contract.ts` with `POST /orders/ask`, input `z.object({ question: z.string().trim().min(1).max(400) })`, and output `apiContract.haiResultSchema(z.object({ answer: z.string() }))`. Import `answerOrderQuestion` into `orders-procedures.ts` and insert this step before `.build()`.

```ts
// Allow the conversation only for sessions with orders:read.
.route('ask')
.permission('orders:read')
.handle(({ input, context }) => answerOrderQuestion(context.session, input.question))
```

Restart the app and use the initialized `managementApi.orders.ask({ question })` from a test page. From an account with order read access, ask “How much was order <full UUID from the order details>?” Verify that the tool returns 1250 fen from the database. A missing order produces a tool error. An account without access should receive a 403 from the endpoint. Check server records by request ID or observe the registry in an integration test to confirm the call happened. [AI model configuration](../configuration/ai.en.md) · [Model tool API](../function/ai.en.md#model-tools)

<a id="order-agent"></a>

## Add durable jobs or ACP when needed

For long-running exports or receipt analysis, make the operation a Runner task. Tools Runner registers the tool and keeps a submission receipt. Resolve `scope` from trusted authentication and recheck authorization at submission and execution. Use order IDs or authorized attachment IDs as input. After a page refresh, look up only jobs that belong to the current user.

If the assistant must run in a separate ACP agent, use `ai.tools.createBroker({ service, url })` to expose the authorized tool service over MCP. Bind the current identity and tool allowlist for each turn in the ACP policy, and revoke the binding when the turn ends. Verify that the agent only sees `order_amount`, only receives the amount, and cannot reuse an expired binding. [Durable tool service](../function/tools-runner.en.md#quick-start) · [ACP integration](../development/ai-acp.en.md)

[Next chapter, hand over the console to a test environment](build.en.md)
