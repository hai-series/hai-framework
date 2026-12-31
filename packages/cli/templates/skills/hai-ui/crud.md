# CRUD 复用检查

按[统一设计规范的列表流程](../hai-ui-design/patterns.md#后台页面默认约束)确定交互。下表核对 `CrudPage` 的接入点。逐项对照已安装版本的公开类型和实际调用。记录由哪一层执行，业务确实不需要的项可省略。不得再加等效筛选弹窗、分页器、查询或刷新按钮、重复总数和第二套查询状态。

| 用户操作 | 先查内置能力 | 应用边界 |
| --- | --- | --- |
| 搜索、筛选、查询与重置 | 资源 `searchable`，字段 `filterable`、`filterMultiple`、`date-range` 的 `startKey` / `endKey`，`filtersExpanded`、`filterControl`、`quickFilter` | 仅替换专属输入。查询或 Enter 提交，翻页和排序使用已提交条件。应用转换业务时区、校验服务端参数 |
| 排序、分页与列设置 | `sortableColumns`、`pagination`、`tablePreferencesKey` | 仅开放后端支持的排序。表格按资源隔离偏好。启用 `showResultCount` 时用 `pagination.showTotal: false` 避免重复显示 |
| 选择、批量与行操作 | `selection`、`selectedKeys`、`isRowSelectable`、`batchActions`、`listItemActions` | 按稳定行键处理，服务端重新校验每个目标。业务列用 `tableCell`，业务命令用 `toolbarActions` |
| 创建、编辑、详情和删除 | `form`、字段布局与校验、`editFormExtra`、`detailColumns`、`detailExtra`、内置删除确认 | 应用提供写入接口、权限及专属字段。先用内置 `CrudEditPanel`，独立编辑场景再核对单独使用该面板，不能直接手拼 `Drawer` 和表单 |
| 加载、空态、失败与重试 | `loading`、`loaded`、`error`、`onRetry`、`keepPreviousData` | 连接同一查询来源。核对首次加载、空结果、刷新失败、重试与迟到响应 |
| 表格与名片 | `responsiveCards` 自动生成，`cardFields` 选取并排序，`card(item, actions, openDetail)` 可覆盖 | 默认复用行权限和操作。名片独立于表格的列设置，需要批量选择时使用表格 |

`CrudPage` 要求更新接口支持局部更新。编辑只提交相对打开时有变化的可写字段，改回原值不提交，无变化时直接关闭。保留主动清空的值，服务端不能把省略的字段补成空值。新建表单提交全部可写字段。验收时让另一位管理员在表单打开后修改状态，再只改显示名，确认新状态保持不变。

编辑时内置格式校验与提交共用改动判断，旧值不符合当前格式也不阻塞其他字段保存。`validation.validate` 仍执行跨字段检查。

普通列表保持表格。需要名片时先用这一行。视口小于 48rem 默认显示名片，手动切换在当前实例内生效。启用 `selection` 时自适应模式保留表格。

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards />
```

字段多时，先挑出识别对象和决定下一步操作所需的 4～6 项。下例让名片只显示姓名、邮箱、部门、职位和状态。用同一条记录确认工号仍可在表格和详情中查到。

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards
  cardFields={['name', 'email', 'team', 'role', 'status']} />
```

- `cardFields` 接受已声明的字段 ID，按数组顺序显示，可选 `inList: false` 的字段。表格和详情继续按各自的配置显示。忽略未知 ID 和密码，重复项只取第一次。空数组或没有有效字段时回到表格。自定义 `card` 优先。
- 省略 `cardFields` 时按 `order` 排列列表字段，跳过 `inList: false` 和 `password`。首项做标题，第二项为 `email`、`tel` 或 `url` 时放在标题下，其他项显示标签和值。没有可展示字段时保留表格。只向客户端返回允许读取的数据。
- 例如依次配置姓名、邮箱、状态。姓名和邮箱自动排版，状态从选项取本地化名称。单个值可用字段 `render` 格式化。已有 `tableCell` 会接管表格和名片的字段内容，需处理每个字段。操作使用同一行权限、`detailColumns` 和 `listItemActions`。
- 仅在需要重组内容时写 `card`。用 `{@render actions()}` 复用操作，有 `openDetail` 时才将标题设为详情入口。检查只读权限、长文本换行，以及末行与分页分隔线之间至少 12px 的净空。

需要一键切换状态时，让 `quickFilter.key` 对应列表已提交的字段。提供本地化的组名、选项名称和唯一的字符串值。用空字符串表示全部。宿主校验输入，在 `data.filters` 回填已提交的筛选、搜索和排序。切换只改变这个字段并返回第一页，保留其他已提交条件和每页条数。用同一份数据驱动两种视图。下例将目录精简为姓名和行操作，保留状态筛选。

```svelte
<CrudPage {crud} {data} {nav} {permissions} responsiveCards
  quickFilter={{ key: 'status', label: m.status(), options: statusOptions }}>
  {#snippet card(item, actions, openDetail)}
    <article class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-base-content/15 p-4">
      {#if openDetail}
        <button type="button" class="min-w-0 flex-1 text-start font-semibold wrap-anywhere hover:underline" onclick={openDetail}>{String(item.name)}</button>
      {:else}
        <h3 class="min-w-0 flex-1 wrap-anywhere">{String(item.name)}</h3>
      {/if}
      <div class="flex flex-wrap items-center gap-1">{@render actions()}</div>
    </article>
  {/snippet}
</CrudPage>
```

示例中的 `statusOptions` 由业务枚举生成，`m.status()` 和 `item.name` 换成项目的翻译与显示字段。表格和卡片应打开同一份详情，复用同一组编辑、删除、取消与重试规则。已有只传 `card(item)` 的页面保持固定卡片。

只有上层公开入口无法表达目标流程时才组合 `CrudFilterBar`、`CrudDetailPanel`、`CrudEditPanel` 或 `TableToolbar`、`DataTable`、`Pagination`。例如必须展开独立分页子表时，先查 `CrudPage` 是否透传 `rowDetail`，再决定是否使用 `DataTable`。独立 `FilterBar` 的 `onreset` 由宿主清空条件并查询。`TableToolbar` / `CrudFilterBar` 的 `onfilterchange` 只通知草稿变化。

个人反馈和只需要状态、分页与对话的处理队列可用 `FeedbackList`。管理端要求与其他资源页一致的多条件查询和列设置时，先评估 `CrudPage` 配合 `FeedbackDetail`，复用授权后的反馈操作和服务端过滤，避免另写对话或叠加两个列表。

## 实施与复查

1. 先核对上述六行。记录同类页面、当前安装版本的公开入口、每个适用动作由谁负责。写自定义代码前在原任务中列出上层缺少的具体行为与剩余复用范围。一个异步选项来源只替换该字段。需要游标时先在数据层适配，不虚构总数或允许无效跳页。
2. 沿 [配置](reference.md#crudpage-配置重点) 与 [控制器](reference.md#纯客户端控制器与惰性页签) 核实实现。SvelteKit 使用路由 load 和导航，SPA 使用控制器或已有的单一查询来源。Fullstack 从 shared 下的 users.svelte 和 audit.svelte 追到 API。轻量示例假设已有声明过 list 的资源 crud，且当前在组件初始化中。

```svelte
<script lang="ts">
  import { CrudPage, ui } from '@h-ai/ui'
  import { crud } from './resource.js'
  const c = ui.createCrudController(crud, { syncUrl: false })
</script>

<CrudPage {crud} data={c.data} nav={c.nav} loading={c.loading}
  loaded={c.loaded} error={c.error} onRetry={c.reload} />
```

3. 对照最终差异和 [交互验收](interaction.md)。录下首次加载、筛选、重置、换页各自实际发出的请求与条件。检查同一资源只出现一套操作、总数和分页，切换到慢网、空结果及失败后重试。扩展行操作核对权限、键盘和可访问名称。
