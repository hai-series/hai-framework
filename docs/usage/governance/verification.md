# 选择验证并记录结果

先按改动选一个用户可观察的结果。例如新增订单状态筛选，要用几条不同状态的订单检查筛选、刷新和无结果，再单独覆盖无权访问和请求失败。涉及发布时，还要验证实际目标环境的旧数据和恢复路径。

## 按改动挑验证

| 改动 | 验证方式 | 预期观察 |
| --- | --- | --- |
| 公共类型、默认值或 API 入口 | 类型检查、消费点和 Schema 用例 | 调用形状一致，默认值实际到达消费点。 |
| 订单查询或状态更新 | 单元、真实数据集成与故障用例 | 只返回有权限的记录，失败时事务与业务状态一致。 |
| 页面交互、导航或文档引用 | 浏览器运行真实构建产物 | 导航、锚点、搜索、键盘和错误恢复符合预期。 |
| 模板 | 生成项目后安装、构建和运行 | 使用者能按模板自己的脚本完成操作。 |
| 发布、共享依赖、原生或外部服务 | 在目标拓扑或设备上验收 | 真实健康、权限、回执、并发与恢复结果符合预期。 |

改动先做相关类型检查与 lint，需要时构建，再跑相关测试与 E2E。保留命令、提交与环境。测试前置失败时记录受阻项，局部修复后定向复测。完整发布验收参考仓库 CI 的范围与环境。 [仓库 CI](../../../.agents/instructions/ci.md) · [分轮验证规范](../../../packages/cli/templates/skills/hai-app-tests/validation.md)

## 以官网文档为例

在框架仓库根运行以下选中项。构建前先按官网 README 准备依赖，浏览器用例需安装 Playwright 配置指定的浏览器。

```sh
# 检查官网类型与代码规则。
pnpm --filter framework-website typecheck
pnpm --filter framework-website lint
# 生成 GitHub Pages 静态产物后再跑浏览器路径。
pnpm --filter framework-website compile:pages
pnpm --filter framework-website test
pnpm --filter framework-website test:e2e
```

若改动 AI 使用资料，额外核对引用并运行 `pnpm check:skills`。改动带有 Schema 标记的完整配置示例时，运行 `pnpm check:usage-examples`。目标服务可用性要另验。CLI 模板走 `pnpm --filter @h-ai/cli test:scaffold-gates`。 [官网命令](../../../apps/framework-website/README.md)

<a id="evidence"></a>

## 用一条记录说清结果

```text
对象 = 订单筛选和空结果          # 记录提交、实现版本与测试数据
环境 = Chromium，测试数据        # 带上语言、主题和窗口尺寸等实际条件
结果 = 筛选通过，刷新通过        # 分别记录已通过、失败、未执行或受阻
待验 = 生产数据库恢复            # 补上需要的环境与验证动作
```

截图用于说明界面操作和状态，带上语言、端和场景。下面的示例是模拟冲突时用户看到的提示，排查入口会按需显示追踪编号。

![处理冲突时显示可读的恢复提示](../images/feedback-conflict.png)

发布相关的证据要带实际版本、部署 ID 与业务回执。支付、邮件和模型调用使用目标环境允许的测试账户。多节点验收检查时钟、租约和最终提交。原生应用使用实际安装的签名包检查权限、安全存储和推送。记录使用了模拟服务、真实服务还是目标环境，方便复测时选同一层。 [运行环境](../overview/environment.md) · [发布验收](../operations/deployment.md#deliver-and-verify)
