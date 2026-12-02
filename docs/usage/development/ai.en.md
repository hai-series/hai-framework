# Display AI content, call models, and search documents

[Feature guides](README.en.md) · [AI configuration](../configuration/ai.en.md) · [AI API](../function/ai.en.md)

Start with one capability and test its result. Rendering Markdown can run on the client. Chat requires a model on the server. Searching private documents also needs chunking, embeddings, storage, and authorization.

## Display content first

Use `MarkdownRenderer` from `@h-ai/ui` in a Svelte 5 component. Render a short Markdown note at a readable size. Set `allowHtmlTags` if you need supported inline markup. Check the same note in a narrow viewport, verify the copy button with a code block, and check headings and tables in dark mode. For editable documents and Mermaid, test how the preview and source views behave on the same content. [UI reference](../function/ui.en.md#theme-locale-guide)

Use the repository's AI Playground to exercise local examples. Run `pnpm --filter ai-playground dev`, open the integration guide, and select an example. Local stream processing, file parsing, token tools, function tools, and local MCP can be tried before adding a model credential.

## Call a model and validate the output

Configure a test model, inject its credentials in the server environment, and check the result of `ai.init()`. The configured model ID selects an entry in the catalog. The provider's `model` value is the name sent upstream. [Model configuration and routing](../configuration/ai.en.md#llm)

Pass a Zod schema to `ai.llm.generateObject()`. The default `responseFormat: 'json_schema'` sends JSON Schema upstream and uses the name `result` unless specified. Some gateways support only generic JSON mode. Use `'json_object'` for those gateways. Both modes validate locally. The default `maxRepairs` allows one extra attempt.

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'
import process from 'node:process'

// With AI initialized, generate a validated string title using the configured model.
const result = await ai.llm.generateObject({
  schema: z.object({ title: z.string() }),
  messages: [{ role: 'user', content: 'Write a title for a release checklist.' }],
  responseFormat: 'json_object',
})
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(`${result.data.title}\n`)
```

Verify the selected model and a valid title, then test invalid credentials, an unknown model, cancellation, and a timeout. Record the trace ID for a failing request. Use the provider response to verify actual connectivity.

## Save history, memory, and document indexes

Development can use a temporary store. For persistence across processes, initialize shared RelDB and network VecDB before AI or supply an appropriate shared store. Use the trusted user as `objectId` and check access from a second instance. A blank `objectId` throws for `ai.memory.scoped({ objectId })`. [AI storage and memory](../configuration/ai.en.md)

Native memory first commits relational records and then synchronizes vectors. A successful write confirms the relational change. The vector index can still be catching up. After a vector-store outage, shared instances can resume pending work. Use stored records and the known IDs to tell an index delay from a failed write. Give applications sharing Qdrant separate relational databases and `memory.vectorNamespace` values. [Shared Qdrant](../configuration/ai.en.md#shared-qdrant)

For document retrieval, use an embedding model with the same dimensions as the collection. Import a public test document, check version, chunks, sources, and an expected search hit. Replace it with a new version and check access and visibility again. Fix failed chunking before generating embeddings. [Datapipe](../function/datapipe.en.md) · [AI knowledge APIs](../function/ai.en.md#knowledge)

## Connect tools, audio, and agents

Authorize tools using the current server identity and the actual input. Calling a registered third-party MCP tool opens an upstream MCP session for that call. After a disconnect, check the external result before retrying a write. For an ACP agent, mount the broker on the execution node and give the session only its authorized tools. [MCP APIs](../function/ai.en.md#mcp) · [First ACP tool walkthrough](../getting-started/acp-tools.en.md)

Test audio and images with supported media, then check file size, time budgets, and cancellation with the configured provider. For A2A, use `SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`, or `SubscribeToTask` and correlate outcomes by task ID. Import `ai` to build SDK messages and wrap them with `ai.AgentEvent`. [Audio API](../function/ai.en.md#audio) · [A2A API](../function/ai.en.md#a2a)

ACP connects a local process (`embedded`), a managed podman or Docker container (`builtin-service`), or a remote native HTTP or WebSocket service (`custom-service`). Use the documented agent transport, register the main branch of each Git workspace, and choose any per-session worktree explicitly. Publish changes through the application's authorized operation. [ACP guide](ai-acp.en.md)
