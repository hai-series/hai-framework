# 技术参考

从你已经使用的 `@h-ai/*` 包出发，查证配置字段、调用签名或运行时记录。选择需要核对的契约，再按包名定位模块。

[English](README.en.md) · [日本語](README.ja.md)

| 要核对什么 | 从哪里查 |
| --- | --- |
| 配置文件、环境变量、默认值和覆盖顺序 | [配置参考](../configuration/README.md) |
| 依赖、公开入口、参数、返回值和失败处理 | [API 参考](../function/README.md) |
| 数据库表、缓存键、文件记录和保留规则 | [数据结构](../data/README.md) |

例如，接入 IAM 会话时，从 [IAM 配置](../configuration/iam.md) 确认会话有效期，从 [IAM API](../function/iam.md) 查登录和续期的调用方式，再从 [IAM 数据结构](../data/iam.md) 核对会话记录及缓存键。需要按步骤把会话接入页面时，见[登录与授权指南](../development/authentication.md)。
