# @h-ai/runner API Reference

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/runner.en.md) · [Data structures](../data/runner.en.md)

[Submit a report](#tasks) · [Remove manually retained records](#stored-inputs) · [Check drain progress by generation](#drain) · [Reconcile an unknown job](#reconciliation)

Runner provides a durable job queue for Node.js services. Submitting a job returns an execution ID. A background handler claims the job and records progress and results. Callers can disconnect and resume with the original execution ID or idempotency key. A single process can run trusted TypeScript or JavaScript handlers directly. Configure container environments for jobs that need process isolation.

This repository already wires Runner in a few real places: `@h-ai/ai` uses it for ACP sessions, the control messages inside a session, and MCP tool jobs, and `@h-ai/tools-runner` uses it for business tool calls. The sections below start from those cases instead of inventing a demo business.

Start by [submitting and executing a report in one process](#quick-start). Then reuse the same handler with [separate API and execution nodes](#two-node-example). To see when `parentId`, `capacityClass`, or `warmPool` applies, read [the five job shapes used in this repository](#task-kinds).

Independent root submissions use 16 subject-based partitions. Capacity boundaries, child tasks, reuse and external events retain shared coordination. Match queue limits and drain old writers before upgrading.

Absolute timestamps in execution receipts, events, external deliveries, heartbeats and statistics use `YYYY-MM-DDTHH:mm:ss.SSSZ`. PostgreSQL and SQLite store UTC text. MySQL columns retain milliseconds. Initialization rejects incompatible tables and never converts existing data.

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js | Runs the server API, handlers, and container streams | All nodes. Supported releases start at 22.23.4, 24.22.1, and 26.12.1 in their respective major versions | Install and import Runner in your Node.js app |
| `@h-ai/reldb` | Stores jobs, events, and execution ownership | All nodes. Use SQLite in a single process or connect separate processes to the same PostgreSQL or MySQL database | Initialize RelDB before Runner. Confirm Runner has shut down before closing RelDB |
| Podman or Docker | Runs container processes with resource limits | Execution nodes that run containers. The host needs Linux cgroup v2 and support for CPU, memory, and process limits | Prepare the engine and fixed images, then register the execution environments |

Runner installs `@h-ai/core` as a dependency. Pass a configuration object directly, or use Core in the host to read YAML. The host authenticates each caller and checks the permissions for the job. [Configuration entry](../configuration/runner.en.md#configuration-entry)

<a id="quick-start-example"></a>

## Quick start

Use one Node.js process to submit and run a monthly report. The program prints a queue receipt first, followed by the report result and one progress event. It uses in-memory SQLite, so you can run it without starting a database server.

#### 1. Install the dependencies

Install both packages in your Node.js project. Save the example files in that same directory.

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

#### 2. Write the report handler

Save this file as `report.mjs`. The submission side uses `reportKind` to identify the job. The execution side uses the same value to register `buildReport`. The handler returns a fixed row count for the example report.

```js
export const reportKind = 'report.v1'

/** @type {import('@h-ai/runner').RunnerHandler} */
export const buildReport = async (input, context) => {
  // The input is the payload from runner.submit. Invalid input makes the job fail.
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.month !== 'string')
    throw new TypeError('Expected a report month')

  // Save a durable progress event for this job. The submission side reads it with runner.events.
  const recorded = await context.emit({ phase: 'reading' })
  if (!recorded.success)
    throw new Error(recorded.error.message)

  // The returned JSON becomes the job output. Read it with runner.get after the job succeeds.
  return { month: input.month, rows: 120 }
}
```

#### 3. Submit a job and read its result

Save this file as `report-demo.mjs`. It combines the two roles in one process, registers the handler, and submits the November 2026 report.

```js
import { setTimeout as delay } from 'node:timers/promises'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { buildReport, reportKind } from './report.mjs'

// RelDB stores the jobs and events. First open an in-memory database private to this process.
const database = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!database.success)
  throw new Error(database.error.message)

try {
  // Start Runner and prepare its tables. executor defaults to true, so this process can claim jobs.
  const started = await runner.init({ nodeId: 'report-local' })
  if (!started.success)
    throw new Error(started.error.message)

  // Register the handler under the kind used at submission. Submit work of this kind once registration succeeds.
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)

  // Simulate an authenticated user. A real service takes both fields from the trusted login identity.
  const scope = { tenantId: 'demo', userId: 'alice' }
  // The idempotencyKey identifies this monthly report. Retrying with the same scope, kind, and payload returns the same ID.
  const submitted = await runner.submit({
    scope,
    kind: reportKind,
    idempotencyKey: 'report-2026-11',
    input: { month: '2026-11' },
  })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // Use the receipt's id to check the job later. queued means the job is saved and waiting to be claimed.
  const { id, status } = submitted.data
  process.stdout.write(JSON.stringify({ id, status }) + '\n')

  const deadline = Date.now() + 5_000
  for (;;) {
    // Read the state using the original scope and receipt ID. success confirms the read. status is the job's state.
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    if (task.data.status === 'succeeded') {
      // Read the first page after sequence 0. This handler emits one event, with sequence 1.
      const events = await runner.events(scope, id, 0, 20)
      if (!events.success)
        throw new Error(events.error.message)
      process.stdout.write(JSON.stringify({
        id,
        status: task.data.status,
        output: task.data.output,
        events: events.data.map(({ sequence, data }) => ({ sequence, data })),
      }) + '\n')
      break
    }

    // Keep waiting while the job is queued or running. Other states end the wait and report the failure or status.
    if (task.data.status !== 'queued' && task.data.status !== 'running')
      throw new Error(task.data.failure ?? task.data.status)
    if (Date.now() >= deadline)
      throw new Error('Timed out waiting for the report')
    await delay(50)
  }
}
finally {
  // Shutdown stops claims, unregisters handlers, and cleans up local executions. Close the database after cleanup is confirmed.
  const closed = await runner.close()
  if (!closed.success) {
    process.stderr.write(closed.error.message + '\n')
    process.exitCode = 1
  }
  else {
    const released = await reldb.close()
    if (!released.success) {
      process.stderr.write(released.error.message + '\n')
      process.exitCode = 1
    }
  }
}
```

#### 4. Run the example and check the output

```sh
node report-demo.mjs
```

The startup logs are followed by these two lines. Both show the same 64-character hexadecimal ID. The second line's `output` comes from the handler's return value. The event with sequence 1 comes from `context.emit`.

```text
{"id":"<ID>","status":"queued"}
{"id":"<ID>","status":"succeeded","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

The in-memory database closes when the example exits. Use a shared database to let another process claim the job or to read results after restarting the API process. [Two-node example](#two-node-example)

<a id="runner-operations"></a>

## API Reference

Look up Runner by the eight capabilities below. Each one starts with the problem it solves and when to use it, then lists interfaces and fields, and ends with a scenario you can follow. Skip the sections you do not need.

| # | Capability | Problem it solves | Main entry points | Used in this repository | Section |
| --- | --- | --- | --- | --- | --- |
| 1 | Start a node, register handlers, shut down | Decide whether a process only submits or also executes, and which jobs it can run | `runner.init`, `runner.register`, `runner.close` | The agent application's API and execution instances | [Node and handlers](#nodes) |
| 2 | Submit a job and keep the receipt | Persist work and get an execution ID you can query at any time | `runner.submit` | Monthly reports, ACP session workers, tool calls | [Submit and receipts](#tasks) |
| 3 | Read status and events, cancel | Resume after a disconnect; withdraw work that has not finished | `get`, `events`, `find`, `cancel` | Reconnecting after a drop, cancelling a report preview | [Same section](#tasks) |
| 4 | Choose the job shape | Decide whether a job must return to a process and which capacity it uses | `parentId`, `capacityClass` | Session messages (control children), document tools (tool jobs) | [Five job shapes](#task-kinds) |
| 5 | Pick the right deduplication key | Retries must not create duplicate jobs; one business object should reuse its execution | `idempotencyKey`, `reuseKey` | Tool call deduplication, ACP session reuse | [`idempotencyKey` vs `reuseKey`](#keys) |
| 6 | Run in a container | Run a command in a pinned image and read streams, artifacts, and the workspace | `environmentId`, `context.start`, `child.*` | ACP agents, MCP document tools | [Container execution](#containers) |
| 7 | Prewarm frequent tools | Remove the cold start from every call | `registerWarmPool`, `warmPool` | MCP tool services | [Warm pools](#warm-pool) |
| 8 | Reconcile unknown jobs | Release capacity after cleanup is verified | `reconcileUnknown` | Operations handling `unknown` | [Reconcile unknown jobs](#reconciliation) |

Names in the examples (`report.v1`, `alpine-offline`, and so on) come from this page or the configuration page; no extra business background is assumed. Real integrations cite the source file so you can verify them.

<a id="nodes"></a>

### Start nodes and register handlers

Every process must start Runner before it can submit or query; processes that only submit and query do not need handlers. One process can submit and execute. To scale the two roles independently, set `executor: false` in the request-handling process. The execution process registers handlers and claims jobs. Each execution node requires a unique `nodeId` that stays stable across restarts so operators can reconcile unsettled jobs.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.create()` | Create another instance with an independent lifecycle in the same process, for example to manage an API role and an execution role separately | No arguments. Shares the RelDB connection already initialized by the process, just like the default `runner` | `RunnerFunctions`. Call `init` to start it | `const api = runner.create()` |
| `RunnerConfigSchema.safeParse(input)` | Validate the settings read by the host | Configuration object supplied by YAML or application code | Zod result. Success data includes defaults. On failure, `error.issues` identifies the fields | `RunnerConfigSchema.safeParse({ nodeId: 'reports-api' })` |
| `runner.init(config, options?)` | Initialize the durable tables and start a node | Supply `options.eventSink` for [host delivery](#event-delivery). `config: RunnerConfigInput`. `nodeId` is required and `executor` defaults to `true`. [Configuration fields](../configuration/runner.en.md#configuration-fields) | `Promise<HaiResult<void>>`. Configuration, database, or duplicate startup errors stop initialization | `await runner.init({ nodeId: 'reports-api', executor: false })` |
| `runner.isExecutor` | Check whether the instance is active in the execution role | Read-only property | `boolean`. Returns `false` before initialization, during shutdown, or on API-only nodes | `const canExecute = runner.isExecutor` |
| `runner.register(kind, handler, options?)` | Bind a job kind to a trusted handler | `kind` is a 1–100 character identifier. `handler(input, context)` validates the input and returns JSON asynchronously | `HaiResult<() => void>`. Registering the same kind twice on one instance returns `CONFLICT`, and an instance holds at most 100 kinds. API-only nodes skip execution and retain any explicit `options.events` route. | `runner.register('report.v1', async input => input)` |
| `runner.eventMode(kind)` | Check event storage and replay for new submissions | `kind: string` is the required job kind used at registration | Returns `internal` for built-in storage, `external` for host storage with source replay, or `projection` for host projections only. Accepted jobs keep their original mode | `runner.eventMode('report.v1')` |
| `runner.close()` | Stop claiming, cancel the node's running jobs, and wait for cleanup | No arguments. `closeTimeoutMs` controls the shutdown deadline | `Promise<HaiResult<void>>`. Retries temporary failures when writing final states. Returns `CLEANUP_UNCONFIRMED` if local cleanup or outstanding finalization cannot be confirmed within the deadline. Keep the database open to retry shutdown or reconcile `unknown` jobs | `await runner.close()` |

After local work drains, a failed heartbeat removal logs the `nodeId`, error code and trace ID. The old heartbeat expires naturally. Handle unconfirmed resource cleanup separately through `CLEANUP_UNCONFIRMED`.

##### Handler context fields

The second argument of `handler(input, context)` describes this execution. `emit` is in [Submit jobs](#tasks) and `start` is in [Container execution](#containers); the remaining fields are below.

| Field | Type and meaning |
| --- | --- |
| `context.id` | Execution ID, equal to the receipt `id`. Use it for status queries and cancellation |
| `context.executionToken` | Use this execution token to isolate private artifacts and progress caches. Recreating an ID changes its token. Always check permissions separately. |
| `context.scope` | The trusted scope from submission. A handler can use it directly to check data ownership |
| `context.owner` | `{ nodeId, generation }` of the current executor and its start generation. `generation` changes after a restart |
| `context.parentId` | Present for control child jobs only; the parent's execution ID |
| `context.locale` | Language tag saved at first submission. `undefined` when the submission omitted it, and the host picks the default language |
| `context.externalEvents` | True when outgoing events for this execution go to the host. |
| `context.maxResultBytes` | JSON byte budget for the return value, currently 512 KiB (524288 bytes). Exceeding it ends the job as `handler-failed` |
| `context.signal` | Abort signal fired on cancellation, timeout, or lease loss. Slow queries and I/O should honor it |

API-only nodes may call `register` as part of the same startup routine, but handlers execute only on execution nodes.

<a id="two-node-example"></a>

#### Scenario: Submit and execute jobs in separate processes

Use two terminals to simulate separate deployments. The API node submits jobs to PostgreSQL and reads their state. The execution node polls the same database, claims `report.v1`, calls the report handler, and writes back its output and events. The processes exchange jobs through the database.

| Node | How it runs | Responsibilities |
| --- | --- | --- |
| API node `report-api` | One command per request, with `executor: false` | `submit` saves the job and returns its execution ID. A separate `status` command uses the same scope and ID to call `get` and `events` |
| Execution node `report-worker` | Long-running process, with `executor: true` | Registers `report.v1` using `register`, claims the job from the shared database, and runs the handler |

A job goes through these three steps. The arrows show how each process uses the shared database.

```text
API submit → PostgreSQL   Save the report request and return its ID
Worker     ↔ PostgreSQL   Claim the job and write progress and output
API status ← PostgreSQL   Read progress and output using the original scope and ID
```

**1. Prepare the shared database.** Open both terminals in the quick start project directory. Reuse its dependencies and `report.mjs`. Prepare a reachable PostgreSQL database. The database role needs permission to create tables and indexes and read and write records in the target schema. Save the actual connection settings in `.env.local` and exclude this file from version control. For separate machines, use a reachable database address and point both processes to the same database and schema.

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=runner_demo
PGUSER=runner_demo
PGPASSWORD=your-database-password
```

Save `report-db.mjs`. Both scripts open the database with these settings. At shutdown, wait for Runner to stop claiming jobs and confirm local cleanup before releasing the database connection.

```js
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

export async function openReportDatabase() {
  // Read the connection settings from the environment file shared by both processes.
  const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env
  if (!PGHOST || !PGDATABASE || !PGUSER)
    throw new Error('Set PGHOST, PGDATABASE and PGUSER before starting')

  // RelDB verifies the connection. A connection failure prevents either script from calling runner.init.
  const opened = await reldb.init({
    type: 'postgresql',
    host: PGHOST,
    port: Number(PGPORT ?? '5432'),
    database: PGDATABASE,
    user: PGUSER,
    password: PGPASSWORD,
  })
  if (!opened.success)
    throw new Error(opened.error.message)
}

export async function closeReportNode() {
  // If cleanup is unconfirmed, keep RelDB open so the caller can report the error and retry.
  const stopped = await runner.close()
  if (!stopped.success)
    return stopped

  // Runner has stopped using the database. Report any database shutdown error.
  const released = await reldb.close()
  if (!released.success)
    throw new Error(released.error.message)
  return stopped
}
```

**2. Save the execution script as `report-worker.mjs`.** It needs the job kind and handler. Once the command prints `report-worker ready for report.v1`, it can claim jobs submitted from the other terminal.

```js
import { setTimeout as delay } from 'node:timers/promises'
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { buildReport, reportKind } from './report.mjs'

await openReportDatabase()
let stopping = false
const requestStop = () => { stopping = true }
process.on('SIGINT', requestStop)
process.on('SIGTERM', requestStop)

try {
  // Use a stable ID for this execution node. Only register the handler and print ready after startup succeeds.
  const started = await runner.init({ nodeId: 'report-worker', executor: true })
  if (!started.success)
    throw new Error(started.error.message)

  // Jobs whose kind matches report.v1 are routed to this handler.
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)
  process.stdout.write('report-worker ready for report.v1\n')

  for (;;) {
    // Runner's poll timer does not keep Node.js running. Use a regular timer to keep this standalone process alive.
    while (!stopping)
      await delay(100)

    // Ctrl+C or SIGTERM starts shutdown. If cleanup is unconfirmed, keep the process and database open and wait for another signal.
    stopping = false
    const closed = await closeReportNode()
    if (closed.success)
      break
    process.stderr.write(closed.error.message + '\n')
  }
}
catch (error) {
  // Attempt cleanup after a startup or execution error, then propagate the original error to Node.js.
  const closed = await closeReportNode()
  if (!closed.success)
    process.stderr.write(closed.error.message + '\n')
  throw error
}
finally {
  process.off('SIGINT', requestStop)
  process.off('SIGTERM', requestStop)
}
```

**3. Save the submission script as `report-api.mjs`.** The `submit` command writes a monthly report job to the shared database and exits. The `status <ID>` command opens a new process to query it. Both commands use the same sample `scope`.

```js
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { reportKind } from './report.mjs'

const [command, id = ''] = process.argv.slice(2)
if (command !== 'submit' && (command !== 'status' || !id))
  throw new Error('Usage: report-api.mjs submit | status <ID>')

await openReportDatabase()
try {
  // Enable only submission and query APIs. This process does not claim jobs.
  const started = await runner.init({ nodeId: 'report-api', executor: false })
  if (!started.success)
    throw new Error(started.error.message)

  const scope = { tenantId: 'demo', userId: 'alice' }
  if (command === 'submit') {
    // The execution node matches the kind from reportKind. Running the same command again returns the same ID.
    const submitted = await runner.submit({
      scope,
      kind: reportKind,
      idempotencyKey: 'report-2026-11',
      input: { month: '2026-11' },
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
  }
  else {
    // Read the state using the original scope and the ID passed on the command line. Check status once the read succeeds.
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    // Read the job's durable events. The list is empty while the job is queued.
    const events = await runner.events(scope, id, 0, 20)
    if (!events.success)
      throw new Error(events.error.message)
    process.stdout.write(JSON.stringify({
      id,
      status: task.data.status,
      owner: task.data.owner?.nodeId,
      output: task.data.output,
      failure: task.data.failure,
      events: events.data.map(({ sequence, data }) => ({ sequence, data })),
    }) + '\n')
  }
}
finally {
  // Close this API process's Runner and RelDB. Submitted jobs remain in the shared database.
  const closed = await closeReportNode()
  if (!closed.success)
    throw new Error(closed.error.message)
}
```

**4. Follow the job from submission to result.** With a fresh database, leave the execution node stopped. Submit the job in terminal A and copy the receipt's `id`. Replace `<ID>` in the remaining commands with that value.

```sh
node --env-file=.env.local report-api.mjs submit
node --env-file=.env.local report-api.mjs status "<ID>"
```

The submit command prints `{"id":"<ID>","status":"queued"}`. After it exits, the status command still returns `queued` and `events: []`. The job is saved in PostgreSQL and waiting to be claimed.

Start the execution node in terminal B and leave it running.

```sh
node --env-file=.env.local report-worker.mjs
```

After `report-worker ready for report.v1` appears, query the same ID from terminal A. If you see `queued` or `running`, repeat the query after a short wait.

```sh
node --env-file=.env.local report-api.mjs status "<ID>"
```

```text
{"id":"<ID>","status":"succeeded","owner":"report-worker","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

The `owner` field confirms that the node in terminal B ran the report. Running `submit` again returns the original ID and current state. Once the job succeeds, press Ctrl+C in terminal B and run the same status command in terminal A. The result is still available. On shutdown, Runner signals any handlers still running on that execution node to cancel. If the job stays queued, check that both processes use the same database and schema, that the execution node is ready, and that its registered kind matches the submitted `kind`.

Map the commands to `POST /reports` and `GET /reports/{id}` to integrate with a web API. In the create route, derive `scope` from the authenticated caller, pass the requested report month in `input`, and return HTTP 202 with `{ id, status }` after submission succeeds. In the query route, derive `scope` from the current authenticated caller and use the path `id` to read status and events. The same long-running execution script claims jobs through PostgreSQL.

<a id="event-delivery"></a>

### Store outgoing events in the host

`internal` writes to `hai_runner_events` by default. Upgrade all nodes and initialize the shared RelDB first. For `external`, inject a trusted `RunnerEventSink` with matching `id`, `kinds` and replay support on API and Worker nodes. The ID names a durable target and protocol version using 1–100 letters, digits, underscores, dots or hyphens. The application implements `archive` below. Call `runner.close()` on shutdown.

```ts
import type { RunnerEventSink } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

async function start(nodeId: string, executor: boolean, archive: Pick<RunnerEventSink, 'publish' | 'read'>) {
  const eventSink: RunnerEventSink = {
    id: 'reports.v1',
    kinds: ['report.v1'],
    publish: (event, signal) => archive.publish(event, signal),
    read: archive.read?.bind(archive),
  }
  const started = await runner.init({ nodeId, executor, eventStorage: { mode: 'external' } }, { eventSink })
  if (!started.success || !executor)
    return started
  const registered = runner.register('report.v1', async (_, context) => {
    const sent = await context.emit({ type: 'progress', step: 1 })
    return { recorded: sent.success }
  })
  if (!registered.success)
    await runner.close()
  return registered
}
```

- **Routing**. List custom jobs in `kinds` or override the list on both nodes with `runner.register(kind, handler, { events: 'external' })` or `{ events: 'internal' }`. `runner.eventMode(kind)` describes new submissions. `context.externalEvents` describes the current execution. `context.emit(data, { internal: true })` keeps an internal record outside the external source sequence. Never authorize by `type`. Submission pins the route. An incompatible worker fails with reason `event-storage`. On rollback retain the port, job declarations and replay support until existing records expire.
- **Commit**. `publish(event, signal)` receives a `RunnerDelivery` with `scope`, `kind`, `executionId`, `executionToken`, `generation`, `sequence` starting at 1, `type`, `createdAt` and `data`. Check identity and generation. Atomically store the deduplication record and product projection keyed by execution instance and source sequence. Return `committed` after durable commit or verification of an identical record, `retry` for a temporary failure or `conflict` for different content at the same key. Delivery is at least once. Product cursors are independent. Send only authorized data. The host manages retention, deletion and access.
- **Read**. `read(request, signal)` returns `{ items, minRetainedSequence }` for the authorized scope, job and instance. Return contiguous records with `after < sequence <= through` up to `limit`. The confirmed watermark is `through`. If everything expired, return its successor as the minimum. `eventsPage` rejects gaps and mismatched ownership. Rebuild snapshots on cursor expiry. Omit `read` for `projection` mode. In that mode `events/eventsPage` report an error and clients resume through the host.
- **Recovery**. `emit` checks lease, parent and quotas, commits a single pending slot and publishes outside the database lock. Allow 5 seconds per attempt, about 60 seconds in the foreground and up to 32 queued calls per execution. Retries back off from 100 ms to 5 seconds. A restarted Worker delivers the pending record only. A conflict or 64 failed attempts suspends delivery and pending records prevent cleanup. `runner.eventStatus(scope, id)` returns `HaiResult<RunnerEventStatus>` with `mode`, `state`, `executionToken`, `latestSequence`, `pending` and `blocked`. Verify the host receipt before `runner.retryDelivery(scope, id, executionToken)`, which returns `HaiResult<void>`. Resuming leaves the job and its final state untouched.
- **Cost**. Monitor `runner.stats()` and `delivery.pending/bytes/blocked`. Backlog at `maxQueued` rejects new external jobs. `eventBytes` tracks cumulative usage. Confirmed external bodies occupy zero Runner event rows. Include host storage and acknowledgement time. The cross-process test `ai-acp-distributed.e2e.test.ts` reports rows, JSON bytes, elapsed time for six identical events and recovery time after a 30-second outage.

<a id="tasks"></a>

### Submit jobs, resume progress, and cancel

This section covers three things: handing work to Runner and keeping the receipt, reading on after a disconnect, and withdrawing work. Besides the business input, every submission makes two decisions ([job shape](#task-kinds) and [deduplication key](#keys)); read those two first, then come back to the interfaces.

Save the execution ID from the receipt with the business record. The receipt is the `RunnerExecution` returned by `submit`: `id` is the execution ID, `status` is the current state, `output` holds the result after success, and `failure` gives the failure reason. If the client disconnects, the server can recover the execution ID using the business idempotency key and read the status and events under the same scope.

<a id="task-kinds"></a>

#### Regular, parent, control child, container tool, and host tool jobs

`submit` creates an execution record for every accepted job, and `kind` chooses the handler. Beyond that, two questions decide the shape: whether the work must run in a specific process, and which capacity it should use. This repository already has three real integrations to compare against.

| Shape | Real example in this repository | Who submits, who runs it | Why this shape is required | Capacity used |
| --- | --- | --- | --- | --- |
| Regular job | Monthly report or export | An application service submits; any execution node with that `kind` can claim it | The work does not depend on one process | `capacity`, `maxRunning` |
| Parent job | An ACP session in `@h-ai/ai`: one `hai.acp.worker.v1` execution keeps the agent process, session connection, and tool grants alive ([implementation](../../../packages/ai/src/acp/ai-acp-platform.ts)) | The ACP platform submits it when the session starts; the node holding the connection runs it | The session connection exists only in the process that started it | Regular capacity; a long-lived session sets `runTimeoutMs` to the 86400000 maximum and holds one `maxRunning` slot for its whole life |
| Control child job | The next prompt or close request in the same session: `hai.acp.control.v1` with `parentId` pointing at the session execution | The API node submits; the parent's node and process generation run it | No other node has that session, so the message has nowhere to go | `maxControlRunning`, with a separate control count for `maxRunningPerScope` |
| Container tool job | Document conversion, OCR, web, and video tools in the agent workbench; MCP jobs in `@h-ai/ai` and container tools in `@h-ai/tools-runner` | Tool services submit with `capacityClass: 'tool'`; an execution node runs the pinned image | Batch document conversion must not crowd out reports, and tools need warm containers | `toolCapacity`, `toolMaxRunning`, and per-service `concurrency` |
| Host tool job | Node.js tools that run directly on the host, including tools that await a downstream container job | The tool service submits with `capacityClass: 'host-tool'` | Waiting for a tool result leaves regular and container tool slots available | `hostToolMaxRunning` and a separate count for `maxRunningPerScope` |

Control child jobs accept only a restricted set of fields: `scope`, `kind`, `input`, and `parentId`, optionally with `idempotencyKey`, `locale`, `queueTimeoutMs`, and `runTimeoutMs`. `nodeId`, `environmentId`, `resources`, `reuseKey`, and `concurrency` must be omitted, and `capacityClass` is omitted or `default`. Supplying any of them returns `INVALID`. The reason is direct: the job always runs on the parent's node, in the same process generation, and within the parent's capacity, so an explicit node, container, resource, or concurrency group would contradict that.

Three things that go wrong easily:

- **Do not submit process-bound work as a regular job.** An ACP message submitted as a regular job can land on any node, and that node has no session connection, so it can only fail or rebuild the session. The reverse is also true: do not set `parentId` for work without process affinity. A control child job is pinned to the parent's node and start generation, so it is cancelled with `failure: 'parent-ended'` when the parent ends or the node restarts.
- **Keep tool and regular capacity apart.** Sharing `maxRunning` lets one batch document conversion fill concurrency and leave reports queued. With separate budgets, `capacity` and `toolCapacity` fill independently.
- **`reuseKey` reuses an existing execution.** It finds an existing execution by "scope + `kind` + key" to deduplicate or reuse a result; the ACP platform uses it to avoid starting the same session twice. The shape still comes from `parentId` and `capacityClass`.

Decision order: needs to reach a running process → control child job; needs its own tool capacity → container tool or host tool job, depending on where it runs; only needs to reuse an accepted execution → regular submission with `reuseKey`; everything else → regular job.

Containers are a separate choice. Supply an `environmentId` when the job needs process isolation; both regular and tool jobs can use containers. To read progress or cancel an entire execution, use `get`, `events`, or `cancel` from the table below.

`@h-ai/tools-runner` wraps a business service around this: the application hands it a tool catalog and authorization, and it submits, queries, cancels, and projects receipts into business results. Tools bound to a container environment carry `environmentId` and `capacityClass: 'tool'`. Tools running directly on the host carry `capacityClass: 'host-tool'`. [Tools Runner guide](tools-runner.en.md)

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.submit(request)` | Durably accept a job | `request: RunnerSubmit`. `scope`, `kind`, and `input` are required | `Promise<HaiResult<RunnerExecution>>`. New jobs are `queued`, and retrying the same key returns the existing job's state. Invalid parameters return `INVALID`, the same key with different content or an unavailable parent returns `CONFLICT`, a full queue or exceeded resources return `CAPACITY`, and an unregistered environment returns `NOT_FOUND` | `await runner.submit({ scope, kind: 'report.v1', input: { month: '2026-11' } })` |
| `runner.find(scope, kind, key)` | Recover an execution using a business idempotency key | `scope: RunnerScope`, `kind: string`, and any idempotency key used for the execution, including aliases recorded through `reuseKey` | `Promise<HaiResult<RunnerExecution \| undefined>>`. No match can mean the record has yet to be created or has been pruned | `await runner.find(scope, 'report.v1', 'report-2026-11')` |
| `runner.get(scope, id)` | Read the current state and output | Original scope and the 64-character hexadecimal execution ID from the receipt | `Promise<HaiResult<RunnerExecution>>`. A missing record for this scope gives `NOT_FOUND` | `await runner.get(scope, id)` |
| `runner.getWithInput(scope, kind, id)` | Read the receipt and submitted input | Trusted scope, kind and execution ID | `Promise<HaiResult<{ execution: RunnerExecution, input: RunnerJson, executionToken: string }>>` | `await runner.getWithInput(scope, kind, id)` |
| `runner.listInputs(scope, kind, page)` | Page through inputs | `page: { limit: number, cursor?: string }`, 1–32 rows per page | `Promise<HaiResult<{ items: RunnerStoredInput[], nextCursor?: string }>>` | `await runner.listInputs(scope, kind, { limit: 16 })` |
| `runner.purge(scope, kind, target)` | Remove a settled, manually retained job | `target: { id: string, executionToken: string }` | `Promise<HaiResult<{ removed: boolean }>>` | `await runner.purge(scope, kind, { id, executionToken })` |
| `runner.eventStatus(scope, id)` | Check delivery status for an accepted job without reading event bodies | `scope: RunnerScope` comes from the authorized server identity. `id: string` is the execution ID | `Promise<HaiResult<RunnerEventStatus>>`. Returns the execution state, token, storage mode, last contiguous sequence, and pending and blocked flags | `await runner.eventStatus(scope, id)` |
| `runner.retryDelivery(scope, id, executionToken)` | Resume blocked delivery after the host verifies acceptance | Use the same scope and execution ID. Pass the verified `executionToken: string` from a successful `eventStatus` result | `Promise<HaiResult<void>>`. Reopens only the pending record. Returns `CONFLICT` if no matching blocked record exists | `await runner.retryDelivery(scope, id, executionToken)` |
| `runner.eventsPage(scope, id, after?, limit?, executionToken?)` | Resume after a disconnect | Save executionToken and the last sequence. On cursorExpired clear local state and restart at 0. | `Promise<HaiResult<RunnerEventPage>>` / `items, state, minRetainedSequence, latestSequence, cursorExpired, executionToken` | `await runner.eventsPage(scope, id, 1, 20)` |
| `runner.events(scope, id, after?, limit?)` | Continue reading persisted job events | Scope and execution ID. `after` is a nonnegative safe integer and defaults to `0`. Reads events after that sequence. `limit` defaults to `100` and accepts 1–100 | `Promise<HaiResult<RunnerEvent[]>>`. A successful empty page means no more events are currently available | `await runner.events(scope, id, 1, 20)` |
| `runner.cancel(scope, id, executionToken?)` | Save a cancellation request | Original scope and execution ID. Pass the optional `executionToken` observed at authorization to reject a replacement with `CONFLICT`. Omitting it targets the current execution | `Promise<HaiResult<RunnerExecution>>`. A queued job changes directly to `cancelled`, and a running job usually returns `cancelling` first. A settled job keeps its state and the call still succeeds. Cancelling a parent also stops its control child jobs: queued children become `cancelled`, running ones move to `cancelling` with reason `parent-ended` | `await runner.cancel(scope, id)` |
| `context.emit(data, options?)` | Save a progress event from a handler | `data: RunnerJson`. Up to 512 KiB (`maxEventBytes`) per event, subject to the event count and total persisted payload limit of 16 MiB per job | `Promise<HaiResult<void>>`. Successful writes are readable through `events` by sequence. An oversized individual event returns `EVENT_LIMIT`; a lost lease or exceeded deadline returns `LEASE_LOST`; an event count or cumulative payload limit returns `EVENT_LIMIT` | `await context.emit({ phase: 'reading' })` |

##### Submission fields

| Field | Requirements, defaults, and effect |
| --- | --- |
| `scope` | Required `{ tenantId, userId }`. Each ID is 1–200 characters. Derive it from the authenticated caller and check permissions on every query and cancellation |
| `kind` | Required, 1–100 letters, digits, underscores, periods, or hyphens. Execution nodes match this string against registered handlers |
| `input` | Required JSON. Use `null` for jobs with no business input. The entire submission and a successful business output each have a 512 KiB limit |
| `idempotencyKey` | Optional, 1–200 characters. Repeating the same request with the same scope, kind, and key returns the same execution ID; different content returns `CONFLICT`. See [`idempotencyKey` vs `reuseKey`](#keys) |
| `retentionMode` | Optional, default `auto`. With `manual`, the application calls [`purge`](#stored-inputs) for cleanup |
| `reuseKey` | Optional, 1–200 characters. Reuses an existing execution by "this scope + `kind` + key" for one business object or slot; different content returns `CONFLICT`. See [`idempotencyKey` vs `reuseKey`](#keys) |
| `locale` | Optional language tag, 1–64 characters. The first segment uses ASCII letters. Hyphen-separated segments may contain ASCII letters or digits. A handler reads it through `context.locale`. Retries use the first recorded locale |
| `environmentId` | Optional container environment ID. Omit it for a handler that runs directly on the host. When set, register the same environment on the API and execution nodes |
| `resources` | Optional overrides for `cpu`, `memoryMiB`, `pids`, and `scratchMiB`. With a container, overrides cannot exceed the environment's limits and the process limit must be at least 2. When a host job supplies overrides, omitted fields default to 1 CPU, 64 MiB of memory, 16 processes, and 16 MiB of temporary storage |
| `nodeId` | Optional target node. When omitted, any eligible execution node can claim the job |
| `parentId` | Optional. Submit a control child job with the ID of a **running** execution in the same scope; it always runs on the parent's node and start generation. Only `scope`, `kind`, `input`, and `parentId` are allowed, with optional `idempotencyKey`, `retentionMode`, `locale`, and the two timeouts. `nodeId`, `environmentId`, `resources`, `reuseKey`, and `concurrency` must be omitted, and `capacityClass` is omitted or `default`; otherwise the call returns `INVALID` |
| `capacityClass` | Optional, defaults to `default`. Trusted services can use `tool` for the container tool budget or `host-tool` for the host tool budget. Omit `environmentId`, `resources`, and `parentId` for host tools |
| `concurrency` | Optional `{ key, limit }`. The same kind and key share a concurrency limit across nodes. `limit` is an integer from 1 to 1000. When active limits differ, the smaller limit applies |
| `warmPool` | Optional, only `true`. Requires `tool`, omits `resources`, and needs a pool registered on this instance through `registerWarmPool` with the same `kind` and concurrency key; `environmentId`, `concurrency.key`, and `concurrency.limit` must match the pool. Once that pool is registered, submissions with the same `kind` and concurrency key must set `warmPool: true`, otherwise they return `INVALID` |
| `queueTimeoutMs`, `runTimeoutMs` | Optional deadlines measured from durable queuing and claim respectively. Each accepts 1–86400000 milliseconds and defaults to 300000 |

<a id="stored-inputs"></a>

`RunnerExecution.revision` / `RunnerEventStatus.revision` — Public identifier for a single execution. Recreating a run changes it. Keep the internal token on the server.

#### Read stored input and remove retained jobs on the server

For a report that needs the original file manifest on resume, submit with `retentionMode: 'manual'`. The default is `auto`. Retries and reuse must keep the original mode. A mismatch returns `CONFLICT` without recording an alias. Manual retention stops expiry only. Deadlines, cancellation, renewal, resource release and reconciliation still apply. Schedule cleanup and monitor the backlog.

`getWithInput` reads the receipt, JSON input submitted to Runner and `executionToken` for one execution in one query. Keep using `get` for polling. A missing execution, wrong scope or wrong kind returns `NOT_FOUND`. Derive `scope` from a trusted identity, validate the application input and check project access. Keep input, cursors and tokens out of public HTTP receipts. A token distinguishes successive executions of the same ID and grants no access.

`listInputs` returns every stored execution for the scope and kind in ascending creation time and ID order, including cancelling and unreconciled `unknown` jobs. Each item contains `id`, `kind`, `input`, `executionToken`, `status`, `createdAt`, `updatedAt`, optional `reconciledAt` and `retentionMode`. Pages omit results and events. Pass `nextCursor` unchanged until it is absent. Switching scope or kind with a cursor returns `INVALID`.

Submissions and removals can occur between pages. Use the first scan to select candidates. Before deleting a shared resource, block new references, resolve outstanding submissions and scan again from the first page. Stop cleanup if a read or input validation fails. Runner manages its own transactions. An outer application transaction cannot coordinate submission with file deletion.

This server function rechecks a cleanup record already approved by the application. Pass the token saved in the record to `purge`, even if the ID has since been reused.

```ts
import type { RunnerScope, RunnerStoredInput } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

const kind = 'reports.v1'

export async function inspectReports(scope: RunnerScope, cursor?: string) {
  const page = await runner.listInputs(scope, kind, { limit: 16, cursor })
  if (!page.success)
    return page
  const first = page.data.items[0]
  if (!first)
    return page
  const current = await runner.getWithInput(scope, kind, first.id)
  if (!current.success)
    return current
  return { page: page.data, sameExecution: current.data.executionToken === first.executionToken }
}

export async function removeApprovedReport(scope: RunnerScope, target: Pick<RunnerStoredInput, 'id' | 'executionToken'>) {
  const result = await runner.purge(scope, kind, target)
  if (!result.success)
    return result
  return result.data
}
```

`purge` has no minimum age. It accepts only childless `manual` records in `succeeded`, `failed`, `cancelled` or reconciled `unknown`. A missing row or mismatched scope or kind returns `removed: false`. A different token or mode, unsettled status or remaining child returns `CONFLICT`. The transaction removes the job, events and idempotency aliases together. Verify the original token and shared references before removing external files separately.

<a id="keys"></a>

#### `idempotencyKey` vs `reuseKey`

Both keys prevent a repeated submission from creating another execution, but they answer different questions: `idempotencyKey` identifies "this request", and `reuseKey` identifies "this business object or slot".

| | `idempotencyKey` | `reuseKey` |
| --- | --- | --- |
| Who creates it | The caller, usually from a business record ID or order number | A trusted service, usually from an object ID or a launch snapshot |
| Does it decide the execution ID | Yes. The same scope, `kind`, and key always give the same execution ID | No. The execution ID still comes from `idempotencyKey` or a random value |
| On a repeated submission | Returns the execution for that key; different content returns `CONFLICT` | Finds the execution currently occupying that slot by "scope + `kind` + key" and returns it, even when the new submission carries a different `idempotencyKey` |
| Retrying with a new idempotency key | Creates another execution | Returns the original execution and records the new key as an alias, so both keys find it later |
| When it stops applying | After automatic expiry or manual removal | Cleared as soon as the job settles, is cancelled, or is reconciled; an unreconciled `unknown` job keeps it |
| Used in this repository | `@h-ai/tools-runner` uses a business key so one tool call runs once; ACP task mode uses the session ID | ACP long-lived sessions use a launch-snapshot hash so reopening the same session reuses the existing worker instead of starting another container |

Two retries of the same report:

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// Both requests carry the same idempotencyKey, so only the first creates an execution.
const first = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
const retry = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
// first.data.id and retry.data.id are the same.
```

Reopening an ACP session:

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// Fixed values stand in for the example: launchHash is derived by a trusted service from the launch parameters (agent, model, tools, environment), and payload is the session launch payload.
const launchHash = 'launch-2026-11'
const payload = { request: {}, snapshot: 'launch-snapshot' }
// While the parameters match and the session is alive, Runner returns the existing worker instead of starting a second container.
const launch = await runner.submit({ scope, kind: 'hai.acp.worker.v1', reuseKey: launchHash, input: payload })
// Add idempotencyKey to also tie this request to the execution; Runner returns the original and records the new key as an alias.
```

Rule of thumb: use `idempotencyKey` to stop the same request being submitted twice; use `reuseKey` to keep one active execution per business object. Both can be supplied together.

#### Scenario: Resume the monthly report after reconnecting

Suppose the caller kept the report's idempotency key but disconnected before reading any events. After submitting the sample report, run this code on an initialized API node connected to the same database. A real service derives `scope` from the authenticated caller and stores the last event sequence on the caller's side. This example uses a fixed test scope.

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function resumeReport(scope: RunnerScope, after = 0) {
  // Recover the execution ID using the original scope, kind, and idempotency key. An undefined data value means there is no current record to resume.
  const found = await runner.find(scope, 'report.v1', 'report-2026-11')
  if (!found.success)
    throw new Error(found.error.message)
  if (!found.data)
    return undefined

  // Read at most 20 events after this cursor. Keep the old cursor if the page is empty.
  const latest = await runner.events(scope, found.data.id, after, 20)
  if (!latest.success)
    throw new Error(latest.error.message)
  return {
    id: found.data.id,
    status: found.data.status,
    output: found.data.output,
    events: latest.data.map(({ sequence, data }) => ({ sequence, data })),
    after: latest.data.at(-1)?.sequence ?? after,
  }
}

const scope = { tenantId: 'demo', userId: 'alice' }
// Start at 0. For the completed sample report, this page includes the reading event and report output.
const firstPage = await resumeReport(scope, 0)
if (firstPage) {
  process.stdout.write(JSON.stringify(firstPage) + '\n')
  // Resume with the previous page's after value. This handler emits one event, so the second page is empty.
  const nextPage = await resumeReport(scope, firstPage.after)
  process.stdout.write(JSON.stringify(nextPage) + '\n')
}
```

In this example `firstPage.after` is `1` and `events` contains `{"sequence":1,"data":{"phase":"reading"}}`. The second query returns `events: []` and keeps the cursor at `1`. If there is no record, check the original scope, kind, and key, then check the retention period. Runner can accept the same key again after pruning the record. The app maintains any longer business deduplication period.

If report requests must first be saved as business records, commit the business transaction and pass the record's stable ID to Runner as the `idempotencyKey`. If delivery is interrupted, scan for saved records without an execution ID and submit them again with the same key. The business system verifies ownership and prevents duplicate writes when publishing the report.

#### Scenario: Cancel a queued report preview

Run this code on an initialized API node. The execution node registers only `report.v1` in this example, so `report.preview.v1` stays queued. Use the same cancellation API to cancel queued or running jobs in production.

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function cancelPreview(scope: RunnerScope) {
  // Save a preview job with no registered handler. A submission failure leaves no receipt to cancel.
  const preview = await runner.submit({
    scope,
    kind: 'report.preview.v1',
    input: { month: '2026-11' },
  })
  if (!preview.success)
    return preview
  // Cancel using the original scope and receipt ID. This example should return cancelled.
  const requested = await runner.cancel(scope, preview.data.id)
  if (!requested.success)
    return requested
  // Read the current state. For jobs that already started, keep polling until they settle.
  return await runner.get(scope, preview.data.id)
}

const scope = { tenantId: 'demo', userId: 'alice' }
const result = await cancelPreview(scope)
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify({ id: result.data.id, status: result.data.status }) + '\n')
```

The diagram shows the saved state of one job in the shared database. `queued` confirms acceptance. In `cancelling`, the executor is still handling the stop request. Lease loss or unconfirmed cleanup can lead to `unknown`. Review external effects and resource reservations in that case.

![Runner job states from durable queuing to claim, shutdown, and manual reconciliation](../images/function-runner-states.en.svg)

The report preview goes from `queued` to `cancelled`. For work already in progress, keep querying after `cancelling` until the job reaches `cancelled`, another terminal state, or `unknown`. See the fields, states, and retention period in [Execution records](../data/runner.en.md#table-hai-runner-executions).

<a id="scenario-send-control-work-to-the-parent-jobs-execution-node"></a>
<a id="parent-control"></a>

#### Scenario: Send the next message to a live session

The most typical parent job and control child job in this repository are ACP sessions in `@h-ai/ai` ([implementation](../../../packages/ai/src/acp/ai-acp-platform.ts)):

1. When a session starts, the ACP platform submits one `hai.acp.worker.v1`. The handler starts the agent process in a container with `context.start`, stores the connection in a process-local `Map` keyed by `context.id`, and emits a `{ type: 'ready' }` event. That execution stays `running` for the whole session and serves as the parent job.
2. When the user sends the next prompt in the same session, the API process handling the request may have changed, but the session connection still lives in the process from step 1. The ACP platform submits `hai.acp.control.v1` with `parentId: <session execution ID>`, and the control handler gets the connection back with `workers.get(context.parentId)`.
3. Each message has its own execution ID, events, and timeout; queries and cancellation use the new ID. Only cancel the parent ID to end the whole session. After a node restart, `generation` changes and the old connection is gone, so submitting a message returns `CONFLICT` and the application must start a new session.

| Who | What they do |
| --- | --- |
| Original execution process | The parent job starts the agent process, registers the connection in process memory under `context.id`, and removes it in `finally`; the same node and start generation handle that connection's messages |
| API process | Read the parent execution ID and authorized scope from the business session record, submit a control child job with `parentId`, and keep the new receipt ID |
| Application | Store the session ID, parent ID, and new message receipt; after a reconnect, resume with the new receipt ID rather than the parent ID |

`connections` is a **process-local registry**, not a database and not a cache shared across nodes. The parent handler runs `connections.set(context.id, connection)` once the session is established (the key is the parent execution ID), the control handler reads it back with `context.parentId` (the same ID), and the parent removes it in `finally`.

This code only works because **a control child job is claimed solely by the process that owns the parent**. At submission, Runner copies the parent's `nodeId` and start generation into `pinned_node` and `pinned_generation`; other nodes and a restarted generation do not satisfy the claim filter. So `connections.get(...)` is a lookup inside one process, not a cross-node call. A miss means the parent ended or the process restarted, and the job fails instead of delivering the message to the wrong process.

The simplified code below uses the ACP platform's kind names; use your own `kind` when integrating directly. Call `registerSessionMessages(connections)` after `runner.init` on the execution process. `connection.send` is implemented by the application's session protocol.

```ts
import { runner } from '@h-ai/runner'

type SessionConnection = { send: (message: string, signal: AbortSignal) => Promise<string> }

// Equivalent to the ACP platform in @h-ai/ai: control child jobs run only in the parent's execution process.
const controlKind = 'hai.acp.control.v1'

// connections is created by the application: the parent handler writes context.id -> connection and removes it at the end. This function only reads.
function registerSessionMessages(connections: ReadonlyMap<string, SessionConnection>) {
  const registered = runner.register(controlKind, async (input, context) => {
    if (typeof input !== 'string' || !context.parentId)
      throw new Error('Expected a message and a parent execution')

    // Runner inherits parentId from the parent job; it equals the parent execution ID.
    // Only the parent's node and start generation can claim this job, so this is a lookup inside the current process.
    const connection = connections.get(context.parentId)
    if (!connection)
      throw new Error('Session connection is closed')

    // Hand the message to the session protocol. context.signal fires on cancellation, timeout, or lease loss.
    // The returned reply becomes this message's output.
    const reply = await connection.send(input, context.signal)
    return { reply }
  })
  if (!registered.success)
    throw new Error(registered.error.message)
  return registered.data
}
```

##### What happens with multiple nodes

| Case | Who claims the control child job | Result |
| --- | --- | --- |
| An API node submits while the parent's execution node is healthy | Only that execution node matches both `pinned_node` and `pinned_generation` | The connection is found in-process, the message is delivered, and the reply becomes `output` |
| Other execution nodes are polling too | They cannot claim it; the claim query filters it out | It stays queued and no other process executes it |
| An API node (`executor: false`) | It never claims | It only submits and queries later |
| The same `nodeId` restarted | The new generation does not equal `pinned_generation` | It cannot be claimed; after `queueTimeoutMs` (default 300000 ms) it becomes `failed` with `failure: 'queue-timeout'` |
| The parent already ended | Submission is rejected | `CONFLICT` |
| The parent ends while the child is queued or running | The parent settles or is cancelled | A queued child becomes `cancelled`; a running child moves to `cancelling` and then `cancelled`, with `failure: 'parent-ended'` |
| The parent's node is lost | No node satisfies the pinning | The parent expires into `unknown`; queued children time out as `failed` (`queue-timeout`), and running children enter `unknown` on lease loss |

Three things enforce this. When a control child is submitted, Runner copies the parent's `owner_node` and `owner_generation` into the child's `pinned_node` and `pinned_generation`. The claim query requires `pinned_node = this node AND pinned_generation = this start` for pinned jobs, so workerB cannot select that row at all. The claim also requires the parent to be `running` with a valid lease, so after the parent ends the child runs nowhere. The pin describes the parent's owner at submission time, not which machine received the request: a request that lands on workerB is still delivered to workerA. `owner_generation` is a random value created by each `runner.init`, so a restarted process with the same `nodeId` cannot impersonate the old one.

A connection cannot go into the database: it is an object in a process, not a shared row. `parentId` plus pinning guarantees the message reaches only the correct process; if it cannot, the job fails rather than delivering to the wrong one.

The API process calls the following submission function. It takes the parent ID from the application's session record and uses the new receipt ID for subsequent lookups.

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function submitSessionMessage(scope: RunnerScope, parentId: string, message: string) {
  // Route the message to the original running process. An ended parent or a new start generation causes CONFLICT.
  const submitted = await runner.submit({ scope, parentId, kind: 'hai.acp.control.v1', input: message })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // The receipt ID identifies this message. The parent ID still identifies the original session.
  return submitted.data.id
}
```

For example, send `next`. If the session replies with `ready`, `runner.get` using the new receipt ID returns `output: { reply: 'ready' }` once the child succeeds. To display recorded progress, call `events`; to stop the whole parent job, cancel its ID. ACP close and mode-switch commands use the same channel; only the `op` inside `input` differs.

<a id="containers"></a>

### Run jobs in isolated containers

**When to use it**: untrusted input, a pinned image with system dependencies (a browser, Python, Office conversion), or real process isolation. **When not to**: work a plain Node handler can do — host jobs do not need a container, and scheduling and events work the same way.

The submission process selects a configured environment through `environmentId` in `runner.submit`. The handler on the execution process uses `context.start({ command, args })` to start the command and get a `child` handle. The trusted handler chooses the command. Containers are offline by default, have read-only root filesystems, and run as UID and GID 1000. [Container configuration example](../configuration/runner.en.md#container-example)

| What to retrieve | What to call on the execution process | Where the submission process sees it |
| --- | --- | --- |
| A short command result | Read `child.stdout`, check the exit code, then return JSON | Read `output` using `runner.get` |
| One generated file | Have the program write to `/output` and call `child.artifact` before it exits | Return short text or save a large file to authorized storage and return a reference |
| Multiple files changed by a script | Initialize a `workspace`, then capture it with `child.snapshot` before the program exits | Read the content or reference the handler returns |

`child.wait()` reports how the program exited. `child.close()` stops the container and clears staging files, so the examples call it in `finally`. The handler reads streams and files explicitly. Use `context.emit` for progress that clients should be able to read after reconnecting. [Which streamed data is stored](../data/runner.en.md#ai-sse)

This repository runs two kinds of containers on production paths, and they use these APIs directly:

- **ACP session workers** start an agent image with `context.start` (built with `pnpm --filter @h-ai/ai agent:build`). With a Git project, `workspace` and `workspaceExecutables` copy the file tree into `/workspace` and restore script execute permission; at the end of a turn, `child.snapshot` captures the workspace and the platform diffs it against the original before publishing a patch.
- **MCP document tools** run a fixed `/usr/bin/python3` command with `inputs` holding the file to process, then read the result back with `child.artifact`, for example `result.pdf`.

The three examples below use the shortest commands to demonstrate the same calls; replacing the command with the ones above gives the production usage.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.environment(id)` | Check at startup which container environment this instance registered (optional self-check) | `id` is the environment ID from configuration | `HaiResult<RunnerEnvironment>`. Unknown IDs give `NOT_FOUND` | `runner.environment('alpine-offline')` |
| `context.start(launch)` | Start one process in the assigned environment | `launch: RunnerLaunch`. Call at most once per job | `Promise<HaiResult<RunnerProcess>>`. Missing environment, invalid settings, lease loss, or engine startup errors cause failure | `await context.start({ command: '/bin/sh', args: ['-c', 'printf ready'] })` |
| `child.stdin`, `child.stdout`, `child.stderr` | Send and read standard streams | Node.js streams on the returned handle | `Writable`, `Readable`, and `Readable` | `child.stdin.end()`, `child.stderr.resume()` |
| `child.wait()` | Wait for the attached process to exit | No arguments | `Promise<{ code, signal }>`. Check the exit code. `0` indicates successful completion | `const exit = await child.wait()` |
| `child.artifact(name, maxBytes)` | Read an artifact from a running container | `name` is a flat filename in `/output`. `maxBytes` is an integer from 1 byte to 50 MiB | `Promise<HaiResult<string>>`. Success carries Base64. A stopped container, non-regular file, or exceeded limit causes failure | `await child.artifact('report.txt', 64)` |
| `child.snapshot(maxBytes)` | Capture a running container's writable workspace | Positive integer `maxBytes` within the workspace budget. The launch needs `workspace` and the image needs Node.js | `Promise<HaiResult<Record<string, string>>>`. Maps relative paths to Base64 contents | `await child.snapshot(1024 * 1024)` |
| `child.close()` | Remove the container and clear local staging files | No arguments | `Promise<HaiResult<void>>`. Returns `CLEANUP_UNCONFIRMED` when release cannot be verified. You can retry | `await child.close()` |

##### Which read interface to use

Container data leaves through three exits; do not mix them up:

| What you need | Use | Prerequisites and limits |
| --- | --- | --- |
| Text and logs the command prints | `child.stdout`, `child.stderr` | Streamed while the command runs |
| One regular file in `/output` | `child.artifact(name, maxBytes)` | `/output` exists only when the launch supplies `inputs` (an empty object is enough); read before `child.close()`, up to 50 MiB per file |
| Multiple files in `/workspace` | `child.snapshot(maxBytes)` | Seed the workspace with `workspace` and use an image with Node.js; returns relative path → Base64, up to 512 files, bounded by the workspace budget (the smaller of 50 MiB and scratch space); skips `.git`, symlinks, and special files |
| Progress for a client | `context.emit(data, options?)` | Persisted events; clients can resume by sequence after a reconnect |

`child.snapshot` fits "the program changed a pile of files and I need all of them back": for example, an agent edits a project copy, the platform captures the whole workspace, and diffs it against the original snapshot to publish a patch. Use `artifact` for a single output and streams for logs. Call the snapshot while the container is still running; it is gone after close. Warm-pool containers reject a `workspace` seed, so they cannot be used for snapshots.

<a id="launch-and-warm-pool-fields"></a>

##### Container launch fields

| Field | Requirements, defaults, and effect |
| --- | --- |
| `command`, `args` | `command` is required, cannot be empty, and cannot start with a hyphen. `args` defaults to an empty array and accepts up to 128 items. Pass the executable and arguments directly when a shell is unnecessary |
| `cwd` | Defaults to `/workspace`. May specify a normalized directory below it |
| `env`, `files` | Default to empty objects. Up to 128 `env` entries go to the container process. Up to 32 flat text files are copied to `/state` at startup |
| `inputs` | Optional, up to eight flat Base64 files mounted read-only in `/input`. An empty map also allocates `/input` and `/output`. The decoded byte limit is the smaller of 50 MiB and `scratchMiB` converted to bytes. Launches with inputs and prewarming require at least 4 MiB of temporary storage |
| `workspace`, `workspaceExecutables` | Optional cold-start settings. Initialize a private workspace from relative POSIX paths and Base64 contents, up to 512 regular files and 50 MiB within the workspace budget. Executable paths must be unique and present in `workspace`. Snapshots return file contents |

##### Scenario setup

Set up the container engine and `environments`, then initialize Runner with those settings. That configuration example registers three environments at once: `alpine-offline` for the fixed-command example, `python-offline` for artifacts and warm pools (the image needs `/usr/bin/python3`), and `node-offline` for workspace snapshots (the image needs `node`). Register the following handlers after `runner.init` succeeds on the execution node. For a single-process test, submit jobs from the same script after registration. For separate deployments, submit from the API node and configure the same environment definitions on both nodes. [Container configuration example](../configuration/runner.en.md#container-example)

Resolve real files through the host's authorization policy. The handler rechecks `context.scope` and saves artifacts in the storage chosen by the host.

<a id="container-command-example"></a>

#### Scenario: Run a fixed command and read stdout

Register the `alpine-offline` environment check and the following handler on the execution process. `runner.environment(id)` is only a **startup preflight check**: it reads this node's configuration and returns the definition (or `NOT_FOUND`). It does not take part in execution — the job's `environmentId` decides which environment runs, and `context.start` uses the environment assigned to the job. You can register the handler without this check, but a missing environment makes matching jobs queue until timeout; the check surfaces configuration errors at startup.

One node can register many environments (`environments` is an array, up to 1000 entries). To validate all of them at startup:

```ts
for (const id of ['alpine-offline', 'python-offline', 'node-offline']) {
  const environment = runner.environment(id)
  if (!environment.success)
    throw new Error(`Missing runner environment: ${id}`)
}
```

The example below checks only `alpine-offline` used by this scenario, then registers the handler. It turns stdout into `{ text }`, which the submission process reads using the receipt ID.

```ts
import { runner } from '@h-ai/runner'

function registerContainerReport() {
  // Optional startup check: fail immediately when this node has not registered the environment.
  // The job's environmentId decides the actual environment; this value is not passed to context.start.
  const environment = runner.environment('alpine-offline')
  if (!environment.success)
    return environment

  // Register the handler for the fixed command. Success returns a disposer.
  return runner.register('report.banner.v1', async (_input, context) => {
    // Print a line in the assigned image. Output streams are available after launch succeeds.
    const launched = await context.start({ command: '/bin/sh', args: ['-c', 'printf report-ready'] })
    if (!launched.success)
      throw new Error(launched.error.message)
    const child = launched.data
    child.stdin.end()
    child.stderr.resume()
    try {
      let text = ''
      for await (const chunk of child.stdout)
        text += String(chunk)
      // Check the exit code along with stdout to verify that the command completed.
      const exit = await child.wait()
      if (exit.code !== 0)
        throw new Error('Report command failed')
      return { text }
    }
    finally {
      // Confirm container and staging cleanup. Runner checks again if cleanup cannot be confirmed.
      const stopped = await child.close()
      if (!stopped.success)
        throw new Error(stopped.error.message)
    }
  })
}

const registered = registerContainerReport()
if (!registered.success)
  throw new Error(registered.error.message)
```

Submit the job from an initialized API node. This example uses the scope from the quick start. In a single-process test, reuse the existing `scope` if it has already been declared.

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// Select the registered environment and job kind. Use the receipt ID with the status example to query the result.
const submitted = await runner.submit({
  scope,
  kind: 'report.banner.v1',
  environmentId: 'alpine-offline',
  input: null,
})
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

Query with the receipt ID and original scope. The successful output is `{"text":"report-ready"}`. The job stays queued while no node matches the job kind, environment, and resource requirements. If a matching node claims the job and its local image is missing, the handler encounters a startup error at `context.start`.

<a id="artifact-example"></a>

#### Scenario: Retrieve a report artifact from a container

The submission process selects `python-offline`. The execution process stages the source in `/input` and the command writes `/output/report.txt`. After printing `ready`, the command waits at `read` while the handler copies the file. Closing stdin then lets the command exit. Register the following handler on the execution process.

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// Register a fixed copy job for the demo. The production handler resolves authorized input using the scope.
const copy = runner.register('report.copy.v1', async (_input, context) => {
  // Copy a sanitized read-only sample, signal readiness, and wait for stdin to close.
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', 'cat /input/source.txt > /output/report.txt\nprintf ready\nread -r done || true'],
    inputs: { 'source.txt': Buffer.from('example report').toString('base64') },
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // Wait for readiness or an early exit. If the process exits before generating the file, report its exit status.
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Copy exited before ready: ${code ?? signal}`) }),
    ])
    // Read the generated file before the process exits, up to 64 bytes.
    const file = await child.artifact('report.txt', 64)
    if (!file.success)
      throw new Error(file.error.message)
    child.stdin.end()
    // Wait for the command to end. A nonzero exit code indicates handler failure.
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Copy failed')
    return { text: Buffer.from(file.data, 'base64').toString('utf8') }
  }
  finally {
    // Remove the container and staging files. Cleanup failures retain evidence for reconciliation.
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!copy.success)
  throw new Error(copy.error.message)
```

Reuse the previous scenario's submission code with `kind: 'report.copy.v1'` and `environmentId: 'python-offline'`, keeping `input: null`. Query with the ID from the receipt. The successful output is `{"text":"example report"}`. A production handler normally returns an authorized artifact reference.

<a id="snapshot-example"></a>

#### Scenario: Run a project script and inspect its workspace

The submission process selects `node-offline`. The execution process puts a script in a private `/workspace` and runs it. After the script finishes, the shell waits at `read` while the handler takes the snapshot. Register this handler on the execution process first.

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// Register a cold-start workspace check. The app chooses the script. Enable this job kind after registration succeeds.
const registered = runner.register('report.inspect.v1', async (_input, context) => {
  // Run the initial workspace script. Keep the process alive after creating report.txt so the handler can take a snapshot.
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', './scripts/check.sh\nread -r done || true'],
    workspace: {
      'scripts/check.sh': Buffer.from('#!/bin/sh\nprintf checked > report.txt\nprintf ready\n').toString('base64'),
    },
    workspaceExecutables: ['scripts/check.sh'],
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // Wait for the script's ready signal and handle an early exit without readiness.
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Workspace check exited before ready: ${code ?? signal}`) }),
    ])
    // Capture relative paths and Base64 contents from the running Node.js image within the byte limit.
    const files = await child.snapshot(1024 * 1024)
    if (!files.success)
      throw new Error(files.error.message)
    const report = files.data['report.txt']
    if (!report)
      throw new Error('Missing report.txt')
    child.stdin.end()
    // Verify that the command exited successfully before returning the text from the snapshot.
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Workspace check failed')
    return { text: Buffer.from(report, 'base64').toString('utf8') }
  }
  finally {
    // Remove the container and staging directory used by this execution.
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!registered.success)
  throw new Error(registered.error.message)
