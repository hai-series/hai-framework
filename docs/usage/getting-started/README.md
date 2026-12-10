# 快速开始

创建并启动一个带登录的 Web 应用。完成后，你可以在浏览器登录管理台，并在项目中找到页面、服务端和共享 API 契约。

<a id="prerequisites"></a>

## 环境要求

准备 Git、浏览器、Node.js `^22.23.4 || ^24.22.1 || ^26.12.1`、pnpm `>=12.11.2`，并确保本机能访问 npm registry。Windows PowerShell 中将下文的 `pnpm` 改为 `pnpm.cmd`。 [环境要求](../overview/environment.md)

<a id="create-project"></a>

## 创建并启动

在希望存放项目的目录中执行以下命令。CLI 创建 `my-app` 目录，安装依赖并初始化 Git。示例使用 Fullstack 模板，只选 Web 客户端。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`pnpm dev` 会启动 Web 开发服务器与 Serv 后端。本地默认使用 SQLite 和内存缓存。使用终端显示的 Web 地址访问应用。

<a id="verify-sign-in"></a>

## 验证登录

1. 在编辑器中打开项目根目录的 `.env.dev.local`，读取 `HAI_ADMIN_DEFAULT_PASSWORD` 的值。这个密码由 CLI 生成，保存在本机私有文件中。
2. 在浏览器打开 Web 地址，用用户名 `admin` 和该密码登录。
3. 登录后打开侧栏的「用户管理」，确认能看到用户列表。刷新页面，再检查是否仍处于登录状态。

如果浏览器提示无法连接 API，先查看运行 `pnpm dev` 的终端。Serv 默认监听 `127.0.0.1:3000`，可在另一个终端检查健康接口。

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

完成后，回到运行 `pnpm dev` 的终端按 `Ctrl+C` 停止开发服务。

<a id="project-layout"></a>

## 查看生成的项目

| 目录 | 内容 |
| --- | --- |
| `apps/my-app-web/` | Web 应用入口与连接 Serv 的开发代理。 |
| `packages/my-app-contract/` | 客户端和服务端共用的 API 定义。 |
| `packages/my-app-serv/` | 服务启动、接口实现与权限检查。 |
| `packages/my-app-shared/` | 共享页面和类型化 API 调用。 |

<a id="动手做一个订单运营台"></a>
<a id="先做什么"></a>
<a id="同一套订单继续扩展"></a>
<a id="next-steps"></a>

## 继续开发

- 为项目添加自己的页面和接口。 [页面与 API](../development/frontend-backend.md)
- 跟着完整示例练习数据、权限和 AI。 [订单运营台教程](tutorial.md)
- 了解其他项目模板及创建参数。 [框架概览](../overview/README.md#application-structure) · [CLI 参考](../function/cli.md)
