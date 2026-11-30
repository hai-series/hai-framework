# apps/agent 对话内文字与图表实施方案

**状态**　方案已确认，实施与验收见[任务清单](agent-genui-tasks.md)。源码基线为 `b8ddf5e730c56d950a8c20072838ad2deb186491`。本方案以《hai-framework 对话式生成界面技术方案》为设计输入，将首版收敛到现有对话页内的文字和交互图表。

## 1. 交付范围

用户在 `apps/agent` 的现有对话输入框询问所在城市的天气，或提供一组数据并要求可视化。启用工具的文字任务可以在同一条助手回复内显示「Markdown 分析 → 原生图表 → Markdown 建议」。每轮最多一张、单系列，可切换柱状图和折线图。天气图默认折线，通用数据图默认柱状。刷新或从历史重开后，回复顺序和数据保持一致，图表恢复到该场景的默认类型。

首版以真实 DeepSeek Harness 的 `task`（独占）模式验收，主场景为用户确认城市后的当前天气与未来 72 小时气温趋势。采用 MCP 工具、A2UI 1.0 描述和 AG-UI 1.0 Activity/Message 结构，传输沿用 `/api/workspace` 的提交与游标轮询。完整 AG-UI HTTP/SSE 接入、通用布局、表单、跨轮更新和动作回传另行安排。

## 2. 原方案需要收敛的地方

