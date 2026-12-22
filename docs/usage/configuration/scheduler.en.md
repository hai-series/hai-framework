# @h-ai/scheduler Configuration

[简体中文](scheduler.md) · [English](scheduler.en.md) · [日本語](scheduler.ja.md) · [README](../../../packages/scheduler/README.en.md)

[Quick start](../function/scheduler.en.md#quick-start) · [API reference](../function/scheduler.en.md#api-reference) · [Data structures](../data/scheduler.en.md) · [Settings and owners](#configuration-fields)

## Configuration entry

Load `config/_scheduler.yml` and connect RelDB before initializing the scheduler. Scheduler requires a database. All scheduler processes in a deployment use the same database.

<a id="configuration-fields"></a>

## Configuration reference

| Field | Type and unit | When omitted | Purpose |
| --- | --- | --- | --- |
| `enableDb` | Only `true` | `true` | Save execution state in the initialized RelDB. |
| `tickInterval` | Integer, 100–2147483647 ms | `1000` | Interval between scans for due tasks. |
| `leaseMs` | Integer, 1000–86400000 ms | `300000` | Lease duration after a claim or renewal. |
| `nodeId` | Nonempty string | Generated UUID | Identify the worker in diagnostics. |
| `retentionDays` | Positive integer, days | No age limit | Expire logs by the start time of each attempt, `started_at`. |
| `maxLogs` | Positive integer, rows | No row limit | Across all tasks, keep the newest N rows by `started_at` then `id`, both descending. |

After saving logs, cleanup applies the age limit and then the row limit to `hai_scheduler_logs`. With 30 days and 1000 rows, 1200 entries from the last 30 days leave the newest 1000. Task definitions and [execution receipts](../data/scheduler.en.md#table-hai-scheduler-executions) remain available.

<a id="execution-lease"></a>

### How the execution lease works

The shared database records who owns each execution and when that ownership expires. With `leaseMs: 60000`, a node receives a 60-second lease when it claims an execution. While processing it, the node renews about every 20 seconds. Each successful renewal grants another 60 seconds from the time of renewal.

If the node stops renewing, a later scan can handle the execution once its last lease expires. Another node can claim work that has yet to start. For work that has started, takeover requires declared idempotency and remaining attempts. Otherwise, the execution becomes `unknown` and needs review of the external outcome. The former owner loses the ability to commit a final result.

For example, if a node claims a task at 12:00:00, renews at 12:00:20, then goes offline, an eligible execution can be taken over from 12:01:20 onward. A shorter lease helps detect unavailable nodes sooner and makes temporary database or process pauses more likely to cause lease loss. A task can run past one lease period as long as renewal succeeds. API and JavaScript handlers use their own `timeout` for each attempt.

## Configuration examples

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
tickInterval: 1000
leaseMs: 300000
nodeId: orders-scheduler-east
retentionDays: 30
```

### Keep a small execution history in development

Put this in `config/_scheduler.yml`. Keep at most 200 execution records and remove records older than seven days. Both limits apply independently. Register task names, Cron schedules, time zones and handlers in application code.

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-dev
tickInterval: 1000
maxLogs: 200
retentionDays: 7
```

### Use a shared scheduling database

Use the same database for all processes and a distinct `nodeId` for each, such as `orders-scheduler-west` on the other node. Scan for work every second and coordinate execution ownership with the 60-second lease described above.

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-scheduler-east
enableDb: true
tickInterval: 1000
leaseMs: 60000
retentionDays: 30
```
