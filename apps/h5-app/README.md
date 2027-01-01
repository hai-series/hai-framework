# hai H5 App

## 简介

基于 hai-framework 构建的 SvelteKit 移动端 H5 示例应用，展示拍照识别、用户认证、购物车等移动场景。

可从顶栏选择液态玻璃或护眼主题。护眼主题采用暖绿色背景、深色文字与清晰焦点。刷新时会恢复已保存的选择。

## 核心功能清单

- 宽屏下工作区随窗口扩展，列表在自身区域内滚动；手机端自动收拢，登录框和长篇正文保留阅读宽度。

### ✨ 特性

- 📷 **拍照识别** — 从相机或相册选择不超过 4 MiB 的 JPEG、PNG 或 WebP 图片，使用已配置的多模态模型识别内容
- 🔐 **用户认证** — 登录 / 注册流程（@h-ai/iam）
- 🛒 **购物车** — 演示加购、数量调整、滑动删除和合计。切换页签保留修改，页面重载后重置
- 👤 **个人中心** — 用户档案管理
- 📂 **图片存储** — @h-ai/storage 存储原图
- 💾 **数据持久化** — @h-ai/reldb 保存识别历史
- ⚡ **缓存加速** — @h-ai/cache（memory / Redis）
- 🌍 **国际化** — Paraglide 集成，中英日文实时切换
- 🎨 **主题切换** — 基于 @h-ai/ui 的 DaisyUI 多主题支持
- 📱 **移动优先** — 针对移动端优化的响应式布局
- 🧩 **组件自动导入** — @h-ai/ui 组件无需显式 import

切换图片会清除上次结果，迟到的响应不会覆盖当前图片。历史加载失败可单独重试。模型未提供置信度时接口返回 `null`，页面显示“未提供”。数据库用 `NULL` 表示未知，`0` 是有效分数。空回复不会创建记录。

识图历史和图片按已登录用户隔离。新图片保存到用户专属的 `uploads/<用户>/` 或 `vision/<用户>/`，浏览器通过同源会话授权端点读取，响应不进入公共缓存。私有目录、其他用户图片以及没有所有者的图片键均拒绝读取。历史接口返回整数毫秒。模型分析成功后才保存图片，写入失败时仅回收确认没有对应记录的图片。无法确认写入结果或回收失败时，按日志中的记录编号核对数据库和存储。

