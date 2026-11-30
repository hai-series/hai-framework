# Let a Codex agent read your files: tools and tools-runner in practice

This tutorial uses one real request to connect `@h-ai/tools`, `@h-ai/tools-runner`, and `@h-ai/runner`: **a user uploads a contract and asks a Codex agent in an ACP session to extract the text and summarize it**. We add one requirement at a time; each step first explains what is still missing, then introduces the next API. By the end you will know exactly which code and which tables a Codex tool call passes through.

Before starting, complete [Create and run](create.en.md) and [Configure and develop](develop.en.md), and prepare:

- An initialized RelDB and Runner (SQLite is fine locally; use PostgreSQL in production).
- Podman or Docker, plus two images: the Codex agent image and the document tool image.
- A model service that natively supports Responses (a Codex prerequisite; see [the ACP guide](../development/ai-acp.md) and the [ACP configuration (Chinese)](../configuration/ai.md#acp)).

This page only covers how a tool reaches an agent. For the full ACP session setup, read [ACP agents and project sessions](../development/ai-acp.md).

## What the finished path looks like

```text
Browser / API route
   │ 1. Upload contract → host files.publish() stores bytes, returns fileId
   │ 2. Create ACP session (Codex container), put fileId in the prompt
   ▼
Codex Agent (container on a Runner worker)
   │ 3. Codex decides to call documents_extract (an MCP tool)
   ▼
MCP broker (agent application process)
   │ 4. Validate the short-lived token and tool list, then service.invoke()
   ▼
tools-runner service
   │ 5. Catalog, input validation, two-phase authorization → runner.submit()
   ▼
Runner (shared DB + execution node)
   │ 6. Claim the job, run documents_extract in the docs-offline container
   ▼
Host files.read() supplies bytes → { text } → Codex writes the summary
```

Roles:

| Role | Runs in | Responsibility | Package |
| --- | --- | --- | --- |
| Page / API route | API process | Login scope, file storage, session creation | Your app |
| Codex Agent | `codex-internal` container | Understand the task, decide tool calls, write the summary | `@h-ai/ai` |
| MCP broker | Agent application process | Turn MCP calls into tool-service calls with a scoped token | `@h-ai/ai` |
| Tool service | API or execution node process | Catalog, enabled range, authorization, submission, receipts | `@h-ai/tools-runner` |
| Document tool | `docs-offline` container | Parse the docx | Runner environment |
| File storage | Your storage | Keep inputs and artifacts | `ToolArtifactAccess` |

### Topology: who talks to whom

```text
Host Node process
  ├─ Page / API route ── files.publish() stores the upload and returns fileId
  ├─ tools-runner service ── Runner API: submit, query, cancel
  └─ MCP broker (HTTP MCP endpoint)
        ▲ one-time token
        │ MCP calls
Codex Agent container (ACP worker) ── decides to call documents_extract
        │
Runner execution node ── docs-offline container ── files.read() fetches bytes from the host
        │
Shared RelDB: executions / events / gate
```

<a id="step-1"></a>

## Step 1: accept that Codex cannot see your files

Codex runs in a container and only receives a workspace and a prompt. Your upload directory, database, and file storage are not mounted into it. Putting file bytes into the prompt does not work either: they are large, consume context, cannot be audited, and bypass host authorization.

The tool must therefore satisfy four requirements:

1. **Pass references, not bytes**: an input `fileId`.
2. **Let the host read bytes**: check ownership for the signed-in user.
3. **Run in a controlled container**: docx parsing needs Python/LibreOffice, not whatever the agent image happens to include.
4. **Make calls resumable**: conversion is slow, users refresh, nodes restart; an HTTP request cannot stay open.

Each step below adds one of these.

<a id="step-2"></a>

## Step 2: write the first tool with `tools.define`

Start with the smallest possible tool that counts words and uses no container. This step has only one layer:

```text
Your calling code ── registry.execute() ── handler in the same process ── return value
```

```ts
import { tools } from '@h-ai/tools'
import { z } from 'zod'

// tools.define: name, description, input schema, and handler.
// The schema validates input before execution and also produces the model-facing tool definition.
const countWords = tools.define({
  name: 'count_words',
  description: 'Count the words in a file',
  parameters: z.object({ fileId: z.string().min(1) }),
  handler: async ({ fileId }) => ({ fileId, words: 128 }),
})

// createRegistry: a local registry for immediate in-process execution.
const registry = tools.createRegistry()
const registered = registry.register(countWords)
if (!registered.success)
  throw new Error(registered.error.message)

// execute: pass the tool name and input; options can carry authorization, a signal, and an object ID.
const result = await registry.execute('count_words', { fileId: 'contract-1' })
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify(result.data) + '\n')
```

The output is `{"fileId":"contract-1","words":128}`. Inputs and outputs of these calls:

| Call | Input | Success result |
| --- | --- | --- |
| `tools.define({ ... })` | `name`, `description`, `parameters` (a Zod schema), `handler` | A `Tool` instance; nothing runs and nothing is printed |
| `tools.createRegistry()` | None | An empty `ToolRegistryOperations` |
| `registry.register(countWords)` | A `Tool` instance | `HaiResult<void>`; success has `success: true` and no business data |
| `registry.execute('count_words', { fileId: 'contract-1' })` | Tool name and schema-valid input | `HaiResult<unknown>`; success puts the handler return value in `data` (`{ fileId: 'contract-1', words: 128 }`), and schema violations are `VALIDATION_FAILED` |

Input validation and the tool definition are solved, but three new problems appear:

- It runs **in the current process**. A real conversion takes seconds to minutes and blocks the API request.
- A page refresh loses the result, and failures are not retried.
- Codex lives in another process/container and **cannot see this registry**.

<a id="step-3"></a>

## Step 3: turn the call into a durable job with `toolsRunner.createService`

Hand the same tool to a tool service. Submission returns a receipt; Runner keeps the result. Two easy points to mix up first:

- `runner` here is the **default instance exported by `@h-ai/runner`**: `runner.init()` initialized it, and this page never calls `runner.create()`. Only a process that needs a second, independent Runner calls `runner.create()` and passes that instance to `createService`.
- `submitted.receipt` is not the job; it is a `ToolReceipt`: `{ id, key }`. `id` is the 64-character hexadecimal execution ID generated by Runner, and `key` is the idempotency key used for this submission (`contract-1-count`). `submit` returns a `ToolRun`, and `receipt` is one field of it.

`process.stdout.write(...)` in the examples only prints results to the terminal so you can compare inputs and outputs; it is not part of the API.

`service.submit` and `runner.submit` are two different submission layers:

| | `service.submit(request, context)` | `runner.submit(submission)` |
| --- | --- | --- |
| Layer | tools-runner tool service | Runner core |
| Input | Tool name, `input`, optional idempotency key; `scope` from the trusted `context` | `kind`, `scope`, `input`, `environmentId`, `capacityClass`, timeouts, `concurrency`/`warmPool`, and other Runner fields |
| What it does | Runs `createTools` + `enabled` to select tools, validates the input schema, runs the submit-phase `authorize`, then maps to a Runner submission | Validates Runner fields, queue limits, capacity, and idempotency, then writes the job into `executions` |
| Runs the tool? | No | No, it only writes the job |
| Returns | A `ToolRun` (receipt + snapshot, empty `events`, `next: 0`) | A `RunnerExecution` (execution ID, `status`, `output`, `failure`, and so on) |
| Used by | Applications, ACP broker, workbench | tools-runner, ACP, MCP jobs, business code that uses Runner directly |

In other words, `service.submit` is **tool-semantic** submission: confirm the tool is visible and allowed for this user, validate input, then hand it to Runner. `runner.submit` is **job-semantic** submission: it only understands `kind` and JSON, not tool catalogs or business authorization.

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

// Initialize the database and Runner first; this demo uses in-memory SQLite.
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
value(await runner.init({ nodeId: 'contract-worker' }))

// createService turns a tool set into a service you can submit to, query, and cancel.
// The runner passed here is the default instance initialized above.
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: () => ({ tools: [countWords] }),
  enabled: { tools: ['count_words'] }, // only this tool appears in the catalog
  authorize: ({ context, name }) => // checked at submit and at execute
    context.scope.tenantId === 'demo' && name === 'count_words',
}))

