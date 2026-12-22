# 快速开始

先跑通一件事。用管理员账号登录，在「用户管理」里查到自己的账号，再沿着这次查询找到页面、API 和数据库。用一台电脑即可完成，本地默认用 SQLite 和内存缓存。

[English](README.en.md) · [日本語](README.ja.md)

<a id="prerequisites"></a>

## 1. 检查环境

打开终端，确认已安装下列工具，且能访问 npm registry。还需要一个浏览器。Windows PowerShell 下用 `pnpm.cmd` 和 `curl.exe`。

```sh
node --version
pnpm --version
git --version
```

Node.js 选 `^22.23.4 || ^24.22.1 || ^26.12.1` 中的一条版本线，例如 24.x 至少用 24.22.1。pnpm 需要 12.11.2 或更高版本。[环境要求与版本选择](../overview/environment.md#development-tools)

<a id="create-project"></a>

## 2. 创建项目，启动两个服务

在准备存放项目的目录运行。想接着做订单教程，可以从这一步就把两处 `my-app` 换成 `order-console`。

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`dlx` 临时运行 CLI。`fullstack` 把客户端、API 服务和两端共用的接口定义放在同一个工程。`--frontends web` 只生成 Web 客户端，`--defaults` 使用默认选项。CLI 会安装依赖并初始化 Git。

在工程根运行的 `pnpm dev` 先编译接口定义和翻译，再并行启动以下两个进程。保持终端打开，等两者都就绪。

| 打开哪里 | 应该看到什么 |
| --- | --- |
| [Web 页面](http://127.0.0.1:4173/) | Vite 提供的登录页。以终端显示的 Web 地址为准。 |
| [Serv 健康检查](http://127.0.0.1:3000/health) | `{"status":"ok"}`。这个端口负责 API。 |

<a id="verify-sign-in"></a>

## 3. 登录，查到自己的账号

1. 用编辑器打开工程根的 `.env.dev.local`，找到 `HAI_ADMIN_DEFAULT_PASSWORD`。只复制值，去掉包裹它的引号。这个文件含有本机私密信息，请勿提交或分享。
2. 打开 Web 页面，输入用户名 `admin` 和上一步的密码。首次登录出现引导时可稍后再看。
3. 打开「用户管理」，搜索 `admin`。确认列表包含用户名为 `admin` 的记录，刷新后仍能进入管理台。这个操作同时验证了登录、授权和数据库读取。

![生成的 order-console 显示用户管理和四个初始账号，搜索框在表格上方](../images/fullstack-users-list.png)

<a id="project-layout"></a>

## 4. 跟踪刚才的查询

打开浏览器开发者工具的「网络」面板，按 `users/list` 过滤，再执行一次搜索。你会看到 `POST /api/v1/admin/users/list`。浏览器向 Web 地址发送请求，Vite 把 `/api` 请求转给 Serv。模板开启了应用层加密，网络面板里看到的是加密后的业务内容。

| 想弄清什么 | 在工程里看哪里 |
| --- | --- |
| 点击搜索后发生了什么 | `packages/my-app-shared/src/lib/pages/users.svelte` 显示列表。同包 `stores/management-store.svelte.ts` 的 `loadUsers()` 调用 `managementApi.admin.users.list()`。 |
| 谁规定请求和响应的字段 | `packages/my-app-contract/src/admin-contract.ts` 声明方法、路径和输入输出。两端共用这份定义，称为契约。 |
| 谁决定能否看列表 | `packages/my-app-serv/src/server/procedures/admin-procedures.ts` 检查 `app.users.manage`，再由 `iam.user.listUsers()` 查询。 |
| 数据存在哪里 | 服务包的 `config/_db.yml` 指向 SQLite，默认文件是 `packages/my-app-serv/data/app.db`。账号保存在这里。内存会话会在服务重启后丢失。 |

<a id="troubleshooting"></a>

## 卡在哪一步

| 现象 | 先做这个检查 |
| --- | --- |
| 生成文件后安装超时 | 确认工程目录已有 `package.json` 和 `pnpm-workspace.yaml`。恢复 npm 连接后，在该目录执行 `pnpm install --prefer-offline` 复用缓存，再执行 `pnpm dev`。无须重新生成项目。 |
| 创建后没有启动输出 | 确认依赖已安装，当前目录有根 `package.json` 和 `pnpm-workspace.yaml`。若跳过了安装，先运行 `pnpm install`。 |
| 端口被占用 | 检查是否已有一个示例在运行。在原终端按 `Ctrl+C` 停止后再启动。 |
| 页面能打开，API 连接失败 | 在第二个终端运行下方命令。若失败，查看 Serv 终端的首个启动错误。若成功，检查 `apps/my-app-web/vite.config.ts` 中的代理目标和服务地址。 |
| 能打开登录页，密码不对 | 核对工程目录、开发环境和账号。初始密码只用于创建账号，改动环境文件不会重置已有密码。 |

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
curl --fail --silent --show-error http://127.0.0.1:3000/ready
```

两个探针分别返回 `{"status":"ok"}` 和 `{"status":"ready"}`，只说明 HTTP 应用可以响应。要验证业务链路，再做一次[用户查询](#verify-sign-in)。

<a id="动手做一个订单运营台"></a>
<a id="先做什么"></a>
<a id="同一套订单继续扩展"></a>
<a id="next-steps"></a>

## 下一步

在原终端按 `Ctrl+C` 停止两个进程。下次在项目根目录运行 `pnpm dev` 即可。

- [订单运营台教程](tutorial.md)会带你给同一工程加一张表、两个接口和一个页面。
- [页面与 API](../development/frontend-backend.md)说明如何接入已有项目。
- [模板选择](../overview/README.md#application-structure)和 [CLI 参考](../function/cli.md)介绍其他项目结构与创建选项。
