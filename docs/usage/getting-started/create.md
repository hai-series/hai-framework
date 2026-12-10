# 生成应用并验证启动

[教程目录](tutorial.md) · [下一章](serv.md)

这一章先确认原样生成的项目可以启动和登录。后面改了订单代码也无法启动时，你可以用这一章的检查区分启动问题和业务问题。

<a id="install-cli"></a>

## 准备 CLI

用受支持的 Node.js 和 pnpm。安装 CLI 后核对版本。团队协作时，可以把 `latest` 换成团队已核对的发布版本；生成项目的 `package.json` 也列出了 Node.js 与 pnpm 的要求。

```sh
# 查看实际发布版并安装 CLI。
pnpm view @h-ai/cli@latest version
pnpm add -g @h-ai/cli@latest
hai --version
```

PowerShell 下使用 `pnpm.cmd`。 [环境要求](../overview/environment.md)

<a id="run-app"></a>

## 生成 Web 和 API

```sh
# 只生成 Web 端，保留共享契约和单独运行的 API 服务。
hai create order-console --type fullstack --frontends web --defaults
cd order-console

# 从项目根目录启动，终端会给出浏览器地址。
pnpm dev
```

如果生成时用了 `--no-install`，在 `pnpm dev` 前先运行 `pnpm install`。默认 Web 开发服务器会把 API 请求代理到本机的 Serv。服务报告端口冲突时，先停掉占用同一端口的其他开发进程。

<a id="project-layout"></a>

| 位置 | 之后在这里做什么 |
| --- | --- |
| `packages/order-console-contract/src/` | 声明 API 路径、入参和响应 |
| `packages/order-console-serv/src/server/` | 保存订单、执行业务授权和审计 |
| `packages/order-console-shared/src/lib/` | 添加订单页和共享 API 调用 |
| `apps/order-console-web/` | Web 宿主及 Vite 同源代理 |
| `.env.dev.local` | 本机环境的私有配置和初始账号密码 |

<a id="first-run-check"></a>

## 确认启动结果

```sh
# 在另一终端确认 HTTP 已监听，再到浏览器验证页面和登录。
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

在浏览器打开终端输出的 Web 地址。使用 `admin` 和项目根目录 `.env.dev.local` 中的 `HAI_ADMIN_DEFAULT_PASSWORD` 登录。稍后会用到同一文件里的 `HAI_BUSINESS_OPERATOR_PASSWORD` 和 `HAI_AUDIT_ADMIN_PASSWORD`。保留这些值在本机私有环境文件中。已有账户使用原来的密码。

登录后从侧栏打开「用户管理」，确认用户列表已加载。刷新页面并确认会话仍可恢复。UI 报连接异常时，先检查服务终端和健康接口，再检查 Web 与服务的 API 地址是否一致。这里用的是模板的登录、会话刷新和应用层传输加密，后续订单接口沿用同一条通路。

[下一章建表并接入订单接口](serv.md)