```

Reuse the submission code from the [fixed command scenario](#container-command-example) with `kind: 'report.inspect.v1'` and `environmentId: 'node-offline'`, keeping `input: null`. Query with the receipt ID. The successful output is `{"text":"checked"}`. Removing the container also removes its workspace. Keep any file contents you need from the snapshot.

<a id="warm-pool"></a>

### Start containers in advance for frequently used tools

**When to use it**: one container tool is called often (for example document conversion in the agent workbench) and cold starts are a visible cost. **When not to**: a tool that runs a few times a day — cold start is not the bottleneck, plain submission is simpler, and `registerWarmPool` keeps a tool slot occupied.

A frequently used report-copy tool pays its startup cost on every call. A warm pool starts empty containers ahead of time: when a matching job arrives, the execution node writes that job's input and hands the container to the handler. Each warm container serves one job and is cleaned up afterwards.

This repository uses this for the MCP tool services in `@h-ai/ai`: a service declares its offline environment, allowed tools, and `pool: { minReady, maxRunning, maxTotal }`; the execution node registers a pool under the service ID (`key` equals the service ID) at startup; submissions carry `capacityClass: 'tool'`, `concurrency: { key: service ID, limit }`, and `warmPool: true` ([implementation](../../../packages/ai/src/mcp/ai-mcp-jobs.ts)). Tool services without a pool start cold. The example below treats the copy job as a tool job to demonstrate the same calls.

`registerWarmPool` only records a pool definition on this instance (execution nodes must also register the handler for `kind`). The execution node's poll loop does the actual preparation:

1. **Reserve**: check `minReady`, `maxRunning`, `maxTotal`, `toolCapacity`, and `toolMaxRunning` for headroom. If there is room, insert an execution row with `warm_state: 'starting'` and start a standby container (allocating `/input` and `/output`, running a fixed standby entrypoint).
2. **Ready**: once the container starts and completes the standby handshake, the row becomes `warm_state: 'ready'`; ready containers stay within `minReady`.
3. **Hand over**: when a matching job is claimed, the job's `inputs` are written, the real command runs, and the warm row becomes `succeeded` with `warm_state: 'transferred'`; the job runs and settles as usual.
4. **Reclaim**: unregistering the pool or shutting down the node stops new reservations and cleans up containers awaiting handover. When idle standbys without matching demand prevent a queued job from running, Runner reclaims them and releases their capacity after verifying cleanup. Containers already handed over keep running.

`minReady` sets how many empty containers stay ready, `maxRunning` bounds how many run at once for the pool, and `maxTotal` also counts starting, ready, cleaning, and unreconciled reservations. API nodes register the same pool so submissions with `warmPool: true` can be checked locally against `kind`, environment, concurrency key, and limit.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.registerWarmPool(pool)` | Register a warm pool definition on this instance for execution nodes to prepare containers | `pool: RunnerWarmPool`. Execution nodes need the handler for `kind` first; the environment must be offline with `scratchMiB ≥ 4`; one `kind` + `key` can register once, up to 100 pools | `HaiResult<() => void>`. The success callback stops new reservations and reclaims containers not yet handed over. Duplicate registration returns `CONFLICT`; an invalid environment or field returns `INVALID` | `runner.registerWarmPool({ key: 'report-copy', kind: 'report.copy.v1', environmentId: 'python-offline', minReady: 1, maxRunning: 2, maxTotal: 3 })` |

