# 模型、流式输出与检索

订单运营台可以从两个小功能开始。先让模型给异常订单建议一个处理组，再让客服查询“多久没付款可以取消”，并展示实际引用。模型只生成建议，订单服务负责决定是否更改订单。

<a id="configure-model"></a>

## 分类建议先约束返回结构

在服务端按 AI 配置注册模型与私有凭据，初始化成功后调用函数。应用先去掉客户姓名和地址，再把订单问题整理为一段 `summary`。示例为已初始化 AI 的 Node.js 服务端函数，直接使用 `zod` 时应用需声明依赖。

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'

const Triage = z.object({ team: z.enum(['shipping', 'billing', 'support']) })

export function suggestTeam(summary: string) {
  // 将脱敏摘要作为普通输入。成功时 data.team 是经过 Schema 校验的候选分组。
  return ai.llm.generateObject({
    schema: Triage,
    messages: [
      { role: 'system', content: 'Suggest a queue for this order issue.' },
      { role: 'user', content: summary },
    ],
  })
}
```

调用方先检查 `success`，成功时取 `data.team` 并让用户确认。默认模式使用 `json_schema`，只支持通用 JSON 的兼容网关可选择 `responseFormat: 'json_object'`。结果仍需通过本地 Schema。 [模型与协议配置](../configuration/ai.md) · [模型 API](../function/ai.md)

<a id="streaming"></a>

## 把正文送到界面并提供停止入口

从 HTTP 或业务请求传入 `AbortSignal`，将 `append` 接到服务端的流式响应。下例使用固定测试问题，实际应用会先检查当前用户能否访问传给模型的内容。

```ts
import { ai } from '@h-ai/ai'

export async function streamExplanation(
  signal: AbortSignal,
  append: (delta: string) => void,
) {
  // 将宿主请求的取消信号传给模型，流式错误由调用者捕获。
  for await (const chunk of ai.llm.chatStream({
    messages: [{ role: 'user', content: 'What does a pending order mean?' }],
    signal,
  })) {
    // 有些块只有角色、统计信息或结束原因。只转发收到的正文。
    const delta = chunk.choices[0]?.delta?.content
    if (delta)
      append(delta)
  }
}
```

流迭代可能抛错。调用方捕获取消和上游失败，保留已收到的文本并在界面显示相应终态。浏览器可使用 `MarkdownRenderer`，一般保持 HTML 标签关闭。用一个短回答检查增量抵达，点击停止后确认宿主的 signal 被中止，再测试上游中途返回错误。 [UI 渲染与编辑](../function/ui.md)

<a id="policy-retrieval"></a>

## 先发布政策，再回答带出处的问题

1. 启用 Embedding 和合适的 VecDB，按顺序初始化所需关系库、向量库与 AI。集合维度要与 Embedding 模型一致。
2. 用 `ai.knowledge.setup({ collection })` 准备集合，再用 `ai.knowledge.ingest({ collection, documentId, content })` 发布政策正文。关联应用保存的文档 ID、标题和版本。检查每次 `success` 及导入结果。新修订发布前，检索继续看到已发布的旧版。
3. HTTP 路由按 IAM 会话和应用 ACL 解析集合，再调用下例。客服账号只看到本租户已发布的政策。

```ts
import { ai } from '@h-ai/ai'

export async function askPolicy(authorizedCollection: string, question: string) {
  // 只在应用已授权的集合内检索，成功结果含 answer 和 citations。
  return ai.knowledge.ask(question, { collection: authorizedCollection, topK: 4 })
}
```

发布入口也需要单独验权。下例的正文来自运营审核后的 Markdown，`collection` 由已授权的服务端从租户配置解析。

```ts
import { ai } from '@h-ai/ai'

export async function publishPolicy(collection: string, approvedMarkdown: string) {
  // 准备与 embedding 模型维度一致的集合。失败时不提交正文。
  const ready = await ai.knowledge.setup({ collection })
  if (!ready.success)
    return ready

  // 同一文档 ID 发布新版本。这一次导入只需要分块与向量，不生成实体。
  return ai.knowledge.ingest({
    collection,
    documentId: 'cancellation-policy',
    title: 'Order cancellation policy',
    content: approvedMarkdown,
    enableEntityExtraction: false,
  })
}
```

收到成功结果后展示 `data.answer` 和 `data.citations`。没有可引用的政策时，告诉客服缺少依据，保留查原文的入口。分别测试新版政策的替换、撤销、空检索和跨租户请求。

工具、MCP、音频或 A2A 按需要装配。每次工具调用仍由业务服务检查权限。如果需要由 Agent 持续操作工作区，继续读 [ACP 与 Agent 工作区](ai-acp.md)。 [知识、记忆和音频 API](../function/ai.md) · [可运行的 AI Playground 示例](../../../apps/ai-playground/README.md)