const scope = { tenantId: 'demo', userId: 'alice' }

// catalog: the tool list the model and the page see.
// Input: { scope: { tenantId: 'demo', userId: 'alice' } }
// Output: { tools: [{ name: 'count_words', description: 'Count the words in a file', inputSchema: { ... } }], groups: [] }
const catalog = value(await service.catalog({ scope }))
process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)
// Prints: catalog: count_words

// submit: returns a queued receipt immediately; it does not wait for the tool.
// Input: { name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }
// Output: { receipt: { id: '<64-character hex>', key: 'contract-1-count' }, status: 'queued', events: [], next: 0 }
const submitted = value(await service.submit({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count', // page retries recover the same job with this key
}, { scope }))
process.stdout.write(`receipt: ${submitted.receipt.id}\n`)
// Prints: receipt: 8f3a1c... (abbreviated here; the real value is 64 hex characters)

// inspect: read status, output, and events by receipt; after is the event cursor.
// Input: submitted.receipt (the full { id, key })
// Output: the same structure; immediately after submit it is usually still status: 'queued', and becomes succeeded later.
const current = value(await service.inspect(submitted.receipt, { scope }))
process.stdout.write(`status: ${current.status}\n`)
// Prints: status: queued

// invoke: submit and wait for a terminal state; useful for scripts or a first smoke test.
// Input: { name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count-invoke' }
// Output: the tool's return value, not a ToolRun; here { fileId: 'contract-1', words: 128 }
const output = value(await service.invoke({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count-invoke',
}, { scope }))
process.stdout.write(`output: ${JSON.stringify(output)}\n`)
// Prints: output: {"fileId":"contract-1","words":128}
```

#### Inputs and outputs of each call

| Call | Input (example) | Success result (example) |
| --- | --- | --- |
| `createService(options)` | `{ id: 'contract-tools', runner, createTools, enabled: { tools: ['count_words'] }, authorize }` | A `ToolService` object; nothing is printed, and every later `service.xxx()` comes from it |
| `catalog(context)` | `{ scope: { tenantId: 'demo', userId: 'alice' } }` | `{ tools: [{ name: 'count_words', description, inputSchema }], groups: [] }` |
| `submit(request, context)` | `{ name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }` | `{ receipt: { id, key }, status: 'queued', events: [], next: 0 }`; the same key returns the existing job |
| `inspect(receipt, context, options?)` | `{ id, key }`; `options.after` defaults to 0 | The same `ToolRun`; `status` may be `queued`, `running`, or `succeeded`, and `output` appears only after success (here `{ fileId, words }`) |
| `find(idempotencyKey, context)` | `'contract-1-count'` | The same `ToolRun` as `submit`; when absent it succeeds with `data: undefined` |
| `cancel(receipt, context)` | `{ id, key }` | A `ToolRun`; queued jobs become `cancelled`, running jobs enter `cancelling` first |
| `invoke(request, context)` | Same as `submit` | The tool return value `{ fileId: 'contract-1', words: 128 }`; failures are `HaiResult` errors |
| `service.close()` | None | No return value; it only unregisters the handler and does not delete jobs |

#### `submit` does not run the tool, and `queued` does not come from `submit`

`submit` does only four things:

1. Validate the tool name, input, and idempotency key.
2. Build the catalog for the current `scope`, confirm the tool is enabled, and run the submit-phase `authorize`.
3. Parse the input and choose an environment (step 3 has none yet).
4. Call `runner.submit()` to persist the job.

The actual handler runs on a Runner **execution node** after it claims the job, not inside `submit`. `runner.submit()` returns the execution record just inserted (or the one matching the same idempotency key), and its `status` is the status in Runner's table. Runner inserts a new job with the initial state `queued` (`INSERT ... state = 'queued'`). `submit` projects that record into a `ToolRun`, so the first submission returns `queued` while no worker has claimed it.

If the same `idempotencyKey` already has a job, `runner.submit()` returns that job's **current** status, which is not necessarily `queued` — it may already be `succeeded`. In that case the returned `ToolRun` carries `output` and an empty event page.

`inspect` also does not run the tool: it revalidates the scope, service, and execution ID from the `receipt`, then reads Runner's current execution row and event page. The same receipt therefore shows `queued` right after submission, `running` after a worker claims it, and `succeeded` at the end — the status always comes from Runner, never from a service-side cache.

Sequence:

```text
Caller                     tools-runner service               Runner
  │ submit(request)              │                              │
  │─────────────────────────────>│ createTools + enabled        │
  │                              │ input validation + authorize │
  │                              │ runner.submit(submission)    │
  │                              │─────────────────────────────>│ INSERT state='queued'
  │                              │<─────────────────────────────│ execution(status)
  │<── ToolRun(queued) ──────────│                              │
  │                              │                    worker claim → running
  │ inspect(receipt)             │                              │
  │─────────────────────────────>│ find + read current row/events
  │                              │─────────────────────────────>│ SELECT execution, events
  │<── ToolRun(current status) ──│<─────────────────────────────│
