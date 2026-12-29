# 应用目录和依赖

先选当前工程的架构。只建承载实际职责的文件，保留现有公开入口和生成器注册点。新增业务放对应领域，避免把所有功能堆在一个 service、store 或数据库文件。迁移已有目录先核实调用方、脚本、部署入口和测试。

| 工程 | 入口与责任 |
| --- | --- |
| SvelteKit（admin、website、h5） | `src/routes` 处理[路由、load 和端点](reference.md#目录结构约定)。服务端初始化在 `src/lib/server/init.ts`，业务服务放 `src/lib/server/services`。组件、stores 和客户端服务放 `src/lib` 下对应目录，浏览器不引入服务端实现。 |
| 独立 API | `apps/*-contract` 放 schema、契约和类型。`apps/*-serv` 在 `src/app.ts` 装配应用，在 `src/lib/server/init.ts` 初始化，`src/server/procedures` 聚合接口。 |
| Fullstack | `packages/*-contract` 保持独立。`packages/*-serv` 在 `src/app-server.ts` 装配服务，在 `src/server/infrastructure/runtime.ts` 管理资源。`packages/*-shared/src/lib` 下的 pages 放路由页面，components 放展示，stores 和 api 负责状态、请求及适配。`apps` 下各端只做宿主接入和专属界面。 |
| 纯客户端（mobile-app） | 入口 `src/App.svelte`，页面放 `src/lib/pages`。沿用 `src/lib/app-config.ts` 的公开配置和 `src/lib/api.ts` 的请求及会话管理。平台适配隔离在宿主。 |

使用 Serv 的工程可在 `src/server` 下按领域扩展。以订单为例，procedures 注册并校验接口，`modules/orders/order-service.ts` 落实权限和业务规则，复杂数据访问拆到同目录 `order-repository.ts`。其他领域调用公开服务，不能跨领域访问 repository。common 放跨领域错误与纯工具。沿用上表的资源启动、关闭和回滚入口。简单功能保留一个文件即可。语言资源见 [i18n](i18n.md)。

复查从路由跟到契约、procedure、服务和存储，记录本次触及的层与直接消费者。检查服务不引用组件、公共层不依赖具体业务、contract 不反向导入服务或客户端实现。

### 多机接流

使用具有独立实例 ID 的至少两个实例，数据库、Redis 与对象存储连接到具备切换能力的外部服务。Serv 用 `readiness` 探测依赖，遵守传入的取消信号。`/ready` 失败应摘流，`/health` 用于存活检查。Reach 延迟队列按 `queue.concurrency` 限制每个副本的在途投递数，按最大发布副本数和供应商配额分配预算。执行节点与入口、数据库分机部署，失去所有权的任务先核对外部效果。