| 编号 | 附件位置 | 实施问题及处理 |
| --- | --- | --- |
| R1 | §5.1–5.2、§8 | 通用 A2UI 操作数组需要工具、服务和 renderer 同时支持大量组件与绑定。首版让模型只传图表数据，由服务端构造固定的 A2UI 1.0 Surface，图表用现有 `Chart` 渲染。 |
| R2 | §6、§10 | 新建 `RunAgentInput` 入口和 SSE 会同时改提交、幂等、取消和恢复。首版复用已经有主体鉴权的 API，按 AG-UI Activity/Message 结构表达富内容。A2UI 1.0 允许轮询传输。 [A2UI 传输](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md#transport-interaction-patterns) · [AG-UI HTTP/SSE](https://docs.ag-ui.com/spec/1.0/basic/transports/http-sse) |
| R3 | §5.2、§7.1 | Broker 授权是会话级。仅在调用开始时读「当前轮次」仍可能把迟到的旧请求绑定到新轮次。请求须携带随 ACP prompt 下发的本轮关联标记，并在写入前复核执行上下文。 [现有绑定](../packages/ai/src/acp/ai-acp-platform.ts#L1129) · [Agent Broker](../apps/agent/src/lib/server/init.ts#L121) |
| R4 | §7.2–7.3 | 页面将文字拼成一块，历史摘要最多读 5 页并裁为 100 项，终态会清除实时事件。富回复需要独立的顺序投影，成功读完当前轮次事件后与终态一起保存。 [历史归档](../apps/agent/src/lib/server/workspace.ts#L85) · [现有轮询](../apps/agent/src/routes/+page.svelte#L373) · [正文渲染](../apps/agent/src/routes/+page.svelte#L925) |
| R5 | §12.1–12.2 | 截图需要证明真实任务的完整链路。第 6 节以 DeepSeek Harness 查询城市天气作为主验收，用本轮天气工具记录核对截图中的数据。固定数据用于自动化回归。 |

## 3. 工具与协议契约

### 工具输入

在现有 `workbench.selection.tools` 中显式启用 `render_chart`、`get_weather`，`selection.exclude` 优先。任务设置用现有工具选择控件授权，首版条件为启用工具、DeepSeek Harness、独占模式、文字输出。任务设置在用户切换至其他模式、后端或 JSON 输出时移除该选择，服务端对直接提交的不合法组合返回现有设置校验错误。工具只出现在任务设置与获授权的 MCP 会话目录，手动工作台调用按无 ACP 上下文拒绝。启用条件同时用于生成 ACP 能力提示和接收投递。 [Agent 模式与工具配置](../apps/agent/README.md#配置) · [DeepSeek Harness 适配器](../packages/ai/src/acp/ai-acp-adapters.ts#L134)

`render_chart` 的工具 Schema 使用严格对象，由应用局部维护。通用数据调用使用 `title`、`unit`、`points` 和 `illustrative`，天气调用使用 `sourceRef`。两种调用均须提交 `turnRef`，服务端拒绝混用两种参数。

| 字段 | 规则 |
| --- | --- |
| `turnRef` | 必填。ACP 宿主针对当前 prompt 生成的 128 位随机值，编码为 base64url，由模型原样传回。身份与权限由 Broker 授权绑定和当前执行上下文判定。 |
| `title` | 必填。纯文本，去除首尾空白后 1–80 字符。 |
| `unit` | 必填。`percent` 或 `number`。百分比直接使用百分数值，如 `73` 显示 `73%`。 |
| `points` | 必填。2–24 个 `{ label, value }`。标签为 1–24 字符的唯一非空纯文本，沿输入顺序展示。值为有限数，绝对值不超过 `10^9`。 |
| `illustrative` | 必填布尔值。输入明确为示例或模拟数据时标为 `true`，卡片显示「示例数据」。 |
| `sourceRef` | 天气调用必填。引用本轮 `get_weather` 的成功结果，由服务端生成图名、数据点、摄氏度单位和来源。 |

提示要求在 Markdown 块边界调用图表工具，成功后继续输出后文。通用数据由智能体从用户输入提取，服务端校验字段、范围和大小。天气数值由服务端从引用的同轮快照读取。图表工具成功返回简短文本确认，失败返回 MCP `isError` 与可读原因。

### 城市天气的数据链路

1. **取得城市。** 沿用用户在本轮或同一任务中明确确认的城市。只问「我这儿的天气」而无城市时，先询问所在城市。地名歧义时请用户补充省州或国家。首版使用城市级信息。
2. **查询天气。** `get_weather` 接收 `{ turnRef, city, region?, countryCode? }`。在 Agent executor 内通过 Open-Meteo 查询城市，取得名称、行政区和城市时区一致的唯一城市级候选，再请求气象接口。中文城市名的“市”后缀需规范化，例如中国上海市使用 `name=上海,上海市`、`countryCode=CN`、`language=zh`。气象接口请求 `current=temperature_2m,weather_code`、`hourly=temperature_2m`、`forecast_hours=73`、`timeformat=unixtime`、城市时区及摄氏度。服务端使用部署时获准的固定上游地址，校验返回值并沿用本轮取消信号。Open-Meteo 的当前值来自气象模型。 [城市检索 API](https://open-meteo.com/en/docs/geocoding-api) · [天气预报 API](https://open-meteo.com/en/docs)
3. **供正文和图表共用。** 工具返回城市、时区、当前数据时刻与气温、天气状态、预报样本和取数时刻。图表以当前值为第一点，将随后的 72 小时划成 12 个 6 小时时段，每段取最后一个整点的预报值。前文说明当前状况和未来变化，后文提供一句基于预报的出门建议。服务端在本轮执行中将同一数据快照与 `sourceRef` 关联。模型用 `render_chart({ turnRef, sourceRef })` 投递图表。服务端校验引用归属，图点直接取自快照。
4. **处理缺失。** 查不到城市或城市有歧义时请求补充。上游超时、缺少当前值或预报覆盖不足时说明可用范围，完整天气图只在数据齐备时生成。天气图卡明确区分「当前」和「预报」，显示城市、摄氏度、取数时间与 Open-Meteo 来源。历史保存当时的图表与来源，用户发送新的天气询问时重新取数。

### 交付给前端的标准结构

服务端为每次成功投递生成一条 `ACTIVITY_SNAPSHOT`。下面是省略到两个点的最小 fixture。`hai-chart.json` 的 URI 是随代码注册的 Catalog 标识，构建时使用锁定的官方 Schema 与本地 Catalog 联校。浏览器使用同一固定 Catalog 和 schema 校验结构与数据，解析 `/series` 后显式映射 `Chart` 参数。 [AG-UI Activity](https://docs.ag-ui.com/spec/1.0/events/activity) · [A2UI 集成约定](https://github.com/ag-ui-protocol/ag-ui/blob/main/skills/ag-ui-a2ui-integration/SKILL.md) · [A2UI 1.0 Schema](https://a2ui.org/specification/v1.0/schemas/) · [自定义 Catalog](https://a2ui.org/guides/authoring-components/)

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
              "unit": "percent",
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

采用 `@ag-ui/core` 的标准 Activity 和 Message 类型及运行时校验，实施时在 pnpm catalog 锁定验证通过的 1.0 系列版本。首版只支持一条带内嵌数据的 `createSurface`、一个固定 `Chart` 根组件和 `/series` 绑定。天气图沿用同一组件，增加 `unit: "celsius"` 和受控来源信息 `{ provider: "open-meteo", city, timeZone, retrievedAt, currentAt }`。第一个数据点标为「当前」，后续点显示当地日期和时刻，完整时间在 Tooltip 中可读。校验拒绝额外属性、外部资源、任意路径和函数。A2UI 校验 fixture 以可追溯的官方版本固定，遵循上游许可证，在离线测试中校验协议、Catalog 与工具输出。

## 4. 轮次投递、排序与恢复

1. **建立关联。** 在 `@h-ai/ai` 的 `ACPPlatformPolicy` 增加一个可选的 prompt 生命周期回调。进入符合条件的 `channel.prompt` 前，回调取得可信 scope、ACP 业务 session ID、Runner execution ID、有效工具清单和取消信号，返回可选提示文本及关闭函数。应用生成 `turnRef`，注册本进程的作用域并将其连同工具提示补入 prompt。应用仅在 executor 上注册，使用该 executor 自己的 Broker 地址。每次进入 MCP 调用时同时校验会话授权、当前任务工具权限与 `turnRef`，捕获该次执行的投递回调。JSON/非独占任务、缺失标记或旧标记返回工具错误。 [现有执行入口](../packages/ai/src/acp/ai-acp-platform.ts#L1437) · [能访问工具的任务判定](../apps/agent/src/lib/server/tool-host.ts#L143)
2. **按顺序写入。** App 的 `ToolInvoker` 包装处理 `get_weather` 和 `render_chart`，复用 Broker 目录、Schema 校验和调用幂等键。取数完成后复核轮次仍有效，再登记天气快照。图表通过步骤 1 的回调入列。框架将回调的工具名与载荷封装为固定的内部展示事件，先 `flush()` 已收到的 ACP 文字，再等待 `context.emit()` 确认持久化，之后才向 Harness 返回成功。Runner 校验状态、租约和代次。以 `{executionId, broker 调用幂等键}` 复用相同输入的结果，并发重试共用一次写入。冲突或该轮第二次独立图表投递返回工具错误。prompt 返回时关闭新投递，取消和异常立即失效，`finally` 注销作用域。工具预览移除 `turnRef` 和 `sourceRef`，普通日志保留错误类型与追踪编号。 [ACP 写入器](../packages/ai/src/acp/ai-acp-platform.ts#L1336) · [Broker 调用键](../packages/ai/src/mcp/ai-mcp-broker.ts#L263) · [Runner 事务](../packages/runner/src/runner-store.ts#L1218)
3. **投影正文。** 按 Runner `sequence` 去重并消费。文字段使用 `executionId` 和该段第一个事件序号作为稳定 ID，后续文字增量聚合至该段。图表使用同一 execution ID 衍生的 `${executionId}:chart` 作为消息与 Surface ID。Activity 关闭前一段正文，在同一回复插入一条 `role: 'activity'` 消息。后续文字开启新段。ACP 工具、计划和审批等事件继续走各自组件，正文连续聚合。独立的 ACP 通知和 MCP 请求可能先后到达，顺序以宿主实际提交为准。验收以真实天气轮次的事件顺序核对画面。
4. **保存与重放。** 运行中的 `/api/workspace` 返回带序号的事件。页面按回执重置游标，切回同任务从已授权的事件源恢复。`conclude()` 分页读取本轮完整事件并应用同一投影，终态与 `responseMessages` 一起写入现有轮次 JSON 列。ACP 过程摘要仍可独立裁剪。读页暂时失败时返回可重试错误，保留已有记录。Runner 记录已清理且从未结算时沿用现有「结果未知」语义。图表单条 Activity 限 8 KiB，文字沿用 ACP 的输出限制。读取历史直接渲染快照。有投影文字时按段拼成 `output.text` 供 TTS 与上下文使用，避免 ACP 最终文本只包含最后一个原生消息。 [现有轮次更新](../apps/agent/src/lib/server/data.ts#L348) · [ACP 文本累积](../packages/ai/src/acp/ai-acp-client.ts#L459)
5. **失败处理。** 工具输入拒绝时保持该轮正文可用。若图表在浏览器端校验或加载失败，在卡片位置显示本地化的不可显示状态，前后文字保留。取消或执行失败时，已提交图表仍可查看，轮次显示实际终态。图表按钮只有本地状态，刷新重建该实例。

## 5. 实施任务及影响

| 顺序 | 落点 | 交付及完成条件 |
| --- | --- | --- |
| I1 | `apps/agent/src/lib/` 的局部图表 schema、Catalog 与消息投影 | 编写工具契约和 A2UI 编译函数。用正常、非法、重复及超过 500 个源事件的 fixture 验证顺序和稳定 ID。 |
| I2 | `packages/ai/src/acp/ai-acp-platform.ts`、Agent 的 `server/init.ts`、`resources.ts`、`tool-host.ts`、应用内天气适配器 | 实现 prompt 生命周期回调、工具授权和天气取数。用受管 ACP fixture 验证同轮引用、旧轮拒绝、去重、取消和两主体隔离。接页面前用真实 DeepSeek Harness 发起一次天气任务，核对工具发现、两次调用和正文事件顺序。 |
| I3 | Agent 的 `lib/workspace.ts`、`server/workspace.ts`、`server/data.ts`、`routes/+page.svelte` 和应用内 Svelte 组件 | 将实时/终态投影接到现有正文，按消息 ID 渲染。复用 `MarkdownRenderer` 和 `Chart`，图表以命名 `figure` 和按压状态按钮呈现。集成测试覆盖运行中分页、结算失败重试、切换任务、持久化命中以及 JSON 输出。 |
| I4 | `apps/agent/e2e/genui.spec.ts`、`apps/agent/e2e/genui-weather-live.spec.ts`、Agent 三语 README 和界面消息 | 跑第 6 节的真实天气与确定性回归并保存证据。同步工具启用方式、天气数据来源和支持范围。新增 ACP Policy 公共字段时同步 `@h-ai/ai` 三语模块文档、JSDoc、API inventory 和相关 skill 入口，并核对公开调用方。 |

首版代码主要落在 `apps/agent` 和 `@h-ai/ai` 的 ACP 生命周期接点。新增应用内事件、轮次 JSON 属性和 executor 到天气服务的出站调用，依赖目录新增 AG-UI Core 版本。复用 Runner 写入、Tools/MCP 授权和 UI 组件。以上属于应用输出、执行逻辑及公共类型变更，应按 [变更方案确认](../.agents/skills/hai-change-plan/SKILL.md) 在运行时代码实施前确认。

图表卡沿助手正文宽度布局，顶部显示图名、数据标签和柱状/折线切换，下方显示绘图区。窄屏允许顶部内容折行，画布宽度以正文容器为准。主题使用工作台的现有语义色和焦点样式。按钮支持键盘、触摸和可访问名称，使用 `aria-pressed` 表达图形类型。图名、单位和数据值提供文本描述，Tooltip 补充指针操作。

## 6. 浏览器与截图验收

### 主验收任务

在 `apps/agent` 的 `/` 注册或登录测试账号，新建天气对话。在设置选择真实 DeepSeek Harness（`adapter: deepseek-harness`）、独占、文字输出，勾选 `get_weather` 和 `render_chart`。使用配置了真实模型和工具调用能力的 Harness 镜像，预先核对 executor Broker、模型和 Open-Meteo 接口可达。浏览器使用 Playwright 配置指定的 Chrome。 [Agent 配置](../apps/agent/README.md#配置) · [DeepSeek Harness 运行测试](../packages/ai/tests/ai-acp-managed-native.e2e.test.ts) · [Playwright 配置](../apps/agent/playwright.config.ts)

> 我现在在中国上海市，接下来三天会变冷吗？说一下现在的天气，用一张图把当前和未来 72 小时的气温放在一起，最后给一句出门建议。

上海市是可复验的例子，实测可以替换为测试人员确认的所在城市。当前天气描述应包含天气状态、气温和当地时刻，未来描述应与本轮预报相符。裁定依据是同一轮实际返回的数据，措辞允许变化。天气工具成功后应有前文、图表 Activity、后文。本轮的两次工具调用与截图需能关联到同一个 Runner 回执。

| 编号 / 截图 | 操作 | 通过判据 |
| --- | --- | --- |
| V1 `01-weather-desktop.png` | `1440×1040`，中文，浅色。等待真实轮次完成和默认折线图绘制。 | 同一条回复依次显示当前天气说明、气温图和建议。图上可见当前点、预报时段、城市、`°C`、数据来源和取数时间。图表为一张，当前值和全部预报点与工具记录一致。 |
| V2 `02-weather-bar.png` | 同一轮，键盘切换到柱状图，悬停任一未来点。 | 截图显示选中态与 Tooltip 的当地日期、时间和气温。所有数据点与折线图一致，切换前后无额外提交或工具调用。 |
| V3 `03-weather-mobile-history.png` | `390×844`，在新页面从任务历史重开，截取包含图表的窄屏工作台。 | 同一回复恢复原顺序和取数时间，且只有一张图，初始为折线。页面无横向溢出。视口外文字用 DOM 顺序断言补齐，重开不重新查天气。 |

截图用 `testInfo.outputPath()` 保存至 `apps/agent/test-results/`，截屏时禁用动画。报告附提交版本、Harness 镜像版本、模型名、三张截图和该轮事件摘要。于测试执行节点的天气适配器记录本轮实际 HTTP 响应的核验字段，包括上游状态、城市及当地时区、当前时刻和取数时间、参与绘图的时间和数值。用这些字段核对工具输出、Activity 和图中数值。测试记录使用公开城市数据，剔除认证凭据与内部关联值。

固定数据保留为日常回归。受管 ACP fixture 使用相同的工具契约，天气接口由固定响应提供，用于稳定覆盖天气渲染、顺序、无城市追问、取数失败和历史恢复。浏览器走真实的应用读写。隔离 SQLite、上传和向量库目录，用 `HAI_DB_DATABASE`、`HAI_STORAGE_ROOT` 和 `HAI_VECDB_PATH` 指向本轮临时目录，测试完成后清理数据和进程。两类报告分别标注「真实运行」和「固定数据」。 [受管 ACP 测试](../packages/ai/tests/ai-acp-managed.e2e.test.ts) · [现有 UI 截图方式](../apps/agent/e2e/acp-interactions.spec.ts#L280)

### 自动化门禁

| 编号 | 必须通过的断言 |
| --- | --- |
| A1 | 正常多页、重复页和终态重放产生相同消息顺序及 ID，前端无重复文字或图表。终态落库后一致的历史结果来自已保存的轮次快照。 |
| A2 | 无授权、错轮关联值、另一主体、过期天气引用、超限输入和取消后的请求均无法写入图表。重试已成功调用返回同一结果。 |
| A3 | 未确认城市时先追问，天气上游失败或数据不足时说明原因。只有有效天气引用才能生成天气图。非法数据保持文字可读，纯文本、JSON、TTS、取消、现有 ACP 审批与问询行为通过定向回归。 |
| A4 | 真实 DeepSeek Harness 在同一轮依次完成 `get_weather`、有依据的前文、引用同一快照的 `render_chart`、后文。以本轮实际天气响应校对当前状况、预报点及回复中的数值，关联 V1–V3 三张截图。 |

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

真实天气用例由 `HAI_GENUI_WEATHER_LIVE=1` 启用。启用后，镜像、模型凭据或真实天气源未就绪时报告阻塞。交付签收以 A1–A4 通过及真实运行的 V1–V3 截图为准。当前已完成源码和协议对照，运行结果和截图待实施后产生。
