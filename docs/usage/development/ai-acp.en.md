# ACP and Agent workspaces

Start with an order assistant that answers questions about a published cancellation policy. Use ACP sessions when it needs tenant documents, a reporting tool, or an ongoing task. Give each execution a defined scope for files, tools, and permissions. For ordinary model requests and policy publication, see [models, streaming, and retrieval](ai.en.md).

<a id="managed-submission"></a>

## Submit a conversation task you can recover

On the server, initialize RelDB and Runner, then pass Runner to `ai.init(config, { runner })`. Check `success` after each step. Register the example's `orders-assistant` and its execution environment. API and execution nodes share the same environment definitions and database. An HTTP-only node can set Runner's `executor: false`.

Run this code on the server. Get `tenantId` and `userId` from the authenticated session and keep stable request keys for the session and turn. This assistant uses only the published policy it can access. Configure app policies separately for private documents, tools, and projects.

```ts
import { ai } from '@h-ai/ai'

export async function submitPolicyReview(
  identity: { tenantId: string, userId: string },
  sessionKey: string,
  turnKey: string,
) {
  const scoped = ai.acp.scoped(identity)
  // Open a recoverable session under the verified identity. Save sessionKey to retry the same creation.
  const opened = await scoped.sessions.create(
    { agentId: 'orders-assistant', execution: { mode: 'auto' } },
    { idempotencyKey: sessionKey },
  )
  if (!opened.success)
    return opened

  const session = opened.data
  // Save turnKey for this turn. Success confirms acceptance. Read the task separately for its result.
  const accepted = await session.submit({
    prompt: 'Summarize the published order cancellation policy.',
    idempotencyKey: turnKey,
  })
  if (!accepted.success)
    return accepted

  return { success: true, data: { sessionId: session.id, taskId: accepted.data.taskId } } as const
}
```

If you have the task ID, keep the latest processed event sequence and resume reading the same task. If you lose the turn's receipt, find it with the original session ID and turn key. Read `session.id` and persist the business session ID before submitting the turn. Another API node can run the following function.

```ts
import { ai } from '@h-ai/ai'

export async function recoverEvents(
  identity: { tenantId: string, userId: string },
  sessionId: string,
  turnKey: string,
  lastSequence: number,
) {
  const scoped = ai.acp.scoped(identity)
  // Find the task using the original session and turn key. A successful null means no task was found yet.
  const receipt = await scoped.tasks.findSubmission(sessionId, turnKey)
  if (!receipt.success || !receipt.data)
    return receipt
  // Read the next page after the last processed event sequence.
  return scoped.tasks.events(receipt.data.taskId, lastSequence, 50)
}
```

Refresh the page and continue reading. Only an explicit call to `scoped.tasks.cancel(taskId)` requests a stop. Check the final state and any business side effects afterward. On shutdown, drain requests before closing AI, Runner, and the underlying modules. [ACP sessions and tasks](../function/ai.en.md) · [Execution state and retention](../function/runner.en.md)

<a id="agent-workspace"></a>

## Define access to documents, files, and tools

| What the task needs | Execution |
| --- | --- |
| Explain the same public policy to multiple operators | Use `shared` only for agents and requests eligible for sharing |
| Run multiple routine tasks for the same user | `user` reuses a worker by user and launch settings |
| Write to a workspace or run an isolated project task | `task` uses a dedicated worker and explicitly authorized workspace and tools |
| Let the framework apply deployment rules | Use `auto` and preview the resulting mode with `scoped.plan(input)` |

Use this in the server's plan preview endpoint. Resolve `workspaceId` from the workspaces the current user may use and show the selected plan on success.

```ts
import { ai } from '@h-ai/ai'

export function previewPolicyTask(
  identity: { tenantId: string, userId: string },
  workspaceId: string,
) {
  // Preview the actual workspace and mode. Planning creates no task and submission still requires authorization.
  return ai.acp.scoped(identity).plan({
    agentId: 'orders-assistant',
    workspaceId,
    execution: { mode: 'task' },
  })
}
```

A trusted service registers workspaces and checks the requester in `acpPolicy.allowWorkspace`. Register a separate directory or volume per user. Create session worktrees to keep changes separate when needed. The execution environment isolates processes and networking. For project access, verify the project ACL before obtaining a registered Git snapshot and save the changes through the authorized publication callback. Confirm the target and changes with the user before publishing a remote branch.

