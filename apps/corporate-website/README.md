# hai Corporate Website

## 简介

基于 hai-framework 构建的 SvelteKit 企业官网示例应用，包含企业展示、合作登记、合作管理后台及 AI 客服等功能。

可从顶栏或移动端菜单选择液态玻璃或护眼主题。护眼主题采用暖绿色背景、深色文字与清晰焦点。刷新时会恢复已保存的选择。

## 核心功能清单

- 宽屏下工作区随窗口扩展，列表在自身区域内滚动；手机端自动收拢，登录框和长篇正文保留阅读宽度。

### ✨ 特性

联系表单在接口返回 `data.sent: true` 时显示发件渠道已受理，在返回 `data.deferred: true` 时显示已排队。两种情况都会清空输入。未配置邮件或发送失败时保留表单，用户可以重试或使用页面上的其他联系方式。

- 🏢 **企业展示** — 首页、关于我们、服务介绍、新闻资讯、联系我们
- 🤝 **合作登记** — 公开表单提交合作申请，管理后台查询登记记录
- 🤖 **AI 客服** — 在线智能客服对话（@h-ai/ai）
- 💾 **数据持久化** — @h-ai/reldb（SQLite / PostgreSQL / MySQL）
- ⚡ **会话与限流** — @h-ai/cache（memory / Redis）
- 📂 **文件归档** — @h-ai/storage（local / S3）
- 📧 **消息触达** — @h-ai/reach（邮件 / 短信 通知）
- 🌍 **国际化** — Paraglide 集成，中英日文实时切换
- 🎨 **主题切换** — 基于 @h-ai/ui 的 DaisyUI 多主题支持
- 🧩 **组件自动导入** — @h-ai/ui 组件无需显式 import

### 📋 功能模块

- 🏠 首页：企业概览与快捷入口（`/`）
- 📖 关于我们：企业介绍（`/about`）
- 🛠️ 服务介绍：业务与服务展示（`/services`）
- 📰 新闻资讯：新闻与动态（`/news`）
- 📞 联系我们：联系方式与留言（`/contact`）
- 🤝 合作登记：公开合作申请表单（`/partners`）
- 🔐 合作管理后台：登录后分页查看、筛选和排序登记记录（`/partners/admin`）

