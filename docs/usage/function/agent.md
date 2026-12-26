# Hai Agent 功能说明

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/agent.md) · [数据结构](../data/agent.md)

[Agent 支持清单](../development/ai-acp.md#agent-compatibility)

Hai Agent 是登录后创建任务、与受管 Agent 对话、审核工具操作和交付产物的 SvelteKit 工作台。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| 仓库固定 Node.js、pnpm 和浏览器 | 安装、构建、启动和操作 Web 工作台 | 始终 | 先按根目录脚本准备运行时与依赖。 |
| `@h-ai/core`、`@h-ai/reldb`、`@h-ai/cache`、`@h-ai/crypto`、`@h-ai/storage`、`@h-ai/vecdb` | 配置、持久数据、会话与限流缓存、加密、文件和向量 | 始终 | 应用启动配置后按此顺序初始化，工作台表随后准备。 |
| `@h-ai/iam`、`@h-ai/kit`、`@h-ai/ui` | 登录、路由守卫及浏览器界面 | 始终 | 应用初始化 IAM，再由 Kit 验证请求。Svelte 组件从已构建的 UI 包使用。 |
| `@h-ai/runner`、`@h-ai/ai`、`@h-ai/tools`、`@h-ai/tools-runner` | ACP、模型、作业、工具目录和 Broker | 应用初始化这些依赖。发起真实任务还要准备对应后端。 | 应用先初始化 Runner，向 AI 注入 Runner 和应用策略，再创建工具服务和按需启动 Broker。失败终止启动，关闭按相反顺序。 |
| 容器引擎、固定镜像、模型网关，按需安装 Git | 执行实际 Agent、容器工具和工程发布 | 相应能力启用时 | 先准备执行环境与模型，再为当前用户登记项目和工具。 [配置](../configuration/agent.md#enable-agent) |

<a id="quick-start"></a>

## 快速开始

1. 在仓库根安装依赖，构建 Agent 的 workspace 依赖，再启动开发服务器。

   ```bash
   pnpm install --frozen-lockfile
   pnpm exec turbo run build --filter=agent^...
   pnpm --filter agent dev
   ```

2. 浏览终端显示的地址。若需本机自助创建测试用户，把 `HAI_IAM_REGISTER_ENABLED=true` 放到 `apps/agent/.env.local` 后重启。登录后点「新建任务」，在左侧「任务历史」找到它。
3. 发送真实消息前按示例登记模型与 Runner 环境。打开「任务设置」，选择 Agent，先预览执行计划，再保存设置并发送。可从结果面板核对工具状态、引用、产物和改动。 [登记 Agent](../configuration/agent.md#enable-agent)

<a id="api-reference"></a>

## 接口参考

`/api/workspace` 和 `/api/media` 需要应用的已验证会话。写请求同源。应用 API 成功返回 JSON、文件或音频。失败通过 HTTP 状态和 `{ code, traceId?, currentVersion? }` 表达。前端先检查 `response.ok`；例如 401 需要重新登录，409 可能表示任务忙碌或版本冲突。框架内部的 `HaiResult` 由服务端处理。挂载在子目录时，应用通过 SvelteKit `resolve` 生成同源路径。

### 登录、历史与任务 `/`、`/api/workspace`

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `GET /`、`POST /?/login`、`POST /?/logout` | 登录、注册、退出 | 登录表单 `username` 3～100 字符、`password` 1～128 字符。开启注册时 `operation=signup`。 | 成功跳转回工作台。退出未确认时保留原会话并提示重试。 | 用首页表单登录或退出。 |
| `GET /api/workspace` | 读取当前主体可以使用的配置 | 无查询参数。 | `HomeView` 包含偏好、Agent、项目、工具、技能和语音能力。 | `fetch(workspaceUrl)` |
| `GET /api/workspace?pane=tasks&query=&archived=0&cursor=…` | 搜索、归档筛选及翻页 | `query` 最多 400 字符。`archived` 为 `0` 或 `1`，`cursor` 取上页 `nextCursor`。 | `{items,nextCursor?}`，每页至多 100 条。 | 输入标题，再按「加载更多」。 |
| `POST /api/workspace`，`new`、`rename`、`archive` | 新建、改名、归档或恢复 | `id` 任务 UUID，`rename` 带 1～120 字符 `title`，`archive` 带 `archived` 布尔值。 | 任务记录。活动轮次可能返回 `busy`。 | `{type:'archive',id:taskId,archived:true}` |
| `POST /api/workspace`，`plan`、`settings` | 预览及保存任务设置 | `id` 和 `settings`。保存可带 `carry`，默认 `false`。 | 预览返回实际模式、原因、模型与环境。保存更新任务并解绑之前的受管会话。 | `{type:'plan',id:taskId,settings}` |

<a id="task-settings"></a>

##### 任务设置字段

| 字段 | 取值与用途 |
| --- | --- |
| `agentId`、`modelId`、`reasoningEffort` | 选已登记 Agent、可选模型和推理级别。省略后两项时按后端默认。 |
| `mode` | `auto`（默认）、`shared`、`user`、`task`。共享仅供已验证的只读后端，个人复用同主体 Worker，独占用于工程或需隔离的任务。以预览的实际模式为准。 |
| `profile`、`approval` | `read-only/workspace/full-access`，默认 `workspace`。审批为 `on-request`（默认）或 `never`。完全访问要求管理员授权和独占。共享执行按只读处理。 |
| `project`、`tools`、`rules` | 当前主体可读的项目 ID、最多 12 个已启用工具、最多 32 个已有规则 ID。数组默认空。 |
| `output`、`runTimeoutMs` | `text`（默认）或 `json`。可设 1,000～600,000 毫秒，省略使用框架有效限制。 |

#### 场景：确认实际执行环境

为已登记的发布评审 Agent 创建任务，在「任务设置」预览。确认显示 `release-agent` 和 `release-model` 后保存。换后端前可启用「带上历史摘要」，下一轮以新配置开会话，旧轮次仍留在历史。 [配置示例](../configuration/agent.md#enable-agent)

<a id="acp-workspace"></a>

### 对话、ACP 控件和回执 `/api/workspace`

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`，`send` | 提交一轮 | `task`、`turn` 为 UUID。`text` 1～24,000 字符，`knowledge/files/skills` 分别最多 6/8/8 项，默认空。省略 `memory` 使用个人偏好。 | `AgentTurn`。已受理有 `receipt`；丢失响应时用同一任务找回原轮次。 | `{type:'send',task:taskId,turn:crypto.randomUUID(),text:'核对发布说明'}` |
| `GET /api/workspace?task=…&after=0&offset=0&latest=1` | 恢复会话及续读执行 | `task` 为任务 UUID。`after` 0～100,000，`offset` 0～10,000。两者默认 0。仅指定 `latest=1` 时读取最新一轮。 | `{task,turns,events}`，活动事件页最多 100 条。 | 下一页将 `after` 设置为已读最后一个 `sequence`。 |
| `GET /api/workspace?task=…&stream=1` | SSE 订阅包含工作区快照与正文片段。 | 任务 UUID，可选 `checkpoint`。重连优先使用 `Last-Event-ID`。 | `workspace` 返回最新轮次和控制事件。`fragments` 返回正文增量，`reset` 表示片段已丢失。推送归档终态后关闭。 | `new EventSource(workspaceUrl + '?task=' + taskId + '&stream=1')` |
| `POST /api/workspace`，`approval`、`revoke` | 提交当前授权或撤销长期规则 | `approval.id` 取 `approvalId`。`decision` 为 `allow-once/allow-session/always-allow/deny`。`revoke.id` 取规则 ID。 | 接受决策或返回归属、冲突、过期等错误。 | `{type:'approval',id:approvalId,decision:'allow-once'}` |
| `POST /api/workspace`，`acp-elicitation` | 回复询问 | `id` 取询问 ID。`response.action` 为 `accept/decline/cancel`。接受表单时 `content` 按 Schema，接受 URL 时只发 `accept`。 | 成功返回 `null`。校验主体、截止时间与表单。 | `{type:'acp-elicitation',id:requestId,response:{action:'decline'}}` |
| `POST /api/workspace`，`acp-config` | 更新两轮之间的原生参数 | `task`、选项 `id` 和公告的字符串或布尔 `value`。应用允许推理级别、速度类别，且受管会话须可编辑。 | 返回服务器确认的配置。运行中或会话已换绑会失败。 | `{type:'acp-config',task:taskId,id:'speed',value:true}`，选项 ID 以 Agent 公告为准。 |
| `POST /api/workspace`，`cancel` | 停止正在跟踪的轮次 | `id` 是轮次 UUID。 | 返回停止请求状态，用后续查询确认终态。尚无回执时返回 `busy`。 | `{type:'cancel',id:turnId}` |

浏览器用 GET 取快照，用 SSE 订阅任务进展。发送、授权、回复与取消都使用 POST。分离部署时，前端服务 A 转发 Runner API 服务 B 的 SSE。B 从 RelDB 读控制事件和最终轮次，从 Redis Streams 读临时正文。重新建立订阅时，可传当前界面记录的 `checkpoint`，EventSource 自动重连则优先使用 `Last-Event-ID`。收到 `fragments` 且 `reset: true` 时等待最终回复。 [部署与时序图](../../../apps/agent/deploy/README.md)

运行中的图表是同一事件页里的 `type: 'chart'` 展示记录。结算后，`turns[].responseMessages` 按执行顺序返回助手文字和 `a2ui-surface` Activity。应用保存的是本次回复快照。切换图形或重开历史只读取快照。

#### 场景：在同一会话核对发布说明并停下下一轮

1. 发出「请核对发布说明并生成补丁」。回复按事件续读。Agent 上报思考和计划时，可展开思考并查看当前步骤。出现授权后选择「仅允许这次」。
2. 若 Agent 请求结构化信息，填写标题与格式后提交。HTTPS 询问展示完整地址，点击打开新页面时提交同意。外部操作的完成由 Agent 协议另行确认。
3. 在结果面板切到「工具」，展开工具行查看状态、Diff 和宿主提供的终端输出。同一调用的更新会合并。窄屏从顶栏或对话区的工具入口打开抽屉，按 Escape 可关闭并返回焦点。
4. 轮次结束后展开输入栏里的「ACP 会话配置」。若 Agent 公布可编辑的推理级别或速度，则可调整。模型更改从「任务设置」完成。斜杠命令选入输入框后仍可编辑，由发送按钮或 `Ctrl/⌘ + Enter` 提交。
5. 有回执后点击「停止任务」。刷新时从任务历史打开原任务，检查最终显示「已取消」。若提交响应中断，保留原轮次并等待核对。 [回执字段和保留规则](../data/agent.md#events)

```text
浏览器发送轮次 UUID
  → 应用预留轮次，绑定受管会话
  → Runner 受理并给出回执
  → 浏览器按序号续读，必要时回复审批
  → 执行结束，应用保存结果和摘要
```

截图用例使用当前 SvelteKit 页面、真实登录和任务创建，由夹具回放 ACP 事件。运行 `pnpm --filter agent test:e2e e2e/acp-interactions.spec.ts` 可生成桌面、暗色和窄屏证据。模型与真实终端的支持请按部署验证。 [浏览器用例](../../../apps/agent/e2e/acp-interactions.spec.ts) · [Agent 支持清单](../development/ai-acp.md#agent-compatibility)

<a id="assets-and-tools"></a>

### 附件、知识、产物和工具 `/api/workspace`

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `GET /api/workspace?pane=…` | 读取资源或授权规则 | `pane=knowledge/documents/memory/files/artifacts/permissions`。文件、产物、知识库和文档可传 `cursor`，记忆可传 `query`。 | 分页资源、知识库及文档、记忆或规则列表。 | `GET /api/workspace?pane=artifacts` |
| `POST /api/workspace`，multipart `file` | 上传私有附件 | 非空文件，最多 8 MiB，文件名最多 128 字符。 | 资源 ID 和元数据。无效文件返回 `file-type`。 | 从输入栏选择文件。 |
| `POST /api/workspace`，`knowledge-add/index/remove/delete` | 建库、导入、删除文档与整库 | `id` 为知识库 UUID。建库带 `title`（1～120）；导入带文档 UUID `document`、`title`（1～160）与 `text`（最多 400,000 字符）或附件 `file`；删除文档带 `document`。 | 返回 Knowledge 操作结果。读取附件和库前核对归属。 | `{type:'knowledge-remove',id:baseId,document:docId}` |
| `GET /api/workspace?download=…`、`?preview=…`；`POST` `publish` | 下载、预览并确认发布项目补丁 | 参数为资源 UUID。发布要求当前主体有项目发布权，且项目登记了远端。 | 下载返回文件；预览返回 `title/patch/files/project/partial`；发布返回独立任务分支信息。 | 「产物」选 `workspace.patch` →「预览」→核对差异→「发布」。 |
| `POST /api/workspace`，`artifact-create/save/rewrite` | 新建、保存版本、生成改写草稿 | 新建传 `title`（1～160 字符）、`kind=markdown/html/table/chart`，可传资源 UUID `id`。三项均传 `content`，可编辑正文最多 1 MiB。保存和改写传资源 `id` 及整数 `baseVersion`（1～999,999）。改写另传 `selectedText`（1～64,000 字符）和 `instruction`（1～4,000 字符）。 | 创建返回文档；保存返回 `{status:'saved',document}`，版本冲突保留当前草稿；改写返回 `{content}` 供确认。 | `{type:'artifact-save',id:artifactId,baseVersion:1,content:'# Release'}` |
| `GET/HEAD /api/workspace?artifact=…`、`?artifactHistory=…`、`?media=…` | 读取产物正文、版本历史和媒体 | 资源 UUID。`artifact/media` 可带 `version`（省略取当前版），媒体可带 `attachment=1`，支持 Range 读取。 | 授权后返回文档、历史或文件流。 | `GET /api/workspace?artifact=<UUID>&version=2` |
| `GET /api/workspace?catalog=1`、`?toolRun=…`、`?toolKey=…`；`POST` `tool-run/tool-cancel` | 读取目录、跟踪及停止手动工具 | 提交传工具目录 `name`（最多 64 字符）、参数对象 `input`、调用方生成的 `idempotencyKey`（1～128 字符）和可选任务 UUID `task`。`toolRun` 和取消用回执 ID（最多 2048 字符）。`toolKey` 用原提交键查找丢失的回执。 | 目录、作业状态、产物引用或明确失败。 | 在「工具工作台」选工具、填参数、运行并查看产物。 |

用 `pane=knowledge` 每页取至多 100 个库，选中后用 `pane=documents&query=<知识库 UUID>` 每页取至多 40 份文档。分别传回 `nextCursor` 作为 `cursor`。`knowledgeState` 支持 `initializing`、`ready` 和 `failed`，旧库省略状态仍可读取。初始化失败后用相同编号重试 `knowledge-add`。文档查询失败时可单独重试。

#### 场景：检查后保存一份产物

用「产物」新建 Markdown 并保存版本。在历史打开旧版本生成新草稿，再确认保存。若另一标签已提交新版，复制当前修改后读取最新版本，再合并保存。工程任务生成的 `workspace.patch` 在结果面板查看，截断提示出现时下载全文。仅在核对差异及目标后确认独立分支发布。 [数据关系](../data/agent.md#files) · [手动工具配置](../configuration/agent.md#enable-workbench)

<a id="personal-and-audio"></a>

### 个性化、记忆与语音 `/api/workspace`、`/api/media`

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`，`personal` | 更新个人默认与记忆策略 | `preferences` 中 `agentId/voice/preference` 默认空，`mode` 默认 `auto`，`memoryRead` 默认 `false`，`memoryWrite=none/confirm/on-success`，默认 `confirm`。 | 更新偏好，后续新任务使用默认 Agent 和读记忆设置。 | 在「个性化」保存。 |
| `POST /api/workspace`，`memory-add/edit/remove/confirm` | 维护自己的记忆 | 新增和编辑 `text` 1～4,000 字符；编辑和删除带条目 `id`；确认带建议 `id` 和 `save` 布尔值。 | 保存、撤除或确认对应记忆。 | `{type:'memory-confirm',id:proposalId,save:true}` |
| `POST /api/media` | 转写或朗读 | multipart `audio` 是 WAV/MP3，最多 8 MiB。JSON `text` 1～5,000 字符，`voice` 可选、最多 100 字符。 | 转写返回 `{text}`，朗读返回 WAV。缺模型或无效文件会失败。 | 按输入栏的话筒或回复下的「朗读」。 |

#### 场景：确认后记录偏好

在「个性化」选「保存前询问」，单轮打开「参考我的记忆」。完成后在「记忆」核对建议并保存或舍弃。配置 ASR 后，录音结果先进入输入框供编辑，再由用户发送。具备 TTS 时，可朗读已完成的回答并手动停止。 [模型与场景配置](../configuration/ai.md)
