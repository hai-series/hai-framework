# 布局实例

选择“正反对比”，在同样的宽度下分别操作两边。例如切换成员目录的表格和名片，检查详情入口是否保留。在宽屏点击“手机”或缩窄浏览器，查看具体改法和验证要点。“实现代码”可以切换两份源码。展开“完整说明与相关组件”查看原图和组件入口。

<a id="navigation"></a>

## 同一套导航，四种菜单规模

打开[工作区二级导航](https://framework.hai-infra.com/ui/workspace-navigation/)。切换预设会重置演示。想验证草稿是否保留，请在同一预设下切换项目或调整宽度。

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [1 项 · 直达](https://framework.hai-infra.com/ui/workspace-navigation/) | 切换到只有当前项目的场景 | 标题可见，没有空栏和重复入口 |
| [3 项 · 横排](https://framework.hai-infra.com/ui/workspace-navigation/) | 从设计系统切到数据看板，再切回 | 下划线跟随当前项，各项目保留勾选结果 |
| [8 项 · 侧栏](https://framework.hai-infra.com/ui/workspace-navigation/) | 拖动分隔线，再按左右方向键微调 | 目录宽度改变，正文仍可操作 |
| [16 项 · 分组](https://framework.hai-infra.com/ui/workspace-navigation/) | 输入“订单”，清空搜索，再展开“运营工具” | 搜索保留祖先，清空后恢复原分组状态 |

![16 个项目按领域分组，当前项目与进度始终可见](../images/ui-component-workspacenavigation.png)

在相同数据上选择“固定横向”或“固定纵向”。横排用左右键、侧栏用上下键，Home 和 End 到首尾，Enter 打开。手机上从顶栏打开抽屉，选取项目或按 Escape 返回。

<a id="work"></a>

## 管理与连续处理

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [后台外壳](https://framework.hai-infra.com/ui/layouts/#admin) | 先开“设置”，再进入“团队成员” | 只在设置中保留子栏，成员列表获得更多宽度 |
| [分区设置](https://framework.hai-infra.com/ui/layouts/#settings) | 在账号和通知之间切换 | 左侧分区稳定，右侧表单按内容变化 |
| [收件箱](https://framework.hai-infra.com/ui/layouts/#inbox) | 选择第二封消息后缩窄窗口 | 一次聚焦消息列表或当前详情，有返回路径 |
| [成员目录](https://framework.hai-infra.com/ui/crud-page/) | 选“快捷筛选与名片”，按状态筛选并切换视图 | 表格和名片显示相同的结果与允许操作 |
| [主从表](https://framework.hai-infra.com/ui/data-table/) | 展开一名成员，在行内完成一项任务 | 只更新该成员的任务和进度 |
| [监控看板](https://framework.hai-infra.com/ui/dashboard-grid/) | 逐步缩窄指标容器 | 指标按可用宽度换列，名称与数值保持相邻 |

**比较两种名片**　[团队成员 CRUD](workflows.md#members) 由字段自动生成名片。下图的「快捷筛选与名片」再用 `tableCell` 把状态显示成徽标。本节的「成员目录」用 `card` 将姓名、状态和操作放在同一行。点击姓名和详情按钮，检查两处是否打开同一名成员。参见[字段映射与自定义示例](../function/ui.md#responsive-records)。

![同一份成员数据在卡片中保留状态与操作](../images/ui-crud-responsive.png)

<a id="cards"></a>

## 14 个字段，名片只看 5 项

查找成员时，先看姓名、邮箱、部门、职位和状态。核对工号、项目组或登录时间时，打开详情或切回表格。用 `cardFields` 只调整名片的内容和顺序。

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [自选名片字段](https://framework.hai-infra.com/ui/crud-page/) | 切到名片，打开再关闭「名片显示全部字段」。查看 Mina 的详情，再切回表格。 | 名片在 5 项和 14 项之间切换。精简后隐藏的工号 HA-0138 在详情和表格中仍然可见。 |

**如何选字段**　把识别对象的字段排第一，联系方式排第二，再放决定下一步操作的信息。通常选 4～6 项即可。反例将工号设为 `inList: false`，表格同时丢失这一列。需要改动整张卡片的排版时，参见[成员目录](#work)。

![成员名片只展示姓名、邮箱、部门、职位和状态，表格与详情保留 14 项](../images/ui-crud-card-fields.png)

<a id="entry"></a>

## 首次使用与移动任务

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [登录与找回密码](https://framework.hai-infra.com/ui/layouts/#auth) | 切到找回密码再用手机预览 | 窄屏优先显示输入和返回入口 |
| [移动首页](https://framework.hai-infra.com/ui/layouts/#mobile) | 从底部入口切换任务 | 当前入口有标记，最后一项不被固定栏遮挡 |
| [门户](https://framework.hai-infra.com/ui/layouts/#portal) | 把首页缩到手机宽度 | 主行动和阅读顺序仍清楚，配图不挤压标题 |
| [双列录入](https://framework.hai-infra.com/ui/form-layout/) | 从宽屏缩到抽屉宽度 | 短字段合并为一列，长说明不被截断 |
| [源码工作区](https://framework.hai-infra.com/ui/code-workspace/) | 选择文件，收起目录后再展开 | 当前内容和编辑位置可恢复，长代码内部滚动 |

[查看接入代码](../function/ui.md#workspace-navigation) · [继续查看交互实例](interactions.md)
