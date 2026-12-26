# @h-ai/tools-runner API Reference

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/tools-runner.en.md) · [Data structures](../data/tools-runner.en.md)

[Create a tool service](#services)

Tools Runner is the adapter between tools and Runner: it uses `@h-ai/tools` to define, validate, and authorize tools, and `@h-ai/runner` for the durable queue and pinned containers. It serves ACP/agent workbenches, HTTP routes, and AI built-in orchestration with resumable call receipts.

Real integrations in this repository:

- **ACP/agent workbench**: the agent application creates a service with ID `agent` and projects its catalog and submissions into HTTP and MCP entry points. Agents inside ACP sessions call tools through an MCP broker, which turns the call into `service.invoke()` ([tool-host.ts](../../../apps/agent/src/lib/server/tool-host.ts)).
- **AI built-in orchestration**: the outer `website_video` tool is itself a tool job and invokes the `web_capture` and `video_render` container jobs inside it.
- **Custom services**: an application calls `createService` directly to turn a business function such as `sum` or a report export into durable jobs (the quick start below).

When you only need to run a function in the current process, use [`tools.createRegistry()`](tools.en.md#registry) instead.

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js | Runs the tool service and the container job factory | Server processes | Import the adapter in a Node application |
| `@h-ai/core`, `zod` | Unified results, locale, and input validation | Installed with the adapter | Install explicitly when the application imports them |
| `@h-ai/tools` | Tool definitions, registry, schema validation, execution, and authorization contracts | Every service | Have the tool set before creating the service |
| `@h-ai/reldb`, `@h-ai/runner` | Persistence, queueing, claims, containers, and capacity | Every service | Initialize RelDB, then Runner, then the service |
| Container engine and pinned images | Run document, Office, OCR, web, and video jobs | When using `createJobTools` | Prepare images, register Runner environments, then bind them |
| Host file access | Read authorized inputs and publish artifacts | When using container jobs | Implement `files.read` and `files.publish`, pass them to the job factory |

The MCP broker in `@h-ai/ai` is not a dependency of this package: the agent application exposes the `ToolService` as an MCP service, and the broker only translates protocol.

## Quick start

<a id="service-example"></a>

Install the dependencies in a Node project and save the next block as `sum-service.mts`. The example uses in-memory SQLite and Runner, needs no container, and fixes the trusted scope to `demo/alice`; a real service takes the scope from the session or credentials.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
node sum-service.mts
node sum-service.mts --receipts
```

`--allow-build=better-sqlite3` lets pnpm install the native binding SQLite needs.

<!-- example: tools-service -->

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { tools } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'
import { z } from 'zod'
import process from 'node:process'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code} ${result.error.message}`)
  return result.data
}

const receiptsOnly = process.argv.includes('--receipts')
const context = { scope: { tenantId: 'demo', userId: 'alice' } }
const request = {
  name: 'sum',
  input: { a: 2, b: 3 },
  idempotencyKey: 'sum-2-plus-3',
}
const worker = runner.create()

