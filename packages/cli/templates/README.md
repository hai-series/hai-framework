# CLI 项目模板

本目录供 `hai create/add/init` 组合应用源码、配置、脚本和AI指引；维护者在这里修改生成源，接入应用使用生成后的工程。模板不承担应用自身的业务授权和数据恢复。

## 快速开始

在框架根构建 CLI 及其依赖，再在相邻目录生成独立工程。

```sh
pnpm exec turbo run build --filter=@h-ai/cli
node packages/cli/dist/index.js --cwd .. create template-probe --type website --defaults --no-install --no-git
```

生成目录包含源码、README、配置、Dockerfile 和适用技能。用同一份源码验证尚未发布的模板时，从框架根运行脚手架门禁。它会打包本地框架依赖并在临时工程安装。

## 功能

### 文件如何组合

| 目录      | 场景、输入与输出                                                                      |
| --------- | ------------------------------------------------------------------------------------- |
| base/     | 普通应用共享基础；输入渲染上下文，输出配置、脚本和入口                                |
| apps/     | 按admin/website/h5/api/mobile-app/fullstack选择骨架；API/fullstack有独立workspace结构 |
| features/ | 叠加实际模块所需路由与页面；不把Serv套成SvelteKit文件路由                             |
| i18n/     | 生成Paraglide工程与应用消息；默认中英日文                                             |
| shared/   | 原生显示名、Tauri入口及跨模板文件约定，避免各模板复制不同规则                         |
| skills/   | 输出适用的 `.agents/skills/`，由 `skills/bridges/` 提供 AGENTS 和工具入口             |

普通文件复制，`.hbs` 由Handlebars渲染并去后缀。`cli-template-engine.ts` 选择目录/条件，`cli-create.ts` 编排配置、镜像与README生成。例如website输出Core/Kit/UI展示站，fullstack输出contract、Serv、共享UI及所选Web/App/Desktop；miniapp仅为预留说明。

| 项目类型      | 默认开发入口                                                 |
| ------------- | ------------------------------------------------------------ |
| `admin`、`h5` | 启动 SvelteKit 同源应用，认证随应用运行                      |
| `website`     | 启动 Node SSR 展示站，静态发布使用显式构建开关               |
| `api`         | 启动独立 Serv，默认健康检查为 `http://127.0.0.1:3000/health` |
| `mobile-app`  | 启动 Vite 客户端，先在默认 3000 端口启动同版本的 API 工程    |
| `fullstack`   | 启动 Serv 和所选可运行前端，从终端查看实际地址               |

### 生成上下文与配置

上下文含 `projectName/appType/features/hasUi/hasI18n/versions` 和 `api/fullstack` 形状，定义见[CLI类型](../src/cli-types.ts)。模块YAML使用 `moduleConfig` helper，字段和默认值由[配置生成器](../src/commands/cli-config-templates.ts)共同维护。

输入启用模块后，输出对应依赖、有效配置及公共环境默认；未使用模块保留注释示例。新功能仍须接入校验、初始化、关闭和业务路由。`hai add/init` 从 API 或 fullstack 工程根操作服务包的依赖与运行时 YAML。API 生产环境文件位于服务包，fullstack 生产环境文件位于工程根，部署统一使用根 `hai.json.deploy`。默认保留自定义文件，`hai init --force` 重建目标包的模块 YAML。

### 构建、原生名称与部署

部署工具默认是开发依赖，`--no-deploy` 可省略。`hai.json.build.images` 指向images内独立Dockerfile，Web资源在images/web。构建器生成images/dependencies，根gitignore忽略该缓存、运行数据和私有环境。

