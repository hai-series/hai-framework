# 滚动升级时排空 Runner 节点

[简体中文](nodes.md) · [English](nodes.en.md) · [日本語](nodes.ja.md)

**升级前核对执行库。** 本版要求 `hai_runner_executions` 含 `execution_token` 和 `manual_retention`。初始化只创建缺少的表，不为旧表补列。使用新执行库前先排空旧任务，保留原库供核对。连接同一执行库的 API 与执行进程应使用相同版本。 [`hai_runner_executions`](../data/runner.md#table-hai-runner-executions)

先确认替代节点已有心跳，记下旧进程的 `nodeId` 与 `generation`。同名节点重启后代次会改变。

在待下线的执行进程调用 `await runner.drain()`，检查成功后用 `runner.isDraining` 确认。正在领取的任务可以完成领取。此后只接收控制消息，释放空闲预热，继续续租、响应取消和结算。管理端调用 `await runner.nodes()`，根据 nodeId 和 generation 查找该进程。等 active 为 0 再调用 `runner.close()`，提前关闭会取消任务。slots 按节点汇总，相同节点名的多代进程共享额度，未核验占位仍消耗容量。心跳消失只能说明超过租约时间，不能证明资源已释放。

## 根据检查结果行动

[排空示例](../function/runner.md#drain) · [节点心跳](../data/runner.md#table-hai-runner-nodes)

- `waiting` — 保留旧进程并继续观察，核对仍在运行的任务。
- `ready` — 由宿主关闭该代次的 Runner，检查关闭结果后再释放数据库连接。
- `unknown` — 未发现目标代次。核对原进程及资源。这是示例的观察结果。若执行记录本身也是 `unknown`，按[原节点核验](../function/runner.md#reconciliation)，另查业务是否已完成，避免重复提交。
