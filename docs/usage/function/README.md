# API 参考

按包查找公开导入路径、初始化依赖、调用签名、参数默认值、返回值和失败处理。模块页包含最小接入示例和按能力划分的接口清单。工厂返回的实例、CLI 命令和 Svelte 组件按各自公开入口使用。

- 接入模型前先核对 AI 模块依赖和最小调用流程。[AI 快速开始](ai.md#quick-start)
- 查找 `HaiResult`、公开错误与追踪信息的处理方式。[Core 结果与错误](core.md#error-api)
- 查找生成、构建、部署应用的命令及选项。[CLI 命令](cli.md#api-reference)

配置文件字段见[配置参考](../configuration/README.md#modules)。响应字段和持久化记录见[数据结构](../data/README.md)。

## 运行基础与接口

[core](core.md) · [api-contract](api-contract.md) · [api-client](api-client.md) · [crypto](crypto.md) · [serv](serv.md) · [kit](kit.md)

## 数据与文件

[reldb](reldb.md) · [cache](cache.md) · [storage](storage.md) · [vecdb](vecdb.md) · [datapipe](datapipe.md)

## 应用能力

[iam](iam.md) · [ai](ai.md) · [tools](tools.md) · [tools-runner](tools-runner.md) · [audit](audit.md) · [feedback](feedback.md) · [payment](payment.md) · [reach](reach.md) · [scheduler](scheduler.md) · [ui](ui.md) · [capacitor](capacitor.md) · [Hai Agent](agent.md)

## 构建与执行

[cli](cli.md) · [deploy](deploy.md) · [runner](runner.md)
