# hai-framework 官网

Hai Framework 的静态官网与使用手册，使用 `@h-ai/ui`、公共主题、Paraglide 与 Kit 展示框架能力和接入流程。它属于 monorepo，开发规范读取根目录 [AGENTS.md](../../AGENTS.md)。

构建时将手册原图按原文件名输出到 `/guide-images/`，在服务端使用 `ui.parseMarkdown` 消毒并高亮文档。静态页面保留全部正文与锚点，浏览器只按可见区域布局并处理复制。

## 页面与文档维护

发布前在三种语言中检索 [OpenTelemetry](../../docs/usage/operations/tracing.md)，检查配置锚点、[AI 分账号建表](../../docs/usage/function/ai.md#schema-setup)和 [Runner 时间字段](../../docs/usage/data/runner.md)。GitHub Pages 仅托管静态产物，页面无需连接 Collector。

- [设计规范](../../docs/usage/design/README.md)与 UI 组件并列，三语入口为 `/design/`、`/design/en/`、`/design/ja/`。原手册的三语设计章节保留静态入口，浏览器跳转时带上查询和锚点。独立目录使用 `navigation.json` 的 `design`，手册和首页章节使用 `sections`。两者共享搜索索引，结果只用新地址。构建时将[生成应用自带的规则原文](../../packages/cli/templates/skills/hai-ui-design/patterns.md)放入中文章节。规则只改这一份，并同步英日翻译。布局与交互示例在 `docs/usage/design/`，导航演示 `/ui/workspace-navigation/` 支持切换项数、形态、项目进度及手机抽屉。

- 官网和手册的[页眉与页脚](public/hai.svg)及[浏览器标签页](public/favicon.svg)都使用完整的 Hai 字标。更新时从[品牌素材目录](../../assets/brand/)同步这两份 SVG，保留现有文件名和访问路径。
- 顶栏提供浅色、深色和液态玻璃主题。打开首页或手册深链接时会恢复已保存的选择。
- 导航与文档栏的布局断点随浏览器首选字号调整。将默认字号从 16 像素调到 32 像素，在 1280 像素宽的窗口打开三语手册，检查页面无需横向滚动，并用键盘打开搜索、按 Escape 返回搜索按钮。
- 官网首屏提供可复制的建项命令，章节导航复用手册目录的顺序、标题与路径。下方的 AI 智能体、订单流程和多终端场景均提供配图、原图入口与开发步骤，页面末尾提供四个模板预览。
- 一级菜单「UI 组件」位于 `/ui/`，英文和日文分别位于 `/ui/en/` 与 `/ui/ja/`。`/ui/layouts/` 提供认证、后台、设置、移动端、列表详情、门户的交互示例。页面和搜索共享[组件目录](../../docs/usage/examples/ui.md)及同目录英日文文件。按三级标题分组、四级标题匹配公开组件，正文首段描述用途，Svelte 代码块提供接入示例。
- 侧栏、组件卡片和搜索结果同时显示本地化名称与代码名，两者相同时只显示一次。新增组件时在三种语言的 `messages/*.json` 中给 `ui_component_name` 补上对应的名称。
- 组件目录顶部的「自定义主题」支持 HEX、取色器与圆角预览。只在当前浏览器记录有效设置，恢复默认后清除记录。进入其他栏目时恢复原有样式。
- `Range` 开启刻度时，步长为零或负数会就地提示。改回正数后预览直接恢复，超过 101 个刻度时仅隐藏刻度。
- 在组件页切换演示场景，或点击完整配置中带调节图标的参数。当前用法随参数更新。代码工作区可检索本地文件、定位批注、查看选区并右击复制位置。「在工作区编辑 Markdown」可切到文档编辑 README.md，修改仅保留在本页示例中。演示源码与复制代码共用[示例工程](src/lib/components/ui/code-project.ts)。
- 每个组件在基础用法之外还有可切换的场景。配置表里的播放图标直达场景，代码图标打开回调、插槽或宿主参数的接入示例。文档状态场景使用宿主的历史记录回调。头像地址场景仅记录回调名称，文件留在浏览器中。
- 枚举、星期和布尔选项在 `ui_option_label` 中维护中英日译名。相同代码值有不同含义时使用参数名加下划线和选项值，如 `collapsed_none`。传入组件和复制到代码的值保留原始类型。
- `DataTable` 的「主从表」按主键独立保存子表分页、排序和进度。「跨页全选」展示六条数据和异步统计回调，切换范围可对照工时总和 18 与 84。「一万条记录」按页生成数据，展示限高滚动、三档行距和每页条数。示例只使用本地数据。
- `AiDocumentEditor` 的「可视化编辑」「编辑表格」和「代码与图表」通过 `bind:content` 实时同步 Markdown。「斜杠命令」展示单行工具栏和完整默认菜单。试用 `/图片`、`/h3`、`/table`、`/代码` 或 `/图表`。行首输入 `#`、`-`、`1.`、`>`、`---` 后按空格，可创建标题、列表、引用或分隔线。空白行连续输入三个反引号会直接创建代码块。两个编辑示例都能通过 `size` 统一调整工具栏、菜单、表格和小地图。独立和内嵌编辑默认把全文复制和下载放在格式栏末尾。可单独设置 `toolbarSize`、`contextMenuSize` 和 `selectionMenuSize`。独立文档用 `minimap` 打开小地图，工作区在「显示选项」中统一切换。点选单元格后从表格边缘增删行列。「代码与图表」演示代码高亮、语言切换和 Mermaid 实时预览。禁用远程图片时仍可编辑图源。切换到 `ArtifactWorkspace` 的「本页编辑与保存」可试用源码编辑与本地保存，重置场景或刷新后清除修改。
- 参数旁保留代码名，完整配置中可查看用途和子字段。在[三语消息](messages)的 `ui_parameter_label` 和 `ui_parameter_description` 中成对维护名称与说明。通用项用字段名，同名不同义时用组件名和字段路径，如 `SplitPane_width`、`Chart_series_value`。[组件目录测试](tests/ui-catalog.test.ts)会检查所有公开参数、预览控件和可展开子字段的译文。
- `/ui/crud-page/` 使用本地成员数据演示多选、`filterControl` 分段按钮、无标题工具栏、纯列表与抽屉内校验。切换场景重建示例。「快捷筛选与名片」用 `responsiveCards` 从姓名、邮箱和状态生成名片，`tableCell` 只定制状态呈现。「自选名片字段」通过 `cardFields` 从 5 个表格字段中选取 3 项。到 `/design/layouts/#cards` 试用 14 项与 5 项的切换，到 `/design/workflows/#members` 试用自动名片的完整增删改查，到 `/design/layouts/#work` 的「成员目录」对照 `card` 自定义布局。工作区导航和快捷入口可在 `/ui/workspace-sidebar/` 与 `/ui/workspace-link/` 预览。
- 在同一页切换「全页列表」「弹窗新建与编辑」「抽屉新建与编辑」。检查列表的自然收尾与滚动范围，试用新建、修改、取消和行内错误。
- 在「时间列与操作提示」用鼠标和 Tab 检查首行操作，Esc 关闭提示。在 `/ui/crud-edit-panel/` 选择「账号规则」，输入 `123456` 后移出密码框，检查行内长度提示。页面使用示例策略和本地数据，复制代码接入时应提供自己的字段和公开密码策略。
- `TableToolbar` 和 `CrudFilterBar` 可切换多选与自定义控件。凭证列表选择 `ldap` 和 `gitlab` 后应保留 3 条。另可在 `Drawer` 检查固定底栏，在 `ToastContainer` 试用顶部位置，在 `GuideHost` 观察账号进度回调。
- `/ui/auth-panel/` 可模拟 LDAP 选目录、同名绑定和取消。`/ui/table-toolbar/` 用虚构凭证演示组合查询、翻页和重置。两处只用本地数据，操作记录只保存事件名。
- 新增组件时，先构建 `@h-ai/ui`，再核对[示例数据](src/lib/components/ui/examples.ts)、[演示场景](src/lib/components/ui/scenarios.ts)与[预览宿主](src/lib/components/ui/Preview.svelte)。静态构建从公开入口声明和随包分发的 Svelte 文件提取属性、绑定及默认值。交互仅运行预编译组件，认证、文件、反馈等场景使用本地数据。勿在文档演示中输入真实凭据。
- 中文手册位于 `/docs/`，英文和日文手册分别位于 `/docs/en/` 和 `/docs/ja/`。手册首页提供新建应用、单包接入、技术参考和部署排查的快捷入口，也可以按能力和章节选择阅读路径。切换语言会打开同一章，目标译文含同一个锚点时也保留所读小节。
- 设计规范的 13 个示例小节提供 56 组正反例。[完整流程](../../docs/usage/design/workflows.md)演示成员 CRUD、审核队列、分步邀请和批量处理。每个场景的“复制给 AI”只取当前语言的正例代码、步骤、设计理由和验收说明，不读取试填内容。按三语表格相同的行序维护 `src/lib/server/design-examples.ts` 的清单、`src/lib/components/design/` 中的正例和反例及 `messages/` 下的提示。正例来自 `examples/` 和已复用的布局文件，反例来自 `counterexamples/`。按需加载各自的组件，构建时从对应文件提取源码、替换无参静态消息并给反例附加警示。每例用 `design_bad_*` 和 `design_fix_*` 解释错误原因与改法，默认用原场景表的观察结果验证，需要核对具体数据时补充 `design_check_*`。反例只操作本地状态，不执行真实写入或破坏文档焦点。Markdown 仅提供说明和链接。`tests/design-examples.test.ts` 编译三语源码，`e2e/design.spec.ts` 验证交互和复制。
- 手册分为开始使用、订单运营台教程、开发指南、技术参考、部署与运维、贡献指南。开始使用提供[创建应用](../../docs/usage/getting-started/README.md)与[接入一个包](../../docs/usage/getting-started/package.md)两条路径。技术参考按包展开，每个包可直接切换接入和 API、配置、数据结构。已合并章节的简短页面为旧收藏提供跳转入口。
- 文档正文直接读取人工维护的 [docs/usage](../../docs/usage/README.md)，目录直接读取 [navigation.json](../../docs/usage/navigation.json)。侧栏可直接进入快速开始，分组随当前章节展开，当前页突出显示。修改正文或目录后重新构建即可。
- 相对文档和图片链接按来源映射到 `/docs/`、`/design/` 和 `/guide-images/` 下的静态页面和截图。仓库源码和规范链接指向 GitHub。
- 每种语言按导航生成小节索引，保留代码标识符中的下划线。搜索 `hai_runner_nodes` 应直接进入[节点心跳字段表](../../docs/usage/data/runner.md#table-hai-runner-nodes)。迁移后的旧入口继续提供静态页面，不重复收录。缺译文的搜索结果会标明中文来源，点开后仍使用当前语言的目录。索引加载失败通过公共 Toast 提示，用户可在搜索窗口重新加载。
- 使用文档截图和流程图由 Vite 从 `docs/usage/images` 输出，每次构建只包含当前图片。Kit 静态资源目录为 `public/`，包含网站图标与模板预览原图。PNG 与 SVG 的宽高在构建时读取，预留布局空间，保证文档锚点跳转稳定。
- 文档路由在预渲染时用 `ui.parseMarkdown` 消毒并生成高亮和复制按钮。`StaticMarkdown` 接收已处理的 HTML，在浏览器中响应复制操作。`schema=...` 只用于示例校验。配置说明使用可复制的文字和代码，截图保留实际界面与操作状态。

根 README、官网和手册的共用配图在 [docs/usage/images](../../docs/usage/images/) 维护。首页用可复制的命令启动 Web 与 API，命令和 Fullstack 预览共用同一条 CLI 指令。分享预览使用工作台原图。三语配图中，`fullstack-order` 取自[订单教程](../../docs/usage/getting-started/kit.md#order-page)生成的 Fullstack 工程。用 `business_operator` 在 `CrudPage` 新建一笔 1250 分的方格笔记本订单，重新加载后截取首屏（1360 × 650，像素比 2）。核对订单号位于首列，桌面表格和手机卡片只显示末六位，审计员只能查单。`runtime-agent` 是 Hai Agent 工作台使用示例订单和模拟工具回执的截图，`order-flow` 对应教程的权限分支，`terminals` 是同一 Fullstack 工程三个客户端的浏览器预览。替换原图时同步核对首页的宽高、替代文本和图注。

模板预览展示生成应用的 Fullstack 用户管理、Admin 登录、mobile-app 登录和静态 website 联系页。更新模板效果时运行对应真实生成场景，保留原始画面并检查展示内容。合成账号仅用于演示，移动画面展示浏览器布局。文档里的 website 图片直接复用，不重复保存。

在中文文件旁添加同名的 `.en.md`、`.ja.md` 维护译文，例如 `function/core.en.md`。新增章节时同时填写 `navigation.json` 的导航标题。部分译文用 `<!-- translation: partial -->` 标记，并在正文标出缺少的内容和对应中文章节。没有译文的页面会显示中文正文与原文链接。需要在三语间保留小节位置时，在三份 Markdown 中使用同一个显式锚点，例如 `<a id="api-reference"></a>`。

## 框架能力导航

本应用的启动、页面和业务操作按上文执行；各框架模块的完整用途、输入输出、配置和错误处理见下表。不要从应用示例推断模块全部能力；服务端与浏览器入口按对应模块契约选择。

| 模块                                        | 本应用相关能力                 |
| ------------------------------------------- | ------------------------------ |
| [@h-ai/core](../../packages/core/README.md) | 配置、日志、结果与国际化       |
| [@h-ai/kit](../../packages/kit/README.md)   | SvelteKit 路由、请求与页面集成 |
| [@h-ai/ui](../../packages/ui/README.md)     | 页面、表单和交互组件           |

## 开发与验证

从仓库根目录执行：

```sh
pnpm --filter framework-website dev
pnpm --filter framework-website typecheck
pnpm --filter framework-website lint
pnpm --filter framework-website test
pnpm --filter framework-website test:e2e
```

本应用依赖工作区已构建的框架包。lint 直接引用 [CLI 模板的公共规则](../../packages/cli/templates/base/eslint-rules.js)。浏览器测试使用本机 Chrome 和单个 worker，Playwright 自动执行 `pnpm build` 和 `pnpm start`，无需提前编译。截图写入 Playwright 的 `testInfo.outputPath`，测试服务器不提供 SPA 回退，深链接必须有真实 HTML。测试产物不提交仓库。

## GitHub Pages 构建与预览

```sh
pnpm --filter framework-website compile
pnpm --filter framework-website start
```

构建命令也可以使用 `pnpm --filter framework-website build`，通过框架 `hai build` 调用本应用的 `compile` 脚本。产物目录为 `apps/framework-website/build`，静态适配器完整预渲染所有页面，含 `.nojekyll`。预览地址为 `http://127.0.0.1:4297/`。缺少构建首页时，预览器立即退出并提示先执行 `pnpm build`，避免启动后持续返回 404。`start:test` 和 `start:prod` 使用同一个静态预览器；它们不会启动 Node 应用后端。

GitHub Pages 发布到 `https://framework.hai-infra.com/` 的根路径。`vite.config.ts` 中 SvelteKit 的 `paths.base` 为空字符串，发布工作流上传上述构建目录。更新根 `package.json` 的版本后需要重新构建，页面仅公开读取其中的版本字段。文档、导航和版本文件均属于应用构建缓存输入。

本应用只维护静态文件与 GitHub Pages 发布流程，未提供 Dockerfile、镜像构建或后端服务部署配置。`hai.json` 保留空对象；`hai build` 的默认 compile 流程直接调用 package.json 的 `compile` 脚本，不需要镜像声明。`start`、`start:test`、`start:prod` 仅用于本机静态预览，不是生产服务部署命令。

此站不提供登录、数据库、Feedback 管理或其他服务端 API。构建期仅初始化公开文档所需的 core、Kit 和 i18n；浏览器产物不读取或注入私有环境变量。新增动态业务能力应另建服务，并重新核对静态托管的适用条件。

`config/_kit.yml` 保持 `http.rateLimit: false` 和 `transport: false`。由 CDN 或反向代理为已发布的静态文件执行访问控制和限流，线上请求不会经过 Kit Hook。

## 许可证

[Apache-2.0](../../LICENSE)
