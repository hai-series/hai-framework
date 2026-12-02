# apps/agent 对话内文字与图表实施方案

这份方案记录第一版对话内文字和交互图表的设计。源码引用固定到 `b8ddf5e730c56d950a8c20072838ad2deb186491`。 [实施与验收](agent-genui-tasks.md) · [当前工作台功能](usage/function/agent.md)

## 1. 交付范围

用户在 `apps/agent` 的现有对话输入框提供数据，或选择 Skill 使用已授权的信息来源，再要求可视化。启用工具的文字任务可以在同一条助手回复内显示「Markdown 分析 → 原生图表 → Markdown 建议」。每轮最多一张、单系列，可切换柱状图和折线图。由智能体从柱状、折线中选择初始类型，缺省为柱状。刷新或从历史重开后，回复顺序和数据保持一致，图表恢复到该轮的初始类型。回复中的明细表使用现有 Markdown 表格渲染。

应用接入现有受管 ACP。首版以真实 DeepSeek Harness 的 `task`（独占）模式验收，主场景为用户确认城市后的当前天气与未来 72 小时气温趋势。采用 MCP 工具、A2UI 1.0 描述和 AG-UI 1.0 Activity/Message 结构，传输沿用 `/api/workspace` 的提交与游标轮询。完整 AG-UI HTTP/SSE 接入、通用布局、表单、跨轮更新和动作回传另行安排。

## 2. 原方案需要收敛的地方