部署前[核对识图表和索引](../../docs/usage/getting-started/build.md#stored-text-and-time)。`vision_records` 的 `created_at` 必须是非空的整数毫秒，`confidence` 必须可空。缺列或上述类型不符会阻止启动。保留归属不明的记录，未核实所有者前不开放访问。

### 📋 功能模块

- 首页提供拍照或选图入口、最近识别和商品演示。输入关键词筛选商品，点击“加载更多”查看下一批。
- 在 /discover 选择图片并提交。换图会清除上一张图的结果。历史读取失败时，重试只查询历史，不再次上传。
- 🔐 登录：用户登录（`/auth/login`）
- 📝 注册：用户注册（`/auth/register`）
- 🛒 购物车：从底部「购物车」进入（`/cart`），可调整数量或左滑删除，合计随操作更新
- 在 /profile 查看账户、上传图片或退出。仅在确认退出或会话已失效后清除身份，失败时可重试。

## 使用入门

用 Kit 的同源客户端请求接口时，客户端会自动附加 `traceparent`。移动端报错后，按 `traceId` 查询服务端日志。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 🚀 快速开始

#### 前置要求

- Node.js 22.23.4+ / 24.22.1+ / 26.12.1+
- pnpm ≥ 12.31.0

#### 安装与启动

```bash
# 在 hai-framework monorepo 根目录
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=h5-app^...

# 按 .env.example 的字段说明，在 .env.local 中仅填写需要覆盖的私有值

# 启动开发服务器
pnpm --filter h5-app dev
```

在浏览器打开终端显示的本地地址。

#### 构建

```bash
pnpm --filter h5-app build
pnpm --filter h5-app preview --mode test
```

本地预览加载 `.env.test`。部署运行使用实际生产环境配置。直接运行 Node 构建产物时，上传还受 adapter-node 的 `BODY_SIZE_LIMIT` 和入口代理请求体限制。若要使用完整的图片上传额度，为两处设置足以容纳文件和表单开销的上限，例如 6 MiB。

### ⚙️ 配置

本目录 `.env.example` 完整说明字段用途、枚举和范围；`.env` 为公共基础，`.env.dev` / `.env.test` / `.env.prod` 为公共环境覆盖，均提交 Git。`.env.local` 保存本机私有覆盖，不提交。统一优先级为进程 > `.env.<mode>.local` > `.env.local` > `.env.<mode>` > `.env` > YAML。同源父 JSON 为基础、细项覆盖；高来源整段替换清掉低来源细项。模式私有文件不提交 Git。使用 `dev:test` / `dev:prod` 或 Node `start:test` / `start:prod` 切换，详见 [配置与环境变量](../../docs/usage/configuration/runtime.md)。

#### YAML 配置文件

- `config/_core.yml`：应用名称、版本、运行环境
- `config/_db.yml`：数据库连接（SQLite / PostgreSQL / MySQL）
- `config/_cache.yml`：缓存类型及连接参数（memory / Redis）
- `config/_iam.yml` 配置认证方式、密码策略和会话期限。
- `config/_credential.yml` 用于 LDAP 和 OAuth2 的[服务端密钥环](../../docs/usage/configuration/credential.md#first-key)。`externalProviders` 通过 `credentialRef` 引用凭证。H5 客户端只读取公开登录配置。通过[管理台](../../docs/usage/function/credential.md#console-keys)或[服务端维护任务](../../docs/usage/function/credential.md#reencrypt)核对密钥引用并重加密历史版本。
- `config/_storage.yml`：存储类型及参数（local / S3）
- `config/_vecdb.yml`：向量存储（开发 LanceDB，生产共享 Qdrant；URL/API Key 仅服务端）
- `config/_ai.yml`：AI 模型配置（多模态识别）
- `config/_kit.yml`：可信代理、访问规则、固定窗口限流。默认每个可信客户端 IP 每 60 秒最多请求 200 次，生产计数使用共享 Redis。 [入口配置](../../docs/usage/configuration/kit.md)

每个 YAML 叶子项都可由 `HAI_<配置名>_<YAML 路径>` 环境变量覆盖，
且环境变量优先于 YAML 值；camelCase key 不拆词。

#### 环境变量

配置 `HAI_AI_LLM_APIKEY`（或模型条目的 API Key）才启用 AI；未配置时跳过 AI 与向量连接。启用后顺序为关系库 → 向量库 → AI，向量配置/连接或 AI 初始化失败会中止启动并逆序释放本次创建的资源，保留调用方已有实例；清理失败在下次启动前继续重试。生产 AI 要求共享 PostgreSQL/MySQL 与 Qdrant/pgvector/远端 Chroma，不能使用 SQLite/本地 LanceDB 或临时内存 Store。默认 `.env.prod` 使用 PostgreSQL、Redis 和 Qdrant；启动前配置服务端连接及私有 Key。

- `HAI_VECDB_TYPE`：开发默认 `lancedb`，生产默认 `qdrant`。
- `HAI_VECDB_PATH`：开发 LanceDB 目录，默认 `./data/vecdb`。
- `HAI_VECDB_URL`：共享向量服务地址（Qdrant 示例 `http://qdrant:6333`）。
- `HAI_VECDB_APIKEY`：向量服务私有凭据，不能使用 PUBLIC_/VITE_ 前缀。

| 变量名               | 说明                   | 默认值                      |
| -------------------- | ---------------------- | --------------------------- |
| `HAI_DB_TYPE`        | 数据库类型             | `sqlite`                    |
| `HAI_DB_DATABASE`    | 数据库路径/地址        | `./data/h5-app.db`          |
| `HAI_CACHE_TYPE`     | 缓存类型               | `memory`                    |
| `HAI_STORAGE_TYPE`   | 存储类型               | `local`                     |
| `HAI_AI_LLM_APIKEY`  | 默认模型的私有 API Key | —                           |
| `HAI_AI_LLM_BASEURL` | 默认模型的 API 基址    | `https://api.openai.com/v1` |

#### 认证页面

协议支持配置中的 userAgreementMarkdown/privacyPolicyMarkdown 正文及 URL；同主题优先 Markdown，由安全渲染器在弹窗显示。

服务端用 `config/_iam.yml` 管理登录方式、注册、重置、协议和品牌。登录页使用 `AuthPanel` 和框架认证动作，只读取服务端返回的公开配置。多节点部署共享数据库和 Redis。

`session.endOnPageHide` 默认关闭。启用时，登录后页面取得当前会话的指纹，离开页面时浏览器尝试只关闭该会话。页面关闭通知可能无法送达，部署时还需设置服务端闲置和绝对会话期限。 [Kit 会话操作](../../docs/usage/function/kit.md#auth)

[完整配置与安全约束](../../packages/iam/README.md)

### 🌍 国际化 (i18n)

本应用使用 [Paraglide](https://inlang.com/m/gerre34r/library-inlang-paraglideJs) 实现国际化。

- **翻译文件**：`messages/zh-CN.json`、`messages/en-US.json`、`messages/ja-JP.json`
- **编译命令**：`pnpm paraglide:compile`
- **运行时切换**：页面可实时切换语言

添加新翻译：在 `messages/zh-CN.json`、`messages/en-US.json`、`messages/ja-JP.json` 中同时添加对应 key 即可。

### 镜像构建与部署

在本应用目录执行，镜像定义为 `images/web.Dockerfile`，`hai.json` 的 `build.images` 指定文件与仓库根构建上下文。Web 运行配置位于 `images/web/`（如有）。容器角色为 web，项目身份来自本目录的 package.json.name；应用版本来自本目录的 `package.json.version`。

```sh
pnpm build:images                         # 只构建镜像并导出 tar
pnpm run deploy --env prod --build        # 构建、打包、上传、启动并检查访问
pnpm run deploy --env prod --build --bundle-only --output release-prod.tar
```

先准备 `.env.prod` 与项目根 `hai.json` 的 `deploy`；首次向导以说明文字收集服务器连接信息并保存到 `.env.local`。完整离线包包含应用和自建中间件镜像，目标 Linux 需预装容器引擎、Compose 与脚本要求的工具。把本次 `.hai/deploy/<环境>/bundle-*/` 整个目录复制到操作机（tar、配置和脚本均在其中），Windows 执行 `deploy.ps1`，Linux/macOS 执行 `deploy.sh`；完全隔离的服务器复制整个交付目录后执行 `sh deploy-local.sh`，自动解包并部署。

已有成功安装时，可用 `--services web` 只更新本应用；多个镜像的工程按服务名选择。局部发布保留其他容器和持久化卷，不执行整个项目 `down`，失败保留诊断并尝试恢复旧容器。相同版本允许重建，每次以独立构建 ID 区分内容。`images/dependencies/` 为忽略 Git 的依赖输入，配合引擎缓存和分层减少重复下载。

完整参数、缓存、版本与恢复说明见[构建指南](../../docs/usage/getting-started/build.md)。移动端和桌面端的原生安装包仍需在对应系统另行构建；容器部署交付的是 Web 页面。

### 🧪 开发命令

```bash
pnpm --filter h5-app dev              # 启动开发服务器
pnpm --filter h5-app build            # 构建生产版本
pnpm --filter h5-app preview --mode test # 本地预览构建结果
pnpm --filter h5-app check            # Svelte + TypeScript 类型检查
pnpm --filter h5-app lint             # ESLint 代码检查
pnpm --filter h5-app test             # 运行单元测试（Vitest）
pnpm --filter h5-app test:e2e         # 运行 E2E 测试（Playwright）
pnpm --filter h5-app paraglide:compile # 编译 i18n 翻译文件
```

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                                    | 本应用相关能力                 |
| ------------------------------------------------------- | ------------------------------ |
| [@h-ai/ai](../../packages/ai/README.md)                 | 模型、记忆与工具流程           |
| [@h-ai/cache](../../packages/cache/README.md)           | 共享缓存与会话状态             |
| [@h-ai/core](../../packages/core/README.md)             | 配置、日志、结果与国际化       |
| [@h-ai/credential](../../packages/credential/README.md) | 服务凭证、授权与轮换           |
| [@h-ai/iam](../../packages/iam/README.md)               | 身份、会话与权限               |
| [@h-ai/kit](../../packages/kit/README.md)               | SvelteKit 路由、请求与页面集成 |
| [@h-ai/reach](../../packages/reach/README.md)           | 邮件、短信与通知               |
| [@h-ai/reldb](../../packages/reldb/README.md)           | 关系型数据库与事务             |
| [@h-ai/storage](../../packages/storage/README.md)       | 私有文件与对象存储             |
| [@h-ai/ui](../../packages/ui/README.md)                 | 页面、表单和交互组件           |
| [@h-ai/vecdb](../../packages/vecdb/README.md)           | 向量集合与检索                 |

## 开发测试

浏览器验证直接运行 `pnpm --filter h5-app test:e2e`。Playwright 使用实际 `pnpm build` 和 `pnpm preview --mode test`，正常读取 `.env.test` 及私有覆盖；测试数据目录由该模式文件指定。邮件验证码和密码重置用例使用测试目录中的本机通知收件箱。

```sh
pnpm --filter h5-app typecheck
pnpm --filter h5-app lint
pnpm --filter h5-app build
pnpm --filter h5-app test
```

## 许可证

Apache-2.0