```

`invoke` is "submit + poll":

```text
submit → Runner writes queued → inspect every 40ms
       → status leaves queued/running/cancelling
       → succeeded: return output
       → failed/cancelled/timeout: return a HaiResult error
```

The three APIs divide the work like this:

| What you want | API | What it returns |
| --- | --- | --- |
| A receipt right after submission, then query later | `submit` | A `ToolRun` snapshot (usually `queued`) |
| See where the job is now | `inspect` | A `ToolRun` snapshot (status, output, events) |
| Wait for completion and get the tool result | `invoke` | The tool return value or an error |

You now have the five everyday calls:

| Goal | API | Key point |
| --- | --- | --- |
| See available tools | `catalog` | Only definitions allowed by `enabled` |
| Submit in the background | `submit` | Returns a receipt immediately; the same key returns the original job |
| Read status and result | `inspect` | Full `receipt`; `after` resumes events |
| Recover after refresh | `find` | By idempotency key; succeeds with `data: undefined` when absent |
| Request a stop | `cancel` | Queued jobs cancel directly; running jobs return `cancelling` first |
| Wait synchronously | `invoke` | Submits and polls; failures become `HaiResult` errors |

Creating the service registers one Runner handler; jobs, events, and retention live in Runner. `service.close()` only unregisters the handler; it does not delete existing jobs.

<a id="step-4"></a>

## Step 4: pass a file ID and keep bytes in the host (`files.read` / `files.publish`)

`count_words` still returns fake data. The real implementation must read a file, and file bytes cannot go into job input. This step's topology:

```text
Execution-node handler ── files.read(context, { id }) ──> host storage (scope-checked)
                       └─ files.publish(context, ...)  ──> host storage + returned reference