// Initialize the demo database in this process.
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // The normal mode claims jobs. The receipts mode only accepts them.
  value(await worker.init({ nodeId: 'sum-demo', executor: !receiptsOnly }))
  try {
    const sum = tools.define({
      name: 'sum',
      description: 'Add two numbers',
      parameters: z.object({ a: z.number(), b: z.number() }),
      handler: ({ a, b }) => a + b,
    })
    // Register the sum handler and enable it explicitly for the fixed demo scope only.
    const service = value(toolsRunner.createService({
      id: 'sum-demo',
      runner: worker,
      createTools: () => ({ tools: [sum] }),
      enabled: { tools: ['sum'] },
      authorize: ({ context: { scope }, name }) =>
        scope.tenantId === 'demo' && scope.userId === 'alice' && name === 'sum',
    }))
    try {
      // Read the catalog for demo/alice: the sum definition and empty groups. Invalid context fails.
      const catalog = value(await service.catalog(context))
      process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)

      if (!receiptsOnly) {
        // Submit sum(2, 3) as demo/alice and wait for the terminal state; success yields 5. Rejects and failures return errors.
        const total = value(await service.invoke(request, context))
        process.stdout.write(`sum: ${total}\n`)
      }
      else {
        // Submit the same request. Acceptance yields a queued status and a receipt with id, key and revision; invalid input or rejection fails.
        const submitted = value(await service.submit(request, context))
        // Recover the existing ToolRun with the same scope and key; it is still queued. A missing task yields undefined.
        // A malformed key or storage failure returns an error, and value() throws.
        const recovered = value(await service.find(request.idempotencyKey, context))
        if (recovered?.receipt.id !== submitted.receipt.id)
          throw new Error('Expected the existing sum receipt')

        // Read from the default cursor 0 with the full receipt: status queued, events [], next 0.
        // An invalid receipt or a task outside this scope and service fails.
        const current = value(await service.inspect(recovered.receipt, context))
        // Cancel with the same receipt. An unclaimed task yields cancelled; a running task may yield cancelling first.
        // Invalid receipts or a Runner cancellation failure return errors.
        value(await service.cancel(recovered.receipt, context))
        // Continue from current.next (0) to the terminal cancelled state, empty events, and next 0. A failed query returns an error.
        const final = value(await service.inspect(recovered.receipt, context, { after: current.next }))
        process.stdout.write(`status: ${current.status} -> ${final.status}\n`)
        process.stdout.write(`next: ${final.next}\n`)
      }
    }
    finally {
      service.close()
    }
  }
  finally {
    value(await worker.close())
  }
}
finally {
  value(await reldb.close())
}
```

The first command prints `catalog: sum` and `sum: 5`. `enabled` puts sum in the catalog, and `authorize` allows only that scope for `sum` during submit and execute. Change the scope to `bob`: the catalog still lists sum, `invoke()` returns `FORBIDDEN`, and the handler never runs.

The second command enables only the admission role, so the same job stays `queued`. It recovers the job by key, requests cancellation with the receipt, and prints `status: queued -> cancelled` and `next: 0`. To keep querying across a restart, use a durable [Runner database](../configuration/runner.en.md) and keep the same idempotency key.

<a id="runner-operations"></a>

## API Reference

Tools Runner has two entry points. Look it up by the six capabilities below:

| # | Capability | Entry points | Problem it solves | Upstream use |
| --- | --- | --- | --- | --- |
| 1 | Create a tool service | `toolsRunner.createService(options)` | Turn a tool set into a durable service you can submit to, query, and resume | Agent applications, business services |
| 2 | Select tools and authorize | `catalog`, `createTools`, `enabled`, `authorize` | Decide which tools are visible and who may run them; checked at submit and execute | Workbench catalog, model-callable tool lists |
| 3 | Submit and keep receipts | `submit`, `find`, `inspect`, `cancel`, `invoke` | Submit, recover after a disconnect, resume events, cancel, wait synchronously | HTTP routes, ACP tool calls |
| 4 | Container job tools | `toolsRunner.createJobTools(options)` | Bring fixed-image document/web/video capabilities into the same catalog | Document extraction, Office conversion, web preview, video rendering |
| 5 | Nested orchestration | `invoke` inside a tool handler | One outer tool coordinates several container jobs | `website_video` |
| 6 | Deploy and close | `service.close()`, Runner node settings | Unregister handlers, roll deployments, keep retention | Multi-node deployments |
| 7 | Browser sessions | [`toolsRunner.createBrowserSessionTools(options)`](#browser-session) | Reuse an isolated window | Fill, capture and download |

<a id="services"></a>

### Durable business jobs: `toolsRunner.createService`

**When to use it**: tools with side effects or long runtimes (file conversion, external calls, AI generation) where you need a receipt now and results later, or clients may reconnect. **When not to**: pure functions that return immediately and need no cross-request recovery — run them with `tools.createRegistry()`.

The layered path of one call:

```text
ACP/agent workbench, HTTP route
   │  catalog() for the tool list; submit()/invoke() to run
   ▼
