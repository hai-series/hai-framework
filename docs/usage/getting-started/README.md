# 从创建到首次交付

[手册首页](../README.md) · [准备环境](../overview/environment.md) · [English](README.en.md) · [日本語](README.ja.md)

以带登录的 Fullstack Web 应用为例。每一步都有可以观察的结果，已有项目从对应步骤继续即可。

<a id="create-and-run"></a>

## 第一步：创建并运行

选好 CLI 版本和模板，运行项目。打开终端显示的页面，确认可以用生成的初始账号登录。 [创建项目](create.md)

<a id="develop-a-feature"></a>

## 第二步：实现一个功能

先配置环境，再写接口契约、业务权限和页面。用一条真实操作验证成功、无权限和提交失败时的结果。 [配置与开发](develop.md)

用独立 API 时跟做 [Serv 订单运营台](serv.md)，同源 SvelteKit 应用看 [Kit 订单运营台](kit.md)。要让 ACP 智能体调用自己的工具，可以跟做[合同提取](acp-tools.md)，从文件输入到容器执行和结果回执。

<a id="build-an-artifact"></a>

## 第三步：生成对应制品

按部署方式选择源码编译、静态文件、服务镜像或原生安装包。核对版本、架构、构建 ID 和实际产物。 [编译与打包](build.md)

<a id="release-and-upgrade"></a>

## 第四步：发布、验证与后续升级

先查部署计划，再发布并用真实请求验证，后续可按服务增量更新。升级时检查公开 API、配置与 Skills，完成迁移后沿同一路线重新验收。 [发布与运维](../operations/README.md) · [升级框架](upgrade.md)