```

File bytes never pass through the browser, the prompt, or Runner job input; tool input still carries only `fileId`. Add a host file interface:

```ts
import type { RunnerScope } from '@h-ai/runner'
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import { core } from '@h-ai/core'
import { HaiToolsError } from '@h-ai/tools'

// Demo in-memory file table; replace it with your object storage and ACLs.
const stored = new Map<string, { id: string, name: string, mediaType: string, data: Uint8Array }>([
  ['contract-1', {
    id: 'contract-1',
    name: 'contract.docx',
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data: new Uint8Array([1, 2, 3]),
  }],
])

// files: host-authorized access. read runs on the execution node; publish stores artifacts.
// Both methods must check the scope/session themselves and never trust the incoming ID alone.
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    const file = stored.get(id)
    if (!file || context.scope.tenantId !== 'demo')
      return core.err(HaiToolsError.FORBIDDEN, 'File not found or not yours')
    return core.ok(file)
  },
  async publish(context, input) {
    const id = `artifact-${stored.size + 1}`
    stored.set(id, { id, name: input.name, mediaType: input.mediaType, data: input.data })
    return core.ok({
      id,
      title: input.name,
      kind: input.kind,
      version: 1,
      mediaType: input.mediaType,
    })
  },
}

// Rewrite the service from step 3 so the tool reads real files:
// createTools runs per trusted context, closing over files and the current scope;
// tool input still carries only fileId, and bytes are read on the execution node.
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => ({
    tools: [tools.define({
      name: 'count_words',
      description: 'Count the words in a file',
      parameters: z.object({ fileId: z.string().min(1) }),
      handler: async ({ fileId }) => {
        const file = await files.read(context, { id: fileId })
        if (!file.success)
          throw new Error('File is not readable')
        // A real implementation passes bytes to a parser; this estimates from byte length.
        return { fileId, words: Math.ceil(file.data.data.byteLength / 6) }
      },
    })],
  }),
  enabled: { tools: ['count_words'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'count_words',
}))
```

Notes:

- The host only returns files for the **current scope**; a `fileId` in the tool input cannot bypass ACLs.
- A single file is limited to 50 MiB; total container input is also bounded by the environment `scratchMiB`.
- Artifacts should be `publish`ed to host storage; tool output carries only references (`id/title/kind/mediaType/version`), not large bytes.

Inputs and outputs of these two methods:

| Call | Input | Success result |
| --- | --- | --- |
| `files.read(context, { id: 'contract-1' })` | Trusted `context` (with `scope`, `sessionId`, `signal`) and an `id` | `{ id: 'contract-1', name: 'contract.docx', mediaType: '...', data: Uint8Array }`; a missing file or a file outside the scope returns `FORBIDDEN` |
| `files.publish(context, { name, mediaType, kind, data })` | Artifact metadata and bytes | A reference `{ id, title, kind, mediaType, version }`; the tool puts this small object in its output |

<a id="step-5"></a>

## Step 5: run the real conversion in a pinned image (`createJobTools` + Runner environment)

Docx parsing needs Python and LibreOffice. Do not make the Codex image carry that responsibility; register a separate environment for the tool. This step's topology:

```text
service.invoke("documents_extract")
  → Runner submission (capacityClass: 'tool', environmentId: 'docs-offline')
  → execution node claims it
  → docs-offline container (capability documents.extract)
  → the handler on the execution node calls files.read(), then passes bytes as read-only /input
  → the container returns { text } → Runner execution record