| 编号 | 附件位置 | 实施问题及处理 |
| --- | --- | --- |
| R1 | §5.1–5.2、§8 | 通用 A2UI 操作数组需要工具、服务和 renderer 同时支持大量组件与绑定。首版让模型只传图表数据，由服务端构造固定的 A2UI 1.0 Surface，图表用现有 `Chart` 渲染。 |
| R2 | §6、§10 | 新建 `RunAgentInput` 入口和 SSE 会同时改提交、幂等、取消和恢复。首版复用已经有主体鉴权的 API，按 AG-UI Activity/Message 结构表达富内容。A2UI 1.0 允许轮询传输。 [A2UI 传输](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md#transport-interaction-patterns) · [AG-UI HTTP/SSE](https://docs.ag-ui.com/spec/1.0/basic/transports/http-sse) |
| R3 | §5.2、§7.1 | Broker 授权是会话级。仅在调用开始时读「当前轮次」仍可能把迟到的旧请求绑定到新轮次。请求须携带随 ACP prompt 下发的本轮关联标记，并在写入前复核执行上下文。 [现有绑定](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/acp/ai-acp-platform.ts#L1129) · [Agent Broker](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/lib/server/init.ts#L121) |
| R4 | §7.2–7.3 | 页面将文字拼成一块，历史摘要最多读 5 页并裁为 100 项，终态会清除实时事件。富回复需要独立的顺序投影，成功读完当前轮次事件后与终态一起保存。 [历史归档](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/lib/server/workspace.ts#L85) · [现有轮询](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/routes/+page.svelte#L373) · [正文渲染](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/routes/+page.svelte#L925) |
| R5 | §12.1–12.2 | 截图需要证明真实任务的完整链路。第 6 节以 DeepSeek Harness 查询城市天气作为主验收，用本轮授权数据源的响应核对截图。非天气数据也通过相同工具与渲染链路验收。 |

## 3. 工具与协议契约

### 工具输入

在现有 `workbench.selection.tools` 中显式启用 `render_chart`，`selection.exclude` 优先。任务设置用现有工具选择控件授权，首版条件为已授权的受管 ACP、独占模式、文字输出。任务设置在用户切换至其他模式、后端或 JSON 输出时移除该选择，服务端对直接提交的不合法组合返回现有设置校验错误。工具只出现在任务设置与获授权的 MCP 会话目录，手动工作台调用按无 ACP 上下文拒绝。启用条件同时用于生成 ACP 能力提示和接收投递。 [Agent 模式与工具配置](../apps/agent/README.md#配置) · [DeepSeek Harness 适配器](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/acp/ai-acp-adapters.ts#L134)

`render_chart` 使用应用局部的严格对象 Schema。

| 字段 | 规则 |
| --- | --- |
| `turnRef` | 必填。ACP 宿主针对当前 prompt 生成的 128 位随机关联值，模型原样传回。权限仍由 Broker 会话绑定和执行上下文判定。 |
| `title` | 必填。纯文本，去除首尾空白后 1–80 字符。 |
| `unit` | 可选。最多 16 字符的纯文本，如 `%`、`°C`、`件`。数据值已经采用该单位。 |
| `points` | 必填。2–24 个 `{ label, value }`。标签为 1–48 字符的唯一非空纯文本，保持输入顺序。值是有限数，绝对值不超过 `10^9`。 |
| `initialType` | 可选。 `bar` 或 `line`，默认 `bar`。 |
| `illustrative` | 必填布尔值。示例或模拟数据为 `true`，卡片显示「示例数据」。 |
| `source` | 可选。简短纯文本来源，最多 160 字符。出处链接由 Markdown 正文呈现。 |

提示要求在 Markdown 块边界调用图表工具。首版按用户输入、已授权读取得到的数据填参，服务端校验字段、数值范围和大小。工具成功返回简短确认，失败返回 MCP 错误与可读原因。

### Skill 与数据来源

沿用 Agent 的 `skills` 配置、输入框选择器及 ACP `resolveSkills`。登记通用「数据可视化」Skill，指导智能体澄清缺失的查询范围、使用用户输入或已授权的通用只读能力、核对数据和单位，再按“说明 → 图表 → 建议”输出。Skill 本身沿用现有工具授权。无权读取或读取失败时说明缺失数据，已有信息仍可用文字回答。

天气是该 Skill 的一个验收实例。验收环境授权 Harness 通过通用只读 Web 或已登记的只读 MCP 数据源访问公开气象数据。可使用 Open-Meteo 或 MET Norway 的 Locationforecast。用户确认到城市后，根据经过确认的城市、行政区及国家查询。对中国上海市，可用 `name=上海,上海市`、`countryCode=CN`、`language=zh` 查找准确城市。气象接口取当前气象值或最近时刻的估计值，以及未来 72 小时预报。使用城市时区，图表分别标明当前与预报。验收报告用本轮真实响应核对图表与文字。 [城市检索 API](https://open-meteo.com/en/docs/geocoding-api) · [Open-Meteo](https://open-meteo.com/en/docs) · [MET Norway](https://api.met.no/doc/locationforecast/HowTO)

### 交付给前端的标准结构

服务端为每次成功投递生成一条 `ACTIVITY_SNAPSHOT`。下面是省略到两个点的最小 fixture。`hai-chart.json` 的 URI 是随代码注册的 Catalog 标识。验收时对照固定版本的官方 Schema 和本地 Catalog。浏览器使用同一固定 Catalog 和 schema 校验结构与数据，解析 `/series` 后显式映射 `Chart` 参数。 [AG-UI Activity](https://docs.ag-ui.com/spec/1.0/events/activity) · [A2UI 集成约定](https://github.com/ag-ui-protocol/ag-ui/blob/main/skills/ag-ui-a2ui-integration/SKILL.md) · [A2UI 1.0 Schema](https://a2ui.org/specification/v1.0/schemas/) · [自定义 Catalog](https://a2ui.org/guides/authoring-components/)

```json
{
  "type": "ACTIVITY_SNAPSHOT",
  "messageId": "turn-1:chart",
  "activityType": "a2ui-surface",
  "replace": true,
  "content": {
    "a2ui_operations": [
      {
        "version": "1.0",
        "createSurface": {
          "surfaceId": "turn-1:chart",
          "catalogId": "https://framework.hai-infra.com/catalogs/a2ui/1.0/hai-chart.json",
          "components": [
            {
              "id": "root",
              "component": "Chart",
              "title": "自动化测试覆盖率",
              "unit": "%",
              "illustrative": true,
              "data": { "@path": "/series" }
            }
          ],
          "dataModel": {
            "series": [{ "label": "1月", "value": 42 }, { "label": "2月", "value": 48 }]
          }
        }
      }
    ]
  }
}
```

由 `@h-ai/ui/ag-ui` 统一提供 `@ag-ui/core` 的标准 Activity、Message 类型和运行时校验。依赖在 pnpm catalog 锁定 1.0.5。首版只支持一条带内嵌数据的 `createSurface`、一个固定 `Chart` 根组件和 `/series` 绑定。单位、默认图形与来源说明按已验证的通用属性呈现。校验拒绝额外属性、外部资源、任意路径和函数。协议验收离线核对固定版本的 A2UI Schema，应用自动化回归覆盖本地 Catalog 与工具输出。

## 4. 轮次投递、排序与恢复

1. **建立关联。** 在 `@h-ai/ai` 的 `ACPPlatformPolicy` 增加一个可选的 prompt 生命周期回调。进入符合条件的 `channel.prompt` 前，回调取得可信 scope、ACP 业务 session ID、Runner execution ID、有效工具清单和取消信号，返回可选提示文本及关闭函数。应用生成 `turnRef`，注册本进程的作用域并将其连同工具提示补入 prompt。应用仅在 executor 上注册，使用该 executor 自己的 Broker 地址。每次进入 MCP 调用时同时校验会话授权、当前任务工具权限与 `turnRef`，捕获该次执行的投递回调。JSON/非独占任务、缺失标记或旧标记返回工具错误。 [现有执行入口](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/acp/ai-acp-platform.ts#L1437) · [能访问工具的任务判定](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/lib/server/tool-host.ts#L143)
2. **按顺序写入。** App 的 `ToolInvoker` 包装处理 `render_chart`，复用 Broker 目录、Schema 校验和调用幂等键。图表通过步骤 1 的回调入列。框架将回调的工具名与载荷封装为固定的内部展示事件，先 `flush()` 已收到的 ACP 文字，再等待 `context.emit()` 确认持久化，之后才向 Harness 返回成功。Runner 校验状态、租约和代次。以 `{executionId, broker 调用幂等键}` 复用相同输入的结果，并发重试共用一次写入。冲突或该轮第二次独立图表投递返回工具错误。prompt 返回时关闭新投递，取消和异常立即失效，`finally` 注销作用域。工具预览移除 `turnRef`，普通日志保留错误类型与追踪编号。 [ACP 写入器](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/acp/ai-acp-platform.ts#L1336) · [Broker 调用键](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/mcp/ai-mcp-broker.ts#L263) · [Runner 事务](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/runner/src/runner-store.ts#L1218)
3. **投影正文。** 按 Runner `sequence` 去重并消费。文字段使用 `executionId` 和该段第一个事件序号作为稳定 ID，后续文字增量聚合至该段。图表使用同一 execution ID 衍生的 `${executionId}:chart` 作为消息与 Surface ID。Activity 关闭前一段正文，在同一回复插入一条 `role: 'activity'` 消息。后续文字开启新段。ACP 工具、计划和审批等事件继续走各自组件，正文连续聚合。独立的 ACP 通知和 MCP 请求可能先后到达，顺序以宿主实际提交为准。验收以真实天气轮次的事件顺序核对画面。
4. **保存与重放。** 运行中的 `/api/workspace` 返回带序号的事件。页面按回执重置游标，切回同任务从已授权的事件源恢复。`conclude()` 分页读取本轮完整事件并应用同一投影，混排回复的 `responseMessages` 随终态写入现有轮次 JSON 列。ACP 过程摘要仍可独立裁剪。读页暂时失败时返回可重试错误，保留已有记录。Runner 记录已清理且从未结算时沿用现有「结果未知」语义。图表单条 Activity 限 8 KiB，文字沿用 ACP 的输出限制。读取历史直接渲染快照。混排回复按段拼接 `output.text` 供 TTS 与上下文使用。纯文字和 JSON 保留 ACP 的最终文本。 [现有轮次更新](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/src/lib/server/data.ts#L348) · [ACP 文本累积](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/packages/ai/src/acp/ai-acp-client.ts#L459)
5. **失败处理。** 工具输入拒绝时保持该轮正文可用。若图表在浏览器端校验或加载失败，在卡片位置显示本地化的不可显示状态，前后文字保留。取消或执行失败时，已提交图表仍可查看，轮次显示实际终态。图表按钮只有本地状态，刷新重建该实例。

## 5. 实施任务及影响

| 顺序 | 落点 | 交付及完成条件 |
| --- | --- | --- |
| I1 | `apps/agent/src/lib/` 的局部图表 schema、Catalog 与消息投影 | 编写工具契约和 A2UI 编译函数。用正常、非法、重复及超过 500 个源事件的 fixture 验证顺序和稳定 ID。 |
| I2 | `packages/ai/src/acp/ai-acp-platform.ts`、Agent 的 `server/init.ts`、`resources.ts`、`tool-host.ts` | 实现 prompt 生命周期回调、图表授权和投递。用受管 ACP fixture 验证旧轮拒绝、去重、取消和两主体隔离。以真实 DeepSeek Harness 核对 Skill、通用数据读取、图表投递和正文事件顺序。 |
| I3 | Agent 的 `lib/workspace.ts`、`server/workspace.ts`、`server/data.ts`、`routes/+page.svelte` 和应用内 Svelte 组件 | 将实时/终态投影接到现有正文，按消息 ID 渲染。复用 `MarkdownRenderer` 和 `Chart`，图表以命名 `figure` 和按压状态按钮呈现。集成测试覆盖运行中分页、结算失败重试、切换任务、持久化命中以及 JSON 输出。 |
| I4 | `apps/agent/e2e/genui.spec.ts`、`apps/agent/e2e/genui-weather-live.spec.ts`、Agent 三语 README 和界面消息 | 跑第 6 节的真实天气与确定性回归并保存证据。同步工具启用方式、天气数据来源和支持范围。新增 ACP Policy 公共字段时同步 `@h-ai/ai` 三语模块文档、JSDoc、API inventory 和相关 skill 入口，并核对公开调用方。 |

首版代码主要落在 `apps/agent` 和 `@h-ai/ai` 的 ACP 生命周期接点。新增应用内事件、轮次 JSON 属性和可在输入框选用的可视化 Skill，依赖目录新增 AG-UI Core 版本。复用 Runner 写入、Tools/MCP 授权和 UI 组件。以上属于应用输出、执行逻辑及公共类型变更，应按 [变更方案确认](../.agents/skills/hai-change-plan/SKILL.md) 在运行时代码实施前确认。

图表卡沿助手正文宽度布局，顶部显示图名、数据标签和柱状/折线切换，下方显示绘图区。窄屏允许顶部内容折行，画布宽度以正文容器为准。主题使用工作台的现有语义色和焦点样式。按钮支持键盘、触摸和可访问名称，使用 `aria-pressed` 表达图形类型。图名、单位和数据值提供文本描述，Tooltip 补充指针操作。

## 6. 浏览器与截图验收

### 主验收任务

在 `apps/agent` 的 `/` 注册或登录测试账号，新建天气对话。在设置选择真实 DeepSeek Harness（`adapter: deepseek-harness`）、独占、文字输出，为任务勾选 `render_chart`，在输入框选择「数据可视化」Skill。使用配置了真实模型和通用数据读取能力的 Harness 镜像，预先核对执行节点的 Broker、模型和获准的公共数据源可达。浏览器使用 Playwright 配置指定的 Chrome。 [Agent 配置](../apps/agent/README.md#配置) · [DeepSeek Harness 运行测试](../packages/ai/tests/ai-acp-managed-native.e2e.test.ts) · [Playwright 配置](../apps/agent/playwright.config.ts)

> 我现在在中国上海市，接下来三天会变冷吗？说一下现在的天气，用一张图把当前和未来 72 小时的气温放在一起。图上注明数据来源和查询时间，最后给一句出门建议。

上海市是可复验的例子，实测可以替换为测试人员确认的所在城市。当前天气描述应包含天气状态、气温和当地时刻，未来描述应与本轮预报相符。裁定依据是同一轮实际返回的数据，措辞允许变化。应有前文、图表 Activity、后文。本轮的真实数据读取、图表工具调用与截图需能关联到同一个 Runner 回执。另用用户提供的三天出库量运行同样的 Skill 和图表工具。回复呈现柱状对比、可键盘切换的折线趋势、Markdown 明细表与建议。三行表格和图表数值都须与输入一致。

| 编号 / 截图 | 操作 | 通过判据 |
| --- | --- | --- |
| V1 `01-weather-desktop.png` | `1440×1040`，中文，浅色。等待真实轮次完成和默认折线图绘制。 | 同一条回复依次显示当前天气说明、气温图和建议。图上可见当前点、预报时段、城市、`°C`、数据来源和取数时间。图表为一张，当前值和全部预报点与同轮来源记录一致。 |
| V2 `02-weather-bar.png` | 同一轮，键盘切换到柱状图，悬停任一未来点。 | 截图显示选中态与 Tooltip 的当地日期、时间和气温。所有数据点与折线图一致，切换前后无额外提交或工具调用。 |
| V3 `03-weather-mobile-history.png` | `390×844`，在新页面从任务历史重开，截取包含图表的窄屏工作台。 | 同一回复恢复原顺序和取数时间，且只有一张图，初始为折线。页面无横向溢出。视口外文字用 DOM 顺序断言补齐，重开不重新查天气。 |
| V4 `04-business-data.png`、`05-business-line-table.png` | 用真实 Harness 发送三天出库量，在同一回复中查看图表和明细表，再用键盘切换折线。 | 两种图形及表格均可读，数值一致。窄屏刷新后恢复默认柱状和表格。 |

截图用 `testInfo.outputPath()` 保存至 `apps/agent/test-results/`，截屏时禁用动画。报告附提交版本、Harness 镜像版本、模型名、截图和该轮事件摘要。在验收测试的授权数据读取链路上记录本轮实际 HTTP 响应的核验字段，包括上游状态、城市及当地时区、当前时刻和取数时间、参与绘图的时间和数值。用这些字段核对 Activity 和图中数值。测试记录使用公开城市数据，剔除认证凭据与内部关联值。

固定数据保留为日常回归。浏览器固定数据回归在真实应用页面替换少量 Runner 事件，稳定覆盖实时图表、顺序和历史快照。独立服务测试验证实际读写。隔离 SQLite、上传和向量库目录，用 `HAI_DB_DATABASE`、`HAI_STORAGE_ROOT` 和 `HAI_VECDB_PATH` 指向本轮临时目录，测试完成后清理数据和进程。两类报告分别标注「真实运行」和「固定数据」。 [受管 ACP 测试](../packages/ai/tests/ai-acp-managed.e2e.test.ts) · [现有 UI 截图方式](https://github.com/hai-series/hai-framework/blob/b8ddf5e730c56d950a8c20072838ad2deb186491/apps/agent/e2e/acp-interactions.spec.ts#L280)

### 自动化门禁

| 编号 | 必须通过的断言 |
| --- | --- |
| A1 | 正常多页、重复页和终态重放产生相同消息顺序及 ID，前端无重复文字或图表。终态落库后一致的历史结果来自已保存的轮次快照。 |
| A2 | 无授权、错轮关联值、另一主体、超限输入和取消后的请求均无法写入图表。重试已成功调用返回同一结果。 |
| A3 | 未确认城市时先追问，天气上游失败或数据不足时说明原因。取数失败时继续展示有依据的文字。非法数据保持文字可读，纯文本、JSON、TTS、取消、现有 ACP 审批与问询行为通过定向回归。 |
| A4 | 真实 DeepSeek Harness 在使用同一个可视化 Skill。在同一轮完成获准的数据读取、前文、`render_chart`、后文。以本轮实际天气响应校对当前状况、预报点及回复中的数值，关联 V1–V3 三张截图。 |

实现 I1–I4 后，按仓库顺序执行定向门禁。失败项记录退出码与日志，依赖前置完成后再验证下游。

```bash
pnpm exec turbo run typecheck --filter=@h-ai/ai --filter=agent --continue=dependencies-successful
pnpm check:skills
pnpm exec turbo run lint --filter=@h-ai/ai --filter=agent --continue=dependencies-successful
pnpm exec turbo run build --filter=@h-ai/ai --filter=agent --continue=dependencies-successful
pnpm --filter @h-ai/ai test tests/ai-acp-platform.test.ts
pnpm --filter agent test tests/agent-genui.test.ts tests/agent-submission.test.ts
pnpm --filter agent test:e2e e2e/genui.spec.ts e2e/acp-interactions.spec.ts --workers=1
HAI_GENUI_WEATHER_LIVE=1 pnpm --filter agent test:e2e e2e/genui-weather-live.spec.ts --workers=1
```

真实用例由 `HAI_GENUI_WEATHER_LIVE=1` 启用。运行 Playwright 前配置真实 Harness 镜像、模型和授权数据源，应用预览会继承测试进程的环境。用 `HAI_GENUI_AUTHORIZED_DATA_TOOL` 指定已登记的通用只读 MCP 工具。数据转发服务将本轮原始天气响应保存到 `HAI_GENUI_WEATHER_EVIDENCE` 指定的文件，供测试核对。若使用 Open-Meteo，请请求 `timeformat=unixtime`。验收环境可通过 `HAI_AGENT_SKILLS` 补充同一个可视化 Skill 所选的数据源及 6 小时间隔采样规则。单独验证故障时，让同一授权数据服务返回受控错误，设置 `HAI_GENUI_WEATHER_SOURCE_UNAVAILABLE=1` 并使用 `--grep '缺少地点'`。交付签收核对 A1–A4，以及天气、经营数据图表和表格截图。实施和验收记录见任务清单。
