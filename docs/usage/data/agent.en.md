# Hai Agent Data Structures

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[Quick start](../function/agent.en.md#quick-start) · [API reference](../function/agent.en.md#api-reference) · [Configuration](../configuration/agent.en.md)

[ACP execution and recovery](../development/ai-acp.en.md)

Reopening a task uses the task ID to load conversation history, the turn ID to reconcile its submission, and the Runner receipt to resume reading execution events. Tasks, files, knowledge bases, artifacts, and preferences belong to the authenticated account. The application computes `owner` as `SHA256(JSON.stringify([tenantId, userId]))`. The tenant comes from `agent.tenant` and the user ID from the verified IAM session.

## Database

The application creates six tables at startup. Development defaults to SQLite. Production uses shared PostgreSQL or MySQL. The versions table is initialized even when the artifact workbench is disabled. The first values below are written by the application. Nullable columns may use the database's implicit `NULL`.

| Table | Records |
| --- | --- |
| `hai_agent_tasks` | Task titles, execution settings, and links to managed sessions. |
| `hai_agent_turns` | User messages, submission states, receipts, final replies, and event summaries. |
| `hai_agent_resources` | Attachments, knowledge bases, artifacts, and pending memory proposals. |
| `hai_agent_memory_decisions` | Records a decision for each owner and source to prevent duplicate memory writes. |
| `hai_agent_resource_versions` | Immutable version metadata, object keys, and checksums. |
| `hai_agent_preferences` | The account's default agent, mode, voice, and memory settings. |

### `hai_agent_tasks`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `id` | TEXT primary key | No | UUID supplied by the client at creation. | `11111111-1111-4111-8111-111111111111` |
| `owner` | TEXT | No | Digest of the authenticated subject. | `4b2f…` |
| `updated_at` | BIGINT | No | Unix milliseconds at creation or update, used to order history. | `1796000000000` |
| `acp_id` | TEXT | Yes | Initially `NULL`. Set on dispatch. Saving settings or archiving can detach the session. | `NULL` |
| `data` | JSON | No | `id/title/archived/settings/acpId?/acpMode?/generation/carry/startedAt`. Starts with an empty title, active task, generation `0`, and history carry disabled. | `{"title":"Release notes review","archived":false}` (excerpt) |

The indexes cover `(owner, updated_at)` and `(owner, acp_id)`. The task detail omits `acpId`. The server resolves it when submitting. Archiving retains task and turn records for the archived history view.

### `hai_agent_turns`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `id` | TEXT primary key | No | Turn UUID and managed submission idempotency key. | `22222222-2222-4222-8222-222222222222` |
| `owner` | TEXT | No | Same subject as the task. | `4b2f…` |
| `task_id` | TEXT | No | Task ID checked against the owner. | `11111111-1111-4111-8111-111111111111` |
| `created_at` | BIGINT | No | Unix milliseconds from the database clock. | `1796000000100` |
| `status` | TEXT | No | Initially `submitting`. Tracks acceptance, execution, and terminal state. | `succeeded` |
| `data` | JSON | No | `id/task/text/status/startedAt` plus optional `receipt/output/plan/estimate/compressed/eventSummary`. Internal `revision` enables conditional writes. `submission` stores the request fingerprint, deadline, and managed session ID. | `{"status":"succeeded","output":{"stopReason":"end_turn"}}` (excerpt) |

The index covers `(task_id, created_at)`. A transaction on the task row serializes turn reservations. The server checks ownership and matching input on reuse of a turn ID. The initial reservation deadline is 15 minutes. Dispatch records the managed session association. Reconciliation follows Runner retention, and an unresolved external outcome can appear as `unknown`.

### `hai_agent_resources`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `id` | TEXT primary key | No | UUID created on upload, creation, or tool publication. | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | No | Subject authorized to read, edit, download, or publish. | `4b2f…` |
| `kind` | TEXT | No | `file`, `knowledge`, `artifact`, or `memory-proposal`. | `artifact` |
| `created_at` | BIGINT | No | Unix milliseconds at insertion. | `1796000000200` |
| `data` | JSON | No | `id/kind/title` and, depending on the kind, size, MIME type, current version, project, Git revision, or changed paths. | `{"kind":"artifact","title":"workspace.patch","project":"release"}` (excerpt) |

The index covers `(owner, kind, created_at)`. Resource pages hold up to 100 items, with a cursor based on the last record's time and ID. Confirming or discarding a memory proposal removes its resource row. Deleting a knowledge base deletes its Knowledge collection and resource record.

### `hai_agent_memory_decisions`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `id` | TEXT primary key | No | Proposal ID or an ID derived from the owner and turn. | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | No | Owner of the decision. | `df28…` |
| `state` | TEXT | No | Initially `saving` or `discarded`. Changes to `saved` after a successful write. | `saved` |
| `attempt` | TEXT | No | UUID of the active attempt. | `11111111-1111-4111-8111-111111111111` |
| `started_at` | BIGINT | No | Database start time in Unix milliseconds. | `1796000000000` |

A failed write releases the claim. After a 15-minute interruption, a retry checks memory by source before writing. Completed decisions persist so replay cannot restore a deleted memory.

### `hai_agent_resource_versions`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `id` | TEXT primary key | No | Resource ID and version. | `33333333-3333-4333-8333-333333333333:2` |
| `owner` | TEXT | No | Subject that owns the resource. | `4b2f…` |
| `resource_id` | TEXT | No | UUID of the current resource. | `33333333-3333-4333-8333-333333333333` |
| `version` | INTEGER | No | Starts at `1` and increases on a successful save. | `2` |
| `created_at` | BIGINT | No | Version creation time in Unix milliseconds. | `1796000000300` |
| `data` | JSON | No | `{ ref, key, checksum }` holds the version metadata, Storage object key, and hexadecimal SHA-256 checksum. | `{"ref":{"version":2},"key":"agent/…","checksum":"ab34…"}` (redacted excerpt) |

`(owner, resource_id, version)` is unique. A save checks `baseVersion`, records the new version, and updates the current resource in the same transaction. The history endpoint returns up to 100 recent versions. Restoring a version loads a draft. Cleanup removes failed writes when it can confirm that no committed version references them.

### `hai_agent_preferences`

| Column | Type | Nullable | Initial value and purpose | Example |
| --- | --- | --- | --- | --- |
| `owner` | TEXT primary key | No | One row per authenticated subject. | `4b2f…` |
| `data` | JSON | No | `agentId/mode/voice/preference/memoryRead/memoryWrite`. First read defaults to an empty agent, `auto`, empty voice and instruction strings, `false`, and `confirm`. The first save creates a row. | `{"mode":"auto","memoryRead":false,"memoryWrite":"confirm"}` (excerpt) |

<a id="cache"></a>

## Cache and browser state

| Key or family | Value and lifecycle |
| --- | --- |
| `hai:kit:ratelimit:{<digest>}` | One rate-limit key family. The digest hashes the JSON array `["agent", windowMs, clientKey]`, where the key is based on the normalized, trusted client address. It starts at `{count:1, resetAt:firstRequestTime+windowMs}` in milliseconds. The default is 360 requests per 60 seconds. Increments keep the original TTL. Excess requests return 429. Production shares Redis, with in-memory counters available in development. |
| `agent_session` | HttpOnly, SameSite=Strict IAM access-token cookie. Secure is enabled whenever either `NODE_ENV` or `HAI_CORE_ENV` is `production`, even during E2E tests. IAM supplies its lifetime. The cookie is removed once logout is confirmed. |
| `agent-active-task` | Task UUID in per-tab `sessionStorage`. Reload uses it to open the original task and the server checks ownership again. |

In the default configuration, a first request from one trusted address at 1796000000000 milliseconds creates this window.

| Field | Type | Initial value and purpose | Example |
| --- | --- | --- | --- |
| `count` | Positive integer | Starts at 1. Subsequent requests from the same address in the same window increment it. | `1` |
| `resetAt` | Integer (Unix milliseconds) | The first request time plus the window duration in milliseconds. Increments keep the value for calculating the retry delay. | `1796000060000` |

The locale cookie `PARAGLIDE_LOCALE` and UI theme belong to their frameworks. Tool receipts use Runner, and AI/ACP manages approval rules, native sessions, and elicitation deadlines. [Runner data](runner.en.md) · [AI data](ai.en.md)

<a id="files"></a>

## Files and vectors

| Data | Ownership and access |
| --- | --- |
| Attachments and project patches | Storage key `agent/<owner>/<resourceId>`. Attachments are limited to 8 MiB. Patch previews contain the first 128,000 bytes and a `partial` flag. Authorized download returns the full patch. |
| Versioned workbench artifacts | Storage key `agent/<sha256(owner)>/artifacts/<resourceId>/<uuid>`. Content is stored by version and verified using a checksum. Markdown, HTML, tables, and charts are editable and limited to 1 MiB. Media and other published files are limited to 50 MiB. |
| Knowledge and personal memory | The collection is `agent_k_<knowledge base UUID without hyphens>`. The resource row tracks ownership. Memory uses `ai.memory.scoped({ objectId: owner, scope: { app: 'agent' } })`. AI and VecDB handle persistence and retrieval. |

<a id="events"></a>

## ACP receipts and events

Production stores ephemeral text in Redis Streams at `hai:agent:response:<receipt>:<generation>`. Entries contain an increasing sequence and expire one hour after a new append. Each stream keeps up to 1,024 entries. The Redis `keyPrefix` still applies to this logical key. The workspace loads a RelDB snapshot and uses two cursors scoped to a receipt and execution generation to resume control events and text. A text page contains at most 32 entries. The Runner API scans indexed active turns and archives the final reply, chart, and up to 100 summary items. A turn version check protects the update. Archival continues after the browser disconnects.

A tool command can exit with code 0 even if the turn fails. Use the receipt to check the final Runner status, the RelDB archive and any writes to external systems. Do not repeat a write until you know its outcome.

For PostgreSQL `55P03`, identify the statement waiting for a lock. The background vector scanner schedules another attempt if it cannot lock `hai_ai_memory_vector_scan_write_gate`. If the wait involves `hai_runner_executions`, use the receipt to [check the task status and control events](runner.en.md#event-write-failure).

| Event | Fields read by the browser |
| --- | --- |
| `text`, `thought` | `text`, with an optional `messageId` for merging thoughts. |
| `plan`, `plan-removed` | `content/status/priority?` per `entries` item, or `planId/markdown`. |
| `tool`, `terminal` | `id/title/kind/status/input/result/content` merge by tool ID. Diffs carry `path/oldText/newText/truncated?`. `terminalId` associates output with `output/exitCode?/signal?/truncated?`. |
| `approval`, `elicitation` | `approvalId/summary` for permissions. An elicitation carries `id/deadline/mode/message` and a `schema` or `url`. `elicitation-resolved` ends the wait, and `elicitation-complete` can follow for a URL. |
| `commands`, `config` | `name/description/inputHint?` for each command, or `options/editable/revision` for settings. Commands and configuration belong to the current session. |
| `citation`, `artifact`, `usage` | `id/title/excerpt`, `id/name`, or context `used/size`. |

<a id="example-data"></a>

This redacted excerpt comes from `GET /api/workspace?task=<task UUID>&after=10`. Send `after=11` on the next read. `createdAt` is in Unix milliseconds.

```json
{
  "task": { "id": "11111111-1111-4111-8111-111111111111", "title": "Release notes review" },
  "turns": [{ "id": "22222222-2222-4222-8222-222222222222", "receipt": "execution-id", "status": "running" }],
  "events": [{
    "sequence": 11,
    "createdAt": 1796000000200,
    "data": { "type": "tool", "id": "edit-draft", "status": "completed" }
  }]
}
```