```

```yaml schema=@h-ai/runner:RunnerConfigSchema
# Runner configuration (config/_runner.yml): an execution node with two environments
nodeId: contract-worker
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: codex-internal
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
  - id: docs-offline
    image: sha256:4444444444444444444444444444444444444444444444444444444444444444
    capabilities: [documents.extract]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
```

Replace the image placeholders with the local IDs produced by `agent:build` and the document image. Codex must reach the model gateway: the `agent-internal` network has to route there, or the deployment should provide a host proxy; `docs-offline` stays offline and receives file bytes from the host callback. Keep `files` and `runner` from step 4 and switch only `createTools` and `enabled` to the built-in document tool:

```ts
// createTools rebuilds the tool set for each trusted context.
// The returned RunnerToolSet looks like:
// { tools: [{ name: 'documents_extract', ... }, { name: 'documents_generate', ... }],
//   groups: [{ id: 'documents', ... }],
//   environments: { documents: 'docs-offline' } }
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: { documents: 'docs-offline' },
  }),
  enabled: { groups: ['documents'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'documents_extract',
  runTimeoutMs: 120_000, // allow up to two minutes for conversion
}))

// Call once directly to verify Runner → container → file → result.
// Input: { name: 'documents_extract', input: { fileId: 'contract-1' } }
// Output: the tool return value { text: 'Contract body...' } (not a ToolRun)
const extracted = value(await service.invoke({
  name: 'documents_extract',
  input: { fileId: 'contract-1' },
}, { scope }))
process.stdout.write(JSON.stringify(extracted) + '\n')
// Prints: {"text":"Contract body..."}
```

Success prints something like `{"text":"Contract body..."}`. Inputs and outputs of these two calls:

| Call | Input | Success result |
| --- | --- | --- |
| `toolsRunner.createJobTools(options)` | `{ context, files, runner, environments: { documents: 'docs-offline' } }` | A `RunnerToolSet`: `tools` includes `documents_extract` and `documents_generate`, `groups` includes `documents`, and `environments` records the binding |
| `service.invoke({ name: 'documents_extract', input: { fileId: 'contract-1' } }, { scope })` | Tool name, file ID, trusted scope | `{ text: 'Contract body...' }`; failures are `HaiResult` errors with a `tool-error` event |

What just happened:

1. `createJobTools` generated the `documents_extract` definition and bound the tool name to `docs-offline`.
2. At `submit`, the service saw the environment binding and submitted with `capacityClass: 'tool'` and `environmentId: 'docs-offline'`.
3. Runner claimed the job under `toolCapacity`/`toolMaxRunning` and ran the fixed command in the `docs-offline` container.
4. The container fetched bytes through the host callback and returned extracted text, which Runner stored as the job output.
5. A missing `documents.extract` capability, a missing image, or resources above `toolCapacity` fail or queue forever — far easier to diagnose than installing dependencies inside Codex.

`enabled: { groups: ['documents'] }` is a bulk tool selector: the `groups` returned by `createJobTools` use the environment keys as group names. This example binds only the `documents` environment, so the factory generates only the `documents` group, and `groups: ['documents']` selects `documents_extract` and `documents_generate`. If you also bind `office` and `ocr`, they become separate groups, and you must list `groups: ['documents', 'office', 'ocr']` to enable them together. Groups only select tool names; they are not authorization — `authorize` still decides execution.

<a id="step-6"></a>

## Step 6: let Codex see and call the tool (MCP broker + ACP)

Codex does not call your Node service directly. Agents in ACP receive tools through **MCP**, so the agent application does three things:

1. Start the tool service.
2. Start an MCP broker that exposes the service catalog and invocations as an HTTP MCP endpoint.
3. At session start, hand Codex a short-lived broker binding as `mcpServers`.

The two agent configuration files:

```yaml schema=@h-ai/ai:AIConfigSchema
# config/_ai.yml: Codex uses the documents image, a model, and the Runner environment
llm:
  models:
    - id: coding
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: coder
      name: Codex
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [coding]
      defaultModelId: coding
      environmentIds: [codex-internal]
  workspaces:
    - id: contracts
      storage:
        type: volume
        name: contracts
        engine: podman
        image: sha256:3333333333333333333333333333333333333333333333333333333333333333 # must equal agent.image
