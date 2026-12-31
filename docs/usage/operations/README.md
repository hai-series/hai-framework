# 部署与运维

在目标环境中发布 Hai 应用、验证新版本，并在出现问题时依据部署回执和业务记录决定如何恢复。

[用 OpenTelemetry 追踪跨服务请求](tracing.md)

## 部署和验证

以下步骤适用于已启用 Deploy 和 `deploy` 脚本的应用。

1. 明确本次的目标环境、应用制品和需要更新的服务。首次部署前核对目标机的运行时、SSH 访问、持久数据、域名与 HTTPS 配置。[部署配置](../configuration/delivery.md)
2. 在工程根目录用 `pnpm run deploy --env test --plan` 查看部署计划，`test` 对应已配置的环境。增量更新前用 `--inspect-remote` 核对远端成功基线。[部署计划与发布](deployment.md#inspect-release-plan)
3. 检查部署健康，使用测试账号完成一条受本次变更影响的业务流程，并核对既有数据仍可访问。记录环境、制品版本、部署 ID 与验收结果。[发布验收](deployment.md#deliver-and-verify)

## 诊断和恢复

| 情况 | 要核对的信息 | 操作指南 |
| --- | --- | --- |
| 发布中断或公开入口不可用 | 部署 ID、目标机的 `result-<部署ID>.json` 和 `current`，再检查实际容器和公开路径 | [发布失败与回退](deployment.md#recover-a-release) |
| 用户操作报错或反馈附件打不开 | 反馈时间、请求路径、追踪编号和业务记录状态。需要重试写入时先确认原操作的结果 | [反馈和故障排查](feedback.md) |
| 执行节点准备下线 | 用 `nodeId` 和 `generation` 匹配心跳，检查 `draining` 和 `active` | [排空与核验](nodes.md) |

排查涉及任务、审计、通知或反馈的故障时，可按配置文件定位对应模块。[运行能力配置](../configuration/operations.md)
