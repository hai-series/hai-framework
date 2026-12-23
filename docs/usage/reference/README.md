# 技术参考

按包名或要完成的工作查找。每个模块的配置页说明字段和生效时机，API 页给出依赖、最小示例与调用签名，数据页说明响应字段和记录由谁保存。

[English](README.en.md) · [日本語](README.ja.md)

[配置参考](../configuration/README.md) · [API 参考](../function/README.md) · [数据结构](../data/README.md)

- **文件列表里没有订单号**。先看 [Storage 列表和详情的差别](../data/storage.md#listing-page)，再按对象键[读取文件属性](../function/storage.md#files)。
- **调高反馈附件上限**。先改[单个文件和单次合计上限](../configuration/feedback.md#configuration-fields)，再按实际 API 前缀[计算传输容量](../function/api-contract.md#feedback-budget)，最后核对[消息和附件的回执](../data/feedback.md#message-result)。
- **哪些进程可以下线**。从[节点心跳](../data/runner.md#table-hai-runner-nodes)的 `generation` 查[排空状态](../function/runner.md#drain)，再[核对未结算任务](../operations/nodes.md)。

<a id="ref-runtime"></a>

## 运行基础与 HTTP

| 模块 | 常见任务 | 最小接入 | 配置 | API | 数据 |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/core` | 加载配置、写日志、处理 `HaiResult` | [最小接入](../function/core.md#quick-start) | [配置](../configuration/core.md) | [API](../function/core.md) | [数据](../data/core.md) |
| `@h-ai/api-contract` | 定义客户端与服务端共用的 API 契约 | [最小接入](../function/api-contract.md#quick-start) | [配置](../configuration/api-contract.md) | [API](../function/api-contract.md) | [数据](../data/api-contract.md) |
| `@h-ai/api-client` | 调用类型化 API，处理会话刷新 | [最小接入](../function/api-client.md#quick-start) | [配置](../configuration/api-client.md) | [API](../function/api-client.md) | [数据](../data/api-client.md) |
| `@h-ai/crypto` | 加解密、哈希与密钥管理 | [最小接入](../function/crypto.md#quick-start) | [配置](../configuration/crypto.md) | [API](../function/crypto.md) | [数据](../data/crypto.md) |
| `@h-ai/serv` | 启动独立 HTTP 服务并挂载契约 | [最小接入](../function/serv.md#quick-start) | [配置](../configuration/serv.md) | [API](../function/serv.md) | [数据](../data/serv.md) |
| `@h-ai/kit` | 在 SvelteKit 装配请求、鉴权与路由 | [最小接入](../function/kit.md#quick-start) | [配置](../configuration/kit.md) | [API](../function/kit.md) | [数据](../data/kit.md) |

<a id="ref-data"></a>

## 数据与文件

| 模块 | 常见任务 | 最小接入 | 配置 | API | 数据 |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/reldb` | 查询 SQL、编排事务与管理业务表 | [最小接入](../function/reldb.md#quick-start) | [配置](../configuration/reldb.md) | [API](../function/reldb.md) | [数据](../data/reldb.md) |
| `@h-ai/cache` | 读写缓存、设置过期并协调分布式锁 | [最小接入](../function/cache.md#quick-start) | [配置](../configuration/cache.md) | [API](../function/cache.md) | [数据](../data/cache.md) |
| `@h-ai/storage` | 存放对象、控制读写或签发临时下载链接 | [最小接入](../function/storage.md#quick-start) | [配置](../configuration/storage.md) | [API](../function/storage.md) | [数据](../data/storage.md) |
| `@h-ai/vecdb` | 建集合、保存向量并按相似度检索 | [最小接入](../function/vecdb.md#quick-start) | [配置](../configuration/vecdb.md) | [API](../function/vecdb.md) | [数据](../data/vecdb.md) |
| `@h-ai/datapipe` | 清洗文本并切成供检索的片段 | [最小接入](../function/datapipe.md#quick-start) | [配置](../configuration/datapipe.md) | [API](../function/datapipe.md) | [数据](../data/datapipe.md) |

<a id="ref-business"></a>

## 业务功能与界面

| 模块 | 常见任务 | 最小接入 | 配置 | API | 数据 |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/credential` | 按用途使用 | [最小接入](../function/credential.md#quick-start) | [配置](../configuration/credential.md) | [API](../function/credential.md) | [数据](../data/credential.md) |
| `@h-ai/iam` | 登录、会话、账号管理和授权 | [最小接入](../function/iam.md#quick-start) | [配置](../configuration/iam.md) | [API](../function/iam.md) | [数据](../data/iam.md) |
| `@h-ai/audit` | 记录、查询并归档业务审计事件 | [最小接入](../function/audit.md#quick-start) | [配置](../configuration/audit.md) | [API](../function/audit.md) | [数据](../data/audit.md) |
| `@h-ai/feedback` | 提交并跟进带附件的反馈 | [最小接入](../function/feedback.md#quick-start) | [配置](../configuration/feedback.md) | [API](../function/feedback.md) | [数据](../data/feedback.md) |
| `@h-ai/payment` | 创建和查询支付订单，处理通知与退款 | [最小接入](../function/payment.md#quick-start) | [配置](../configuration/payment.md) | [API](../function/payment.md) | [数据](../data/payment.md) |
| `@h-ai/reach` | 发送通知，处理延迟投递与重试 | [最小接入](../function/reach.md#quick-start) | [配置](../configuration/reach.md) | [API](../function/reach.md) | [数据](../data/reach.md) |
| `@h-ai/scheduler` | 定时或手动运行任务并查看执行记录 | [最小接入](../function/scheduler.md#quick-start) | [配置](../configuration/scheduler.md) | [API](../function/scheduler.md) | [数据](../data/scheduler.md) |
| `@h-ai/ui` | 接入 Svelte 组件、主题与业务界面 | [最小接入](../function/ui.md#quick-start) | [配置](../configuration/ui.md) | [API](../function/ui.md) | [数据](../data/ui.md) |
| `@h-ai/capacitor` | 在移动端使用安全存储、推送和设备能力 | [最小接入](../function/capacitor.md#quick-start) | [配置](../configuration/capacitor.md) | [API](../function/capacitor.md) | [数据](../data/capacitor.md) |

<a id="ref-ai"></a>

## AI 与工具

| 模块 | 常见任务 | 最小接入 | 配置 | API | 数据 |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/ai` | 调用模型、检索知识并接入 Agent 协议 | [最小接入](../function/ai.md#quick-start) | [配置](../configuration/ai.md) | [API](../function/ai.md) | [数据](../data/ai.md) |
| `@h-ai/tools` | 定义、校验和授权执行工具 | [最小接入](../function/tools.md#quick-start) | [配置](../configuration/tools.md) | [API](../function/tools.md) | [数据](../data/tools.md) |
| `@h-ai/tools-runner` | 提交工具任务并按回执查询进度 | [最小接入](../function/tools-runner.md#quick-start) | [配置](../configuration/tools-runner.md) | [API](../function/tools-runner.md) | [数据](../data/tools-runner.md) |

<a id="ref-delivery"></a>

## 构建、部署与执行

| 模块 | 常见任务 | 最小接入 | 配置 | API | 数据 |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/cli` | 新建应用、添加模块并构建、升级应用 | [最小接入](../function/cli.md#quick-start) | [配置](../configuration/cli.md) | [API](../function/cli.md) | [数据](../data/cli.md) |
| `@h-ai/deploy` | 将构建产物发布到目标环境并核对结果 | [最小接入](../function/deploy.md#quick-start) | [配置](../configuration/deploy.md) | [API](../function/deploy.md) | [数据](../data/deploy.md) |
| `@h-ai/runner` | 异步运行任务并持久化状态、事件和结果 | [最小接入](../function/runner.md#quick-start) | [配置](../configuration/runner.md) | [API](../function/runner.md) | [数据](../data/runner.md) |

<a id="ref-example"></a>

## 示例应用

用 Hai Agent 了解这些模块在一个部署中如何协作。

[Hai Agent 配置](../configuration/agent.md) · [Hai Agent API](../function/agent.md) · [Hai Agent 数据](../data/agent.md)
