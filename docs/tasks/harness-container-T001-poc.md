# T001 · 专用 Linux VM 的 Harness 容器 PoC

- [任务清单](../harness-container-tasks.md) · [方案 A、B](../harness-container-execution-plan.md)
- 当前状态为进行中。集成起点 `7ea1177cf`。本任务验证部署可行性与已有运行基线。

## 验收

- V1 原生 DSH 通过模型夹具完成受管 ACP 握手、项目读取与 Shell 调用。
- 在固定版本的 Linux、Podman 和 DSH 上验证非 root 的内层引擎、Compose 真实退出码、工作区挂载、跨任务隔离、资源硬上限及回收。记录通过和失败的配置。
- 将运行环境、退出结果和真实截图关联到本轮源码及镜像身份。根据通过条件确定是否进入 T002。
