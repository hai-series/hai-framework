# hai Desktop App

## 简介

hai Agent Framework 的桌面端示例 — **Tauri v2 + Svelte 5 + Vite**，通过 `@h-ai/api-client` + `@h-ai/api-service-contract` 调用 `apps/api-service`。

登录后可从顶栏选择液态玻璃或护眼主题。护眼主题采用暖绿色背景、深色文字与清晰焦点。应用重新打开时会恢复已保存的选择。

## 核心功能清单

- 宽屏下工作区随窗口扩展，列表在自身区域内滚动；手机端自动收拢，登录框和长篇正文保留阅读宽度。

- 使用 Tauri 打包桌面应用，共用 typed API 与认证界面。
- 支持运行时 API 地址、主题、个人设置和原生安装包验证。Tauri 登录使用 `desktop` 会话限额，浏览器预览使用 `web`。
- 原生应用的「关于」显示当前安装版本。发布方可为 Linux x64 AppImage 和 Windows x64 NSIS 正式包启用签名更新。

## 使用入门

桌面端通过 API Client 发送 W3C 追踪头。用户可提供错误提示中的 `traceId` 供服务端检索。Collector 凭据留在服务端。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 技术栈

- **Tauri v2** — 跨平台原生外壳（Rust + WebView）
- **Svelte 5（runes）+ Vite** — 纯 SPA，**不依赖 SvelteKit / @h-ai/kit**
- **Tailwind CSS v4 + DaisyUI** — UI 体系（与 `@h-ai/ui` 共享）
- **`@h-ai/api-client`** — typed oRPC 客户端，调用 `apps/api-service`
- **`@h-ai/api-service-contract`** — 与 api-service 共享的应用级 contract（含 `app.info` / `app.echo`）
- **`@h-ai/crypto`** — 负责与 `api-service` 的 transport 密钥协商与请求/响应加解密
- **`@h-ai/ui`** — 共享组件库（按需）
- **极简 hash router**（`src/lib/router.svelte.ts`）— 适配 Tauri webview（无 server，无 file:// URL 路由）

### 范围

这是一个**示例**应用，演示桌面端如何对接 hai api-service：

- 注册 / 登录 / 当前会话恢复
- 个人资料只提交改动过的用户名和邮箱。没有邮箱也能改名，清空已绑定的邮箱后需要重新登录。
- Dashboard（`desktopApiClient.app.info` / `desktopApiClient.app.echo`）
- 用户列表（`apiClient.iam.users.list`，需要 `user:list` 权限）
- 个人信息维护
- 中文、英文、日语界面（页面文案在 `messages/`，语言偏好自动保存）

不包含的（保持示例精简）：

- 复杂的权限/菜单系统
- Storage / AI 子领域 demo（接口可用，UI 未提供）

### 前置条件

在仓库根目录安装依赖、构建两个应用依赖的工作区包，然后启动 API 服务。默认服务地址为 `http://localhost:3000`。

```bash
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=desktop-app^... --filter=api-service^...
pnpm --filter api-service dev
```

