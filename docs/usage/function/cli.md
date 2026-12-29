# @h-ai/cli 功能说明

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/cli.md) · [数据结构](../data/cli.md)

[创建应用与工作区](#projects) · [生成交付制品](#builds)

`hai` 是本地命令行入口。用它生成工程和业务骨架、编译或打包应用，并检查同一批制品如何交付。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js `^22.23.4 \|\| ^24.22.1 \|\| ^26.12.1` | 运行 CLI 和生成的项目脚本 | 所有命令 | 先准备符合范围的 Node.js |
| pnpm 12.11.2 | 安装 CLI、管理 API 和 Fullstack workspace | 使用本页的安装方式、生成 workspace 或使用 `hai deploy` | Node.js 就绪后安装 pnpm。需要 `hai deploy` 时选用 pnpm 管理工程，部署前在工程根运行 `pnpm install`，让目标包进入 `pnpm-lock.yaml` |
| npm 或 Yarn Classic | 管理选择对应包管理器的单包应用 | `create -p npm` 或 `create -p yarn` 的单包应用 | 创建前准备所选工具，之后使用生成的安装和脚本命令 |
| 项目依赖与构建工具 | 运行目标包的 `compile`、装配已有路由框架 | 本地启动、编译、接入生成的源码 | 先安装项目依赖。生成器按目标包的依赖声明判断可用类型 |
| Podman 或 Docker | 构建和导出镜像、准备离线包中的中间件镜像、按需在容器内打 Android 包 | 选择对应的容器工作流时 | 先启动本地引擎，再按需配置下载源与代理 |
| Capacitor 或 Tauri 工程及平台工具链 | 生成原生安装包 | `build --target app` 或 `desktop` | 先确认原生工程路径。按目标准备 Android SDK、Xcode 或 Tauri 所需的 Rust 与平台工具 |
| `@h-ai/deploy` 和目标环境 | 解析计划并制作离线包，或交付到配置的目标平台 | `hai deploy`，包括 `--plan` | 创建时保留部署工具，或在工程中执行 `hai add deploy` 后安装。准备目标环境文件、制品以及所需凭据 |

<a id="最小接入示例"></a>
<a id="quick-start"></a>

## 快速开始

准备一个用于存放新工程的目录。下面用 pnpm 安装 CLI、生成 `storefront` 展示网站并启动开发服务。Windows PowerShell 中使用 `pnpm.cmd`。

```sh
# 安装 npm 注册表中 latest 标签指向的 CLI，安装失败时退出非零。
pnpm add -g @h-ai/cli@latest
# 核对 PATH 解析到的 hai 版本。
hai --version
# 在当前目录生成 storefront，采用网站模板默认配置并安装依赖。
hai create storefront --type website --package-manager pnpm --defaults --no-git
cd storefront
# 启动开发服务，访问终端输出的本地地址查看网站。
pnpm dev
```

安装 CLI 后若终端找不到 `hai`，先检查 pnpm 的全局可执行文件目录是否在 PATH 中。已有同名目录时，`create --defaults` 会拒绝创建。

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

<a id="projects"></a>

### 创建与补齐工程（`hai create`、`hai add`、`hai init`）

用 `create` 选定工程布局。已有 Hai 工程用 `add` 增加依赖并补齐配置，用 `init` 检查和补齐已声明模块的文件。从生成的 API 或 Fullstack 工程根执行 `add` 或 `init` 时，CLI 将模块依赖和 YAML 写入服务包。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `hai create [name] [options]` | 生成工程 | `name` 为新目录名。缺项通过交互或 `--defaults` 补齐 | 完成后打印目录与启动命令。参数、生成、Git 或安装失败时退出非零 | `hai create orders --type fullstack --frontends web --defaults --no-install --no-git` |
| `hai add [module] [options]` | 将模块接入已有工程的依赖与配置 | `module` 为模块 ID，省略时从列表选择。默认安装依赖 | 更新文件后列出新增依赖与支持文件。模块未知、工程无效或安装失败时退出非零 | `hai add ai --no-install` |
| `hai init [options]` | 补齐已声明模块的配置和 AI 指引 | 默认仅补缺失项。`--force` 可重写模块 YAML | 打印文件状态和新增项。工程无效或文件处理失败时退出非零 | `hai init` |

<a id="cli-projects-arguments"></a>

##### 创建与接入参数

| 参数 | 适用命令 | 默认值与限制 |
| --- | --- | --- |
| `[name]` | `create` | 仅接受小写字母、数字和连字符。使用 `--defaults` 且省略时取 `my-app` |
| `--type <type>` | `create` | `admin`、`website`、`h5`、`api`、`mobile-app`、`fullstack`。使用 `--defaults` 且省略时取 `admin` |
| `--frontends <targets>` | `create` 的 Fullstack 模板 | 逗号分隔 `web`、`app`、`desktop`、`miniapp`。默认是 `web,app,desktop`。`miniapp` 生成预留包 |
| `-p, --package-manager <pm>` | `create` | `pnpm`、`npm`、`yarn`。API 与 Fullstack 固定使用 pnpm。单包工程按当前目录检测结果预选，检测不到时取 npm |
| `--defaults` | `create` | 对缺项采用默认选择。目标路径已存在时退出非零。交互模式下覆盖已有目标需要用户确认 |
| `--no-install` | `create`、`add` | 写入工程文件或依赖声明后跳过安装，稍后可在工作区根手动安装 |
| `--no-deploy` | `create` | 省略部署工具依赖与初始 `hai.json.deploy`，工程仍可构建 |
| `--no-git`、`--git-remote <url>` | `create` | 默认初始化 Git。需要关联远端时传 HTTPS URL 或 `git@host:path`，命令将它设置为 `origin` |
| `[module]` | `add` | `iam`、`db`（同 `reldb`）、`cache`、`ai`、`storage`、`crypto`、`kit`、`ui`、`deploy`、`vecdb`、`datapipe`、`tools`、`reach`、`feedback`、`scheduler`、`audit`、`payment`、`capacitor`、`api-client` |
| `-f, --force` | `init` | 重写目标包内已识别模块的 YAML。根目录的部署配置和已有 AI 文件仍按缺失项补齐 |

| 模板 | 生成的工程 |
| --- | --- |
| `admin` | 包含登录与管理页面的 SvelteKit 应用 |
| `website` | 适合展示内容的 SvelteKit 网站，可选择静态发布 |
| `h5` | 面向移动浏览器的 SvelteKit 应用 |
| `api` | pnpm workspace，包含共享契约和独立 Serv 服务 |
| `mobile-app` | Svelte、Vite 与 Capacitor 客户端，接入独立 API |
| `fullstack` | pnpm workspace，包含契约、Serv、共享 UI 和选中的 Web、App 或 Desktop 前端 |

<a id="app-checks"></a>

#### 应用检查与结果处理

从工程根的 `AGENTS.md` 打开项目共同规则。CLI 按架构交付 `.agents/skills/` 下的指引。例如 `mobile-app` 包含 `hai-core` 和 `hai-api-contract`，分别用于浏览器公开配置和认证类型。以所属包实际声明的依赖、开发依赖和启用配置判断可用能力。

修改源码后，在工程根运行 `pnpm lint`。它先用 `check:app` 检查依赖方向、文案、列表组合和提示，再运行 ESLint。只查改动时可先执行 `pnpm check:app --base origin/main`，将基线换成本地可解析的提交。资源或公共配置变动会扩大检查范围。

- `ERROR` 和 `REVIEW` 都会使检查失败。契约包从服务包转出实现或用字面量 `import()` 加载它会触发 `ARCH001`。将实现留在服务包，让契约只声明共享类型和操作。
- 用 `core.i18n.createMessageGetter` 绑定本包 `messages/` 下的语言 JSON 后，调用中写死的键缺失会触发 `I18N004`。核对三语资源和调用方。运行时拼接的路径、语言键及实际交互仍需运行验证。
- 逐条处理 `REVIEW`，按 `.agents/skills/hai-app-create/coding.md` 核对 `ALLOWED` 的单行理由。修复后重跑根 lint。旧项目升级时按同版模板合并 `scripts/check-app.mjs` 和根脚本，`hai init` 会保留已有自定义指引。

<a id="admin-templates"></a>

#### 管理界面模板

`admin` 首页展示应用版本和运行环境。选择「界面外观」进入 `/admin/settings`，选择「语言」进入 `/admin/settings?section=language`。启用认证后，可查看当前账号并退出。`website` 的联系页会在留言服务开通前说明状态。`h5` 和 `mobile-app` 可展开示例任务、更新进度和筛选待办，整页刷新后重置。`fullstack` 的账户查询失败时会标明上次结果并暂停行操作，重试沿用失败时的条件。

使用 `fullstack` 时，Web、App 和 Desktop 共用用户和审计页面。查询成功后可查看匹配总数、移除单个条件。审计页还可查看近七天统计，按时间阅读本页或选中记录。单条详情和备份沿用原有权限。

两个表格在各端按来源、项目和资源分别保存列设置与排序。首次查询前[校验保存的排序](ui.md#table-sort-storage)。重置查询会恢复创建时间倒序并保留列布局。偏好不保存行数据或勾选项，也不跨端同步。

#### 场景：为已有工程补齐模块和配置

从 `storefront` 的同级目录创建 `orders` 工作区。这个流程先检查写入结果，依赖安装可稍后执行。

![创建工程与依赖安装的处理顺序](../images/function-cli-create.svg)

```sh
# 生成只有 Web 前端的 Fullstack 工作区。生成失败后可用同名重试。
hai create orders --type fullstack --frontends web --defaults --no-install --no-git
cd orders
# 写入 AI 及其所需依赖和缺失文件，先查看 packages/orders-serv/package.json。
hai add ai --no-install
# 检查已声明模块，补齐缺失配置和 AI 指引。
hai init
```

`orders` 的模块 YAML 位于 `packages/orders-serv/config/`，生产环境文件位于工程根。如果模板已放置整份注释的配置示例，`add` 会保留它。接入 AI 时在服务入口完成模块初始化，再启用并填写实际配置。创建完成后若安装失败，进入已生成目录重试安装。添加模块中途失败时，重新执行同一条 `hai add` 可补齐缺失项。 [工程文件与归属](../data/cli.md#project-files)

通用工程直接声明 `@h-ai/tools` 或 `@h-ai/tools-runner` 时，`hai init` 会把工具定义和持久任务指南补到 `.agents/skills/hai-tools/`。同时声明两个包也只生成一份指南。再次执行时会补齐缺失文件，并保留已经定制的内容。

<a id="scaffolding"></a>

### 生成页面、接口和数据骨架（`hai generate`）

生成器依据目标包的依赖和目录选择输出。终端会列出新增文件和更新的入口，供你检查后纳入应用。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `hai generate [type] [name] [options]`（`hai g`） | 生成指定类型的骨架 | `type` 与 `name` 省略时询问。输出目录随类型决定 | 打印文件路径。目标、依赖或文件冲突校验失败时退出非零 | `hai generate migration add-orders -w orders-serv` |
| `hai g:page <name> [options]` | 生成页面 | 必填 `name`。可用 `--workspace` | 写入页面和服务端 `load` | `hai g:page pricing` |
| `hai g:component <name> [options]` | 生成 Svelte 组件 | 必填 `name`。可用 `--workspace` | 写入组件文件 | `hai g:component order-list` |
| `hai g:api <name> [options]` | 生成 API 骨架 | 必填 `name`。可用 `--workspace` | 写入 SvelteKit 路由，或更新 Serv 的契约和 procedure | `hai g:api purchase-orders -w orders-serv` |
| `hai g:model <name> [options]` | 生成 Zod 模型 | 必填 `name`。可用 `--workspace` | 写入模型和创建、更新模型的 Schema | `hai g:model order -w orders-serv` |

<a id="cli-scaffolding-arguments"></a>

##### 生成选项

| 参数 | 默认值与限制 |
| --- | --- |
| `[type]` | `page`、`component`、`api`、`model`、`migration` |
| `[name]` | 以字母开头，可用字母、数字及分隔词段的单个 `-` 或 `_`，例如 `order-item` |
| `-w, --workspace <name>` | 填包名或工程根下的相对目录。当前包匹配时优先使用当前包。从工程根识别出多个可用包时需要指定。`pnpm-workspace.yaml` 的排除规则有效 |
| `-o, --output <path>` | 通用生成命令可用。相对路径从目标包解析，最终位置须在工作区内。SvelteKit 页面和接口须位于 `src/routes` 下。Serv 接口固定输出到契约包和服务包 |
| `-f, --force` | 通用生成命令可用。允许覆盖生成器要写入的目标文件，Serv 的聚合入口仍须满足标记和内容检查 |

| 类型和宿主 | 目标条件 | 默认输出 |
| --- | --- | --- |
| `page`（SvelteKit） | 使用默认文件路由 | `src/routes/<name>/+page.svelte`、`+page.server.ts` |
| `component`（Svelte 或 SvelteKit） | 包声明相应前端依赖 | `src/lib/components/<PascalCase>.svelte` |
| `api`（SvelteKit） | 使用默认文件路由，声明 `@h-ai/kit` 与 `zod` | `src/routes/api/<name>/+server.ts`，含示例 GET、POST |
| `api`（Serv） | 服务包依赖唯一可匹配的契约包。契约包声明 `@h-ai/api-contract` 与 `zod`，入口含 `@hai-generator` 标记 | 契约包 `src/<name>-contract.ts`、服务包 `src/server/procedures/<name>-procedures.ts`，并更新已有聚合入口 |
| `model` | Hai 目标包声明 `zod` | `src/lib/models/<name>.ts` |
| `migration` | Hai 目标包声明 `@h-ai/reldb` | `migrations/<Unix 毫秒时间戳>_<snake_case>.ts`，含 `up`、`down` |

#### 场景：增加静态页面与服务端订单骨架

```sh
# 在 storefront 内生成 /pricing 页面及其 load 骨架。
hai g:page pricing
# 在同一个站点生成 OrderList.svelte，可由页面导入。
hai g:component order-list
```

```sh
# 在 orders 根目录生成采购订单契约与 procedure，并更新相应入口。
hai g:api purchase-orders -w orders-serv
# 在同一服务包生成模型和迁移源码。
hai g:model order -w orders-serv
hai generate migration add-orders -w orders-serv
```

新页面的 `load` 骨架可随站点预渲染。新增表单提交逻辑时，在 SSR 路由中显式添加 action。迁移文件写盘后，由应用在初始化 RelDB 后运行相应函数并检查 `HaiResult`。遇到路径冲突时，CLI 在写入前报告文件。写入途中失败时，CLI 尝试恢复本次已改的文件并报告恢复错误。

<a id="builds"></a>

### 编译与打包应用（`hai build`）

普通编译调用当前包的 `compile` 脚本。镜像和原生目标按工程根的 `hai.json.build` 生成可单独分发的批次。 [构建配置与示例](../configuration/cli.md#haijson)

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `hai build [options]` | 编译源码、归档镜像或生成原生安装包 | `--target` 默认 `compile`。镜像、App 和 Desktop 使用各自的目标选项 | 编译输出由项目决定。镜像可输出 JSON 回执。原生打包输出文件路径。失败时退出非零 | `hai build --target image --json` |

<a id="cli-builds-arguments"></a>

##### 构建和打包选项

| 参数 | 默认值与适用条件 |
| --- | --- |
| `--target <target>` | `compile`、`image`、`app`、`desktop` |
| `--images <names>` | `image`。逗号分隔 `serv,web` 中已配置的角色。默认构建所有已配置角色 |
| `--concurrency <count>` | `image`。可选 `1`、`2`，默认 `2` |
| `--json` | `image`。以非交互方式构建，stdout 输出单行回执，进度和错误走 stderr |
| `--runtime <runtime>` | `image` 和 Android 容器构建。`auto` 优先尝试 Podman，再尝试 Docker。Android 显式传此选项才使用容器 |
| `--network <network>` | 镜像和 Android 容器构建。透传给引擎，缺省使用引擎设置 |
| `--platform <platform>` | `app` 必填 `android` 或 `ios`。`desktop` 可填 `windows`、`linux`、`macos`，默认且须匹配主机平台 |
| `--arch <arch>` | `desktop`。`x64` 或 `arm64`，默认主机架构 |
| `--debug` | `app` 或 `desktop`。输出调试包，缺省时构建发布包 |
| `-y, --yes` | 跳过下载源和代理选择。未保存的下载设置采用默认值 |
| 下载源和代理选项 | 镜像和 Android 容器构建使用下表 |

<a id="download-switches"></a>

##### 下载源和代理选项

| 参数 | 取值与作用 |
| --- | --- |
| `--image-source <source>`、`--image-mirrors <mappings>` | 镜像源为 `official`、`cn` 或 `custom`。自定义映射用逗号分隔 `原仓库=镜像仓库[/路径]` |
| `--npm-source <source>`、`--npm-registry <url>` | npm 源为 `official`、`cn` 或 `custom`。自定义值填 HTTP(S) registry URL，例如 `https://npm.example.com/` |
| `--proxy-mode <mode>`、`--proxy-url <url>` | `inherit`、`system`、`custom`、`none`。自定义代理填写构建环境可达的 HTTP(S) 地址 |
| `--proxy-bypass <hosts>` | 逗号分隔的代理例外地址 |
| `--no-http-proxy` | 本次禁用下载代理，等价于 `--proxy-mode none` |

未指定命令覆盖项时，CLI 使用工程中的下载偏好。首次交互选择可写入 `hai.json`。字段限制和默认值见[下载配置](../configuration/cli.md#download-settings)。

#### 场景：构建可静态托管的网站

在 `storefront` 中完成前面的页面生成，并安装项目依赖。在 POSIX shell 中将挂载目录设为 `/storefront`。PowerShell 可用 `$env:HAI_BUILD_STATIC = '1'` 和 `$env:PUBLIC_BASE_PATH = '/storefront'` 设置同样的值。

```sh
# 预渲染展示网站，输出 build/pricing/index.html 和静态资源。
HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/storefront hai build --target compile
```

将整份 `build/` 发布到对应路径，检验 `/storefront/pricing/` 能直接打开和刷新。若项目含有依赖运行期服务的路由，静态构建会报告冲突，按正常 SSR 流程编译或调整该路由。

#### 场景：取得镜像批次和原生安装包

在 `orders` 根安装依赖，保留生成的镜像配置。下例使用 `/orders` 作为 Web 挂载目录，可将根 `package.json.version` 设为 `1.2.3` 来对应数据页样例。

```sh
# 在忽略目录中保存构建回执。随后构建 serv 与 web。
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

构建完成后，用回执的 `artifactDir` 选定此批。镜像归档、源码标识和 SHA-256 都可按 `manifest.json` 核对。构建失败时，CLI 尝试清理本次临时产物，已成功发布的批次和 `latest` 仍可查用。 [构建回执与清单](../data/cli.md#example-data)

原生示例用于创建时选过 `app` 和 `desktop` 的工程。在该工程根执行。Android 示例要求本地容器引擎可用，Desktop 示例要求 Windows x64 与相应 Tauri 工具链。

```sh
# 输出 Android 调试 APK。
hai build --target app --platform android --runtime auto --debug
# 在 Windows x64 主机生成 NSIS 安装程序。
hai build --target desktop --platform windows --arch x64
```

通过终端打印的安装包路径定位本次文件。iOS 在 macOS 上使用本机 Xcode，发布签名按目标工具链设置。 [原生构建前提](../getting-started/build.md#native-builds)

<a id="deployments"></a>

### 核对计划并交付应用（`hai deploy`）

用同一个 `appDir` 选择应用的依赖和配置，再用同一个制品目录及环境生成计划和执行交付。容器项目可选直接通过 SSH 发布，或在构建机生成离线交付目录。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `hai deploy [appDir] [options]` | 生成计划、打包或发布 | `appDir` 默认当前目录，workspace 中传实际服务包。环境通过 `--env` 或交互输入 | 计划输出 JSON。离线模式输出包路径和说明。直接部署输出结果和部署 ID，失败时退出非零 | `hai deploy packages/orders-serv --env test --plan` |

<a id="cli-deployments-arguments"></a>

##### 部署选项

| 参数 | 默认值与适用条件 |
| --- | --- |
| `[appDir]` | 相对 `--cwd`。单包应用通常用当前目录，API 和 Fullstack 示例使用实际服务包目录 |
| `--env <environment>`、`--env-dir <path>` | 选择已存在的 `.env.<environment>`。非交互时必传 `--env`。`--env-dir` 可覆盖默认环境目录 |
| `--plan`、`--inspect-remote` | `--plan` 在本地生成只读计划。与 `--inspect-remote` 合用时，通过已有 SSH 配置读取远端发布基线 |
| `--artifact-dir <path>`、`--build` | 选定已有批次目录，或先构建并使用本次回执中的批次，两者互斥。省略两项时读取默认镜像目录的 `latest` |
| `--services <names>` | Docker SSH 的逗号分隔服务名，通常为 `serv`、`web` 或已配置的中间件服务。选定部分服务时需已有完整发布基线 |
| `--skip-middleware` | 跳过中间件配置和开通。仅更新应用镜像时沿用已有连接 |
| `--bundle-only`、`--output <path>` | Docker SSH 的 `--bundle-only` 仅生成离线包。`--output` 自定义归档输出名，可用 `.tar` 或 `.tar.gz`，相对 `--cwd`。缺省归档为 `.tar.gz` |
| `-y, --yes` | 使用已配置的目标与连接，跳过问答。非交互执行交付时必传，`--plan` 可直接运行 |
| `--runtime <runtime>` | 本机构建与打包引擎，`auto`、`podman`、`docker`。远端引擎另由部署配置选择 |
| `--concurrency`、`--network`、`--npm-source`、`--npm-registry` | 与 `--build` 合用，传给构建阶段 |
| `--image-source`、`--image-mirrors` 与代理选项 | Docker SSH 的镜像构建和中间件下载使用[下载选项](#download-switches)。计划模式只读取现有配置和制品 |

`--plan` 与 `--build`、`--bundle-only`、`--output` 及临时下载覆盖组合时会报错。`vercel` 目标使用已构建的平台产物。SvelteKit 工程须配置相应 adapter。SSH 增量、镜像现场构建与离线包适用于 `docker-ssh`。 [部署目标与环境设置](../configuration/deploy.md)

#### 场景：使用指定镜像批次制作离线包

在 `orders` 根执行。先安装依赖生成 pnpm 锁文件，准备测试环境与中间件连接，并完成前面的完整镜像构建。 [测试环境配置示例](../configuration/cli.md#deploy-environment-example)

```sh
# 从已成功构建的 .hai/build-receipt.json 读取确切路径。
artifact_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
# 核对服务目录、测试环境、配置和制品版本，命令输出 JSON。
hai deploy packages/orders-serv --env test --plan --artifact-dir "$artifact_dir"
# 在本机生成交付目录和归档，用于后续手工交付。
hai deploy packages/orders-serv --env test --yes --bundle-only --artifact-dir "$artifact_dir" --output .hai/orders-test.tar
```

先在计划中核对 `serviceDir`、`artifact.buildId` 和 `selected`。打包后以终端报告的归档路径为准，将归档与同目录的脚本作为一份交付。直接通过 SSH 发布时，提供有效 SSH 配置并省略 `--bundle-only` 和 `--output`。 [离线包和远端记录](../data/cli.md#deployment-records)

<a id="delivery-flow"></a>

Docker SSH 的计划和执行可以共用一次构建回执。下图中的两条交付路径从同一份已校验制品开始。

```text
构建回执的 artifactDir
    ↓
--plan  校验制品与服务选择
    ├─ --bundle-only  生成归档和脚本
    └─ SSH  发布到目标，记录 deploymentId 与结果
```

#### 场景：只更新已发布项目的 Web 容器

服务器须已有同一项目的成功完整发布，环境和挂载路径与当前制品保持一致。将该环境的 SSH 连接配置好后，从 `orders` 根执行。

```sh
# 构建本次需要更新的 Web 角色，保留原 /orders 挂载目录。
PUBLIC_BASE_PATH=/orders hai build --target image --images web --json > .hai/web-receipt.json
web_artifact_dir=$(node -p "require('./.hai/web-receipt.json').artifactDir")
# 只读核对远端基线与被选中的 Web 容器。
hai deploy packages/orders-serv --env prod --plan --inspect-remote --services web --artifact-dir "$web_artifact_dir"
# 基线与服务选择确认后，执行 Web 增量发布。
hai deploy packages/orders-serv --env prod --yes --services web --artifact-dir "$web_artifact_dir"
```

`baseline.state` 为 `verified` 时可在 `baseline.release` 看到检查到的发布编号。若输出 `missing` 或 `unavailable`，先核对远端完整发布和连接信息。执行中断后，按终端给出的部署编号和结果路径核实远端状态再决定下一步。 [发布步骤、健康验证和恢复](../operations/deployment.md)

<a id="diagnostics"></a>

### 查看用法和预检升级（`hai --help`、`hai --version`、`hai upgrade`）

先用帮助确认当前安装版本的实际选项。升级前比较工程依赖、目标版本的发布制品与模板 Skills 状态。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `hai [command] --help` | 查看命令用法 | 省略命令时显示全局帮助，`-h` 同义 | 输出命令及其参数 | `hai deploy --help` |
| `hai --version` | 查看 PATH 中的 CLI 版本 | `-V` 同义 | 输出版本及运行环境 | `hai --version` |
| `hai upgrade <version> [options]` | 只读检查发布齐备性和工程差异 | 必填精确版本，可用 `--cwd` 选工程。使用 HTTPS npm registry | 输出 JSON。发布缺项时退出码为 `1`。依赖差异由报告字段表达 | `hai upgrade "$target_version"` |

<a id="cli-diagnostics-arguments"></a>
<a id="command-options"></a>
<a id="错误处理"></a>

##### 通用参数与终端结果

| 参数或结果 | 说明 |
| --- | --- |
| `-C, --cwd <path>` | 指定本次操作的工程目录，缺省使用当前目录 |
| `-v, --verbose` | 启用命令支持的详细输出 |
| `<version>` | 用 npm 注册表中的精确版本，可带预发布后缀。标签或版本范围会报错 |
| 非零退出 | 检查终端诊断。自动化先判断退出状态，再使用回执、计划或报告 |

#### 场景：确认 CLI 版本和目标版本是否齐备

在待升级的工程根，把注册表返回的精确版本交给 `upgrade`。示例取 `latest` 当前指向的版本，也可直接使用团队选定的精确版本。

```sh
# 查看当前 CLI 及已安装版本支持的部署参数。
hai --version
hai deploy --help
# 用注册表的精确版本执行预检，并保存 JSON 结果。
target_version=$(pnpm view @h-ai/cli@latest version)
mkdir -p .hai
hai upgrade "$target_version" > .hai/upgrade-report.json
```

先看 `releaseComplete` 与 `releases`，再按 `drift`、`skills` 和 `customizations` 处理版本与自定义内容。`modified` 为 `false` 表示这次预检仅检查工程。应用配置迁移和实际依赖更新在确认报告后单独执行。 [升级报告字段](../data/cli.md#upgrade-report) · [升级操作流程](../getting-started/build.md#upgrade)
