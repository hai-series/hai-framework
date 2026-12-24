---
name: hai-tools
description: "用 @h-ai/tools 定义、注册和执行工具，或用 @h-ai/tools-runner 提交、查询和恢复持久任务。"
---

# hai-tools

## 选择接入方式

先核对已有工具注册、产物回调和执行回执。应用提供资源授权、业务参数与写入约束。需要持久任务时沿用 Runner 的查询、取消和恢复，避免在页面再维护同一任务状态机。

通用项目在 `package.json` 直接声明 `@h-ai/tools` 或 `@h-ai/tools-runner` 后，运行 `hai init` 可补齐本指南。两者共用一份 `hai-tools`，已有文件会保留。

| 要完成的任务 | 导入与操作 |
| --- | --- |
| 直接校验和执行短时业务函数 | 从 `@h-ai/tools` 导入 `tools`，使用 `define()` 或 `createRegistry()`。 [独立调用示例](reference.md) |
| 校验和局部修改 UI 原型 | 从 `@h-ai/tools/server` 使用 [原型工具](server-guide.md#在服务端修改原型)，由宿主授权并执行条件写入。 |
| 读取、保存或分析应用文件 | 在 Node 从 `@h-ai/tools/server` 导入 `tools`，给 `tools.createArtifactTools()` 提供宿主的资源访问回调。 [产物接入](server-guide.md#接入现成作业) |
| 保存任务和回执，之后查询、恢复或取消 | 在 Node 从 `@h-ai/tools-runner` 导入 `toolsRunner`，将初始化完成的 Runner 交给 `toolsRunner.createService()`。 [求和服务与回执示例](server-guide.md) |
| 调用文档、Office、OCR、网页与视频容器 | 在 `toolsRunner.createService()` 的工具集合里加入 `toolsRunner.createJobTools()` 返回的工具和环境绑定。 [容器环境](server-guide.md#接入现成作业) |
| 在同一窗口中填写、点击和下载 | 由宿主提供隔离浏览器和授权回调，使用 [会话工具](server-guide.md#在同一个浏览器窗口连续操作)。 |
| 从终端独立运行现成容器 | 按已安装包 `node_modules/@h-ai/tools/jobs/README.md` 中的镜像和输入示例运行。 |

为工具定义 Zod 参数。返回普通数据时用 `handler`，已有 `HaiResult` 时用 `resultHandler`。注册、执行和服务请求先检查 `success`。由可信宿主绑定身份，在访问资源时复核权限。创建持久服务时借用 Runner，服务的 `close()` 只注销自身处理器，Runner 由宿主释放。

业务调用可独立使用。接入模型时，`ai.tools.adapt(registry)` 将模型请求转成同一个注册器的调用。