tools-runner service          ← your object; catalog, selection, authorization, receipts
   │  tools.define/registry validates input; Runner accepts the job
   ▼
@h-ai/runner + RelDB         ← queue, claim, containers, capacity, events, retention
   │  an execution node runs the tool handler (possibly in a container)
   ▼
tools-runner handler         ← rechecks catalog, authorization, and environment; writes events and output
```

The service stores no jobs: Runner persists them, and the service projects Runner state into `ToolRun`. API and execution nodes can therefore be separate, and receipts still work after a restart or on another node.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `toolsRunner.createService(options)` | Create a tool service borrowing Runner | `options: ToolServiceOptions`. `id`, `runner`, `createTools`, `enabled`, and `authorize` are required | `HaiResult<ToolService>`. Invalid settings or a handler registration failure returns an error | `toolsRunner.createService(options)` |
| `service.catalog(context)` | List tools available to the current scope | `context: ToolServiceContext`. The application supplies the trusted `scope` and optional `sessionId` and `signal` | `Promise<HaiResult<ToolCatalog>>` | `await service.catalog(context)` |
| `service.submit(request, context)` | Accept a durable job; a repeated key returns the existing state | `request: ToolSubmitRequest` with name, input, and optional idempotency key; `context` from the application | `Promise<HaiResult<ToolRun>>`. Acceptance gives at least `status: queued` | `await service.submit(request, context)` |
| `service.find(idempotencyKey, context)` | Recover a job by business idempotency key | `idempotencyKey: string`; the same scope in `context` | `Promise<HaiResult<ToolRun \| undefined>>`. No match succeeds with `data: undefined` | `await service.find(key, context)` |
| `service.inspect(receipt, context, options?)` | Read status, output, and events | `receipt: ToolReceipt`; `options.after` is a 0–100000 cursor defaulting to `0` | `Promise<HaiResult<ToolRun>>`. Up to 100 events per page | `await service.inspect(receipt, context, { after: 0 })` |
| `service.cancel(receipt, context)` | Request cancellation | Full receipt and trusted context | `Promise<HaiResult<ToolRun>>`. Queued jobs usually become `cancelled`; running jobs return `cancelling` first | `await service.cancel(receipt, context)` |
| `service.invoke(request, context)` | Submit and wait for a terminal state | Same request as `submit` | `Promise<HaiResult<RunnerJson>>`. Failures return errors; a cancellation after acceptance carries `ext.receipt` | `await service.invoke(request, context)` |
| `service.close()` | Stop submissions still in preparation and unregister the service handler | No arguments | `void`. Existing jobs stay with Runner | `service.close()` |

After acceptance, pass `error.ext.receipt` from a cancelled `invoke` to `inspect`. With a caller-supplied `idempotencyKey`, abort stops only that caller’s wait. Use `cancel` to stop the shared job. With a generated key, abort also requests job cancellation.

#### Requests, context, and receipts

| Object | Fields | Meaning |
| --- | --- | --- |
| `ToolServiceContext` | `scope`, `sessionId?`, `signal?` | `scope` must come from an authenticated identity; `sessionId` is a business session ID persisted with the job and passed to the handler; `signal` abandons waiting. The service ignores a caller-supplied `execution` |
| `ToolSubmitRequest` | `name`, `input`, `idempotencyKey?` | The name must be in the enabled catalog and the input must match the tool schema. Without a key the service generates a UUID; supply a stable key if you need to recover the operation |
| `ToolReceipt` | `id`, `key`, `revision` | `inspect`/`cancel` require the full receipt; it binds the scope, service, and execution ID. `find` takes only the key |
| `ToolRun` | `receipt`, `status`, `output?`, `failure?`, `events`, `next` | A projection of Runner state. `next` is the next event cursor; submit returns no events and `0` |
| `inspect` `options.after` | Integer 0–100000 | Reads one page after the cursor, up to 100 events, and returns a new `next` |

After cleanup the same key can identify a new run. Persist `revision` with the receipt. Stale or incomplete receipts cannot inspect or cancel a run. Use `find` and verify the current run before acting. In projection-only mode, inspection and cancellation report the actual state with `eventsAvailable: false` and no events.

#### Service factory options

| Field | Required or default | Effect |
| --- | --- | --- |
| `id` | Required, 1–60 letters, digits, underscores, periods, or hyphens | Forms the Runner kind `hai.tools.<id>.v1`; the same service must use the same ID on every node |
| `runner` | Required | An initialized Runner; the service does not manage its lifecycle |
| `createTools` | Required | Returns a `RunnerToolSet` (`tools`, optional `groups`, `environments`) for the trusted context. Called on submit and execute; executors rebuild the set with the real Runner context |
| `enabled` | Required | A `ToolSelection` or a function returning one. `groups` and `tools` are unioned, then `exclude` is removed; `{}` disables everything. It shapes the catalog and submission range, not authorization |
| `authorize` | Required | Receives `{ context, name, input, phase }` with `phase` = `submit` or `execute`. Both phases must return true; the execute-phase signal carries the tool deadline |
| `runTimeoutMs` | `300000` ms, 1–86400000 | Deadline for request preparation and for execution; a timeout returns `TIMEOUT` |
| `queueTimeoutMs` | `300000` ms, 1–86400000 | Runner queue deadline; expiry is recorded as `queue-timeout` |

`RunnerToolSet.environments` maps tool names to Runner environment IDs. Tools with an environment use `capacityClass: 'tool'` and draw on `toolCapacity`. Other tools execute in the Node host on `capacityClass: 'host-tool'` with `hostToolMaxRunning`, allowing calls from ACP workers while regular capacity is occupied. Executors recheck enablement, environment capabilities, and authorization.

`invoke()` reads only status while waiting and backs off from 40 to 250 ms while that status stays the same. It reads tool error events after a failed terminal state. Use `inspect()` for progress.

#### Catalog, authorization, and failures

- **A catalog entry is not authorization.** `catalog()` lists definitions permitted by `enabled` for the current scope; `authorize` decides execution in both phases. Hide tools per user in `createTools` or `enabled`.
- **Call failure and job failure are separate.** `success: false` means this API call failed (input, authorization, conflict, timeout). `success: true` may return a job with `status: failed`. Read `failure` for the Runner reason and the `tool-error` event for the tool code and safe message.
- **The idempotency key is the recovery handle.** Bind it to the business record before submitting; when a response is lost, recover with `find(key, context)` instead of submitting a new key. Only the same scope and service can resolve it.
- **Cancellation is a request.** Queued jobs become `cancelled`; running jobs enter `cancelling` first. Handlers should honor `context.signal`. Verify any business writes that already happened.

| `status` | What to do |
| --- | --- |
| `queued`, `running`, `cancelling` | Keep the receipt and keep querying; cancellation may still be cleaning up |
| `succeeded` | Read `output`; a tool without a return value yields JSON `null` |
| `failed`, `cancelled`, `unknown` | Read `failure` and events; `unknown` means Runner cannot confirm the outcome, so verify business effects before retrying |

<a id="agent-workbench"></a>

#### Scenario: expose tools to an ACP/agent workbench

The agent application serves every workbench tool from one service ([implementation](../../../apps/agent/src/lib/server/tool-host.ts)):

- `createTools` merges `tools.createArtifactTools`, `ai.tools.createBuiltinTools`, `toolsRunner.createJobTools`, and MCP tools; each set keeps its groups.
- `enabled` reads `workbench.selection` (union of groups/tools then exclusion), and `authorize` checks the signed-in scope and tool name.
- `runTimeoutMs` is `1200000` because video orchestration can run for a long time.
- It exposes only three operation groups: `catalog(scope)`, `submit(...)`, and `inspect/find/cancel(receipt)`. `toolHost` stores no jobs; it projects `ToolRun` into page fields.

Agents inside ACP sessions call tools through an MCP broker, which turns MCP calls into `service.invoke()` ([managed ACP](../development/ai-acp.en.md) · [MCP services](ai.en.md#mcp)). Tool calls and the manual workbench therefore share the same Runner jobs, capacity, and retention:

```ts
import type { ToolService } from '@h-ai/tools-runner'
import type { ToolSubmitRequest } from '@h-ai/tools/server'

