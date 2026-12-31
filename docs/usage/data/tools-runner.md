# @h-ai/tools-runner 数据结构

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.md)

[最小接入](../function/tools-runner.md#quick-start) · [接口参考](../function/tools-runner.md#api-reference) · [配置](../configuration/tools-runner.md)

Tools Runner 不建自己的表，也没有自己的缓存键。它把每次工具调用变成一条 **Runner 任务**，数据全部落在 Runner 的四张表里；自己只维护两类运行时对象：

- `ToolReceipt` (`{ id, key, revision }`) 每次执行的公开标识，同键重建时改变。内部执行令牌始终留在服务端。
- `ToolRun`：读取 Runner 执行记录和事件后投影出来的回执对象，不落库。

产物字节由宿主的文件接口保存，Runner 只保存产物引用。任务正文、事件和结果的字段与限制见 [Runner 数据结构](runner.md) 和 [产物契约](tools.md#artifact-access)。

## 用到的 Runner 表

| 表 | Tools Runner 怎么用 |
| --- | --- |
| [`hai_runner_executions`](runner.md#table-hai-runner-executions) | 每次工具调用一行。`kind` 为 `hai.tools.<服务ID>.v1`；`request_json` 的 `input` 保存工具名、输入、`sessionId` 和可选 `environmentId`；绑定环境时 `capacity_class=tool` 并写 `environment_key`；结果写 `result_json`，失败写 `reason` |
| [`hai_runner_events`](runner.md#table-hai-runner-events) | 工具进度和 `tool-error` 事件；客户端用 `inspect` 按序号续读 |
| [`hai_runner_idempotency`](runner.md#table-hai-runner-idempotency) | **不使用**。服务的幂等靠提交时写入的 `idempotencyKey` 派生执行 ID，不涉及“换新键复用”的别名 |
| [`hai_runner_gate`](runner.md#table-hai-runner-gate) | 提交、领取、取消和结算经过协调行；Tools Runner 不直接读写它 |

工具服务的 `id` 只参与任务类型 `hai.tools.<id>.v1`，不改变 Runner 表结构；不同服务共用同一批表，靠 `kind`、`scope_key` 和 `environment_key` 区分。

<a id="runtime-tasks"></a>

## 任务、回执与状态

提交成功后，Runner 至少返回 `queued` 状态和完整回执。保存 `receipt`，之后用它查询、取消；响应丢失时用幂等键 `find` 找回。

| 对象 | 字段 | 含义 |
| --- | --- | --- |
| `ToolReceipt` | `id` | Runner 生成的 64 位十六进制执行编号 |
| `ToolReceipt` | `key` | 提交时的幂等键；调用方省略时由服务生成 UUID |
| `ToolReceipt` | `revision` | 每次执行的公开标识，同键重建时改变。内部执行令牌始终留在服务端。 |
| `ToolRun` | `receipt` | 上面的完整回执 |
| `ToolRun` | `status` | `queued`、`running`、`cancelling`、`succeeded`、`failed`、`cancelled`、`unknown` |
| `ToolRun` | `output?` | 成功时工具返回的 JSON；无返回值时为 `null` |
| `ToolRun` | `failure?` | Runner 记录的原因，例如 `handler-failed`、`queue-timeout`、`run-timeout`、`owner-lost` |
| `ToolRun` | `events`、`next` | 本页事件和下一页游标；提交返回 `[]` 和 `0` |

| `status` | 此时可以确认什么 |
| --- | --- |
| `queued` | Runner 已保存任务，等待执行节点领取 |
| `running` | 执行节点已领取，正在执行 |
| `cancelling` | 已记录停止请求，等待实际停止 |
| `succeeded` | 执行成功，读取 `output` |
| `failed` | 执行失败，结合 `failure` 和事件排查 |
| `cancelled` | 排队中取消或运行中停止；已发生的业务写入仍需核对 |
| `unknown` | Runner 无法确认结果；先核对业务效果，再按[核验流程](../function/runner.md#reconciliation)释放资源 |

任务受理后，`invoke` 因取消返回的 `error.ext.receipt` 可传给 `inspect`。传入 `idempotencyKey` 时，中止信号只结束本次等待，其他调用方仍可等同一个任务。要停止共享任务，请显式调用 `cancel`。省略键时，中止等待也会请求取消任务。

<a id="example-data"></a>

### 一次工具任务的进度和结果

应用以 `{ tenantId: 'demo', userId: 'alice' }` 在 `sum-demo` 服务提交 `sum`，参数 `{ a: 2, b: 3 }`，幂等键 `sum-2-plus-3`。首次提交拿到排队回执：

```json
{
  "receipt": {
    "id": "263f23b73db46ef9b8f3c891120f39d541a55d2b9d8b99116ec66def48fff51d",
    "key": "sum-2-plus-3",
    "revision": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  },
  "status": "queued",
  "events": [],
  "next": 0
}
```

稍后用同一回执查询，状态成功，结果是数字 `5`。求和函数没有写事件，游标仍为 `0`：

```json
{
  "receipt": {
    "id": "263f23b73db46ef9b8f3c891120f39d541a55d2b9d8b99116ec66def48fff51d",
    "key": "sum-2-plus-3",
    "revision": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  },
  "status": "succeeded",
  "output": 5,
  "events": [],
  "next": 0
}
```

容器作业成功时，`output` 只保存产物引用，不保存文件字节：

```json
{
  "artifacts": [
    {
      "id": "8d1c2f0a-6b7e-4f4a-93d1-2f5c1a9b7e42",
      "title": "result.docx",
      "kind": "file",
      "version": 1,
      "mediaType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    }
  ]
}
```

用这个 `id` 从宿主文件接口取回字节；Runner 表里只有引用和任务状态。

<a id="tool-events"></a>

### 续读事件与识别失败

处理器可以调用 `context.emit` 写进度；执行失败时，服务会写一条 `tool-error` 事件。下面的任务在受理后、执行阶段被授权拒绝：

```json
{
  "sequence": 1,
  "data": {
    "type": "tool-error",
    "error": {
      "code": "hai:tools:024",
      "message": "Tool execution is not authorized (traceId: 4bf92f3577b34da6a3ce929d0e0e4736)",
      "httpStatus": 403,
      "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
    }
  },
  "createdAt": 1767225600000
}
```

`inspect(receipt, context, { after: 0 })` 读到序号 `1` 后，下一次传回 `next` 的值 `1`；每次最多 100 条事件。没有更多事件时返回空列表并保留游标。自定义工具也可以写业务事件，例如 `{ "type": "progress", "percent": 50 }`，客户端按同一游标续读。`createdAt` 是数据库写入的毫秒时间。

失败时先看 `status`/`failure`，再看事件里的 `tool-error`：`code` 和 `httpStatus` 说明工具错误类别，`traceId` 用于和日志对齐。授权拒绝在提交和执行两个阶段都可能发生，两个阶段都返回 `FORBIDDEN`。

<a id="size-and-retention"></a>

## 大小与保留期

| 数据 | 限制和处理 |
| --- | --- |
| 提交数据、单条事件、最终输出 | 各为 512 KiB JSON；事件每任务最多 16 MiB、条数由 Runner `maxEvents` 限制（默认 10000） |
| 容器输入 | 单文件 50 MiB；总量取 50 MiB 与 `scratchMiB` 的较小值；容器内只读普通文件 |
| 容器产物 | 单文件 50 MiB；字节存宿主，任务只保存引用；发布在容器清理确认之后 |
| 工具服务请求时限 | `runTimeoutMs` 默认 300000 毫秒，可 1–86400000；排队时限 `queueTimeoutMs` 同范围 |
| 任务、事件、幂等键 | Runner `retentionMs` 默认保留七天，已核验 `unknown` 从核验时间起算；清理后 `find` 可能成功但 `data` 为 `undefined` |

需要长期保留业务结果时，由应用在自己的表里保存业务记录和产物 ID；Runner 只负责执行过程和有限期的回执。

## 运行时对象

- **服务实例**：`createService` 返回的对象持有本服务的处理器注册；`close()` 只注销处理器，不删除已有任务。
- **工具目录**：每次 `catalog`、`submit`、`execute` 都按当前主体重新调用 `createTools` 和 `enabled`，不缓存跨用户结果。
- **授权上下文**：`scope` 由宿主从已认证请求取得；服务不信任请求体里的身份字段。
- **执行句柄**：执行节点把真实 `RunnerContext` 注入 `RunnerToolServiceContext.execution`，工具据此写事件、启动容器和读取产物；提交端没有这个字段。

这些对象都只存在进程内，节点重启后由宿主重新创建服务；任务状态以 Runner 表为准。
