# hai Mobile App

## 简介

支持中文、英文、日语；在个人设置中无刷新切换，页面、组件与 API 语言保持同步。

基于 Svelte 5、`@h-ai/api-client`、`@h-ai/api-service-contract` 与 Capacitor 的移动端应用，可同步构建 Android / iOS 原生工程。

可从个人资料页选择液态玻璃或护眼主题。护眼主题采用暖绿色背景、深色文字与清晰焦点。应用重新打开时会恢复已保存的选择。

## 核心功能清单

- 宽屏下工作区随窗口扩展，列表在自身区域内滚动；手机端自动收拢，登录框和长篇正文保留阅读宽度。

- **移动端壳**：沿用 `h5-app` 的触屏布局，使用 `AppBar`、`BottomNav`、`PullRefresh`、`InfiniteScroll` 等移动组件。
- **偏好设置**：语言切换与主题切换放在“我的”tab，避免顶栏下拉在小屏中被遮挡。
- **后端接入**：通过 `@h-ai/api-client.create(apiServiceContract)` 连接 `apps/api-service`。
- **认证流程**：参考 `desktop-app`，支持登录、注册、自动拉取当前用户、退出登录。
- 个人资料只提交修改过的用户名和邮箱。没有邮箱也能改名，清空已绑定的邮箱后需要重新登录。
- **服务联调**：调用 `app.info` / `app.echo` 验证 contract、认证与 transport 加密链路。
- **原生构建**：通过 Capacitor 同步 Android / iOS 工程，原生端 token 使用安全存储。原生登录使用 `app` 会话限额，浏览器预览使用 `web`。

## 使用入门

API Client 自动注入 W3C 追踪头。用 `traceId` 关联设备上的错误提示与服务端日志。令牌刷新和重试使用各自的 `requestId`。Collector 凭据仅配置在服务端。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 快速开始

从仓库根目录安装依赖、构建工作区依赖并启动 API 服务。

```bash
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=mobile-app^... --filter=api-service^...
pnpm --filter api-service dev
```

保持 API 服务运行，在另一个终端启动移动端，打开命令显示的地址。

```bash
pnpm --filter mobile-app dev
```

构建静态资源使用 `pnpm --filter mobile-app build`。

静态页面输出到 `build/`，Capacitor 和 Nginx 使用同一份 Web 产物。在浏览器部署时，Nginx 把应用内路由回退到 SPA 入口。

首次生成原生工程：

```bash
pnpm --filter mobile-app cap:add:android
pnpm --filter mobile-app cap:add:ios
```

同步并打开原生工程：

```bash
pnpm --filter mobile-app cap:sync:android
pnpm --filter mobile-app cap:android

pnpm --filter mobile-app cap:sync:ios
pnpm --filter mobile-app cap:ios
```

iOS 构建需要 macOS 和 Xcode。在 Windows 或 Linux 上可以使用 Android 工具链构建 Android 安装包。

### API 契约

移动端不跨应用导入后端源码，只依赖共享契约：

```ts
import { apiClient } from '@h-ai/api-client'
import { apiServiceContract } from '@h-ai/api-service-contract'

// 以 apiServiceContract 创建独立客户端，得到契约对应的调用方法；使用前由应用初始化。
export const mobileApiClient = apiClient.create(apiServiceContract)
```

浏览器默认访问同源 `/api/v1`，由 Vite 或部署网关转发给 API Service。原生应用默认连接设备自身的 `http://localhost:3000/api/v1`，在模拟器或真机运行前需配置设备可达的 API 地址。

### 配置

