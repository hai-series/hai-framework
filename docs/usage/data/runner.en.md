# @h-ai/runner Data Structures

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.en.md)

[Quick start](../function/runner.en.md#quick-start) · [API reference](../function/runner.en.md#api-reference) · [Configuration](../configuration/runner.en.md)

Alice generates a November 2026 report in the `demo` tenant. The API node saves the submission and returns an execution ID. An execution node claims the job and records its progress and final result. If the page disconnects, it can read the next events using the same scope, execution ID and last event sequence. This report runs in a host handler without a container or a parent execution.

The same tables also store ACP sessions, their messages, and document tool jobs. They share statuses, events, and retention rules with the report; only some field values differ. See [which fields match which business case](#field-scenarios).

Absolute timestamps in execution receipts, events, external deliveries, heartbeats and statistics use `YYYY-MM-DDTHH:mm:ss.SSSZ`. PostgreSQL and SQLite store UTC text. MySQL columns retain milliseconds. Initialization rejects incompatible tables and never converts existing data. The lease, run deadline and reconciliation time are null until set. Warm slots have no queue deadline. Empty delivery slots have no pending or retry time. The epoch is `1970-01-01T00:00:00.000Z`. Durations, sequences and revisions remain numeric. The time columns below show PostgreSQL and SQLite.

<a id="report-receipt"></a>

## Find report progress from its receipt

Run this code on the server after initialization. The execution node has registered `report.v1`. The fixed scope illustrates values the server obtains from authentication. The page keeps the same business idempotency key when retrying. [Quick start and handler example](../function/runner.en.md#quick-start)

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// Submit this month's report for the example scope. Success returns a receipt with an ID.
const accepted = await runner.submit({
  scope,
  kind: 'report.v1',
  input: { month: '2026-11' },
  idempotencyKey: 'report-2026-11',
  reuseKey: 'monthly-report-2026-11',
  locale: 'en-US',
})
if (!accepted.success)
  throw new Error(accepted.error.message)
const id = accepted.data.id
```

When the first submission returns `success: true`, `data` contains the execution receipt below. `queued` means the database has saved the job. Runner commits the output after the handler returns successfully. These example timestamps are UTC strings from the database.

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "status": "queued",
  "createdAt": "2026-12-01T00:00:00.000Z",
  "updatedAt": "2026-12-01T00:00:00.000Z"
}
```

Use `runner.get(scope, id)` for the latest receipt. On success, read `data.status` to see how far the report has progressed. `owner` appears when both the node ID and generation have been recorded. Container jobs also include `environmentId`, and reconciled unknown jobs include `reconciledAt`.

| `status` | What you can read | Next step |
| --- | --- | --- |
| `queued` | The accepted ID and timestamps. Output and events are pending. | Keep the ID and poll, or use `runner.cancel(scope, id)` to cancel the queued job. |
| `running` | The current owner and any committed events. | Read event pages and check for the final result. |
| `cancelling` | A stop request and any previously committed events. `failure` may already show a timeout or that the parent ended. | Wait for stopping and cleanup. The job still consumes capacity. |
| `succeeded` | The report result in `output`, for example `{"month":"2026-11","rows":120}`. If the handler returns JSON `null`, `output` is `null`. | Use the result and keep a copy of the report if the application needs it. |
| `failed` | The reason, such as `queue-timeout`, `run-timeout`, or `handler-failed`, and any committed events. | Check the reason and any business effects before deciding whether to start a new execution. |
| `cancelled` | The task has ended. Previously committed events remain readable, and a control child may show `parent-ended`. | Stop polling and keep the record as needed. |
| `unknown` | `owner-lost` or `cleanup-unconfirmed`. `reconciledAt` records when resource cleanup was verified. The business outcome still needs review. | Keep the ID and have an operator verify and release resources on the original execution node. |

<a id="event-write-failure"></a>

### A report exists but its completion event is missing

A handler might commit a report before calling `context.emit()` to record completion. A PostgreSQL lock timeout on the execution row can prevent the event from being stored. If the handler checks that failure and throws, the receipt can show `failed` with `handler-failed`. The report may still exist.

Look up the receipt and events by execution ID, then check the file by business ID. While the record is retained, submitting the same scope, kind and parameters with the same [idempotency key](../function/runner.en.md#keys) retrieves the original execution. Check for existing effects before deciding whether to submit a new job.

Search the Runner log for `Runner event persistence failed` and the `executionId`. Use the `traceId`, when present, to find the RelDB error. For example, a PostgreSQL row lock timeout produces `errorCode=hai:runner:023` and `databaseErrorCode=hai:reldb:002` in Runner and `55P03` in RelDB.

The `phase` identifies the failed step. Runner locks the execution row (`lock`), reserves an event sequence number and capacity (`reserve`), then stores the event internally (`append`) or stages it for external delivery (`stage`). The value `transaction` means only transaction-level details are available. After a staging failure, check `runner.eventStatus(scope, id)` before retrying delivery. Only pending events can be redelivered.

Each worker processes background renewals, event writes and settlement transactions in arrival order for each execution. Waiting in that queue uses no database connection. External delivery runs after commit, so renewals can continue while the host acknowledges an event. Another transaction can still hold the row long enough to cause a timeout. Use `pg_blocking_pids` and `pg_stat_activity` to identify the blocker and its commit wait. Statement age alone cannot tell you how long a lock request has waited.

Expiry checks use `FOR UPDATE SKIP LOCKED`. A locked execution retains its state and slot while other nodes can process unrelated work. A later poll acquires the lock and checks database time again. An execution that lost its lease becomes `unknown` without automatic replay.

<a id="tables"></a>

## Database

Runner uses six shared RelDB tables for jobs, events, delivery state, aliases, the queue lock and heartbeats. Initialization creates missing tables and indexes and checks that existing tables contain every required column; a missing column fails initialization. Timestamps and deadlines use the database clock and UTC strings. `—` means the column has no declared database default. [RelDB data structures](reldb.en.md)

| Table | What it records (one line) | Who writes | When it is deleted |
| --- | --- | --- | --- |
| [`hai_runner_executions`](#table-hai-runner-executions) | One sheet per job: input, status, owner, reserved resources, result, and failure reason | Runner nodes that submit, claim, renew, and settle | Automatic expiry or explicit `purge` |
| [`hai_runner_event_delivery`](#table-hai-runner-event-delivery) | Delivery state and one pending slot per external job | Runner submitter and executor | With the execution once the slot is empty |
| [`hai_runner_events`](#table-hai-runner-events) | Progress messages written during a run, ordered by job and sequence | The handler on an execution node (`context.emit`) | Together with its job |
| [`hai_runner_idempotency`](#table-hai-runner-idempotency) | An alias index: which job sheet a business idempotency key points to | The submitting node when `reuseKey` reuses an existing execution | Together with the original job (foreign-key cascade) |
| [`hai_runner_gate`](#table-hai-runner-gate) | Transaction locks for scheduling and admission | Submit, claim, cancel, settle and reconcile | Persistent, 1 row on SQLite and 17 on PostgreSQL and MySQL |
| [`hai_runner_nodes`](#table-hai-runner-nodes) | Heartbeat, drain flag and limits per generation | Executor | Graceful shutdown or expired heartbeat cleanup |

Using the monthly report as an example, the five internal-mode tables divide the work like this:

1. Submit with an `idempotencyKey` → `executions` gets one `queued` row; the execution ID is derived from the scope, `kind`, and that key.
2. An execution node claims it → the same row gets `owner_node`, `owner_generation`, the lease, and `run_until`; the status becomes `running`.
3. The handler calls `context.emit` → `events` gets one row, and `event_sequence` and `event_bytes` on `executions` increase in the same transaction.
4. Retry with a different idempotency key and a `reuseKey` → `idempotency` gets one alias row pointing at the job sheet from step 1.
5. Settlement → `executions` stores `state` and `result_json` or `reason`.
6. Automatic cleanup or `purge` removes events, then the execution and its aliases by cascade, all in one transaction.
7. Step 1 selects an admission shard by scope. Steps 2, 4 and 5 also coordinate scheduler state.
8. During execution, `nodes` tracks heartbeats by generation. The execution’s `owner_generation` identifies the process that claimed it.

<a id="table-hai-runner-executions"></a>

### `hai_runner_executions`
| Field | Type | Nullable | Database default | Purpose | Example |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | — | Execution primary key. With a business idempotency key it derives from the scope, job kind, and key; without one it is random. | `<report-id>` |
| `execution_token` | `TEXT` | No | — | 32 lowercase hexadecimal digits unique to this execution. Renewals, events and settlement must match it. | `0123456789abcdef0123456789abcdef` |
| `manual_retention` | `BIGINT` | No | `0` | `0` for automatic expiry, `1` to keep until manually removed. | `1` |
| `scope_key` | `TEXT` | No | — | Hash of the tenant and user IDs used to scope reads and writes. | `<scope-hash>` |
| `reuse_key` | `TEXT` | Yes | — | Hash of the scope, kind and reuse key, unique when present. Reuses an existing execution for the same business object; released after settlement or reconciliation. | `<reuse-hash>` |
| `request_key` | `TEXT` | No | — | Fingerprint compared when the same idempotency or reuse key is submitted again. JSON property order does not matter; changing the input, timeouts, environment, resources, or similar fields changes the fingerprint and returns `CONFLICT`, while changing only `locale` does not. | `<request-hash>` |
| `kind` | `TEXT` | No | — | Handler kind registered on the execution node. | `report.v1` |
| `request_json` | `JSON` | Yes | — | Runner writes a request snapshot with scope, input, execution timeout, and optional locale, environment and effective resources. | `{"input":{"month":"2026-11"},"locale":"en-US"}` (excerpt) |
| `environment_key` | `TEXT` | Yes | — | Hash of the container environment snapshot used to match eligible execution nodes. | `NULL` |
| `state` | `TEXT` | No | — | Execution state, exposed as `status`. New submissions start in `queued`. | `queued` |
| `reason` | `TEXT` | Yes | — | Available failure, stop or lease-loss reason, exposed as `failure`. | `run-timeout` |
| `owner_node` | `TEXT` | Yes | — | Execution node that claimed the job. | `reports-01` |
| `owner_generation` | `TEXT` | Yes | — | Generation of that node's current startup. | `<generation-uuid>` |
| `owner_process_json` | `JSON` | Yes | — | Host jobs can store the original PID, host evidence and process start identity at claim time. | `{"pid":4121,"hostKey":"<host-hash>","started":"312345"}` |
| `pinned_node` | `TEXT` | Yes | — | Target node, set explicitly or inherited from the parent. | `NULL` |
| `pinned_generation` | `TEXT` | Yes | — | Target generation inherited by a control child from its parent. | `NULL` |
| `parent_id` | `TEXT` | Yes | — | Parent execution ID for a control child. In an ACP session, the user's next message points at the session execution through it. Runner maintains this association in application logic. | `NULL` |
| `leased_until` | `TEXT` | Yes | — | Current owner's lease deadline. Runner writes `NULL` on submission, then sets and renews it after claim. | `NULL` |
| `queue_until` | `TEXT` | Yes | — | Queue deadline calculated from `queueTimeoutMs` at submission. | `2026-12-01T00:05:00.000Z` |
| `run_until` | `TEXT` | Yes | — | Execution deadline calculated from the saved `runTimeoutMs` at claim. Runner writes `NULL` on submission. | `NULL` |
| `event_sequence` | `BIGINT` | No | — | Most recent committed event sequence. Runner starts it at `0`. | `1` |
| `event_bytes` | `BIGINT` | No | `0` | Bytes of event JSON stored for the execution, including the `value` wrapper. | `29` |
| `cpu_milli` | `BIGINT` | No | — | CPU reserved by the scheduler, in millicores. | `0` |
| `memory_mib` | `BIGINT` | No | — | Memory reserved by the scheduler, in MiB. | `0` |
| `pids` | `BIGINT` | No | — | Process budget reserved by the scheduler. | `0` |
| `scratch_mib` | `BIGINT` | No | — | Writable temporary storage reserved by the scheduler, in MiB. | `0` |
| `nested_podman` | `BIGINT` | No | `0` | Set to `1` for nested Podman. Counts toward disk slots on claim. Unreconciled `unknown` rows still reserve a slot. | `1` |
| `result_json` | `JSON` | Yes | — | Committed successful result stored under `value` and exposed as `output`. | `{"value":{"month":"2026-11","rows":120}}` |
| `created_at` | `TEXT` | No | — | Time at which Runner first wrote the execution row. | `2026-12-01T00:00:00.000Z` |
| `updated_at` | `TEXT` | No | — | Most recent recorded update time, for example after renewing or reaching a terminal state. | `2026-12-01T00:00:02.000Z` |
| `container_json` | `JSON` | Yes | — | Container creation and cleanup evidence, including the engine, staging identity, and creation attempt or full container ID. | `NULL` |
| `reconciliation_json` | `JSON` | Yes | — | Operator, reason and any applicable resource-stop attestation recorded on the original node. | `{"operatorId":"ops-1","reason":"Report worker stopped","hostResourcesStopped":true}` |
| `reconciled_at` | `TEXT` | Yes | — | Time at which Runner recorded the resource verification. | `NULL` |
| `capacity_class` | `TEXT` | No | — | Scheduling capacity class. The submission defaults to `default`, and trusted tool jobs may use `tool`. | `default` |
| `concurrency_key` | `TEXT` | Yes | — | Shared concurrency group derived from the job kind and concurrency key. For example, every job for one MCP document service shares a group. | `NULL` |
| `concurrency_limit` | `BIGINT` | No | — | Running limit for the concurrency group. Runner writes `0` when no group is supplied. | `0` |
| `pool_fingerprint` | `TEXT` | Yes | — | Pool and environment snapshot fingerprint used to verify requests. Claiming matches the environment, concurrency group and limits. `minReady` sets the warm target. | `NULL` |
| `pool_limit` | `BIGINT` | Yes | — | Warm pool total capacity, `maxTotal`. | `NULL` |
| `warm_state` | `TEXT` | Yes | — | Standby container records use `starting`, `ready`, or `transferred`. Ordinary executions leave this field empty. MCP tool warm pools track containers with these three states. | `NULL` |

`container_json.podmanDisk` records the task mount path and its `dev:ino` identity. The original node verifies the attempt, outer container, and mount, then removes the task directory before releasing the reservation. Initialize a fresh Runner database when deploying this schema.

The primary key protects the execution ID, and a unique constraint protects non-null reuse keys. Other indexes support claims, quotas and cleanup.

| Index | Column order |
| --- | --- |
| `hai_runner_queue_idx` | `state`, `kind`, `created_at` |
| `hai_runner_owner_idx` | `owner_node`, `state`, `leased_until` |
| `hai_runner_scope_idx` | `scope_key`, `capacity_class`, `state` |
| `hai_runner_concurrency_idx` | `concurrency_key`, `state` |
| `hai_runner_parent_idx` | `parent_id` |
| `hai_runner_input_idx` | `scope_key`, `kind`, `created_at`, `id` |
| `hai_runner_retention_idx` | `manual_retention`, `state`, `reconciled_at`, `updated_at`, `id` |
| `hai_runner_queue_due_idx` | `state`, `queue_until` |
| `hai_runner_lease_due_idx` | `state`, `leased_until` |
| `hai_runner_run_due_idx` | `state`, `run_until` |

<a id="field-scenarios"></a>

#### Which fields match which business case

Field names alone do not show what a row stores. This repository has three main execution types, so the same fields can be compared directly:

| Field | Report or export (regular job) | ACP session (parent + control child) | Tool job (tool capacity) |
| --- | --- | --- | --- |
| `parent_id`, `pinned_node`, `pinned_generation` | Empty | Required for control children: the session execution ID plus the original node and start generation | Empty |
| `capacity_class` | `default` | `default` (session worker and control messages) | `tool` |
| `concurrency_key`, `concurrency_limit` | Empty, `0` | Empty, `0` | For example, the concurrency group and limit of one document service |
| `pool_fingerprint`, `pool_limit`, `warm_state` | Empty | Empty | Warm pool fingerprint, total limit, and container state |
| `environment` inside `request_json` | Empty | When present, the agent image to run in a container | The tool image and its resource snapshot |
| `container_json` | Empty | Present for container jobs, used by the original node to verify cleanup | Same |
| `result_json` | Report JSON | The reply to this message | The tool's bounded result or artifact reference |

All three share `hai_runner_executions`, so capacity, retention, and reconciliation rules are identical; only the field values and the `input`/`output` a handler reads and writes differ.

<a id="example-data"></a>
<a id="one-queued-or-running-job"></a>
<a id="example--one-queued-or-running-job"></a>

#### Example · The queued report row

This excerpt corresponds to the receipt above. `<report-id>` refers to this execution ID in the field tables and later examples. The application requested no explicit resources, so Runner writes `0` in all four resource columns. The job still counts toward concurrency while running. `queue_until` adds the default `300000` milliseconds to the acceptance time.

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "kind": "report.v1",
  "request_json": {
    "scope": { "tenantId": "demo", "userId": "alice" },
    "input": { "month": "2026-11" },
    "locale": "en-US",
    "runTimeoutMs": 300000
  },
  "state": "queued",
  "owner_node": null,
  "queue_until": "2026-12-01T00:05:00.000Z",
  "event_sequence": 0,
  "event_bytes": 0
}
```

The handler reads the locale saved on the first submission from `RunnerContext.locale`. A retry in another locale still returns the existing execution. When a saved request omits `locale`, the handler sees `undefined` and the host chooses a default. Execution ID and additional-key lookups use the scope supplied by the server.

<a id="table-hai-runner-event-delivery"></a>

### `hai_runner_event_delivery`

`pending_json` uses the RelDB `LONGTEXT` type to hold a complete event envelope. MySQL stores it in a `LONGTEXT` column. SQLite and PostgreSQL use `TEXT`.

| Field | Type | Nullable | Database default | Purpose | Example |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | — | Execution primary key | `<report-id>` |
| `execution_token` | `TEXT` | No | — | Execution instance | `<token>` |
| `sink_id` | `TEXT` | No | — | Pinned host target | `reports.v1` |
| `replay` | `BIGINT` | No | 0 | 1 for source replay | `1` |
| `acknowledged` | `BIGINT` | No | 0 | Last contiguous acknowledgement | `3` |
| `pending_json` | `LONGTEXT` | Yes | — | One pending envelope, cleared on commit | `NULL` |
| `pending_at` | `TEXT` | Yes | — | Acceptance time | `NULL` |
| `pending_bytes` | `BIGINT` | No | 0 | Payload bytes charged | `0` |
| `retry_at` | `TEXT` | Yes | — | Next claim time | `NULL` |
| `attempts` | `BIGINT` | No | 0 | Attempts for this record | `0` |
| `blocked` | `BIGINT` | No | 0 | 1 on conflict or exhaustion | `0` |

`hai_runner_delivery_due_idx (sink_id, replay, blocked, retry_at)`. Timestamps use the database clock in UTC. Pending bodies can survive outages and block automatic and manual deletion. External events bypass `hai_runner_events`. Source and product cursors are independent. [Store events in the host](../function/runner.en.md#event-delivery)

<a id="events"></a>
<a id="table-hai-runner-events"></a>

### `hai_runner_events`

| Field | Type | Nullable | Database default | Purpose | Example |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | — | Event primary key derived from the execution ID and sequence. | `<event-id>` |
| `execution_id` | `TEXT` | No | — | ID of the execution that produced the event. Runner maintains this association. | `<report-id>` |
| `sequence_number` | `BIGINT` | No | — | Increasing sequence within an execution, starting at `1`. | `1` |
| `event_json` | `JSON` | Yes | — | Runner stores the JSON passed to `context.emit` under `value`. | `{"value":{"phase":"reading"}}` |
| `created_at` | `TEXT` | No | — | Database time at which Runner successfully wrote the event. | `2026-12-01T00:00:01.100Z` |

`hai_runner_event_cursor_idx` covers `(execution_id, sequence_number)`. Runner updates the execution's event counters and inserts the event in one transaction. Each event value can use up to 512 KiB. The total is subject to `maxEvents` and 16 MiB of event JSON per execution. The event count defaults to 10,000. Cleanup deletes associated events in the same transaction as the execution. [Runner configuration reference](../configuration/runner.en.md#configuration-fields)

<a id="ordered-messages-from-a-job"></a>
<a id="example--ordered-messages-from-a-job"></a>
<a id="example-event"></a>

#### Example · Resume report events after a disconnect

The handler emits `{"phase":"reading"}` while loading the report data. The first committed event contains these fields.

```json
{
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "sequence_number": 1,
  "event_json": { "value": { "phase": "reading" } },
  "created_at": "2026-12-01T00:00:01.100Z"
}
```

Start with `runner.events(scope, id, 0, 100)`. On success, `data` is an array of events sorted in ascending order. This record appears as `{ sequence: 1, data: { phase: 'reading' }, createdAt: "2026-12-01T00:00:01.100Z" }`. Save `sequence: 1` after consuming the event, then pass `after: 1` on reconnect to read higher sequences. An empty array indicates no further committed events at the time of the query. Use `runner.get` to check whether the execution has ended.

<a id="table-hai-runner-idempotency"></a>

### `hai_runner_idempotency`

This table has one job: **remember which job sheet a later business idempotency key points to**, so retrying the same business request under a new key does not create a second job sheet.

Why not every idempotency key? The execution ID is `hash(scope, kind, idempotencyKey)`. On the first submission the key is already part of the job sheet ID, so retrying with the same key derives the same ID and hits `executions` directly. Only when the caller **uses a new key** and reuses an existing job through `reuseKey` does the new key's derived ID not exist in `executions`; that is when an alias is needed here.

| Retry style | Needs this table? | Why |
| --- | --- | --- |
| The same `idempotencyKey` | No | The execution ID is identical, so `executions` answers directly |
| A `reuseKey` plus a new `idempotencyKey` | Yes | The new key's execution ID does not exist, so record "new key → original job sheet" |
| A `reuseKey` with the original key | No | `reuse_key` finds the original job sheet directly |

The two columns match that job: `id` is the hash derived from the new key (the same algorithm as execution IDs, so it looks like one, but no row with it exists in `executions`), and `execution_id` points at the real job sheet. Every accepted new key adds one row; retrying the same key reuses its row. The alias and the reuse decision are written in the same admission transaction, so a retry never observes "reused but alias not written yet".

Lookup path: `runner.find(scope, kind, key)` first looks up the ID in `executions`, then joins this table to find the original job sheet. `get`, `events`, and `cancel` accept only real execution IDs, so after resolving an alias, use the `id` returned by `find` to query or cancel.

| Field | Type | Nullable | Database default | Purpose | Example |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | — | Primary key derived from the scope, job kind, and the later business idempotency key (same algorithm as execution IDs). | `<retry-key-hash>` |
| `execution_id` | `TEXT` | No | — | Points at the real job sheet through a foreign key to `hai_runner_executions.id`; deleting the original execution cascades to this row. | `<report-id>` |

`hai_runner_idempotency_execution_idx` indexes `execution_id`. The mapping below means: the new key `report-2026-11-retry` points at the November 2026 report job sheet.

```json
{
  "id": "6a04517c9663a70069ea8eb9513fc8a8a0d5f6cffd32f75960fe7ed7e29dee29",
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd"
}
```

`find` returns the original job sheet, and `data.id` is `<report-id>`, not the alias hash. Submitting different business content under an accepted key returns `CONFLICT`; with no matching record, `find` succeeds with `data` set to `undefined`.

Alias rows are deleted with the job sheet (foreign-key cascade). After the job is removed, the key "forgets" the original job and a later submission creates a new one; that is normal retention behavior, and an application needing a longer deduplication window must store it itself. Do not drop this table alone: the execution table only remembers the first key, accepted aliases cannot be rebuilt, and reinitializing an empty table cannot restore them. When investigating, follow `execution_id` back to the job sheet; the table holds no business content.

<a id="table-hai-runner-gate"></a>

### `hai_runner_gate`

On PostgreSQL, an ordinary root claim locks row 1 with `FOR NO KEY UPDATE` before checking capacity. Two workers cannot allocate the last slot at once. Settlement takes `FOR KEY SHARE` on row 1, then locks the execution and, when needed, its parent. Settlements can run alongside each other and ordinary root claims. Child claims, coupled submissions and maintenance still take `FOR UPDATE` on row 1.

The unlocked check and the check under the gate each aggregate current usage. Ordinary root jobs count slots by scope and capacity class. A concurrency group uses the lowest active limit across scopes. Unreconciled `unknown` jobs still occupy slots. Eligible jobs sort by scope usage, creation time and execution ID, in ascending order.

When a lock is busy, the worker backs off and retries the same result. If contention persists at the backoff limit, it logs `Managed execution finalization still waiting for a lock` once. A missing gate row or database error triggers `Managed execution final state could not be committed` on the first failure. Match the execution ID and any trace ID with the database logs and check the stored outcome before repeating any business action.

Row `id = 1` coordinates claims, cancellations, settlements, reconciliation, warm reservations and cleanup. SQLite also uses this row for submissions. PostgreSQL and MySQL seed 16 additional admission rows (`id = 2–17`).

- An ordinary root job selects a shard by the tenant and user hash. One transaction locks the row with `FOR UPDATE`, checks idempotency and capacity, and inserts the job.
- Each shard admits at most one uncommitted submission. With fewer than 16 free slots, the transaction releases the shard before retrying with all shards locked in ascending ID order and recounting. A `maxQueued` below 16 always takes this path.
- Requests with a parent, reuse key or external event delivery lock row 1 before all shards. Use the same queue limit on every replica.

| Field      | Type     | Nullable | Database default | Purpose                                                                                                                                 | Example |
| ---------- | -------- | -------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `id`       | `BIGINT` | No       | —                | Primary key. Row 1 coordinates scheduling. Rows 2 through 17 coordinate admission.                                                      | `1`     |
| `revision` | `BIGINT` | No       | —                | Starts at zero. Serialized scheduling on SQLite and MySQL increments row 1. PostgreSQL uses row locks and leaves the counter unchanged. | `2`     |

`get`, `events` and `find` are read-only. Lease renewal, event writes and container updates use conditional updates on execution rows.

<a id="coordinate-shared-capacity-checks"></a>
<a id="example--coordinate-shared-capacity-checks"></a>
<a id="example-gate"></a>

#### Example · Two nodes submit the same report at once

Two API nodes submit a report with the same scope, kind and idempotency key. A locks the shard and inserts the job. B waits on that shard and returns the same execution ID after A commits. Other shards can still accept work when capacity permits.

Back up all coordination rows. If a required row is missing, admission or cancellation returns `UNAVAILABLE`. Isolate writers and verify the data before reinitializing Runner. Drain old submitters before changing the locking protocol.

<a id="table-hai-runner-nodes"></a>

### `hai_runner_nodes`

An executor writes a new `generation` on each start. Match it together with `node_id` in [`runner.nodes()`](../function/runner.en.md#drain). The values below form one sample heartbeat.

| Field | Type | Nullable | Database default | Purpose | Example |
| --- | --- | --- | --- | --- | --- |
| `generation` | `TEXT` | No | — | Generation primary key, unique per start | `38be7f17-b70c-4931-ad32-0f8b9c583e82` |
| `node_id` | `TEXT` | No | — | Node name from deployment settings | `report-worker` |
| `draining` | `BIGINT` | No | — | Stored as `0` or `1`, exposed as a boolean | `1` |
| `seen_at` | `TEXT` | No | — | Last heartbeat, database time in UTC strings | `2026-11-17T00:00:00.000Z` |
| `expires_at` | `TEXT` | No | — | Heartbeat expiry in UTC strings, using `leaseMs` | `2026-11-17T00:00:10.000Z` |
| `limits_json` | `JSON` | Yes | — | Concurrency limits by category, supplied on each new generation | `{"default":8,"tool":4,"host-tool":4,"control":8}` |

The example lease lasts 10,000 ms. Queries exclude expired generations before cleanup. A clean exit removes its own row. `active` counts executions for this generation. `slots` includes unresolved reservations across generations of the same node.

<a id="size-and-retention"></a>

## Retention and capacity held by `unknown`

- Execution nodes prune only `auto` jobs by database time in batches of up to 128 execution records. `succeeded`, `failed`, and `cancelled` age from `updated_at`. Reconciled `unknown` records age from `reconciled_at`. `retentionMs` defaults to seven days and supports one hour through 365 days. Parent executions remain while child records exist. [Retention configuration](../configuration/runner.en.md#configuration-fields)
- A `manual` execution remains until `runner.purge` removes it. Totals include its events and aliases. `oldestDueAt` and `cleanup` from `stats()` describe automatic cleanup only. Use `listInputs` to track the count and oldest creation time of manually retained jobs.
- Pruning runs during executor polling. After deleting records, the next check runs at least 250 ms later. After an empty batch or a failed check, it runs at least one second later. The actual rate depends on the polling interval, database, and workload. Expired records accumulate when you run API nodes alone or execution nodes are down. The execution nodes process them in batches after they return.
- Pruning an execution removes its events in the same transaction; additional idempotency keys cascade through the foreign key. Afterward, `find` returns an empty result, and `get` and `events` return `NOT_FOUND`. Submitting with the original business key can start a new execution, even if it derives the same ID. The application is responsible for storing reports or business idempotency records that need to last longer.
- When a queue deadline passes, an execution node marks the `queued` job as `failed` and retention starts from that update. A run deadline requests that the `running` job stop. `running`, `cancelling`, and unreconciled `unknown` all count against their execution capacity. Lease loss or unconfirmed cleanup can lead to `unknown`. Runner holds the reservation and reuse key until successful reconciliation sets `reconciledAt`, releases the reservation, and starts the retention period. [Reconcile on the original execution node](../function/runner.en.md#reconciliation)

<a id="capacity-limits"></a>

### Limits and storage estimates

Runner limits the number of queued jobs, concurrent executions, and individual payloads. Total rows and disk usage depend on throughput, retention, additional keys, and the pruning backlog. Runner has no database-wide byte quota. An unreconciled `unknown` can remain indefinitely, along with its events and additional keys.

| Limit | What it counts |
| --- | --- |
| `maxQueued` | Counts jobs without a parent and control child jobs separately. Each defaults to 5000 queued jobs. Settled records stay until pruning. |
| Submission, output, and individual event | Each has a 512 KiB (`maxEventBytes`) JSON limit. Submission measures the full request. An event measures the data passed to `context.emit`; an oversized individual event returns `EVENT_LIMIT`. |
| Total events per job | Subject to `maxEvents` (default 10000 events) and 16 MiB including the stored event's `value` wrapper. A write fails with `EVENT_LIMIT`, distinct from a lost lease (`LEASE_LOST`). |
| Additional idempotency keys | Each new accepted key adds one row, removed with its execution. There is no separate per-execution limit for these rows. |

For example, suppose 1000 jobs finish per day. Each stores 1 KiB of input, 1 KiB of output, and 10 events of 1 KiB each, including the `value` wrapper. With seven-day retention and pruning keeping up, expect about 7000 execution records, 70,000 events, and `7000 × (1 + 1 + 10) KiB ≈ 82 MiB` of application payload. Actual usage also includes queued work, unreconciled jobs, row overhead, indexes, WAL or transaction logs, and backups. Database space reclamation affects the disk footprint. [Queue and event settings](../configuration/runner.en.md#configuration-fields)

In production, use `hai_runner_executions.event_sequence` and `event_bytes` to measure event writes per job. Count execution records by `state` and watch for an aging pruning backlog, unreconciled `unknown` jobs, and `Managed execution retention failed` log messages. Check database size metrics to track growth of tables, indexes, and logs. Reuse the same business idempotency key on retries to avoid creating extra mappings for one request.

<a id="ai-sse"></a>

### When AI streaming data is stored in Runner

SSE transports data to the client. Runner events are written by handlers calling `context.emit`. An app can read the persisted events and deliver them through SSE or polling.

| Call path | Persistence behavior |
| --- | --- |
| Direct SSE relay of `ai.llm.chatStream()` | The caller forwards model chunks without writing to Runner tables. If `objectId`, a record store, and persistence settings allow it, AI saves the aggregated conversation separately as a ChatRecord. [AI conversation records](ai.en.md#table-hai-ai-chat-records) |
| Managed ACP running through Runner | AI combines assistant text chunks into `type: 'text'` events and calls `context.emit`. It usually flushes every 50 ms while running and also flushes as needed at tool updates or turn completion. Tool progress, approvals, and artifact references can be written too. A completed job's `output` can contain the full reply. Clients resume by reading saved events by task ID and sequence. [Managed ACP API](../function/ai.en.md#acp) |
| Tools service or custom handler using Runner | Validated tool input and final JSON output are in the execution record. Business events sent by `context.emit` go to the events table. A video tool, for example, records a phase and progress and can return authorized artifact references separately. [Tools data structures](tools-runner.en.md) |

A custom report handler can store phases such as `reading` and `exporting` along with useful progress values. Write large reports, media, or long text to the application's durable storage, and store authorized references in events and outputs. If you use managed ACP for transcript recovery after disconnects, account for both the merged text events and the final output in your storage estimate.

For ACP, measure the number of events per turn. A 60-second turn that emits a text event every 50 ms on average produces about 1,200 text events. At 1,000 turns per day and seven days of retention, those events alone amount to about 8.4 million rows. Sparse output reduces the count. Include tool and approval events separately.

<a id="runtime-data"></a>

## Local staging and runtime objects

Runner reads and writes shared state through the relational tables above and owns no cache keys. The executor holds running handlers, stop signals, container handles and standard streams. Retrieve report progress and JSON results with `events` and `get`. To keep a report file long term, have the handler write it to the application's persistent storage and put a business reference in the receipt.

For host jobs such as the report, Runner stores `owner_process_json` when the execution node can read the Linux process identity. Status and events remain readable when that evidence is missing. If the job reaches `unknown`, releasing host resources requires evidence of the original process and an operator's verification. [Verify host resources](../function/runner.en.md#reconciliation)

Container jobs also use a private staging directory on the execution node. Runner records each create attempt, original engine, and staging directory identity before creating the container. It adds the full container ID to the same evidence once available. This excerpt from `container_json` shows an attempt without a recorded full ID. Identifiers and filesystem values are illustrative.

```json
{
  "attempt": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "engine": "podman",
  "engineKey": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "stageName": "hai-runner-Ab12Cd",
  "stageKey": "2049:123456"
}
```

When only the create attempt is recorded, Runner looks for a full container ID in the staging directory. If the ID is still unavailable, the operator first verifies that the original engine's create request has ended, then uses the attempt identifier to check for a container. Saved evidence with a full `id` and no `attempt` can still be checked against the original engine, container ID and staging identity.

On a normal stop, the execution node cleans up the container and staging directory. `unknown` records with unconfirmed cleanup still occupy capacity. Database pruning applies to eligible records after retention. Any remaining resources require verification on the original node first. [Container evidence and reconciliation](../function/runner.en.md#reconciliation)

### Resume after a disconnect

`execution_token` — Save executionToken and the last sequence. On cursorExpired clear local state and restart at 0. Reusing a key after retention creates a new token. With no retained events the minimum is the latest sequence plus one.
