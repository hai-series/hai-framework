---
name: hai-module-create
description: "在 hai-framework 源码中创建模块、子功能或 Provider，或撰写模块 README、使用手册与公开注释。"
---

# hai-module-create

## 只写文档

按 [模块文档规范](../../instructions/module-documentation.md) 从读者任务出发，核对实际配置、公开类型、当前实现和调用结果，再写 API 清单与场景。用最终文档的配置和操作验证关键结果，同步受影响语言及导航。

## Rust 试点

改动 Core、RelDB、Cache 前先对照 [Rust 接口和验证步骤](../../../rust/README.md)。下方 TypeScript 范本用于 npm 包。原生实现按 Cargo crate 组织，用中文 Rustdoc 标明参数、资源和失败语义，保留模块对象、方法名及错误码。按入口、配置、类型、核心逻辑和后端拆分实现。将两端共用的行为放入对应 crate，JS 桥接只负责类型、导出、宿主资源、回调及 ABI 转换。验证后删除对应 JS 算法，禁止保留业务回退。变更 [WASM 桥接](../../../rust/bindings/wasm/src/lib.rs) 后重建产物并执行跨端对照。

## 新增、扩展或修改模块

1. 查 [模块规范](../../instructions/module-conventions.md)、相邻真实实现和消费者。先区分生命周期（如 RelDB）、纯函数或定义（Datapipe、API Contract）、工厂（Serv）及组件（UI）。按公开签名决定返回值和资源管理。
2. 用真实操作选择扁平方法或子操作对象。有明确的多个操作领域才用子操作对象，按 [模块功能入口](../../instructions/module-conventions.md#模块功能入口) 暴露。出现至少两个真实后端才按 [Provider 模式](../../instructions/module-conventions.md#provider-模式) 组织；子功能的 Provider 留在子功能内部。
3. 与调用方确认所需公开入口、Schema、默认值与错误行为，按 [hai-change-plan](../hai-change-plan/SKILL.md) 取得对具体方案及影响的确认。配置及环境变量的实际读取点见 [配置对应表](configuration.md)，错误码先搜索各模块的 `buildHaiErrorsDef` 定义核对命名空间与段位。
4. 按需选择 [Schema 和类型](reference.md#r1-配置-schema-范本)、[生命周期源码范本](reference.md#r3-生命周期与-provider-范本) 或 [包配置](reference.md#r8-包配置范本)。只创建当前职责需要的文件。公开注释与跨端示例按 [JSDoc 与示例验证](../../instructions/module-conventions.md#jsdoc-与示例验证) 核对。
5. 通过真实公开入口验证正常、失败和资源清理。使用共享租约时，验证最终条件写入以存储端执行时钟判断期限，包含节点时钟偏差和真实锁等待。公开边界变化执行 [API 验证](../../instructions/module-conventions.md#公开入口验证)，配置变化同步环境清单和 CLI 示例。按 [交付规范](../../instructions/workspace.md#验证与交付) 验证实际消费者、测试、文档和技能。