```

`workspaces[].storage.image` is not the document tool image; it is the **Codex agent image**. A volume workspace starts a container from this image that only mounts `/workspace` and `/state` to own the volume. For `builtin-service`, it must exactly equal `acp.agents[].image`, and `engine` must match too; otherwise session creation fails with a conflict. The document tool image lives in the Runner `environments[].image` (here `docs-offline`'s `sha256:444...`); do not mix them. For local `mode: embedded`, use `storage: { type: directory, path: ... }`, which has no `image` field.

At startup, inject the Runner into AI and connect the broker to ACP:

```ts
import { ai, AIConfigSchema } from '@h-ai/ai'
import { core } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'

// 1) Reuse the service and files from step 5.
// 2) broker: expose the catalog and invocations as an HTTP MCP endpoint with short-lived tokens.
//    The service already implements ToolInvoker (catalog/invoke), so no extra state is needed.
const broker = value(ai.tools.createBroker({
  service,
  url: 'http://agent-host:3099/mcp', // reachable from the Codex container
}))

// 3) ACP policy: bind only the current scope and the tools allowed for this turn.
//    broker.bind builds the tool list from the service catalog and returns a one-time token plus revoke.
//    Input: { scope, sessionId, tools: ['documents_extract'], signal }
//    Output: { servers: [<one HTTP MCP definition with a URL and one-time auth header>], revoke: [Function], signal }
const acpPolicy = {
  allowTools: (_scope: RunnerScope, _agentId: string, toolIds: readonly string[]) =>
    toolIds.every(id => id === 'documents_extract'),
  async bindTools(scope: RunnerScope, sessionId: string, toolIds: readonly string[], signal: AbortSignal) {
    return value(await broker.bind({ scope, sessionId, tools: [...toolIds], signal }))
  },
}

// 4) Initialize AI with the same runner and policy; the config still comes from config/_ai.yml.
const config = value(core.config.load('ai', './config/_ai.yml', AIConfigSchema))
value(await ai.init(config, { runner, acpPolicy }))