Dockerfile 使用全局 `HAI_NODE_IMAGE`、`HAI_NGINX_IMAGE` 和构建阶段的 `HAI_NPM_REGISTRY` 接收下载设置。`corepack prepare` 通过 `NODE_USE_ENV_PROXY=1` 读取代理，作用域限于构建阶段。pnpm 下载采用追加日志，Windows 转发保留警告、错误和统一换行。 [下载源契约](skills/hai-build/reference.md#下载源与代理)

产物使用工程标识，批次名为 `build-<工程>-<目标>-YYYYMMDD-HHmmss-<随机串>-<版本>`，latest保存相对批次名。输入一个Core展示名后，Capacitor的appName和Tauri产品/主窗口名使用该值；Fullstack读取Serv的Core，独立mobile读取自身Core。只投影名称，不下发完整配置。辅助窗口及后续显式Tauri配置保持自身优先级。[名称与构建](../../../docs/usage/getting-started/build.md#原生应用名称)

### 服务端边界与页面

SvelteKit 服务端加载 `_kit.yml`，根布局只投影公开传输设置。启用传输加密后，Hook 读取私有密钥环，通过 Cache 保存客户端公钥登记和防重放状态。生产实例连接同一个 Redis，内存后端用于开发与显式测试。部署在子目录时，服务端和浏览器使用从站点根开始的同一个密钥交换路径。纯客户端不生成服务端私钥。

独立 API 和 Fullstack 的 Serv 从 `_serv.yml` 读取 HTTP 策略。三个宿主都在 `http` 下设置 `trustedProxies`、`access` 和 `rateLimit`。生成项目默认关闭固定窗口限流。启用时由应用使用已初始化的 Cache 装配计数存储。 [请求访问与可信代理](skills/hai-app-create/request-access.md)

A2A 在生成项目中默认关闭。要向合作方发布订单助手，先配置 AI Agent Card 和 IAM API Key，然后在服务端启动代码的 `createA2AExecutor` 接入应用的执行器。独立 API 和 SvelteKit 项目在 `src/lib/server/init.ts` 配置，Fullstack 后端在 `src/server/infrastructure/runtime.ts` 配置。执行器就绪后启用 `_serv.yml.a2a` 或 `_kit.yml.a2a`。使用自建网关时，将 Card 与 RPC 的实际路径转发给同一后端，并在 Agent Card 公布含网关或子目录前缀的完整 RPC 地址。 [执行器鉴权](skills/hai-ai/reference.md#a2a)

页面文字走应用messages，认证复用AuthPanel及公开IAM配置，表单使用Form/FormLayout/FormField。输入无效表单时保留草稿、显示安全Toast和可访问错误关联；默认角色、流程和限额由业务决定，并在服务端授权。宽屏工作区可扩展，窄屏表格内部滚动，阅读内容保留合适宽度。

`admin` 使用 `WorkspaceSidebar` 组织主导航。`WorkspaceLink` 从首页进入 `/admin/settings` 或 `/admin/settings?section=language`，`WorkspaceNavigation` 用已解析的地址标记当前设置。`fullstack` 保留两层 `SplitPane` 布局。两种模板都在窄屏合并到一个抽屉。业务项目从[统一设计规范](skills/hai-ui-design/patterns.md)选择布局和交互。

admin 显示应用版本、运行环境和显示设置。启用 IAM 后，登录可查看当前账号并退出。website 首页链接到联系页，未开通留言时直接说明。h5 和 mobile-app 提供示例任务，可以查看详情、标记完成并筛选待办。页面切换保留进度，刷新后重置。

fullstack 的 Web、App、Desktop 复用 shared 中的用户和审计页。用户查询失败时标记上次结果，暂停行操作并保留原查询以便重试。两页展示已生效的条件和结果数，按项目和资源分别记住列布局及排序。重置查询会恢复创建时间倒序，保留列布局。审计页用 `Popover` 展示统计，`Drawer` 和 `LogViewer` 阅读本页或所选记录。原有授权、详情和备份入口保持独立。

### AI指引

按架构复制完整技能目录与相对引用的资源。各模板的 AGENTS 说明本工程的入口和职责，共用[项目规则](skills/hai-app-create/project.md)与[应用检查](skills/hai-app-create/coding.md#执行应用检查)。Claude、Copilot、OpenCode 均指向 AGENTS。通用入口只链接必定交付的技能。

筛选技能时同时核对运行依赖和开发依赖。例如 mobile-app 在构建时使用 Core 的浏览器入口与 API Contract 的认证类型，需要保留两份指引。脚手架门禁从六类实际生成目录检查 README、工具入口与技能的本地引用，再运行工程自身的质量检查。

## 配置

模板参数在生成阶段消费，生成应用通过自身 `config/`、环境与宿主参数配置运行。环境公共值与私有秘密分开，版本固定到CLI对应框架发布；pnpm补丁注册必须连同实际patch文件复制。[应用配置手册](../../../docs/usage/configuration/README.md)

维护 `shared/.gitattributes`，使Dockerfile、dockerignore和POSIX脚本输出LF。原生工程名、API公开地址、网站basepath与服务器私密配置职责独立，不将完整服务端配置投影到浏览器或原生打包工具。

## 错误处理

模板渲染失败应指出文件/步骤并停止，不以部分产物当成功。生成后的校验或构建失败回到所属模板修复，不能只手工修一份测试工程。私钥、凭据和完整用户数据不进入错误正文。缺失依赖、非法路径、引用不完整和不支持的架构组合要明确拒绝。

## 开发测试

在仓库根按实际影响选择：

```sh
pnpm --filter @h-ai/cli typecheck
pnpm --filter @h-ai/cli lint
pnpm --filter @h-ai/cli build
pnpm --filter @h-ai/cli test
pnpm check:skills
pnpm --filter @h-ai/cli test:scaffold-gates
pnpm --filter @h-ai/cli test:deploy-gates
```

脚手架门禁验证真实安装、类型检查、Lint、构建、测试和浏览器流程。浏览器用例需要 Google Chrome，下载源用例需要可用的 Podman 或 Docker。部署门禁另验真实镜像、SSH、本地部署与部分更新。原生设备和第三方服务使用各自的运行环境验证。

## 许可证

Apache-2.0
