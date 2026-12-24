---
name: hai-framework-sync
description: "评估或升级 hai-framework 发布版本，迁移应用契约，或同步指定版本的 skills 与 AI 入口。"
---

# hai-framework-sync

仅同步 skills、AI 入口或 npm/本地联调时使用 [同步规则](sync.md)。只比较版本时交付差异和迁移建议。

## 升级流程

1. 读取各消费 workspace 的 manifest、catalog/overrides、锁文件、实际安装版本和本地映射。以 [目标版本和兼容证据](versions.md) 查询有效 registry 并固定精确目标。CLI 支持时用 `hai upgrade <精确版本>` 只读检查消费包、CLI/Deploy 发布完整性、制品与依赖漂移，缺必要产物时保留当前版本。
2. 比较累计差异，按[能力匹配与模板继承](../hai-app-create/framework-reuse.md)复核旧版缺口、临时处理和目标版本的公开能力。标出可移除的重复实现、要保留的业务差异和受影响的验收。触及 [hai-change-plan](../hai-change-plan/SKILL.md) 的变更先说明具体方案、影响与恢复办法，取得所需确认后更新依赖或执行迁移。需要版本或补丁取舍时先取得用户决定。
3. 在已有授权范围内按项目包管理方式固定相关依赖与必要 peers，重新安装生成锁文件。逐个消费 workspace 核对实际版本、公开入口及残留本地映射。迁移调用、配置和测试后，按 [同步规则](sync.md#同步完整技能与入口) 合并目标 CLI 的完整技能目录和桥接，保留适用的项目私有内容。
4. 按 [分轮验证](../hai-app-tests/validation.md) 检查当前依赖、受影响业务、鉴权、数据持久化和失败恢复。使用补丁时核对按锁文件重装可复现；发布前备份受影响的持久数据。报告当前及目标版本、来源、已做迁移、证据与尚未解除的阻塞。