// service is the instance created at startup; scope comes from the authenticated identity.
async function submitFromWorkbench(service: ToolService, scope: { tenantId: string, userId: string }, taskId: string, name: string, input: unknown) {
  const request: ToolSubmitRequest = { name, input, idempotencyKey: taskId }
  const submitted = await service.submit(request, { scope })
  if (!submitted.success)
    return submitted
  // The page polls with the receipt first; after a disconnect use the receipt or find(taskId).
  return service.inspect(submitted.data.receipt, { scope })
}
```

<a id="job-tools"></a>

### Document and web container tools: `toolsRunner.createJobTools`

**When to use it**: when a pinned image must provide system dependencies (Python, LibreOffice, OCR, a browser, HyperFrames) or untrusted files need an isolated environment. **When not to**: plain Node functions; use `tools.define` directly.

Call the job factory inside the service's `createTools(context)`. The application passes file IDs, the host reads the bytes, and Runner starts the registered environment; the handler runs the fixed command and returns text or artifacts.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `toolsRunner.createJobTools(options)` | Create container job tools for bound Runner environments | `options: JobToolOptions`; `context`, `files`, `runner`, and `environments` are required; networked jobs also need `browserProxy` | `RunnerToolSet`. Tools without a bound environment key (or networked tools without a proxy) are omitted | `toolsRunner.createJobTools({ context, files, runner, environments: { documents: 'docs-offline' } })` |
| `toolsRunner.runDocumentJob(input)` | Run a fixed document job in an accepted offline Runner execution | A `DocumentJobInput` with Runner `context`, an authorized `source: { name, base64 }`, and `operation`. OCR accepts an optional `language` that defaults to `eng` | `Promise<HaiResult<DocumentJobResult>>`. Once the container closes, returns `{ text }` or an `{ artifact: { name, base64, mediaType } }` ready to publish | `await toolsRunner.runDocumentJob({ context, operation: 'documents.extract', source })` |

`runDocumentJob()` supports `documents.extract`, `office.convert`, `office.recalculate`, and `ocr.recognize`. Inside a Runner handler, check the offline environment capability and file access first. Pass the handler's execution context and the authorized file to the method. The caller checks the result and publishes the artifact. Use `createJobTools()` to submit jobs from a tool catalog.

##### Environment bindings

| Environment key | Tools | Runner capability | Network policy |
| --- | --- | --- | --- |
| `documents` | `documents_extract`, `documents_generate` | `documents.extract`, `documents.generate` | `offline` |
| `office` | `office_convert`, `office_recalculate` | `office.convert`, `office.recalculate` | `offline` |
| `ocr` | `ocr_recognize` | `ocr.recognize` | `offline` |
| `browser` | `browser_navigate` | `browser.navigate` | `internal`, through the controlled proxy |
| `web` | `web_capture` | `web.capture` | `internal`, through the controlled proxy |
| `preview` | `preview_build` | `preview.build` | `offline` |
| `video` | `video_render` | `video.render` | `offline` |

Use the `groups[].id` values returned by `createJobTools` to enable groups. `documents` groups tools bound to the `documents`, `office`, and `ocr` environment keys, `web` groups tools bound to `browser`, `web`, and `preview`, and video remains in the `video` group. Networked tools require the deployment-controlled HTTP IPv4 proxy (`http://address:port`; loopback, link-local, and multicast addresses are rejected). URLs may have at most 2048 Unicode characters and must be HTTPS with an ASCII DNS host on the default port. [Runner environment configuration](../configuration/runner.en.md#container-engine-and-environments) · [Images, proxy, resources, and input limits](../../../packages/tools/jobs/README.md#配置)