// 5) One user prompt: Codex sees documents_extract through MCP and decides to call it.
//    tools.allow lists tools the model may use for this turn; it does not execute anything.
//    Output: { taskId, output: { text, stopReason }, effectiveOptions: { resolvedMode, environmentId, ... } }
const scoped = ai.acp.scoped(scope)
const answer = value(await scoped.run({
  agentId: 'coder',
  workspaceId: 'contracts',
  prompt: 'Use documents_extract on contract-1, list three risks, and answer in English.',
  tools: { allow: ['documents_extract'] },
}))
process.stdout.write(JSON.stringify(answer) + '\n')
// Prints (fields abbreviated):
// {"taskId":"...","output":{"text":"Three risks: ...","stopReason":"end_turn"},"effectiveOptions":{"resolvedMode":"task","environmentId":"codex-internal",...}}
```

Inputs and outputs of these calls:

| Call | Input | Success result |
| --- | --- | --- |
| `ai.tools.createBroker({ service, url })` | A `ToolService` (implements `catalog`/`invoke`) and a URL reachable from the Codex container | A `BuiltinToolBroker` with `bind`, `handleRequest`, and `close`; nothing is printed |
| `ai.init(config, { runner, acpPolicy })` | The loaded `_ai.yml` config, the same Runner, and the ACP policy | `HaiResult<void>`; initializes the AI subsystem and returns `success: false` on failure |
| `ai.acp.scoped(scope)` | A trusted `{ tenantId, userId }` | An object with `plan`, `run`, `sessions`, `approvals`, and related methods |
| `broker.bind({ scope, sessionId, tools, signal })` | Current scope, session ID, allowed tool names for this turn, lifecycle signal | `{ servers, revoke, signal? }`; `servers` is the HTTP MCP definition handed to ACP, carrying a one-time token |
| `scoped.run({ agentId, workspaceId, prompt, tools: { allow } })` | Agent, workspace, prompt, per-turn tool allowlist | `{ taskId, output: { text, stopReason }, effectiveOptions }`; `taskId` is the ACP turn task ID and `output.text` is Codex's reply |

Sequence:

```text
User → scoped.run()
  → ACP starts or reuses the Codex worker container
  → bindTools → broker.bind() → servers (one-time token)
  → Codex receives the prompt and tool list
  → Codex decides to call documents_extract
  → MCP HTTP → broker → service.invoke()
  → Runner tool job → docs-offline container
  → tool output returns through the broker → Codex continues writing the summary
  → ACP turn ends → { taskId, output: { text } }
```

Key points:

- The `servers` returned by `bindTools` carry a **one-time token**; the Codex container only sees that token and this turn's tool list, never your Node process.
- The broker checks the token, scope, `taskId`, and tool schema, then calls `service.invoke()`; the service's `authorize` runs again.
- Each Codex tool call creates a **separate tool job**; it is not the same execution as the ACP session worker. The session worker is the parent job, while tool jobs use regular or tool capacity.
- Tool progress visible to the user comes from tool-job events; Codex's reply comes from ACP turn events.

<a id="step-7"></a>

## Step 7: refresh, failures, and multiple nodes

- **Page refresh**: store the `idempotencyKey` (for example `taskId`) and the receipt. After a refresh, call `find(key, { scope })`, then `inspect(receipt, { scope }, { after })` to resume. Do not submit again.
- **Tool job fails**: `inspect` returns `status: 'failed'` and `failure`; events include `tool-error` with `code`, `message`, and `traceId`. Codex sees the failed call and can try another tool or explain the failure.
- **User cancels**: `cancel(receipt, { scope })`. Queued jobs become `cancelled`; running jobs return `cancelling` first. Container commands should honor `context.signal`.
- **Execution node restarts**: tool jobs follow Runner leases, and `unknown` jobs need reconciliation on the original node. A lost ACP session worker means the session is gone; do not expect live migration.
- **Multiple nodes**: all API and execution nodes share one RelDB and identical `environments`; API nodes can use `executor: false`. Tool jobs are bounded by `toolCapacity`/`toolMaxRunning`, Codex workers by `capacity`.
- **Capacity estimate**: each `docs-offline` job needs 1 CPU, so `toolCapacity.cpu: 2` allows two document jobs per node; `toolMaxRunning: 4` is only a count limit, and resources run out first.

Multi-node topology:

```text
Browser / page
   │
   ├─ API node A (executor: false)
   └─ API node B (executor: false)
          │  submit / query / cancel
          ▼
      Shared RelDB (executions / events / gate)
          ▲
          │  claim jobs
   ┌──────┴───────┐
   │ Worker W1    │  codex-internal + docs-offline
   │ Worker W2    │  the same environments
   └──────────────┘
