# @h-ai/tools-runner Configuration

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.en.md)

[Quick start](../function/tools-runner.en.md#quick-start) · [API reference](../function/tools-runner.en.md#api-reference) · [Data structures](../data/tools-runner.en.md) · [Settings and owners](#configuration-fields)

<a id="configuration-fields"></a>

## Configuration entry

Tools Runner has no configuration file of its own. Settings come from three layers:

| What to set | Where it lives | Who reads it |
| --- | --- | --- |
| Service ID, tool set, enabled range, authorization policy, timeouts | The `toolsRunner.createService(...)` arguments in application code | Tools Runner validates them at creation and calls `createTools`, `enabled`, and `authorize` again on submit and execute |
| Which Runner environment a container job uses, which outbound proxy | `environments` and `browserProxy` of `toolsRunner.createJobTools(...)` | The job factory builds tool definitions and the environment map; executors recheck environment capabilities |
| Where jobs live, which process runs them, how much capacity | The host's RelDB and Runner configuration (`runner.init`) | Runner handles queueing, claims, containers, and retention |

The application's own configuration files (YAML or environment variables) only read values and pass them to the factory. A typical split:

```text
config/_runner.yml       → RelDB + Runner (node, role, environments, capacity, retention)
application startup      → arguments to toolsRunner.createService / createJobTools
application business config → workbench selection (groups/tools/exclude), scope source, file access
```

Changing service options requires recreating the service (restart the process); changing Runner options requires restarting Runner. When both change, stop the service, stop Runner, then start in the order RelDB → Runner → service.

## Configuration reference

### Service factory options

| Field | Required or default | Effect |
| --- | --- | --- |
| `id` | Required, 1–60 letters, digits, underscores, periods, or hyphens | Forms the Runner kind `hai.tools.<id>.v1`; all nodes of the service must use the same ID |
| `runner` | Required | An initialized Runner; the service only registers a handler and does not manage the lifecycle |
| `createTools` | Required | Returns the tool set (`tools`, optional `groups`, `environments`) on every call; used by submit and execute |
| `enabled` | Required | A `ToolSelection` (`groups`/`tools`/`exclude`) or a function returning one. Groups and tools are unioned, then exclusion is applied; `{}` disables everything |
| `authorize` | Required | `{ context, name, input, phase }` with `phase` = `submit` or `execute`; both must allow execution |
| `runTimeoutMs` | `300000` ms, 1–86400000 | Deadline for request preparation and execution |
| `queueTimeoutMs` | `300000` ms, 1–86400000 | Runner queue deadline |

### Job environment bindings

The left side of `createJobTools.environments` is the job category and the right side is a Runner environment ID. Without the key (or without `browserProxy` for networked jobs), that tool group is absent from the catalog.

| Environment key | Tools | Runner environment requirements |
| --- | --- | --- |
| `documents` | `documents_extract`, `documents_generate` | `documents.extract` / `documents.generate` capabilities, `offline` |
| `office` | `office_convert`, `office_recalculate` | `office.convert` / `office.recalculate` capabilities, `offline` |
| `ocr` | `ocr_recognize` | `ocr.recognize` capability, `offline` |
| `browser` | `browser_navigate` | `browser.navigate` capability, `internal`, needs `browserProxy` |
| `web` | `web_capture` | `web.capture` capability, `internal`, needs `browserProxy` |
| `preview` | `preview_build` | `preview.build` capability, `offline` |
| `video` | `video_render` | `video.render` capability, `offline` |

`browserProxy` accepts only `http://IPv4:port` and rejects `0.0.0.0`, loopback, multicast, and link-local addresses. Web URLs may have at most 2048 Unicode characters, must be HTTPS with an ASCII DNS host on the default port, and reject local suffixes such as `localhost`.

### Runner settings that must match

Container job tools depend on Runner nodes and environments. These settings must match or satisfy capabilities:

| Runner setting | Relationship to Tools Runner |
| --- | --- |
| `executor` | API nodes use `false` to submit only; execution nodes use `true` to claim tool jobs |
| `nodeId` | Unique per execution node and stable across restarts, so `unknown` jobs can be reconciled |
| `environments[].id` | Must equal the right-hand value in `createJobTools.environments` |
| `environments[].image` | Pinned image ID; document, Office, OCR, web, preview, and video images are listed in [job images](../../../packages/tools/jobs/README.md#镜像清单) |
| `environments[].capabilities` | Must contain the operation name, otherwise execution returns `FORBIDDEN` |
| `environments[].networkPolicy` | Document tools use `offline`; `web`/`browser` use `internal` with a network name |
| `environments[].resources` | Per-job container limits; tool jobs count against `toolCapacity` as `capacityClass: 'tool'` |
| `hostToolMaxRunning` | Per-executor concurrency limit for host tools, separate from ordinary and container capacity |
| `toolCapacity`, `toolMaxRunning` | Node budget and concurrency for tool jobs; an environment larger than the budget can never be claimed |
| `capacity`, `maxRunning` | Used by regular Runner jobs such as ACP workers |
| `retentionMs` | Retention for settled tool jobs, events, and idempotency keys |
| `leaseMs`, `pollMs` | Lease and poll interval for tool jobs |

Full fields are in [Runner configuration](runner.en.md#configuration-fields), [container environments](runner.en.md#container-engine-and-environments), and [tool capacity](runner.en.md#tool-job-resources).

## Configuration examples

<a id="local-service"></a>

### Run a sum service locally

No YAML is needed: Runner uses the default SQLite in-memory database and default capacity, and the service is defined by factory options. The `sum` and `service` below come from the [quick start](../function/tools-runner.en.md#service-example).

```ts
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

await reldb.init({ type: 'sqlite', database: ':memory:' })
await runner.init({ nodeId: 'sum-demo' }) // executor defaults to true
const service = toolsRunner.createService({
  id: 'sum-demo',
  runner,
  createTools: () => ({ tools: [sum] }),
  enabled: { tools: ['sum'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'sum',
})
```

`catalog()` should list `sum`, and `invoke({ name: 'sum', input: { a: 2, b: 3 } })` returns `5`. If RelDB or Runner is not initialized, service creation fails; correct the reported error.

<a id="job-environments"></a>

### Enable document, web, and video tools for the agent workbench

**Runner configuration** (`config/_runner.yml`, execution node):

```yaml schema=@h-ai/runner:RunnerConfigSchema
nodeId: agent-worker-1
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: docs-offline
    image: sha256:0000000000000000000000000000000000000000000000000000000000000000
    capabilities: [documents.extract, documents.generate, office.convert, office.recalculate, ocr.recognize]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: preview-offline
    image: sha256:1111111111111111111111111111111111111111111111111111111111111111
    capabilities: [preview.build]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: web-internal
    image: sha256:2222222222222222222222222222222222222222222222222222222222222222
    capabilities: [web.capture, browser.navigate, video.render]
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 2, memoryMiB: 1024, pids: 256, scratchMiB: 256 }
```

Replace the image placeholders with local IDs. API nodes use the same `environments` with `executor: false`.

**Agent application configuration** (`config/_agent.yml`):

```yaml
workbench:
  tools: ${HAI_AGENT_WORKBENCH_TOOLS:true}
  selection:
    groups: [documents, web, video]
  environments:
    documents: docs-offline
    office: docs-offline
    ocr: docs-offline
    preview: preview-offline
    web: web-internal
    browser: web-internal
    video: web-internal
  browserProxy: ${HAI_AGENT_WORKBENCH_BROWSERPROXY}
```

`workbench.environments` values must match Runner `environments[].id`. Networked tools need `HAI_AGENT_WORKBENCH_BROWSERPROXY` (`http://IPv4:port`).

**Factory wiring** (application code): `workbench`, `allowed`, and `files` come from the application configuration and file access; the full wiring is in the [workbench scenario](../function/tools-runner.en.md#agent-workbench).

```ts
import { toolsRunner } from '@h-ai/tools-runner'

const service = toolsRunner.createService({
  id: 'agent',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: workbench.environments,
    browserProxy: workbench.browserProxy,
  }),
  enabled: () => workbench.selection,
  authorize: ({ context, name }) => allowed(context, name),
  runTimeoutMs: 1_200_000,
})
```

**How to verify**: `catalog({ scope })` should list the selected tools (for example `documents_extract`, `preview_build`, `web_capture`). After submitting `documents_extract`, the status should move `queued → running → succeeded` and `output` should contain the text. If a tool is missing, check in order: `workbench.selection`, whether the `environments` keys match, whether the Runner environment capability contains the operation, and whether networked jobs have a proxy.

### Production with multiple nodes

- API nodes: `executor: false`, submit and query only; they still need the same `environments` as execution nodes (submission validates resources and computes the environment hash).
- Execution nodes: `executor: true`, with a container engine and images; `nodeId` unique and stable.
- All nodes: the same RelDB; the same service `id`, `enabled`, `authorize`, and `runTimeoutMs`.
- Size `toolCapacity` for "environment resources × expected parallelism"; an environment larger than the budget means its jobs never run.
- Shutdown order: `service.close()` → `runner.close()` → `reldb.close()`.

## Apply and verify

1. Restart the process that runs Runner and confirm `runner.init` succeeds and `runner.isExecutor` matches the role.
2. Recreate the service and confirm `createService` succeeds; on failure, fix the arguments or the registration conflict using `HaiToolsError`.
3. Call `catalog()` to confirm the enabled tools appear; at startup, check each job environment with `runner.environment(id)`.
4. Submit one real tool call and confirm a terminal state. A job stuck in `queued` usually means an environment capability or capacity mismatch; an execution failure is in the `tool-error` event and Runner logs.
5. With multiple API nodes, call `find` for the same idempotency key on two nodes and confirm they return the same receipt.
