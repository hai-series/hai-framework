# 目标版本与兼容证据

## 固定目标

使用项目有效 registry（包含 scope registry）在线查询；无法访问时诊断网络/镜像/权限，不把缓存或记忆中的版本说成“最新”。

```bash
# 查询示例；PowerShell 使用 npm.cmd / pnpm.cmd。
npm view @h-ai/core dist-tags --json
npm view @h-ai/core@latest version engines dist --json
npm view @h-ai/cli dist-tags --json
```

- 未指定版本/通道时，以 `@h-ai/core` 的 `latest` 为候选；`latest` 即使指向预发布版也应说明并按该通道分析。用户指定版本、稳定版或其他 dist-tag 时遵循其目标；没有满足条件的发布版时提示处理，不擅自替换。
- 对每个已用框架包及用于模板同步的 `@h-ai/cli`，逐一查询候选**精确版本**的存在性、deprecated、engines、dependencies/peerDependencies 和 dist 信息。新增的必要框架依赖同样核验；不能因 core 或 CLI 已发布就假定整组已发布。
- 记录查询时间、registry、每包当前/目标版本与发布产物来源，固定本次目标。发布不齐、镜像滞后、目标被弃用或应用实际采用比候选更晚的发布版时，说明差异并让用户选择等待、指定可用版本/来源或取消相关升级，不静默降级或混装。判断发布先后结合官方发布序列，不能因旧命名 `alpha9` 的 SemVer 排序就认定它更晚。
- 使用精确版本；不能用 `versions` 的字典序、最大 SemVer 或 `pnpm update --latest` 代替 dist-tag 决策。旧命名 `alpha9` 可能在 SemVer 中高于 `alpha.58`，`^`/`~` 范围不保证选中本次目标。

## 比较当前到目标的差异

在修改依赖前，读取当前到目标版本之间的 Release、CHANGELOG 和上游提交差异，覆盖中间版本；混版本逐包比较。上游仓库从包元数据或官方 README 确认，按发布 tag/commit 定位，不能把 main 分支的未发布能力归到目标版本。

没有本地框架源码也应继续：在临时目录用 `npm pack <包名>@<精确版本> --ignore-scripts --pack-destination <临时目录>` 获取当前/目标包，比较 package.json.exports、公开 `.d.ts`、配置 schema/默认值、实现与随包文档；从同版本 CLI 的 `templates/skills/` 获取完整技能目录及入口模板。占位参数先替换为已确认值；只读比较产物，不覆盖应用或执行其中脚本。命令依据：[npm view](https://docs.npmjs.com/cli/commands/npm-view)、[npm pack](https://docs.npmjs.com/cli/commands/npm-pack)。

发布说明不足时以产物、对应源码和测试补充证据；关键兼容差异无法核实时标为待核实/阻塞，不能推断“无破坏性变更”。

逐项检查并关联实际文件与调用点。

- 功能点、公开入口、API 输入输出、类型/错误码、HaiResult 与流/抛错语义、初始化依赖和关闭行为。
- 配置项、默认值、实际取值、环境覆盖、认证/安全策略、核心实现逻辑、数据表与缓存结构、外部服务与引擎要求。
- 构建/运行/发布脚本、第三方 peer 依赖、原生/容器集成，以及版本绑定的补丁是否仍必要。
- skills 及相邻资源、AGENTS/Claude/Copilot/OpenCode 路由。

按应用实际需求逐项对照本次升级范围内的自定义实现与目标发布版的公开 API、配置和扩展点。优先采用能满足业务规则、权限边界、数据兼容和失败处理要求的框架能力。列明替换依据、需迁移的调用方、可清理的重复实现和仍需保留的业务逻辑。框架只覆盖部分需求时，记录具体缺口及验证证据。按 [能力选择规则](../hai-app-create/development.md) 核对模块与应用架构的适配性。

为差异记录证据、真实调用方、迁移方法、验证及状态。区分自动处理、用户选择、阻塞和不适用。
