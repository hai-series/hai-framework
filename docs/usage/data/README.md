# 数据结构

[English](README.en.md) · [日本語](README.ja.md) · [技术参考](../reference/README.md)

按模块查找数据库表与索引、缓存键与有效期、文件元数据、响应对象及运行时记录。模块页标明数据由谁保存、何时读写或清理，并附带注明时间单位与脱敏范围的示例。

- 排查登录或访问权限时，查用户与授权表以及保存会话的缓存。[IAM 数据结构](iam.md)
- 核对附件保存在哪里、如何关联对象键和元数据。[Storage 对象存储](storage.md#object-storage)
- 解读回应中的结果和错误字段。[Core 数据结构](core.md)

判断记录是否能跨实例共享或在重启后保留时，一并核对实际选用的存储后端。[配置参考](../configuration/README.md#modules)

<a id="运行基础与接口"></a>
<a id="ref-runtime"></a>

## 运行基础与 HTTP

[core](core.md) · [api-contract](api-contract.md) · [api-client](api-client.md) · [crypto](crypto.md) · [serv](serv.md) · [kit](kit.md)

<a id="ref-data"></a>

## 数据与文件

[reldb](reldb.md) · [cache](cache.md) · [storage](storage.md) · [vecdb](vecdb.md) · [datapipe](datapipe.md)

<a id="应用能力"></a>
<a id="ref-business"></a>

## 业务功能与界面

[credential](credential.md) · [iam](iam.md) · [audit](audit.md) · [feedback](feedback.md) · [payment](payment.md) · [reach](reach.md) · [scheduler](scheduler.md) · [ui](ui.md) · [capacitor](capacitor.md)

<a id="ref-ai"></a>

## AI 与工具

[ai](ai.md) · [tools](tools.md) · [tools-runner](tools-runner.md)

<a id="构建与执行"></a>
<a id="ref-delivery"></a>

## 构建、部署与执行

[cli](cli.md) · [deploy](deploy.md) · [runner](runner.md)

<a id="ref-example"></a>

## 示例应用

[Hai Agent](agent.md)
