# 交互实例

把两个示例当成一对验收任务。例如两边都搜索 Lin，翻到第 3 页，再选“休眠”。反例继续请求第 3 页，正例保留 Lin 并回到第 1 页。对照原因和改法，在“实现代码”中比较两份实现，接入应用时沿用正例。展开“完整说明与相关组件”查看检查点。权限、请求失败、输入法和系统键盘仍需在实际应用验证。

<a id="query"></a>

## 从搜索到逐条处理

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [输入法确定](https://framework.hai-infra.com/ui/filter-bar/) | 输入拼音，按 Enter 选字，再按一次查询 | 选字时请求数为零，第二次只查一次 |
| [展开筛选](https://framework.hai-infra.com/ui/crud-filter-bar/) | 填入日期，收起后再次展开 | 未提交的日期仍在，结果上方只标已用条件 |
| [快捷筛选](https://framework.hai-infra.com/ui/crud-page/) | 按姓名查到第 3 页，再选“休眠” | 回第 1 页，姓名、排序和每页条数不变 |
| [排序前留草稿](https://framework.hai-infra.com/ui/data-table/) | 先查“张”，再输入“林”但不提交，点击可排序列 | 请求仍按“张”排序，输入框保留“林” |
| [删除末项](https://framework.hai-infra.com/ui/pagination/) | 删除最后一页唯一的测试记录 | 总数更新并回到仍有数据的页，焦点位置明确 |
| [连续核对](https://framework.hai-infra.com/ui/crud-detail-panel/) | 打开第二条详情并关闭，再核对下一条 | 回到原行附近，已用条件和滚动位置保留 |

![在同一工作区核对列表与详情](../images/ui-table-details.png)

<a id="editing"></a>

## 录入、修改和确认

![在侧边抽屉修改记录，表单和操作分区展示](../images/ui-crud-edit-drawer.png)

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [格式错误](https://framework.hai-infra.com/ui/form-field/) | 邮箱漏写 @，离开字段再修正 | 错误提示给出格式示例，修正后消失，其他内容保留 |
| [查看密码](https://framework.hai-infra.com/ui/password-input/) | 在测试密码中间切换可见性 | 字段内容保持，读屏名称说明下一步可显示或隐藏 |
| [保存冲突](https://framework.hai-infra.com/ui/crud-edit-panel/) | 同一测试记录在两处打开，先后保存 | 冲突时说明如何重新核对，保留本次输入 |
| [长表单](https://framework.hai-infra.com/ui/drawer/) | 在手机展开抽屉，聚焦最后一个字段 | 键盘弹起时能看到字段、错误和提交入口 |
| [撤销删除意图](https://framework.hai-infra.com/ui/crud-delete-confirm/) | 选择测试角色后打开删除确认，按 Esc | 先看见角色名和影响，取消后无写请求，焦点返回 |
| [重复提交](https://framework.hai-infra.com/ui/form/) | 在慢速测试网络下连续两次保存 | 请求只发一次，完成后只有一条结果提示 |

<a id="recovery"></a>

## 等待、空态和失败恢复

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [首次打开](https://framework.hai-infra.com/ui/skeleton/) | 节流网络，首次进入订单列表 | 加载占位接近真实布局，完成后操作位置稳定 |
| [零条结果](https://framework.hai-infra.com/ui/empty/) | 比较新建空间和无匹配的查询 | 前者按权限显示新建，后者可清除条件 |
| [查询失败](https://framework.hai-infra.com/ui/result/) | 让第二次查询失败，再点重试 | 旧数据标明已过期，重试使用失败时的条件 |
| [中断上传](https://framework.hai-infra.com/ui/file-upload/) | 选两个小文件，中断其中一个并重试 | 逐个显示进度和错误，成功文件不会重复上传 |
| [会话失效](https://framework.hai-infra.com/ui/session-recovery-dialog/) | 在含草稿的页面模拟登录过期 | 明确要求重新验证，恢复后核对草稿，避免重复写入 |
| [图表缺值](https://framework.hai-infra.com/ui/chart/) | 在一段时间序列里留一个空点，再加入真实零值 | 缺失和零值可区分，单位和文本摘要可读 |

<a id="access"></a>

## 键盘、触摸和主题

![表格中的选择状态与已选操作](../images/ui-component-table-selection.png)

| 场景与演示 | 动手试 | 观察结果 |
| --- | --- | --- |
| [横向切换](https://framework.hai-infra.com/ui/workspace-navigation/) | 选 3 项预设，聚焦首项，按右方向键再按 Enter | 先移动焦点，确认后才切换内容，当前项有标记 |
| [组内搜索](https://framework.hai-infra.com/ui/workspace-navigation/) | 选 16 项预设，输入“订单”，选择订单中心 | 保留运营工具分组和匹配项，手机抽屉关闭 |
| [弹窗焦点](https://framework.hai-infra.com/ui/modal/) | 打开弹窗，循环 Tab 和 Shift+Tab，再按 Esc | 焦点保持在弹窗中，关闭后回到发起按钮 |
| [主题对照](https://framework.hai-infra.com/ui/theme-selector/) | 在明亮、深色和高对比主题分别打开菜单 | 选中、悬停、禁用和键盘焦点可分辨，色样对应实际页面 |
| [拇指操作](https://framework.hai-infra.com/ui/bottom-nav/) | 在有安全区的窄屏点击最边缘入口 | 点击区域不被系统手势遮挡，底部正文可滚动到完整可见 |
| [长翻译与放大](https://framework.hai-infra.com/ui/workspace-layout/) | 切换英文或日文并把文字放大到 200% | 长标题可读，主要操作可达，页面无意外横向滚动 |

[返回设计规范](README.md) · [查看布局实例](layouts.md)