合作留言允许 10 至 3,000 个字符。MySQL 使用 `LONGTEXT` 保存 `partner_leads.message`，已有表请先[备份并扩列](../../docs/usage/getting-started/build.md#stored-text-and-time)。

合作管理列表支持搜索、筛选、排序与分页。查询和按 Enter 提交当前条件，翻页与排序沿用已提交的条件。列表从数据库分页读取，再次查询时立即显示匹配的新登记。记录接口的 `sortBy` 只接受 `created_at`、`company_name`、`contact_name`、`cooperation_type`、`budget_range` 或 `status`，`sortDirection` 可选 `asc` 或 `desc`。

#### 合作管理后台账号

用户名默认是 `partner-admin`，开发示例密码见 `.env.dev` 的 `HAI_PARTNER_PASSWORD`，本机私有覆盖仍优先。测试模式读取 `.env.test`；生产使用独立私有密码。缺少密码时启动失败，凭据不写入日志。

管理后台生产入口使用 HTTPS。`NODE_ENV` 或 `HAI_CORE_ENV` 任一为 `production` 时，会话 Cookie 启用 `Secure`。会话写入未确认时返回 503 和当前请求语言的通用提示，附带追踪编号，不签发 Cookie。

## 使用入门

伙伴管理登录失败时，可在提示的排查信息中复制 `traceId`，用它匹配 Kit 处理本次请求的日志。 [分布式追踪配置与验证](../../docs/usage/operations/tracing.md)

### 🚀 快速开始

#### 前置要求

- Node.js 22.23.4+ / 24.22.1+ / 26.12.1+
- pnpm ≥ 12.31.0

#### 安装与启动

```bash
# 在 hai-framework monorepo 根目录
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter=corporate-website^...

# 按 .env.example 的字段说明，在 .env.local 中仅填写需要覆盖的私有值

# 启动开发服务器
pnpm --filter corporate-website dev
```

在浏览器打开终端显示的本地地址。

#### 构建

```bash
pnpm --filter corporate-website build
pnpm --filter corporate-website preview --mode test
```

本地预览加载 `.env.test`。部署运行使用实际生产环境配置。

### ⚙️ 配置

本目录 `.env.example` 完整说明字段用途、枚举和范围；`.env` 为公共基础，`.env.dev` / `.env.test` / `.env.prod` 为公共环境覆盖，均提交 Git。`.env.local` 保存本机私有覆盖，不提交。统一优先级为进程 > `.env.<mode>.local` > `.env.local` > `.env.<mode>` > `.env` > YAML。同源父 JSON 为基础、细项覆盖；高来源整段替换清掉低来源细项。模式私有文件不提交 Git。使用 `dev:test` / `dev:prod` 或 Node `start:test` / `start:prod` 切换，详见 [配置与环境变量](../../docs/usage/configuration/runtime.md)。

#### YAML 配置文件

- `config/_core.yml`：应用名称、版本、运行环境
- `config/_db.yml`：数据库连接（SQLite / PostgreSQL / MySQL）
- `config/_cache.yml`：缓存类型及连接参数（memory / Redis）
- `config/_storage.yml`：存储类型及参数（local / S3）
- `config/_vecdb.yml`：向量存储（开发 LanceDB，生产共享 Qdrant；URL/API Key 仅服务端）
- `config/_ai.yml`：AI 模型配置
- `config/_reach.yml`：消息通知配置
- `config/_kit.yml`：可信代理、访问规则、固定窗口限流。默认每个可信客户端 IP 每 60 秒最多请求 120 次，生产计数使用共享 Redis。 [入口配置](../../docs/usage/configuration/kit.md)
- `config/partner.yml`：合作管理后台管理员账号配置

每个 YAML 叶子项都可由 `HAI_<配置名>_<YAML 路径>` 环境变量覆盖，
且环境变量优先于 YAML 值；camelCase key 不拆词。

#### 环境变量

配置 `HAI_AI_LLM_APIKEY`（或模型条目的 API Key）才启用 AI；未配置时跳过 AI 与向量连接。启用后顺序为关系库 → 向量库 → AI，向量配置/连接或 AI 初始化失败会中止启动并逆序释放本次创建的资源，保留调用方已有实例；清理失败在下次启动前继续重试。生产 AI 要求共享 PostgreSQL/MySQL 与 Qdrant/pgvector/远端 Chroma，不能使用 SQLite/本地 LanceDB 或临时内存 Store。默认 `.env.prod` 使用 PostgreSQL、Redis 和 Qdrant；启动前配置服务端连接及私有 Key。

默认模型服务地址由 `config/_ai.yml` 提供，使用 `https://api.openai.com/v1` 时只需私有注入 `HAI_AI_LLM_APIKEY`。使用自建服务时，在 `apps/corporate-website/.env.dev.local` 将 `HAI_AI_LLM_BASEURL` 设为实际地址（例如 `https://model.example.com/v1`），同时使用该服务的密钥和模型名。重启 `pnpm --filter corporate-website dev` 后生效。要恢复默认地址，删除该变量。空字符串会导致地址校验失败。

- `HAI_VECDB_TYPE`：开发默认 `lancedb`，生产默认 `qdrant`。
- `HAI_VECDB_PATH`：开发 LanceDB 目录，默认 `./data/vecdb`。
- `HAI_VECDB_URL`：共享向量服务地址（Qdrant 示例 `http://qdrant:6333`）。
- `HAI_VECDB_APIKEY`：向量服务私有凭据，不能使用 PUBLIC_/VITE_ 前缀。

| 变量名                          | 说明                                           | 默认值                          |
| ------------------------------- | ---------------------------------------------- | ------------------------------- |
| `HAI_DB_TYPE`                   | 数据库类型                                     | `sqlite`                        |
| `HAI_DB_DATABASE`               | 数据库路径/地址                                | `./data/corporate-website.db`   |
| `HAI_CACHE_TYPE`                | 缓存类型                                       | `memory`                        |
| `HAI_STORAGE_TYPE`              | 存储类型                                       | `local`                         |
| `HAI_PARTNER_USERNAME`          | 合作管理后台用户名                             | `partner-admin`                 |
| `HAI_PARTNER_PASSWORD`          | 合作管理后台密码                               | 开发见 `.env.dev`，生产必填     |
| `HAI_PARTNER_SESSIONTTLSECONDS` | 后台会话有效期，600 至 86,400 秒               | 14,400 秒                       |
| `HAI_AI_LLM_APIKEY`             | 客服模型的服务端凭据                           | 未设置时跳过默认模型初始化      |
| `HAI_AI_LLM_BASEURL`            | 客服模型服务地址，使用自有服务时与密钥一起设置 | 见 `config/_ai.yml`，不能填空串 |
| `HAI_CONTACT_RECIPIENT`         | 联系表单邮件接收地址（未配置则跳过发送）       | _（无）_                        |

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
pnpm --filter corporate-website dev              # 启动开发服务器
pnpm --filter corporate-website build            # 构建生产版本
pnpm --filter corporate-website preview --mode test # 本地预览构建结果
pnpm --filter corporate-website check            # Svelte + TypeScript 类型检查
pnpm --filter corporate-website lint             # ESLint 代码检查
pnpm --filter corporate-website test             # 运行单元测试（Vitest）
pnpm --filter corporate-website test:e2e         # 运行 E2E 测试（Playwright）
pnpm --filter corporate-website paraglide:compile # 编译 i18n 翻译文件
```

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                              | 本应用相关能力                 |
| ------------------------------------------------- | ------------------------------ |
| [@h-ai/ai](../../packages/ai/README.md)           | 模型、记忆与工具流程           |
| [@h-ai/cache](../../packages/cache/README.md)     | 共享缓存与会话状态             |
| [@h-ai/core](../../packages/core/README.md)       | 配置、日志、结果与国际化       |
| [@h-ai/kit](../../packages/kit/README.md)         | SvelteKit 路由、请求与页面集成 |
| [@h-ai/reach](../../packages/reach/README.md)     | 邮件、短信与通知               |
| [@h-ai/reldb](../../packages/reldb/README.md)     | 关系型数据库与事务             |
| [@h-ai/storage](../../packages/storage/README.md) | 私有文件与对象存储             |
| [@h-ai/ui](../../packages/ui/README.md)           | 页面、表单和交互组件           |
| [@h-ai/vecdb](../../packages/vecdb/README.md)     | 向量集合与检索                 |

## 开发测试

浏览器验证直接运行 `pnpm --filter corporate-website test:e2e`。Playwright 使用实际 `pnpm build` 和 `pnpm preview --mode test`，正常读取 `.env.test` 及私有覆盖；测试数据目录由该模式文件指定。登录用例读取同一环境的合作后台凭据，不另设测试密码。

```sh
pnpm --filter corporate-website typecheck
pnpm --filter corporate-website lint
pnpm --filter corporate-website build
pnpm --filter corporate-website test
```

## 许可证

Apache-2.0