```

### What does a warm pool prewarm?

A `warmPool` prewarms **containers**, not jobs, tool results, or ACP sessions. Runner starts idle containers and keeps them waiting; when a matching job arrives, it writes that job's input into the container and runs the real command.

`runner.registerWarmPool({ key, kind, environmentId, minReady, maxRunning, maxTotal })` only registers the pool definition. The execution node's polling loop actually prepares containers:

1. **Reserve**: check `minReady`/`maxRunning`/`maxTotal`/`toolCapacity` for room; if there is room, start an idle container (fixed standby program, `/input` and `/output` allocated), with `warm_state: 'starting'`.
2. **Ready**: after startup and the standby handshake, the container becomes `warm_state: 'ready'`, keeping the ready count at `minReady`.
3. **Transfer**: when a job matching `kind`, environment, and concurrency key is claimed and was submitted with `warmPool: true`, Runner writes that job's `inputs` and lets the container run the real command. The warm record becomes `transferred`; the container serves only that one job, then is reclaimed and the pool refills.

Limits:

- Only for tool capacity (`capacityClass: 'tool'`); requires `environmentId` and `concurrency`, and cannot override per-job resources.
- Pools are unique per `kind + key`; once a pool is registered, submissions with the same `kind` and concurrency key must set `warmPool: true`, otherwise they return `INVALID`.
- Warm containers do not accept `workspace`, so they cannot be used for workspace snapshots; the environment must be `offline` with `scratchMiB ≥ 4`.

**Relationship to tools-runner**: `toolsRunner.createService` / `createJobTools` currently expose neither `warmPool` nor `concurrency`, so these container tools always cold-start. In this repository, warm pools are mainly used by `@h-ai/ai` MCP job services (the service declares a `pool`, and submissions carry `concurrency` and `warmPool: true`). Making tools-runner document tools use warm pools would require adding `concurrency`/`warmPool` to `ToolServiceOptions` and the Runner submission — a feature change that needs an agreed plan, not a one-line config toggle.

## API cheat sheet (in call order)

| Layer | API | One line |
| --- | --- | --- |
| Define a tool | `tools.define(...)` | Name, description, input schema, handler |
| Run locally | `tools.createRegistry()` + `registry.execute()` | Immediate in-process execution for pure functions |
| Files | `files.read` / `files.publish` | Host-authoritative byte reads and artifact storage |
| Create a service | `toolsRunner.createService(options)` | Catalog, enabled range, authorization, submission, receipts |
| Read the catalog | `service.catalog(context)` | Tools visible to the model and page |
| Submit | `service.submit(request, context)` | Returns a `receipt` in `queued` immediately |
| Query | `service.inspect(receipt, context, { after })` | Status, output, event cursor |
| Recover | `service.find(key, context)` | Find by idempotency key after refresh or a lost response |
| Cancel | `service.cancel(receipt, context)` | Requests a stop; not instantaneous |
| Wait | `service.invoke(request, context)` | Submit and wait for a terminal state |
| Container tools | `toolsRunner.createJobTools(options)` | Built-in document/Office/OCR/web/video tools |
| Container environments | `runner.environment(id)` / Runner `environments` | Image, capabilities, network, resources |
| ACP | `ai.acp.scoped(scope).run(...)` / `sessions.create` | Start a Codex session and send a prompt |

## Common "stuck" cases

| Symptom | Check first |
| --- | --- |
| Tool missing from `catalog` | Is it in `enabled`? Did `createTools` throw? Is the environment key missing (networked tools also need a proxy)? |
| Submit returns `FORBIDDEN` | Submit-phase `authorize`; environment `capabilities`; file ownership |
| Job stays `queued` | Environment resources larger than `toolCapacity`; is the node an executor? Are `maxRunning`/`toolMaxRunning` full? |
| `failed` with a `tool-error` event | `code`/`httpStatus`/`traceId`; container logs; input over 50 MiB |
| Codex cannot see the tool | Is the broker running and reachable from the container? Did `bindTools` return servers to ACP? Does `allowTools` allow it? |
| Tool submitted twice | Is every call using a new `idempotencyKey`? Use the business task ID as the key |

Next: wire the catalog into your own workbench; [Tools Runner API reference](../function/tools-runner.en.md#agent-workbench) has the full assembly, and [job images](../../../packages/tools/jobs/README.md) covers images and input/output examples.
