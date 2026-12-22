# 构建订单运营台

用同一个 Fullstack 项目练习从数据库和类型化 API 到浏览器界面的完整开发流程。完成基础部分后，可以用 `business_operator` 录入订单，再以 `audit_admin` 身份验证只读权限。审计记录、附件、通知、AI 与部署为后续练习，各步会说明接入前提。

[English](tutorial.en.md) · [日本語](tutorial.ja.md)

**已有项目**　继续使用 `my-app`。下文的 `order-console` 对应 `my-app`，`orderConsoleContract` 对应 `myAppContract`。服务仍在运行时，直接[核对账号](create.md#first-run-check)。

<a id="first-order"></a>

## 先跑通一单

只做前三章，就能从浏览器录入一笔 1250 分的订单并换账号查看。第四章的第一节给新订单加上审计。附件、通知、AI 和部署可以单独选做，跳过这些内容不影响基础录单。

| 到这里为止，你可以…… | 这一章会接上 |
| --- | --- |
| [启动服务并登录](create.md) | CLI、Core 配置、Fullstack 模板 |
| [把订单保存到数据库并提供接口](serv.md) | RelDB、API Contract、Serv、IAM |
| [用浏览器新建订单，换账号验证权限](kit.md) | API Client、Svelte 与 Hai UI、IAM 会话、Crypto |
| [给订单保留审计记录，规划附件和日汇总](develop.md) | Audit、Storage、Scheduler、Reach、Feedback |
| [让 AI 回答订单问题并受控读取数据](acp-tools.md) | AI、Tools、Tools Runner、Runner、ACP |
| [检查改动并交给测试环境](build.md) | CLI 构建、Deploy、升级预检 |

<a id="tutorial-scope"></a>

## 开发环境与示例范围

先按[环境要求](../overview/environment.md)准备 Git、Node.js、pnpm、浏览器和 npm registry 访问。初次运行用生成的本地配置即可。已按快速开始创建 `order-console` 时，可以直接[检查两个业务账号](create.md#first-run-check)。

练习中的账号属于同一个运营团队。订单号由服务端生成，金额统一记整数分。接到多个商户时，从会话解析商户范围，把范围带进订单查询和附件授权，再开放接口。本机 SQLite、内存缓存和测试配置适合练习，部署多节点前要换成共享服务。

已经有项目的读者可以直接找对应环节。SvelteKit 应用可把同一订单服务放在 Kit 的服务端路由下。需要确认完整配置项或模块返回值时，查阅各章末尾的模块文档。 [框架总览](../overview/README.md) · [模块 API](../function/README.md)

<a id="extend-orders"></a>

## 同一套订单继续扩展

| 要增加的能力 | 接入位置和数据边界 |
| --- | --- |
| [合并采购合同或 CSV](../function/datapipe.md) | 把已校验的导入列交给 DataPipe 提取和清洗。先生成可预览的结果，再由有写权限的人确认入库。 |
| [搜索历史凭证](../function/vecdb.md) | 给已授权的凭证做索引。用 VecDB 召回 ID 后，再从订单库核对范围和权限。 |
| [服务从一台扩到多台](../function/cache.md) | 使用共享 Cache 保存会话、限流计数和加密握手状态。订单交易仍写 RelDB。 |
| [客户在线付款](../function/payment.md) | 由服务端读取订单金额并调用 Payment。验签、匹配订单、对账后再推进状态，重复通知只处理一次。 |
| [外勤拍摄凭证](../function/capacitor.md) | 在 Capacitor 宿主复用订单页，明确相机权限和选取失败。凭证按相同的附件授权流程上传，退出后清理私有状态。 |
| [让操作员录音或听汇总](../function/ai.md#audio) | 在已授权的设备上选择转写或合成模型。音频只有明确确认时才保存为订单附件。 |
| [服务之间委托工作](../function/ai.md#a2a) | 用 A2A 发布受管能力或用 ACP 接入工作区。主体来自已认证的会话，每轮只授予订单所需工具。 |
| [操作员报告问题](../function/feedback.md) | 让反馈关联订单号和请求 ID。处理意见走 Feedback，私有附件仍需要授权。 |

[开始生成项目](create.md) · [快速开始](README.md)