Capacitor `appName` 从本目录 `config/_core.yml` 的 `name` 读取，支持 `HAI_CORE_NAME` 和 Core 的 dotenv 优先级。正式原生打包默认使用 `prod`，进程 `HAI_CORE_ENV` 可选择其他模式。已有 Android/iOS 工程还需同步平台显示名称，详见[原生应用名称](../../docs/usage/getting-started/build.md#原生应用名称)。

本目录 `.env.example` 完整说明字段用途、枚举和范围；`.env` 为公共基础，`.env.dev` / `.env.test` / `.env.prod` 为公共环境覆盖，均提交 Git。`.env.local` 保存本机私有覆盖，不提交。统一优先级为进程 > `.env.<mode>.local` > `.env.local` > `.env.<mode>` > `.env` > YAML。同源父 JSON 为基础、细项覆盖；高来源整段替换清掉低来源细项。模式私有文件不提交 Git。Web 开发使用 `dev:test` / `dev:prod` 选择环境，后端在 `api-service` 中单独选择环境，详见 [配置与环境变量](../../docs/usage/configuration/runtime.md)。

| 变量                           | 说明                                                       | 默认值                      |
| ------------------------------ | ---------------------------------------------------------- | --------------------------- |
| `PUBLIC_API_BASE`              | 直接连接 API Service 的公开基址，覆盖时需包含共享 API 前缀 | 空，浏览器走同源代理        |
| `SERVICE_BASE_URL`             | Vite 开发和预览时的后端源站                                | `http://127.0.0.1:3000`     |
| `PUBLIC_API_TRANSPORT`         | transport 加密开关；服务端关闭 transport 时才设为 `off`    | `on`                        |
| `PUBLIC_API_KEY_EXCHANGE_PATH` | transport 密钥交换的站点根绝对路径                         | `/api/v1/_hai/key-exchange` |
| `CAPACITOR_SERVER_URL`         | Capacitor live reload 前端地址；只用于调试前端页面         | 空                          |

`pnpm build` 不读取环境文件。浏览器开发/预览从 `/runtime-config.js` 读取公开 API 参数；Nginx 镜像在容器启动时生成同一文件，修改地址与传输开关无需重建。私有服务配置不会写入该文件。Capacitor 从复制进安装包的 `runtime-config.js` 读取相同的公开配置。若用 Android Studio 在模拟器中调试，可先执行 Web 构建，再编辑生成的 `build/runtime-config.js` 并运行 `pnpm --filter mobile-app exec cap sync android`。下例使用 Android 模拟器访问宿主机上的 API。

```js
globalThis.__HAI_PUBLIC_CONFIG__ = {
  apiBase: 'http://10.0.2.2:3000/api/v1',
}
```

用 IDE 打包并在模拟器中验证网络、加密和安全存储。再次执行 Web 构建会覆盖上述生成文件。

#### 认证页面

协议支持配置中的 userAgreementMarkdown/privacyPolicyMarkdown 正文及 URL；同主题优先 Markdown，由安全渲染器在弹窗显示。

`AuthPanel` 通过 `authActions.publicConfig()` 从 API 服务读取合并后的公开配置。服务端在 `_iam.yml` 的 `externalProviders` 设置 [LDAP 和 OAuth2](../../docs/usage/configuration/iam.md#example-ldap)。浏览器授权需要能返回同一标签页的登录地址，原生宿主需另行验证回调。应用只负责业务导航与用户状态。

[完整配置与安全约束](../../packages/iam/README.md)

### 错误处理

登录、注册和公开认证配置失败统一使用 `@h-ai/ui/i18n` 的 `ui.authErrorMessage`。凭据错误不区分用户名或密码，未知错误隐藏原文并保留追踪编号；AuthPanel 内的首次改密和密码复用提示与 fullstack 模板一致。

- `api-client` procedure 返回 `HaiResult`，store 层统一转换为页面错误文案。
- 原生端 token 使用 `capacitor.createTokenStorage()`；Web 预览的 access token 保存在内存，refresh token 使用 httpOnly Cookie，不写入 `localStorage`。原生接入的客户端标识、来源与正文刷新通道见 [API 认证说明](../api-service/README.md#原生与浏览器认证)。
- 原生存储读写/删除失败会拒绝 Promise。登录保存失败不进入已认证状态，退出失败仍清除界面身份并显示提示，loading 在 finally 释放；重试恢复前不能把失败当作凭据已删除。适配器的实例内屏蔽不替代服务端会话撤销，原生删除与重启行为仍需真机验收。
- access 已写入而 refresh 保存失败时，适配器屏蔽整对凭据；登录/注册 store 会调用 `auth.clear()` 尝试清理部分数据，清理再次失败时显示不同错误，明确未确认持久删除。
- transport 默认开启，需确保 `apps/api-service` 同样启用 `_serv.yml.transport`。
- API 客户端装配失败时释放已初始化的加密资源。启动页显示失败原因，可从该页重试。

### 原生交付与验收

`android` / `ios` 是需提交版本控制的原生工程，签名秘密单独忽略；普通 `clean` 保留它们，只清理构建产物。

移动端原生打包独立于 Web 构建：`build` 仅产出静态资源，Capacitor 命令才同步并构建原生工程。CI 的 [`native.yml`](../../.github/workflows/native.yml) 在对应 OS 上完成原生构建；打包成功不代替安装后的行为验收。

| 平台          | 必需环境                               | 构建入口                                                                                | 产物                                        |
| ------------- | -------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------- |
| Android       | JDK 21、Android SDK 36、Gradle wrapper | `cap add android` → `cap sync android` → `gradlew assembleDebug`                        | `android/app/build/outputs/apk/debug/*.apk` |
| iOS Simulator | macOS、Xcode、SPM                      | `cap add ios --packagemanager SPM` → `cap sync ios` → `xcodebuild -sdk iphonesimulator` | `App.app`                                   |

本地带 Android SDK 打包时可运行 `pnpm --filter mobile-app build --target app --platform android --debug`，该入口会按系统选择 Gradle wrapper。以下命令使用 [Capacitor 构建镜像](../../packages/capacitor/README.md#android-容器打包)。APK 归档在 `apps/mobile-app/.hai/build/app/android/debug/build-mobile-app-app-android-debug-<时间>-<随机串>-<版本>/`，文件名为 `mobile-app-android-debug-<版本>.apk`。时间格式、其他平台与旧制品兼容见[统一命名](../../docs/usage/getting-started/build.md#统一命名)。

```sh
pnpm --filter mobile-app build --target app --platform android --runtime auto --debug
```

生产移动端使用 HTTPS API；HTTP 模拟器地址需显式调试网络策略，不能把 Web 可访问误认为设备可访问（`CAPACITOR_SERVER_URL` 仅用于前端 live reload）。debug APK 与 Simulator `.app` 都不是正式签名产物，真机签名、商店发布与升级验收需对应签名身份。

打包后须在设备 / 模拟器完成安装后验收：下载同一提交产物、连接独立验收后端、只用测试账号，证据不得含密码 / token / 密钥。

| 步骤       | 通过条件                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 安装与启动 | 干净环境安装后进入登录页，无白屏 / 崩溃，UI 资源从安装包加载                                                                 |
| 认证与网络 | 注册 / 登录测试账号、读取当前用户、执行 `app.info` / `app.echo`，核对真实 API 域名、TLS、CORS 与 transport                   |
| 断网恢复   | 断网调用失败并保留输入，恢复网络后可重试，无假成功                                                                           |
| 安全存储   | Android 用 KeyStore、iOS 用 Keychain 加密存储，未过期会话可恢复、refresh token 过期回到登录；Web / 普通 Preferences 无 token |
| 退出与升级 | 退出后旧 token 不再被读取；同一应用 ID + 签名身份 + 递增版本覆盖安装后重复认证 / 退出 / 网络流程                             |

安装命令：Android 用 `adb install -r <apk>`，iOS Simulator 用 `xcrun simctl install booted <App.app>`。每次结果记录日期、提交 SHA、包 SHA256、平台 / 工具链、真实命令与退出码及逐步骤通过 / 失败 / 未验证；无设备或凭证时保留「未验证」，不用 skip 制造通过。依据 [Capacitor 官方文档](https://capacitorjs.com/docs)。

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

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                                        | 本应用相关能力                       |
| ----------------------------------------------------------- | ------------------------------------ |
| [@h-ai/api-client](../../packages/api-client/README.md)     | 类型安全的客户端调用                 |
| [@h-ai/api-contract](../../packages/api-contract/README.md) | 共享接口与输入输出定义               |
| [API 服务契约](../api-service-contract/README.md)           | 本应用与独立 API 共用的业务 contract |
| [@h-ai/capacitor](../../packages/capacitor/README.md)       | 移动端安全存储与原生适配             |
| [@h-ai/crypto](../../packages/crypto/README.md)             | 认证加密传输和密码能力               |
| [@h-ai/ui](../../packages/ui/README.md)                     | 页面、表单和交互组件                 |

## 开发测试

浏览器验证直接运行 `pnpm --filter mobile-app test:e2e`，由 Playwright 调用移动端、桌面端和 API 示例已有的构建与测试模式启动脚本。应用正常读取各自的 `.env.test` 及私有覆盖，使用其中声明的数据库、文件目录和 API 密钥环。此命令验证浏览器中的加密握手、认证和跨端流程；原生安装包及设备功能仍需单独验收。

```bash
pnpm --filter mobile-app check
pnpm --filter mobile-app lint
pnpm --filter mobile-app test
pnpm --filter mobile-app build
pnpm --filter mobile-app test:e2e
```

## 许可证

Apache-2.0
