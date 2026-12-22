# Drain a Runner node during a rolling upgrade

[简体中文](nodes.md) · [English](nodes.en.md) · [日本語](nodes.ja.md)

**Check the execution database first.** This version requires `execution_token` and `manual_retention` in `hai_runner_executions`. Initialization creates missing tables but does not add columns to existing tables. Drain existing jobs before switching to a new database and keep the old one for reconciliation. Run the same version on API and executor processes sharing a database. [`hai_runner_executions`](../data/runner.en.md#table-hai-runner-executions)

Verify the replacement has a heartbeat. Record the old process’s `nodeId` and `generation`. Restarting changes the generation.

Call `await runner.drain()` locally and check success and `runner.isDraining`. Pending claims may finish. Only control messages remain eligible. Idle warm resources retire while leases, cancellation and settlement continue. Use `await runner.nodes()` to find the exact nodeId and generation. Wait for active to reach zero before `runner.close()`, which cancels outstanding work. Slots include unresolved reservations across generations of the same node. A missing heartbeat after the lease interval does not establish physical cleanup.

## Act on the result

[Drain helper](../function/runner.en.md#drain) · [Node heartbeats](../data/runner.en.md#table-hai-runner-nodes)

- `waiting` — Keep the old process running and monitor its jobs.
- `ready` — Close Runner for that generation. Check the result before releasing database connections.
- `unknown` — The generation is absent. Verify the process and resources. If an execution itself has state `unknown`, follow [reconciliation](../function/runner.en.md#reconciliation) and check the business outcome before resubmitting.
