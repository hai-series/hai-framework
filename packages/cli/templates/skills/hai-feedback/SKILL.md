---
name: hai-feedback
description: "接入 @h-ai/feedback 首帖现场、反馈对话、补充请求、状态或附件。"
---

# hai-feedback

## 选择列表与查询

- 个人查看接 `reports.listMine`，后台接 `reports.list`，分别对应服务端 `feedback.listMine` 和 `feedback.list`。沿用 Fullstack 的个人与处理人员两套 actions，按角色区分读取、回复与处理权限。接口以实际安装版本为准。
- `FeedbackList` 支持状态、分页和对话，适合个人查看或简单处理队列。需要与其他管理页一致的正文、日期筛选和列设置时，按已交付的 `hai-ui` 核对 `CrudPage`、控制器和 `FeedbackDetail`，复用会话与附件操作。不要在 `FeedbackList` 外另挂一套查询和分页。
- Kit 与 Serv 使用同一 `FeedbackListInputSchema`。列表支持 `search`（首帖正文，去掉两端空格后最多 256 个字符）、`startTime`（含）与 `endTime`（不含），时间为首帖提交的 Unix 毫秒。应用负责业务时区与条件映射。权限、状态和筛选先于分页和计数，禁止逐页读取再筛。旧版缺字段时按[公共缺口](../hai-app-create/framework-reuse.md#公共缺口)记录。

## 接入

在服务端先初始化 RelDB。校验 `_feedback.yml`，提供同库内区分应用的稳定 `appId`，再调用 `feedback.init` 并检查结果。关闭时先等待 `feedback.close`，再关闭 RelDB。

- Kit 通过 `kit.createFeedbackHandler` 挂载 GET、POST、PATCH。Serv 通过 `serv.createFeedbackProcedures` 挂载 `apiContract.feedback`。可信回调从当前会话解析 `scopeId`、`userId` 和权限。反馈接口的范围用于数据隔离。
- 登录用户具备 `feedback:create` 可提交。作者使用 `reports.listMine` 查询并回复本人反馈。处理人员拥有 `feedback:read` 才能访问同范围的管理列表，另有 `feedback:process` 才能回复、要求补充或标记状态。
- `reports.submit({ id, body, attachments?, capture? })` 原子保存首帖、附件和选中的现场。`capture` 可带截图、浏览器日志、操作回放、录屏或服务端日志勾选。回复与补充请求使用 `reports.addMessage({ id, messageId, kind, body, attachments? })`。人员发送 `request_info` 时转为 `awaiting_user`，作者回复后回到 `pending`。`reports.setStatus` 可标记 `handled` 或恢复 `pending`。
- 默认每次最多 5 个手动附件，每个 5 MiB，首帖现场与附件共享 10 MiB。浏览器日志和操作回放默认回看 5 分钟，短录屏由用户授权，默认最长 60 秒。用 `limits` 和 `capture` 覆盖这些容量。服务端日志按本实例内存中的可信用户、范围和请求编号匹配，宿主应在已认证业务请求中提供与反馈一致的范围。
- 先判断 `HaiResult.success`。调用方为提交或消息预生成 UUID，响应丢失时原样重试。正文、消息类型或附件变更时更换 UUID，复用原编号会返回 `CONFLICT`。服务端临时日志不参与比较。先用 `reports.get` 读首帖，分页读取 `reports.listMessages`。点击文件时调用鉴权后的 `attachments.get`，按附件 `kind` 预览现场或下载。
- 用 `FeedbackModal` 提交、`FeedbackList` 查看列表和进入对话。已登录页面向 `FeedbackModal` 传入当前账号的 `captureKey`，换号时更新标识，退出时卸载。只给有处理权限的视图启用 `canProcess`。把已鉴权的 `api.feedback.limits()` 读取函数传给 `FeedbackModal.getLimits` 和 `FeedbackViewActions.getLimits`，提交与对话表单沿用服务端限额。
- 开启传输加密时，将 `@h-ai/api-contract/feedback` 的 `apiContract.feedbackTransportRoutes(apiPrefix, feedback.config?.limits.maxTotalFileBytes)` 合入 `routePlaintextBytes`，同时确认反向代理容量。
- `retention.days` 默认为 0，表示长期保留。设为正数后，按数据库时间从最近活动计算到期，删除前再次核对活动时间，从读取结果移除并在启动和每小时级联清理。

验证用两个同范围账号实际走提交流程，检查双方回复、图片与文档、补充请求的状态变化及跨用户或跨范围拒绝。详细 API 和限制见已安装 `@h-ai/feedback` README 所链接的手册。

服务端日志摘录在有活动 Span 时包含 `traceId` 和 `spanId`。按请求排除本次反馈日志时仍使用 `requestId`。
