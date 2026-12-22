# @h-ai/scheduler 配置

[简体中文](scheduler.md) · [English](scheduler.en.md) · [日本語](scheduler.ja.md) · [README](../../../packages/scheduler/README.md)

[最小接入](../function/scheduler.md#quick-start) · [接口参考](../function/scheduler.md#api-reference) · [数据结构](../data/scheduler.md) · [配置项与归属](#configuration-fields)

<a id="scheduler-配置"></a>

<a id="configuration-entry"></a>

## 配置入口

生成的项目把调度器的设置放在 `config/_scheduler.yml`。应用启动时从 `core.config.get('scheduler')` 读取并交给 `scheduler.init()`。用环境变量覆盖时使用 `HAI_SCHEDULER_` 前缀。见[配置来源和覆盖顺序](runtime.md#配置从哪里来)。

先用 `reldb.init()` 连接数据库。多个调度器进程需要用同一个数据库，才能协调由谁执行任务。应用通过 `scheduler.register()` 交给调度器具体任务的 Cron 表达式、时区和处理函数，也可以在初始化时用 `tasks` 提供首批任务，用 `hooks` 设置任务开始或结束时的回调。

<a id="configuration-fields"></a>

## 配置清单

| 配置项 | 类型与单位 | 省略时 | 作用 |
| --- | --- | --- | --- |
| `enableDb` | 仅 `true` | `true` | 执行状态写入已初始化的 RelDB。 |
| `tickInterval` | 整数，100–2147483647 毫秒 | `1000` | 扫描到期任务的间隔。 |
| `leaseMs` | 整数，1000–86400000 毫秒 | `300000` | 领取和每次续租后保有执行权的时长。 |
| `nodeId` | 非空字符串 | 自动生成 UUID | 标识执行节点，部署时可指定便于排查的名称。 |
| `retentionDays` | 正整数，天 | 不按时间删除 | 按每次尝试的开始时间 `started_at` 删除过期日志。 |
| `maxLogs` | 正整数，条 | 不按条数删除 | 按 `started_at`、`id` 降序保留最新的 N 条日志，所有任务合计。 |

两个清理条件可以同时使用。日志写入成功后先按天数、再按总条数清理 `hai_scheduler_logs`。例如保留 30 天、最多 1000 条，最近 30 天有 1200 条就保留最新的 1000 条。任务定义和[执行回执](../data/scheduler.md#table-hai-scheduler-executions)仍在。

<a id="execution-lease"></a>

### 执行租约的用途

多个节点共用数据库时，数据库记录每次执行由谁负责、执行权何时到期。设 `leaseMs: 60000` 时，节点领取后拥有 60 秒执行权，仍在处理任务时约每 20 秒续签一次，每次成功续签都会把截止时间延到续签时刻之后 60 秒。

如果节点崩溃或无法续签，其他节点会等到最后一次租约到期，再在扫描时处理这条记录。尚未开始的任务可以重新领取。已经开始的任务只有在声明了幂等性且还有尝试次数时才能接管，否则会标记为 `unknown`，等待核对外部结果。旧节点失去执行权后无法提交终态。

例如，节点在 12:00:00 领取任务，12:00:20 成功续签，随后失联。其他节点最早在 12:01:20 之后接管符合条件的执行。缩短租期能更早发现失联，也会让短暂的数据库故障或进程停顿更容易导致失租。任务可以在持续续签时运行超过一轮租期。API 和 JS 处理器的单次执行时限由各自的 `timeout` 设置。

<a id="configuration-examples"></a>

## 配置示例

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
tickInterval: 1000
leaseMs: 300000
nodeId: orders-scheduler-east
retentionDays: 30
```

### 开发环境只保留少量执行日志

写入 `config/_scheduler.yml`。最多保留 200 条执行日志，并清理超过 7 天的日志；两项限制各自生效。这里不配置具体任务，任务名称、Cron、时区和执行函数由应用注册。

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-dev
tickInterval: 1000
maxLogs: 200
retentionDays: 7
```

### 多个进程共用调度数据库

各进程连接同一数据库，并使用不同的 `nodeId`，例如另一台使用 `orders-scheduler-west`。每秒检查一次待执行任务，按上述 60 秒租期协调多个进程。

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
nodeId: orders-scheduler-east
enableDb: true
tickInterval: 1000
leaseMs: 60000
retentionDays: 30
```

### 生效与核对

修改租约时核对执行续租和未知状态处理；中断调度器可能使外部副作用结果未知。清理配置只影响可清理的执行记录。多节点示例见[租约、时间与未知执行](operations.md#scheduler租约时间与未知执行)。
