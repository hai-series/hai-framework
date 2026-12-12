# 生成应用并验证启动

[教程目录](tutorial.md) · [下一章](serv.md)

如果在[快速开始](README.md)里用了 `order-console` 这个名字，直接跳到[核对账号](#first-run-check)。若项目叫 `my-app`，可以保留它，后文路径和包名中的 `order-console` 换成 `my-app`，导出名 `orderConsoleContract` 换成 `myAppContract`。无须同时运行两套服务。

从零开始时，在准备存放项目的目录中运行以下命令。团队可以把 `latest` 换成已核对的发布版本。

<a id="install-cli"></a>
<a id="run-app"></a>

## 创建 Web 和 API

```sh
pnpm dlx @h-ai/cli@latest create order-console --type fullstack --frontends web --defaults
cd order-console
pnpm exec hai --version
pnpm dev
```

后面用 `pnpm exec hai` 调用工程自带的 CLI。若创建时另外指定了 `--no-install`，先在工程根目录运行 `pnpm install`。

<a id="project-layout"></a>

## 先找到这几个目录

| 位置 | 之后在这里做什么 |
| --- | --- |
| `packages/order-console-contract/src/` | 声明 API 路径、入参和响应 |
| `packages/order-console-serv/src/server/` | 保存订单、执行业务授权和审计 |
| `packages/order-console-shared/src/lib/` | 添加订单页和共享 API 调用 |
| `apps/order-console-web/` | Web 宿主及 Vite 同源代理 |
| `.env.dev.local` | 本机环境的私有配置和初始账号密码 |

<a id="first-run-check"></a>

## 确认启动结果

在终端给出的 Web 地址（默认 `http://127.0.0.1:4173/`）登录。先完成[管理员查询和启动检查](README.md#verify-sign-in)，再在工程根目录的 `.env.dev.local` 找到下列账号的初始密码。账号各有用途，已有账号保留原密码。

| 用户名 | 密码变量 | 本教程中的操作 |
| --- | --- | --- |
| `admin` | `HAI_ADMIN_DEFAULT_PASSWORD` | 在「用户管理」确认另外两个账号存在。 |
| `business_operator` | `HAI_BUSINESS_OPERATOR_PASSWORD` | 后面负责录单和查单。 |
| `audit_admin` | `HAI_AUDIT_ADMIN_PASSWORD` | 后面只读订单并查询审计。 |

现在登录业务账号还看不到订单菜单。下一章先配置权限和接口，再由页面决定显示哪些操作。按 `Ctrl+C` 停止开发服务，后面修改服务端代码后需要重新运行 `pnpm dev`。

[下一章建表并接入订单接口](serv.md)
