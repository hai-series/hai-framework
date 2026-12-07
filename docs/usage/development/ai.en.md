# Models, streaming, and retrieval

Start with two small features. Let a model suggest a queue for an order issue, then answer the support team's question “When can we cancel an unpaid order?” with citations. The model makes suggestions. The order service decides whether to change an order.

<a id="configure-model"></a>

## Constrain the shape of a triage suggestion

Register a model and its private credential in the server's AI configuration. Call the function after initialization succeeds. Remove customer names and addresses and supply the remaining issue summary as `summary`. The function runs in a Node.js service with AI initialized. Declare `zod` as a direct dependency if you import it.

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'

const Triage = z.object({ team: z.enum(['shipping', 'billing', 'support']) })

export function suggestTeam(summary: string) {
  // Send a redacted summary. On success, data.team is a schema-checked suggestion.
  return ai.llm.generateObject({
    schema: Triage,
    messages: [
      { role: 'system', content: 'Suggest a queue for this order issue.' },
      { role: 'user', content: summary },
    ],
  })
}
```

The caller checks `success`, then shows `data.team` for confirmation. The default uses `json_schema`. A gateway that supports only JSON mode can use `responseFormat: 'json_object'`. Local schema validation applies in both modes. [Model and protocol configuration](../configuration/ai.en.md) · [Model API](../function/ai.en.md)

<a id="streaming"></a>

## Stream text to the page and let the user stop it

Pass an `AbortSignal` from the HTTP or application request and wire `append` to the server's streaming response. This example uses a fixed prompt. In production the app verifies access to content before sending it to the model.

```ts
import { ai } from '@h-ai/ai'

export async function streamExplanation(
  signal: AbortSignal,
  append: (delta: string) => void,
) {
  // Forward the host request's cancellation signal. The caller handles iteration errors.
  for await (const chunk of ai.llm.chatStream({
    messages: [{ role: 'user', content: 'What does a pending order mean?' }],
    signal,
  })) {
    // Some chunks only report role, usage, or completion. Forward text when present.
    const delta = chunk.choices[0]?.delta?.content
    if (delta)
      append(delta)
  }
}
```

Stream iteration can throw. Handle cancellation and upstream failures separately, preserve the text already received, and show the resulting state. Use `MarkdownRenderer` in the browser with HTML tags kept disabled for ordinary replies. Try a short response, check that text arrives incrementally, then press Stop and verify that the server's signal is aborted. Exercise a mid-stream upstream failure too. [Rendering and editing components](../function/ui.en.md)

<a id="policy-retrieval"></a>

## Publish policy documents before answering with citations

1. Configure embeddings and a compatible VecDB. Initialize the required relational store and vector store before AI. The collection dimension must match the embedding model.
2. Prepare the collection with `ai.knowledge.setup({ collection })`, then publish the policy text with `ai.knowledge.ingest({ collection, documentId, content })`. Associate it with an app document ID, title, and version. Check each `success` and the ingestion result. Searches continue using the published revision until the replacement is published.
3. Resolve the collection in the HTTP route using the IAM session and the app's ACL. Then call the function below. A support account can see only its tenant's published policies.

```ts
import { ai } from '@h-ai/ai'

export async function askPolicy(authorizedCollection: string, question: string) {
  // Search only the collection authorized by the app. A successful response includes answer and citations.
  return ai.knowledge.ask(question, { collection: authorizedCollection, topK: 4 })
}
```

Authorize publication separately. Pass the Markdown approved by an operator and resolve `collection` from tenant configuration on the authorized server.

```ts
import { ai } from '@h-ai/ai'

export async function publishPolicy(collection: string, approvedMarkdown: string) {
  // Prepare the collection at the embedding model's dimension. Stop if setup fails.
  const ready = await ai.knowledge.setup({ collection })
  if (!ready.success)
    return ready

  // Reuse the document ID to publish a revision. This import uses chunks and vectors and skips entity extraction.
  return ai.knowledge.ingest({
    collection,
    documentId: 'cancellation-policy',
    title: 'Order cancellation policy',
    content: approvedMarkdown,
    enableEntityExtraction: false,
  })
}
```

On success, display `data.answer` and `data.citations`. If the search supplies no usable source, tell the operator that you did not find a supporting policy and provide access to the original documents. Test revision replacement, removal, empty searches, and cross-tenant requests.

Connect tools, MCP, audio, or A2A as your application needs them. The business service checks authorization on every tool call. For an agent that works in a persistent workspace, continue with [ACP and Agent workspaces](ai-acp.en.md). [Knowledge, memory, and audio APIs](../function/ai.en.md) · [Runnable AI Playground examples](../../../apps/ai-playground/README.md)