##### Warm pool fields

| Field | Requirements, defaults, and effect |
| --- | --- |
| `pool.key`, `pool.kind`, `pool.environmentId` | Required pool key, job kind, and offline environment ID. Register matching environments and capacity limits on API and execution nodes |
| `pool.minReady`, `pool.maxRunning`, `pool.maxTotal` | Required integers. The ready target accepts 0–1000 and the active and total limits accept 1–1000. The first two must not exceed the total limit. The total includes starting, ready, running, cleaning up, and unreconciled reservations |

#### Scenario: Prepare a warm pool for repeated copy jobs

Reuse the [report artifact handler](#artifact-example). Register `report.copy.v1` on the execution process first, then register the pool on both processes with the same key, kind, environment, and concurrency limits. Only the execution process prepares and claims containers. The handler still supplies `inputs` with the default working directory, leaves `env` and `files` empty, and omits any workspace seed. [Tool capacity configuration](../configuration/runner.en.md#tool-capacity-example)

```ts
import { runner } from '@h-ai/runner'

// Register a single-use warm pool for the Python environment before sending jobs with warmPool.
const pool = runner.registerWarmPool({
  key: 'report-copy',
  kind: 'report.copy.v1',
  environmentId: 'python-offline',
  minReady: 1,
  maxRunning: 2,
  maxTotal: 3,
})
if (!pool.success)
  throw new Error(pool.error.message)
```

The execution process stops at pool registration. The submission process submits a tool job using the same pool key. Match `concurrency.limit` to the pool’s `maxRunning`.

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function queueCopy(scope: RunnerScope) {
  // Match the pool's concurrency key and limit. After acceptance, the execution node schedules a container.
  return await runner.submit({
    scope,
    kind: 'report.copy.v1',
    environmentId: 'python-offline',
    capacityClass: 'tool',
    concurrency: { key: 'report-copy', limit: 2 },
    warmPool: true,
    input: null,
  })
}

const submitted = await queueCopy({ tenantId: 'demo', userId: 'alice' })
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

Use the receipt ID to query the copy job. The successful output is `{"text":"example report"}`. This pool targets one ready container, runs up to two active jobs, and has three slots in total. If no compatible warm container is available, a fresh container can produce the same result within the available budget. `minReady` only decides how many ready containers to prepare. Changing it preserves the idempotency keys used by jobs submitted on this version. To change the pool's settings, call the success callback's `pool.data()` to remove the registration, then register the new settings; removing it reclaims warm containers not yet handed over, while jobs already running in handlers continue. Call the same function when you stop accepting this job kind.

<a id="reconciliation"></a>

### Reconcile an unknown job on its original execution node

When a job shows `unknown`, operations checks whether the application wrote or published the report to decide whether it needs a rerun. They also check whether the original process and staging files are gone to decide whether Runner can release its reserved capacity. `reconcileUnknown` handles the second check.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.reconcileUnknown(scope, id, review)` | Record verified cleanup on the original execution node | Original scope and execution ID. `review: RunnerReconciliation` includes the trusted operator and ticket reason. Only available on execution nodes; an `executor: false` node returns `NOT_INITIALIZED` | `Promise<HaiResult<RunnerExecution>>`. Success leaves the status `unknown`, sets `reconciledAt`, and releases the reservation. Missing evidence, ongoing cleanup, or a different node causes failure | `await runner.reconcileUnknown(scope, id, { operatorId: 'ops-1', reason: 'INC-47 container removed' })` |

##### Reconciliation fields and evidence

| Field | Purpose |
| --- | --- |
| `operatorId` | Required identifier, 1–100 characters, from the authorized operations endpoint |
| `reason` | Required, nonempty after trimming, up to 300 characters. Record the ticket and evidence. Newline and NUL characters are invalid |
| `hostResourcesStopped` | Optional `true`. Confirms the host handler has stopped its resources, or confirms that a container creation attempt with no complete ID has settled on the original engine |

- With a complete container ID, confirm the container has stopped and been removed on the original node. Runner verifies the original engine and container identity, then checks and removes the staging files.
- With no complete ID, Runner checks the recorded creation attempt and verified staging receipt. If an ID is still missing, pass `hostResourcesStopped: true` only after confirming the original engine has finished the creation attempt. Runner also checks the attempt and staging identities.
- For jobs run on the host, confirm the application resources have stopped. Runner also checks the original Linux process identity and verifies that the process exited. Control jobs additionally require their parent to have settled or been reconciled. The reservation stays in place while evidence is missing.

#### Scenario: Record removal of the original container

1. Call `runner.get(scope, id)` with the original scope and receipt ID. Confirm `unknown` and find the original execution node from `owner.nodeId`.
2. In an authorized operations interface, get the full ID from `container_json.id`. Verify on the original node that its engine stopped and removed that container. [Execution record](../data/runner.en.md#table-hai-runner-executions)
3. Call the function below on that node. Pass the scope and ID from step 1 and the authenticated operator ID, and replace the reason with the actual incident and evidence. Use the evidence rules above if the full container ID is missing.

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function recordContainerCleanup(scope: RunnerScope, id: string, operatorId: string) {
  // Record the verified container removal from INC-47. Success returns an unknown receipt with reconciledAt.
  const verified = await runner.reconcileUnknown(scope, id, {
    operatorId,
    reason: 'INC-47 container removed',
  })
  if (!verified.success)
    return verified
  return { status: verified.data.status, reconciledAt: verified.data.reconciledAt }
}
```

A successful receipt has `status: 'unknown'` and `reconciledAt`, so the capacity reserved by the job is available for reuse. If reconciliation fails, the reservation stays in place. Use the error to check the original node and cleanup evidence. Before rerunning the report, check whether the business system saved or published the original result and apply its idempotency rules.

<a id="drain"></a>

### Drain a process and check capacity · `runner.nodes()`

Initialize Runner first. Only an executor can begin draining locally.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `runner.drain()` | Stop claiming new top-level jobs and await pending claims | None | `Promise<HaiResult<void>>` Fails on submit-only nodes | `await runner.drain()` |
| `runner.isDraining` | Check local drain flag | Read-only | `boolean` | `runner.isDraining` |
| `runner.nodes()` | List live generations | None, shared execution database | `Promise<HaiResult<RunnerNode[]>>` | `await runner.nodes()` |
| `runner.stats()` | Shared backlog and local cleanup metrics | None, sample infrequently | `Promise<HaiResult<RunnerStats>>` | `await runner.stats()` |

#### Example · Check whether shutdown can proceed

Call this on the retiring executor with the [node heartbeat](../data/runner.en.md#table-hai-runner-nodes) identifiers captured for that process before draining.

```ts
import { core } from '@h-ai/core'
import { runner } from '@h-ai/runner'

export async function checkWorkerDrain(nodeId: string, generation: string) {
  const drained = await runner.drain()
  if (!drained.success)
    return drained

  const nodes = await runner.nodes()
  if (!nodes.success)
    return nodes

  const target = nodes.data.find(node => node.nodeId === nodeId && node.generation === generation)
  if (!target)
    return core.ok('unknown' as const)

  return core.ok(target.draining && target.active === 0 ? 'ready' : 'waiting')
}
```

Check `success` first. Suspend shutdown on failure. The three strings are decisions made by this helper. See [rolling upgrades](../operations/nodes.en.md).

### Monitoring and capacity tests

Call `runner.stats()` sparingly from an admin service. It scans the tables and reports execution, event and alias counts, event bytes, unresolved executions and the oldest queue and retention timestamps in ms. Local cleanup counters track removals, failures, time and removals per busy second. On PostgreSQL compare table and index allocation with row counts and estimated dead tuples. Each batch removes up to 128 executions and their related data. Heavy writes can delay cleanup.

```bash
pnpm --filter @h-ai/runner build
for n in 1 2 10 50 100; do node packages/runner/tests/fixtures/runner-load.mjs "$n" 160; done
```

After timing ends, the script checks each task ID against its result and event payloads. A successful task must have both the event carrying its input and the completion event. A cancelled task may retain only an ordered prefix of these events. The script measures process count and peak running tasks separately and checks that duplicate submissions start at most one handler.

The [isolated recovery drills](../../../examples/deployment/ha/README.md) cover 12 pairs of concurrent submissions after a worker is killed, six writers waiting on one row, a transaction lasting over a minute, event writes by two workers while standby replay is paused, and PostgreSQL failover. Check each final receipt against the actual number of writes.

Image imports and PostgreSQL WAL flushes can contend for the same disk. Run recovery drills separately. If a surviving worker reports `unknown / owner-lost`, check lease commit times, storage latency and the business receipt before repeating any action.

i7-12700K, 20 logical cores with load processes pinned to CPUs 2–11, 32 GB, Node 26.13.1, Docker PostgreSQL 16.15. Each process uses two connections, a 20 ms poll and four slots. Eight scopes, six producers, 160 jobs of 35 or 370 ms, 130 expired jobs, two timeouts. Group/scope limits are 4/1 with one worker and 12/2 otherwise. Retry every ninth job and cancel every thirteenth. Check unique starts, sampled limits, idempotency, event continuity, pruning and completion within 150 s.

Each array in `samples` gives the count followed by p50, p95 and p99 in milliseconds. `skipped` counts skipped gate locks. `settlementBusy` counts the subset skipped during settlement and is absent when zero. `settlement` measures successful gate lock round trips only. `elapsed` covers creation through the terminal state. Event persistence or settlement storage failures fail the run.

| Processes | Peak running | Jobs/s | Completion p95 (ms) | Skipped locks | Skipped during settlement |
| --------: | -----------: | -----: | ------------------: | ------------: | ------------------------: |
|         1 |            4 |  35.01 |                4189 |             4 |                         0 |
|         2 |            8 |  49.45 |                2819 |            18 |                         0 |
|        10 |           12 | 105.56 |                1106 |            93 |                         3 |
|        50 |           12 |   97.7 |                1068 |           433 |                         5 |
|       100 |           10 |  47.06 |                2286 |          1273 |                         8 |

Each row is one local run. The gate enforces cross-scope limits. Repeated empty claims back off per category with jitter up to 500 ms. Start with the default 50 ms poll. Measure throughput, queue age and contention in the target environment before increasing worker count.

### Rolling upgrades

[Drain, shut down and reconcile](../operations/nodes.en.md)

## Error handling

`HaiResult.success` reports whether the API call succeeded. A successful `get()` can read a `failed` job, and a successful `cancel()` can return a job still in `cancelling`. The package exports these codes through `HaiRunnerError`.

| Error | When it occurs and what to check |
| --- | --- |
| `NOT_INITIALIZED` | The instance has yet to start, or the operation is unavailable during shutdown |
| `ALREADY_INITIALIZED` | The instance is already active, starting, or stopping |
| `INVALID` | Invalid parameters, file paths, resource combinations, or launch settings. Check the relevant field table |
| `NOT_FOUND` | The environment is unregistered or the specified execution is unavailable to this scope |
| `CONFLICT` | A key was used for another request, a registration already exists, the parent is unavailable, or reconciliation conditions changed |
| `UNAVAILABLE` | A dependency, execution engine, or durable store is unavailable. Resolve the cause and recover using the original idempotency key |
| `CAPACITY` | The queue is full or requested resources exceed an allowed limit |
| `LEASE_LOST` | The execution lease is no longer valid or the deadline passed. Check the job status and stop publishing external results after losing the lease |
| `EVENT_REPLAY_UNSUPPORTED` (`hai:runner:029`) | Resume projection-only data through the host cursor. |
| `EVENT_DELIVERY_FAILED` (`hai:runner:030`) | Check host acknowledgements, conflicting content and sequence gaps. |
| `EVENT_LIMIT` | The individual event size, event count or cumulative payload limit was reached. Stop emitting events or end the handler as appropriate |
| `STORED_REQUEST_INVALID` | The stored request is malformed or its scope is inconsistent. The read or entire page fails. Suspend cleanup and inspect the record |
| `CLEANUP_UNCONFIRMED` | The cleanup deadline passed or resource shutdown could not be verified. Check the job and reconcile on the original node if needed |