##### File and artifact contract

- `files.read({ scope, sessionId, signal }, { id })` returns file bytes; the host must check ownership for the current scope and session.
- A single input or artifact is at most 50 MiB; the total container input is also bounded by `scratchMiB`. The container reads regular files only and does not follow symlinks.
- Artifacts are written to host storage; the job output stores only references (`id`, `title`, `kind`, `mediaType`, `version`), so bytes never enter the Runner result.
- The artifact ID derives from `execution.id` plus the file name, so a retry of the same job produces the same ID. Publishing happens only after container cleanup is confirmed.

<a id="managed-job-example"></a>

#### Scenario: submit a file ID and read the extracted text

Install the dependencies in a Node 26 example project and save this as `managed-example.mts`. Build the documents image from the framework repository root, then run the example in the project; reuse an existing local image ID if you have one. [Standalone images and preparation](../../../packages/tools/jobs/README.md#quick-start)

```sh
# Install in the example project; the SQLite driver needs permission to install native bindings.
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner
```

```sh
# From the framework repository root: build the local documents image.
podman build -f packages/tools/jobs/documents/Dockerfile \
  -t localhost/hai-tools-documents:local packages/tools/jobs
```

```sh
# Back in the example project: read the image ID and run.
image_id=$(podman image inspect localhost/hai-tools-documents:local --format '{{.Id}}')
node managed-example.mts "sha256:${image_id#sha256:}"
```

<!-- example: tools-managed-job -->

```ts
import type { HaiResult } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { HaiToolsError } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

const image = process.argv[2]
if (!image)
  throw new Error('Pass the local documents image ID with its sha256: prefix.')

const jobRunner = runner.create()
const scope = { tenantId: 'demo', userId: 'alice' }
const file = {
  id: 'release-checklist',
  name: 'checklist.txt',
  mediaType: 'text/plain',
  data: new TextEncoder().encode('Release checklist'),
}
const canRead = (caller: RunnerScope) => caller.tenantId === scope.tenantId && caller.userId === scope.userId
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    if (context.signal?.aborted)
      return core.err(HaiToolsError.CANCELLED, 'File read cancelled')
    return canRead(context.scope) && id === file.id
      ? core.ok(file)
      : core.err(HaiToolsError.FORBIDDEN, 'File access denied')
  },
  async publish() {
    return core.err(HaiToolsError.FORBIDDEN, 'This text-only example does not publish files')
  },
}

// The in-memory SQLite database keeps this run's jobs. value() throws when initialization fails.
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // Start a Podman Runner that can execute jobs and register the docs-offline environment. Failure stops the example.
  value(await jobRunner.init({
    engine: 'podman',
    nodeId: 'documents-demo',
    environments: [{
      id: 'docs-offline',
      image,
      capabilities: ['documents.extract'],
      networkPolicy: 'offline',
      resources: { cpu: 0.5, memoryMiB: 192, pids: 32, scratchMiB: 24 },
    }],
  }))

  // Enable only documents_extract. Success yields a service; invalid settings or registration fail through value().
  const service = value(toolsRunner.createService({
    id: 'checklist',
    runner: jobRunner,
    enabled: { tools: ['documents_extract'] },
    authorize: ({ context, name }) => name === 'documents_extract' && canRead(context.scope),
    // Bind the documents category to docs-offline and return a tool set without run history.
    createTools: context => toolsRunner.createJobTools({
      context,
      files,
      runner: jobRunner,
      environments: { documents: 'docs-offline' },
    }),
  }))
  try {
    // Submit the file ID and wait. Success yields { text: 'Release checklist' }; a denied read or failed job throws.
    const result = value(await service.invoke({
      name: 'documents_extract',
      input: { fileId: file.id },
    }, { scope }))
    process.stdout.write(JSON.stringify(result) + '\n')
  }
  finally {
    // Unregister this service's handler; returns void.
    service.close()
  }
}
finally {
  try {
    // Close Runner and wait for resource cleanup. Success has no business data; a cleanup failure throws.
    value(await jobRunner.close())
  }
  finally {
    // Release the demo database even if Runner shutdown failed. Success has no business data.
    value(await reldb.close())
  }
}
```

The result is `{"text":"Release checklist"}`. The job input contains only `fileId`; at execution time `files.read()` returns the sample text and Runner hands it to the offline container. Change `fileId` to `missing-file`; the host callback rejects it and `invoke()` returns `FORBIDDEN`. [Data and retention](../data/tools-runner.en.md#size-and-retention) · [Inputs, outputs, and errors per job](../../../packages/tools/jobs/README.md#job-operations)

<a id="从项目构建网页预览"></a>
<a id="web-preview"></a>

#### Scenario: build a web preview from a project

Keep the service structure above, switch the document environment to a preview environment, and submit a ZIP reference:

| What to prepare | Value in this example |
| --- | --- |
| Runner environment | `preview-local`, capability `preview.build`, preview image, `offline` |
| Factory environment map | `environments: { preview: 'preview-local' }` |
| Enabled and authorize | `enabled: { tools: ['preview_build'] }`; authorization allows the trusted scope |
| Files | The host points `uploaded-project` at an authorized ZIP; `files.publish()` stores the HTML |

<!-- example: tools-web-preview -->

```ts
// service, scope, and value come from the previous example.
// Success puts an artifact reference with kind html in data.artifacts; resource rejects or build failures throw through value().
const preview = value(await service.invoke({
  name: 'preview_build',
  input: { fileId: 'uploaded-project' },
}, { scope }))
process.stdout.write(`${JSON.stringify(preview)}\n`)
```

The ZIP root must contain `index.html`; read `text/html` from the host with `artifacts[0].id`. [Build a ZIP and produce HTML](../../../packages/tools/jobs/README.md#构建多文件网页预览)

<a id="从网址生成可编辑介绍视频"></a>
<a id="website-video"></a>

#### Scenario: nested orchestration — build an editable video from a URL

The AI layer's `ai.tools.createBuiltinTools({ context, files, executeJob? })` registers `website_video` only when the host supplies `executeJob`. The agent application restricts `executeJob` to `web_capture` and `video_render` of the same tool service, producing two job layers:

```text
website_video (outer tool job, regular capacity, host Node process)
   ├─ web_capture  (inner container job, tool capacity, internal network)
   └─ video_render(inner container job, tool capacity, offline)
```

The outer job writes the script, storyboard, TTS, and project assembly; the inner jobs only capture and render. A long flow therefore occupies one regular job, while the two container jobs are bounded by `toolMaxRunning` and `toolCapacity` and cannot crowd out sessions or regular jobs.

Input is an HTTPS `url`, with optional `goal`, `durationSeconds` (6–30, default 15), canvas `width/height` (default 1280×720, even numbers, 16:9/9:16/1:1, at most 1920×1080 total pixels), `language` (default zh-CN), `voice/model/brandColor`. Retries can pass `captureId` to reuse a capture, `storyboardId` after editing the storyboard Markdown, and `audioIds` to reuse unchanged voice tracks; the project ZIP can go straight back to `video_render`.

The host must ensure `web_capture` and `video_render` are enabled in the global selection (selecting only the video group or only website_video is not enough). Real LLM, TTS, web/video environments, and `browserProxy` are required; set the service `runTimeoutMs` to `1200000` for long flows.

<a id="browser-session"></a>

### Use one window for a sequence of actions `toolsRunner.createBrowserSessionTools`

Keep `browser_navigate` for one-shot screenshots. For multiple actions create one handle per session and keep it in the original process.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `toolsRunner.createBrowserSessionTools(options)` | Bind the session policy | `BrowserSessionOptions` as listed below | `HaiResult<BrowserSessionTools>`. Invalid settings are rejected | `toolsRunner.createBrowserSessionTools(options)` |
| `session.createTools(context)` | Resolve tools | `RunnerToolServiceContext`, including the Runner task during execution | `RunnerToolSet`. Other subjects and sessions receive an empty set | `session.createTools(context)` |
| `session.close()` | Release the window | None | `Promise<HaiResult<void>>`. Safe to repeat | `await session.close()` |

Supply the authenticated `scope`, `sessionId`, node and generation `owner`, a Unix millisecond `deadline` within 24 hours, optional `signal`, HTTPS `allowedOrigins` and `maxFileBytes` up to 50 MiB. In `open(url, signal)`, create an isolated `BrowserSessionDriver` with `url()`, `perform(action, signal)` and `close()`. The driver must constrain each connection, redirect, popup and download. The host checks each action with `authorize` and publishes files with `publish`. Its returned `id` must be a relative key.

Run up to 256 actions sequentially. Inspection returns only `ref` and `role`. Send opaque input references for the host to resolve locally. Keep raw values, temporary links and browser state out of arguments and events. Screenshots use PNG. File results contain only `key`, `size`, `mediaType` and `sha256`.

| Tools | Input |
| --- | --- |
| `browser_session_open`, `browser_session_navigate` | `{ url }` |
| `browser_inspect`, `browser_screenshot`, `browser_session_close` | `{}` |
| `browser_click`, `browser_wait`, `browser_download` | `{ ref }` |
| `browser_type`, `browser_select` | `{ ref, inputRef }` |

#### Scenario: Configure an authorized tool service

```ts
import { toolsRunner, type BrowserSessionOptions, type ToolServiceOptions } from '@h-ai/tools-runner'

export async function bindSession(options: BrowserSessionOptions, host: Pick<ToolServiceOptions, 'runner' | 'id' | 'authorize'>) {
  const created = toolsRunner.createBrowserSessionTools(options)
  if (!created.success) return created
  const session = created.data
  const result = toolsRunner.createService({ ...host, createTools: session.createTools, enabled: { groups: ['browser_session'] } })
  if (!result.success) {
    const cleanup = await session.close()
    return cleanup.success ? result : cleanup
  }
  return { success: true, service: result.data, session }
}
```

Give each action a separate idempotency key. After disconnection use `service.find` and `service.inspect` with the original key. Never repeat an unconfirmed action automatically. Expiry, cancellation or driver failure invalidates the window. Call `service.close()` and check the result of `await session.close()`. Authorize a fresh handle before reopening.

## Error handling

`HaiResult.success` reports whether this call succeeded; the job outcome is `ToolRun.status`. Error codes come from the public `HaiToolsError`:

| Error | Common cases | Handling |
| --- | --- | --- |
| `VALIDATION_FAILED` | Name not in the catalog, input fails the schema, malformed receipt, out-of-range `after` | Fix the request; do not retry with a new key |
| `FORBIDDEN` | Authorization denied at submit or execute, environment capability mismatch, host denies file access | Check the scope, enabled range, Runner environment `capabilities`, and file ownership |
| `NOT_FOUND` | Receipt does not match the scope, service, or execution ID | Query with the same scope and service through `find` or `inspect` |
| `TIMEOUT` | Preparation timeout, queue timeout, or run timeout | Check Runner `failure`; tune `queueTimeoutMs`/`runTimeoutMs` if needed |
| `CANCELLED` | Caller signal or job cancellation | After acceptance the error carries `ext.receipt`; verify the actual state with it |
| `EXECUTION_FAILED` | Tool handler threw, container job failed, output is not valid JSON | Read the `tool-error` event and Runner events |

`invoke()` waits for a terminal state and converts failures into `HaiResult`; `submit/inspect` may succeed while returning `status: failed`. Every node of the same service must use the same service ID, enabled policy, and environment map. API nodes can use `executor: false`; execution nodes require a unique, restart-stable `nodeId`. At shutdown, close the service first, then Runner, then RelDB.