按各应用 `.env.example` 的字段说明，在对应的 `.env.local` 中填写本机覆盖项。Tauri 开发和打包还需要 Rust 及对应平台的 WebView 工具链。 [Tauri 前置要求](https://tauri.app/start/prerequisites/)

### 启动

保持 API 服务运行，在另一个终端选择 Web 开发、Tauri 开发或原生打包命令。

```bash
# 仅前端开发（不启 Tauri）
pnpm --filter desktop-app dev    # http://localhost:5176

# Tauri 桌面应用（推荐）
pnpm --filter desktop-app tauri:dev

# 生产构建
pnpm --filter desktop-app tauri:build
```

### 项目结构

```
apps/desktop-app/
├── src/
│   ├── main.ts                # 入口：initApi → mount(App)
│   ├── App.svelte             # 路由 + 认证守卫
│   ├── app.css                # Tailwind + @h-ai/ui 样式
│   ├── lib/
│   │   ├── api.ts             # 绑定 @h-ai/api-service-contract 的 desktopApiClient 初始化
│   │   ├── crypto-config.ts   # 读取 Vite 注入的公开加密配置
│   │   ├── router.svelte.ts   # hash router + NavAdapter
│   │   └── auth-store.svelte.ts  # runes 认证状态
│   └── views/
│       ├── AppShellView.svelte
│       ├── LoginView.svelte
│       ├── RegisterView.svelte
│       ├── DashboardView.svelte
│       ├── UsersView.svelte
│       └── ProfileView.svelte
├── config/_crypto.yml         # 桌面端 transport 加密配置
├── src-tauri/                 # Tauri Rust 端（v2）
├── tests/                     # vitest（jsdom）
├── vite.config.ts             # vite + tailwind + svelte
├── svelte.config.js           # vitePreprocess → ui.autoImport
└── package.json
```

### 设计要点

用户列表使用 `CrudPage` 和 `ui.createCrudController`。字段、排序白名单和接口适配放在 [users.ts](src/lib/users.ts)，[UsersView.svelte](src/views/UsersView.svelte) 只连接页面与控制器。查询/Enter 一次提交草稿，重置清空条件；用户名、邮箱和状态的列头排序交由服务端在分页前执行，翻页与排序保留已提交搜索条件。

- **原生 Token 默认仅存内存**：Tauri webview 与 api-service 跨域时无法直接复用 httpOnly cookie；示例选择安全的内存存储，应用重启后需重新登录。生产应用如需持久会话，应实现基于操作系统密钥库（如 [`tauri-plugin-stronghold`](https://v2.tauri.app/plugin/stronghold/)）的 `TokenStorage`，禁止把 access/refresh token 写入 localStorage。
- **浏览器预览**：access token 在内存中，refresh token 使用 httpOnly Cookie；跨端来源及正文刷新通道见 [API 认证说明](../api-service/README.md#原生与浏览器认证)。
- **权限由服务端刷新**：`iam.auth.currentUser()` 同时返回当前用户、角色与权限；客户端不持久化权限快照，UI 状态始终来自已校验会话。
- **业务 API 默认走 transport 加密**：Vite 解析 `config/_crypto.yml`，客户端用公开配置启用 `@h-ai/crypto` + `@h-ai/api-client` 的密钥协商与请求/响应加解密。
- **完整 api-service contract**：桌面端通过 `apiClient.create(apiServiceContract)` 创建 `desktopApiClient`，避免跨应用源码 import，也能访问 api-service 自有 `app.*` 端点。
- **权限感知导航**：`/users` 仅在当前会话拥有 `user:list` 权限时显示；普通注册用户会自动保留在 `/dashboard`。
- **路由 = hash**：file:// 协议不支持 history API，全部走 `#/path`。
- **CSP**：Tauri 启动时校验 `PUBLIC_API_BASE`，将该 API 的 Origin 加入 `connect-src`。默认 API Origin 为 `http://localhost:3000`。
- **`@h-ai/ui` 完全解耦**：`@h-ai/ui` 不再包含任何 SvelteKit 依赖；SvelteKit 适配器迁至 `@h-ai/kit/client` 的 `kit.client.createSvelteKitNavAdapter()`（本应用未使用）。

### API 调用与加密配置

本目录 `.env.example` 完整说明字段用途、枚举和范围；`.env` 为公共基础，`.env.dev` / `.env.test` / `.env.prod` 为公共环境覆盖，均提交 Git。`.env.local` 保存本机私有覆盖，不提交。统一优先级为进程 > `.env.<mode>.local` > `.env.local` > `.env.<mode>` > `.env` > YAML。同源父 JSON 为基础、细项覆盖；高来源整段替换清掉低来源细项。模式私有文件不提交 Git。命令和加载规则见 [配置与环境变量](../../docs/usage/configuration/runtime.md)。

桌面端通过 `PUBLIC_API_BASE` 配置完整 API 基础 URL，transport 客户端设置放在 `config/_crypto.yml`：

```yaml
transport:
  keyExchangePath: ${HAI_CRYPTO_TRANSPORT_KEYEXCHANGEPATH:/api/v1/_hai/key-exchange}
```

- `PUBLIC_API_BASE` 需包含服务端 `_serv.yml.http.apiPrefix`。
- `keyExchangePath` 使用从站点根开始的绝对路径，需与服务端 `_serv.yml.transport.keyExchangePath` 一致。

桌面端初始化入口在 `src/lib/api.ts`，调用顺序为：

1. 读取 `PUBLIC_API_BASE`
2. 构建期通过 core 解析 `config/_crypto.yml` 的公开默认值；开发与预览才读取环境文件
3. 若启用 transport，则先 `crypto.init()`
4. 再 `desktopApiClient.init({ baseUrl, transport, auth })`

#### 认证页面

登录、注册及公开认证配置失败统一使用 `@h-ai/ui/i18n` 的 `ui.authErrorMessage`；未知服务端或网络异常不显示原文，保留有效追踪编号。AuthPanel 的首次改密、密码复用和凭据错误提示与 fullstack 模板保持一致。

协议支持配置中的 userAgreementMarkdown/privacyPolicyMarkdown 正文及 URL；同主题优先 Markdown，由安全渲染器在弹窗显示。

`AuthPanel` 通过 `authActions.publicConfig()` 从 API 服务读取合并后的公开配置。服务端在 `_iam.yml` 的 `externalProviders` 设置 [LDAP 和 OAuth2](../../docs/usage/configuration/iam.md#example-ldap)。浏览器授权需要能返回同一标签页的登录地址，原生宿主需另行验证回调。应用只负责业务导航与用户状态。

[完整配置与安全约束](../../packages/iam/README.md)

登出会检查服务端 HaiResult，并在网络或服务端撤销失败时显示本地化 Toast；仍清理本地身份。安全存储清理失败会显示独立警告并结束加载，不能把本地页面退出当作服务端凭据已经失效。认证提示位于 `messages/zh-CN.json`、`messages/en-US.json`、`messages/ja-JP.json`。

### 原生交付与验收

`config/_core.yml` 的 `name` 统一提供 Tauri 产品名和主窗口初始标题，支持 `HAI_CORE_NAME`。使用 `pnpm tauri:dev` / `pnpm tauri:build` 或 `pnpm build --target desktop`，入口通过 `--config` 应用名称；直接 `pnpm exec tauri` 会绕过解析。开发默认 `dev`，打包默认 `prod`，进程 `HAI_CORE_ENV` 可切换模式；详见[原生应用名称](../../docs/usage/getting-started/build.md#原生应用名称)。

平台专用 JSON 的窗口配置会保留，多窗口时优先更新 `label: main` 的标题，辅助窗口标题保持原值。

桌面端原生打包独立于 Web 构建：`pnpm build` 默认编译资源，`pnpm build --target desktop` 调用 Tauri 生成安装包。CI 的 [`native.yml`](../../.github/workflows/native.yml) 在 Windows 上安装锁定依赖、构建共享包后调用相同入口，不接收部署环境或 API 地址。API Origin 与 CSP 在程序启动时注入；打包成功不代替安装后的行为验收。

CLI 将本次安装包归档到应用根的 `.hai/build/desktop/<平台>/<构建类型>/build-desktop-app-desktop-<平台>-<架构>-<类型>-<时间>-<随机串>-<版本>/`，Windows 文件名为 `desktop-app-windows-x64-release-<版本>-setup.exe`。默认构建发布包，加 `--debug` 生成调试包；CLI 打印实际归档路径。详见[统一命名](../../docs/usage/getting-started/build.md#统一命名)。

| 平台        | 必需环境                             | 构建入口                                | 产物                                               |
| ----------- | ------------------------------------ | --------------------------------------- | -------------------------------------------------- |
| Windows x64 | Rust MSVC、C++ Build Tools、WebView2 | `pnpm --filter desktop-app tauri:build` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

默认构建普通安装包。向用户发布时，按实际分发渠道准备平台签名和安装验收。启用应用内更新时另需 Tauri 更新签名。

打包后须在干净环境完成安装后验收：下载同一提交产物、连接独立验收后端、只用测试账号，证据不得含密码 / token / 密钥。

| 步骤       | 通过条件                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| 安装与启动 | 干净环境安装后进入登录页，无白屏 / 崩溃，UI 资源从安装包加载                                               |
| 认证与网络 | 注册 / 登录测试账号、读取当前用户、执行 `app.info` / `app.echo`，核对真实 API 域名、TLS、CORS 与 transport |
| 断网恢复   | 断网调用失败并保留输入，恢复网络后可重试，无假成功                                                         |
| 关闭重启   | 内存 token 决定重启后需重新登录                                                                            |
| 退出与升级 | 退出后重启仍未登录、旧 token 不再被读取；同一应用 ID + 递增版本覆盖安装后重复认证 / 退出 / 网络流程        |

Windows 可用 NSIS `/S /D=<绝对路径>` 在隔离目录静默安装。每次结果记录日期、提交 SHA、包 SHA256、平台 / 工具链、真实命令与退出码及逐步骤通过 / 失败 / 未验证；无设备或凭证时保留「未验证」，不用 skip 制造通过。依据 [Tauri Windows 安装包](https://v2.tauri.app/distribute/windows-installer/)。

#### 应用内检查更新

打开桌面应用后，登录前也可以在「关于」查看当前版本。更新默认关闭。发布方启用后，应用启动时会检查一次，有新版本时提示，也可以从「关于」主动点「检查更新」。看到新版本后，可以稍后处理。确认「下载并安装」前先保存工作，Linux AppImage 安装完可点「立即重启」，Windows 安装更新时会关闭应用。重新打开后到「关于」核对版本。

在 Linux x64 上可用 `pnpm --filter desktop-app build --target desktop --platform linux --arch x64` 构建。选择本批次中的 `.AppImage` 签名并交付，更新清单使用 `linux-x86_64`。需要运行 AppImage 的 Linux 桌面环境，并将文件放到用户可写的位置。

##### Windows x64 本地验收

在 Windows 的独立检出中准备 Rust MSVC、C++ Build Tools 和 WebView2。用临时签名密钥，准备可信 HTTPS 更新清单和两版安装包的目录。服务端重定向也必须走 HTTPS。从仓库根目录在 PowerShell 执行以下命令，将域名和密钥路径换成本次验收用的值。

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec turbo run build "--filter=desktop-app^..."
$feed = "https://updates.example.test/windows/latest.json"
$key = Join-Path $env:USERPROFILE "hai-desktop-upgrade-test.key"
pnpm.cmd --filter desktop-app tauri signer generate -w $key
$env:TAURI_UPDATE_PUBLIC_KEY = (Get-Content -Raw "$key.pub").Trim()
node scripts/desktop-update-release.mjs configure apps/desktop-app/src-tauri/tauri.windows.conf.json $feed
```

在验收检出里先把 `apps/desktop-app/package.json` 的 `version` 设为 `1.0.0`，再设为 `1.0.1`，分别执行下面的构建和签名步骤。每次把 `$version` 设为对应的版本。两版使用相同的应用标识、产品名、安装模式、更新地址和公钥。

```powershell
$version = "1.0.0"
pnpm.cmd --filter desktop-app build --target desktop --platform windows --arch x64
if ($LASTEXITCODE -ne 0) { throw "Windows desktop build failed" }
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw $key).Trim()
try {
  node scripts/desktop-update-release.mjs package windows apps/desktop-app "https://updates.example.test/windows/$version/" "tmp/desktop-update/$version"
  if ($LASTEXITCODE -ne 0) { throw "Windows desktop signing failed" }
} finally {
  Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY
}
```

密钥有密码时也仅在签名步骤设置 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，步骤结束后清除。用 `1.0.0` 的 NSIS 安装包装到验收机。先上传 `1.0.1` 安装包及签名，再把这一版的 `latest.json` 放到 `$feed`。在旧版「关于」里发现更新后先点一次「稍后」，确认旧版仍可用，再确认安装。核对 Windows 关闭应用、完成覆盖安装，重开后显示 `1.0.1` 和「已是最新版」。

##### GitHub Actions 打包

[Desktop update package](../../.github/workflows/desktop-update.yml) 在默认分支包含工作流后可手动运行。使用正式签名密钥前，为 `desktop-update` 环境限制可使用该环境的可信分支和标签。在这个环境将 `.pub` 文件内容存为变量 `TAURI_UPDATE_PUBLIC_KEY`，将私钥文件内容存为机密 `TAURI_SIGNING_PRIVATE_KEY`，有密码时另存机密 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。运行时选 `platform`（`linux` 或 `windows`），填写以 `/latest.json` 结尾的 HTTPS `feed_url`、本次版本的 HTTPS 发布目录 `asset_base_url`，可选填 `release_notes`。每次生成一个平台的发布文件、`.sig` 和 `latest.json`。分别为各平台配置更新清单地址和发布目录。下载构建产物后，先上传发布文件，再发布对应清单。 [GitHub 环境保护规则](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments#deployment-branches-and-tags)

### 镜像构建与部署

在本应用目录执行，镜像定义为 `images/web.Dockerfile`，`hai.json` 的 `build.images` 指定文件与仓库根构建上下文。Web 运行配置位于 `images/web/`（如有）。容器角色为 web，项目身份来自本目录的 package.json.name；手机和桌面原生包分别使用 app/desktop 目标。应用版本来自本目录的 `package.json.version`。

```sh
pnpm build:images                         # 只构建镜像并导出 tar
pnpm run deploy --env prod --build        # 构建、打包、上传、启动并检查访问
pnpm run deploy --env prod --build --bundle-only --output release-prod.tar
```

先准备 `.env.prod` 与项目根 `hai.json` 的 `deploy`；首次向导以说明文字收集服务器连接信息并保存到 `.env.local`。完整离线包包含应用和自建中间件镜像，目标 Linux 需预装容器引擎、Compose 与脚本要求的工具。把本次 `.hai/deploy/<环境>/bundle-*/` 整个目录复制到操作机（tar、配置和脚本均在其中），Windows 执行 `deploy.ps1`，Linux/macOS 执行 `deploy.sh`；完全隔离的服务器复制整个交付目录后执行 `sh deploy-local.sh`，自动解包并部署。

已有成功安装时，可用 `--services web` 只更新本应用；多个镜像的工程按服务名选择。局部发布保留其他容器和持久化卷，不执行整个项目 `down`，失败保留诊断并尝试恢复旧容器。相同版本允许重建，每次以独立构建 ID 区分内容。`images/dependencies/` 为忽略 Git 的依赖输入，配合引擎缓存和分层减少重复下载。

完整参数、缓存、版本与恢复说明见[构建指南](../../docs/usage/getting-started/build.md)。移动端和桌面端的原生安装包仍需在对应系统另行构建；容器部署交付的是 Web 页面。

### 可选集成

LDAP 与 Reach 为可选集成。需要默认 LDAP 客户端时，在负责 IAM 的服务端 workspace 安装 ldapts，在 `_iam.yml` 的 `externalProviders` 配置 LDAP 及 credentialRef，密钥环由服务端 `_credential.yml` 和私有环境提供；也可注入自定义工厂。邮件/短信可以选择 Reach 标准模板，或直接注入 `onOtpSendEmail/onOtpSendSms/onPasswordResetRequest` 回调，投递失败须拒绝 Promise；回调第三参数 context 提供 expiresAt/idempotencyKey，发送服务按稳定键持久化去重，异常/超时为结果未知且不自动重发。协议在弹窗内展示；LoginForm/RegisterForm 的 `header/extraFields/footer` 和 AuthPanel 的 `login*/register*` snippet 可用于应用扩展。完整配置与自定义发送示例见 [IAM 用法](../../packages/iam/README.md#可选-ldap-与通知接入)。

原生安装包不烘焙环境地址；启动前设置进程 `PUBLIC_API_BASE=https://server.example/api/v1`，Rust 校验后注入页面并将该 Origin 加入 CSP，缺省为 http://localhost:3000/api/v1。

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                                        | 本应用相关能力                       |
| ----------------------------------------------------------- | ------------------------------------ |
| [@h-ai/api-client](../../packages/api-client/README.md)     | 类型安全的客户端调用                 |
| [@h-ai/api-contract](../../packages/api-contract/README.md) | 共享接口与输入输出定义               |
| [API 服务契约](../api-service-contract/README.md)           | 本应用与独立 API 共用的业务 contract |
| [@h-ai/crypto](../../packages/crypto/README.md)             | 认证加密传输和密码能力               |
| [@h-ai/ui](../../packages/ui/README.md)                     | 页面、表单和交互组件                 |

## 开发测试

桌面 Web 预览的跨端浏览器验证使用 `pnpm --filter mobile-app test:e2e`。Playwright 调用桌面端实际 `pnpm build` 和 `pnpm preview --mode test`，与移动端共用 API 示例的测试模式服务。应用正常读取 `.env.test` 及私有覆盖，不生成替代密钥。浏览器结果不能代替桌面安装包和原生设备验收。

```bash
pnpm --filter desktop-app typecheck
pnpm --filter desktop-app lint
pnpm --filter desktop-app test
pnpm --filter desktop-app build
```

## 许可证

Apache-2.0