Operators and agents can generate reports through the same `toolsRunner.createService()` instance. The service reuses Runner jobs and Storage, and the UI reads receipts and artifact references. Check access to the user, task, tool, and order on each invocation. Serve artifacts through authorized file routes. [Agent workspace files, artifacts, and tools](../function/agent.en.md#assets-and-tools) · [Tools Runner API](../function/tools-runner.en.md)

<a id="managed-acp-interactions"></a>

## Show controls based on events you receive

Process tools, plans, and permission requests in order from `tasks.events`. When the host uses the default text delivery, the same event page also includes text fragments. Display slash commands and settings the agent advertises. Answer approvals through the current subject's `scoped.approvals.respond`. With `interactiveElicitation` enabled, answer forms and URL requests through `scoped.elicitations.respond`. Accepting the URL consents to opening it. Wait for a separate completion event to confirm the external step. Terminal output comes from the host's `acpPolicy.readTerminal`, which looks up output by subject, session, and terminal ID.

Display a `delivery: "memory"` request only if the reply can reach the original process. Clear sensitive inputs on submission. Request a fresh form when delivery is uncertain.

<a id="resume-response-text"></a>

### Recover response text after a disconnect

Managed ACP uses [Runner event delivery](../function/runner.en.md#event-delivery). In `external` mode, text, thoughts, plans, tools, interaction notices and artifact references use one ordered source stream. Text goes to `eventSink` and skips `acpPolicy.publishText`. The framework retains `ready`, sessions, permissions, private answers, artifact bodies and results. Authorize the managed receipt and use its `taskId`. A business job ID or a shared Worker scope cannot establish user access. [Managed ACP event delivery and replay](../function/ai.en.md#acp-event-storage)

Once you have a managed task receipt, resume durable control events with Runner's `sequence`. When the host sets `acpPolicy.publishText`, a separate callback receives text fragments ordered by their own `sequence` within each execution generation. The client tracks both cursors for the current receipt and generation.

Hai Agent uses Redis Streams for text replay. On reconnect, EventSource sends `Last-Event-ID` and the server replays fragments that are still available. On `reset`, wait for the final reply in RelDB and replace the partial text with the archived reply. A transient read error lets the server retry while preserving the text already shown. [Workspace SSE](../function/agent.en.md#acp-workspace) · [Text replay example](../function/cache.en.md#redis-replay)

<a id="managed-tool-display"></a>

### Show authorized tool results

A trusted host can implement `acpPolicy.openToolDisplay` and call `publish(tool, content)` in an authorized, dedicated text turn. Check the tool, turn, and arguments, then wait for the write before replying to the tool call. Display events enter the same task in sequence. Release references when the turn closes. [Workspace controls and receipts](../function/agent.en.md#acp-workspace)

<a id="nested-rootless-podman"></a>

## Provide a dedicated test engine for an authorized project task

Prepare a Linux Rootless Podman worker with supported cgroup v2, crun, and dedicated task storage for single-turn Codex tasks. Build the dedicated image from the framework repository root.

```bash
# Build the pinned recipe from the framework repository and register the returned imageId.
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
```

Register the same environment and pinned image on API and execution nodes. Use `podmanStorageSlots` with separately mounted ext4 or XFS filesystems. Restrict tenant, user, agent, environment, and project in `acpPolicy.allowNestedPodman`. The task explicitly chooses `task` isolation, the registered environment, and workspace permissions. Verify startup probes, remaining capacity, cancellation cleanup, and file reclamation. Reconcile an `unknown` execution from its original node. [Runner container configuration](../configuration/runner.en.md#runner-container) · [Images and test prerequisites](../../../packages/ai/models/agents/README.md)

The `podman` variant includes the Docker CLI and Compose plugin. `docker compose` connects to the task's dedicated Podman engine over a Unix socket. To return a receipt immediately, call `sessions.create(request, { singleTurn: true, idempotencyKey })` with `request.execution.mode` set to `task`, then call `session.submit(request)` with a turn idempotency key. Follow the receipt through `tasks.events` and `tasks.get`. The parent execution releases the container when the turn ends. [Two-worker Compose deployment and data flow](../../../apps/agent/deploy/README.en.md)

<a id="agent-compatibility"></a>

## Verify handshake and controls for your chosen agent

| Integration | Configuration | What to verify |
| --- | --- | --- |
| Codex | `adapter: codex` with a model endpoint that supports Responses | Sessions, approvals, and actual file changes |
| DeepSeek Harness | `adapter: deepseek-harness` with explicit model capabilities and a Chat gateway | Session resume and approvals. Validate read-only constraints before using shared mode |
| Goose | `adapter: goose` over managed stdio, or connect a registered HTTP or WebSocket service | Remote transport, authentication, tools, and resume |
| Other ACP v1 agents | For local `embedded` + `adapter: generic`, use provider-documented `command` and `args`. For remote use choose the appropriate `custom-service` | Negotiated capabilities, session lifecycle, and the events your UI needs |

Use a pinned image from the image manifest. Test connection, model responses, tools, and approval separately in an isolated test project. UI event playback exercises layout, refresh, and interaction receipts. For the chosen deployment agent and model, verify command discovery, forms, diffs, terminal output, and cancellation directly. [Pinned images and tests](../../../packages/ai/models/agents/README.md) · [Native ACP tests](../../../packages/ai/tests/ai-acp-native.e2e.test.ts) · [Workspace browser tests](../../../apps/agent/e2e/acp-interactions.spec.ts)
