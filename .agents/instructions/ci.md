# 框架仓库的 CI 阶段与结果复用

本页面向框架维护者，说明 `.github/workflows/ci.yml` 的执行方式。应用本地验收仍按影响范围选择命令；同一工作区内共用 `dist`、`.svelte-kit`、端口或数据库的任务不能直接并发。

独立的 **Native delivery** 在相关 PR 和 `main` 推送时自动执行，也可从 GitHub Actions 手工运行。PR 和 `main` 推送共用一份路径筛选，覆盖原生示例、共享 API 契约、框架包、原生构建脚本、工作区依赖和构建配置，以及工作流文件本身。相关 PR 合并后，`main` 上的运行验证实际合并提交。具体范围见 [Native delivery 配置](../../.github/workflows/native.yml)。

Windows、Android 和 iOS 在各自的 runner 上运行。Windows 打包前执行 Rust 库测试，验证运行地址、CSP、版本比较和更新源约束。Windows 和 Android 通过 CLI 构建并上传 `.hai/build` 中的统一命名批次，同时核验 Core 显示名与 SHA-256。Android 还执行 APK 验签。iOS 构建免签名的模拟器 App，并从产物的 `Info.plist` 验证显示名。安装、启动、认证、存储、网络与升级按制品中的验收边界记录。

容器测试通过 `HAI_TEST_CONTAINER_ENGINE=docker|podman` 显式选择宿主引擎，CI 使用已准备的 Docker；指定的引擎不可达时失败，不自动换到另一个引擎。本地未设置时仍先探测 Podman、再探测 Docker。Turbo 的 test/test:e2e 同步传递该选择，并将其纳入测试缓存身份；这只控制仓库夹具，不改变应用构建或部署的默认引擎。

下载源容器门禁在 CI 使用官方镜像和 npm 源，实际构建并运行生成的 Dockerfile，验证 Corepack、pnpm 和已配置的代理。未设置 `CI=true` 的本地门禁仍实测国内预设；国内和自定义源的映射与参数转发同时由单元测试覆盖。根 `pnpm e2e` 在 Turbo 严格模式下只向 CLI 的无缓存 `test:e2e` 透传 `HAI_CLI_DOWNLOAD_GATE_NETWORK`，下载用例将其作为 `--network` 传给构建。保留根任务的部署变量，未传时沿用容器默认网络。

## 阶段与依赖

lint 阶段通过根 check:app 检查示例应用。scaffold 阶段对实际生成工程执行 lint，使用同版共享检查脚本。两处的 ERROR 和未处理 REVIEW 均阻断，ALLOWED 需要复核局部理由。

CI 的 unit 阶段显式启用真实 Storage Chrome 上传取消门禁，该开关进入 Turbo 缓存身份。脚手架生成门禁包含下载源/代理容器验证；部署门禁先准备固定 PostgreSQL/MySQL/Redis/RustFS 镜像，再验证外部中间件配置。Windows 进程回收、存储路径安全、流读取期间并发覆盖与 CLI 构建和部署命令回归在独立 Windows job 执行，并进入最终必需汇总；该 job 还通过根 `scripts/vitest.config.ts` 定向执行 `startup-process`、`run-e2e` 与 `startup-baseline` 回归，验证原生 Job 的后代回收、托管运行器和默认启动。脚手架运行器通过 pnpm 的真实入口启动子进程，目录含空格也不经过 shell 重新分词。

默认开发启动阶段覆盖全部 9 个示例应用，直接在实际目录运行公开的 `pnpm dev`，使用原工程正常加载的公共和私有配置，不注入应用环境变量、补密钥或替换密码。页面或 health 请求触发初始化，前端还在真实浏览器执行模块。CLI 门禁先验证原样生成工程的 dev 与原生 Playwright 入口，再安装框架内部的功能场景夹具；这些复杂用例不交付给生成项目。业务场景继续通过 `start:test`、`dev:test` 或 `preview` 等真实脚本运行，专项配置只写入真实模式文件并在退出后恢复。缺失、无效、不配对的密钥环和错误公共配置必须失败。开发启动、测试模式产物和真实生产后端分别记录，不能互相代替。

Vite 冷启动重建依赖时，浏览器可能收到 `504 Outdated Optimize Dep`，或在 Vite 报告重载时中断旧页面请求。如果首轮只出现这些瞬时错误，启动检查会在新页面完整加载一次。持续的资源错误、页面异常或其他 HTTP 故障仍会阻断启动验收。

发布完成判定从版本标签读取当时的公开包清单，再核验这些包的 npm 版本、GitHub Release 和 npm `latest`。例如，标签之后才加入的包需要新版本，不会让已经完成的旧版本重新进入发布。尚无标签时使用当前提交的公开包清单。已有标签但其发布尚未完成时，从原标签提交恢复；其他提交使用同一版本会在规划阶段报错。

需要实际执行单元阶段时，CI 在 [预览工具目录](../../packages/tools/jobs/preview_build/README.md#开发测试) 按独立的 npm 锁文件安装固定编译器，避免宿主测试加载仓库根目录的同名依赖。CI 还会为 Tools 的 Python 测试创建虚拟环境，并从 [测试依赖清单](../../packages/tools/jobs/tests/requirements.txt) 安装 Office 库。预览构建和生成真实 DOCX、XLSX、PPTX 的用例在 runner 上执行。镜像构建排除宿主的 node_modules，单独安装并验证容器依赖。

Linux 上的共享构建和验证阶段安装依赖时设置 `ONNXRUNTIME_NODE_INSTALL_CUDA=skip`，使用 npm 包内的 CPU 运行时。Transformers 图片兼容性测试仍实际加载 ONNX Runtime，并解码和缩放图片。

```mermaid
flowchart TD
  P[输入指纹与发布状态] --> B[构建共享产物]
  P --> L[规范与文档结构]
  P --> W[Windows 进程、存储路径与 CLI 回归]
  B --> T[类型检查]
  B --> C[公开契约与配置]
  B --> U[单元与容器测试]
  L --> E[并行 E2E 分支]
  T --> E
  C --> E
  E --> S[CLI 脚手架]
  E --> D[部署 SDK]
  E --> I[CLI 全量、增量与恢复]
  E --> A[七个应用浏览器矩阵及默认 dev]
  E --> N[API 与桌面客户端默认 dev]
  S --> Q[全部必需结果汇总]
  D --> Q
  I --> Q
  A --> Q
  N --> Q
  U --> Q
  W --> Q
  Q --> R[npm 发布及版本同步]
  R --> G[完整 CI 成功后发布 Pages]
```

构建与 lint 在不同 runner 上同时开始。构建完成后，类型、配置/公开契约与单元测试可以并行。静态检查通过后，脚手架、SDK、真实部署、七个应用浏览器分支及 API/桌面默认启动分支在各自 runner 执行，不等待单元分支结束；最终汇总等待所有必需结果。

### 验证任务的拆分

| 任务 | 独立执行范围 | 完整性检查 |
| --- | --- | --- |
| 单元与容器 | unit 保留 AI、Runner、Tools、Storage 的镜像和浏览器夹具及真实 ACP 验收。三语消息测试在 lint 前执行，其余根脚本测试由 contracts 在共享构建就绪后执行。unit-cli 单独运行 CLI。其余普通包进入 unit-core，其余声明 Testcontainers 的包进入 unit-data。该组先检查固定 PostgreSQL、MySQL 和 Redis 镜像，缺失则拉取并核验镜像 ID。该组另起临时 PostgreSQL，串行验证调度器的并发定义和多进程协调，保留默认 SQLite 验证 | 从工作区清单动态分组，回归测试比较全部包名、次数及并发上限。只有原 unit 任务接收 ACP 凭据 |
| 脚手架 | scaffold 执行生成器、下载源和语言环境测试。scaffold-fullstack 串行验收反馈全栈与反馈 API。scaffold-mobile 串行验收移动端、H5 和普通全栈。scaffold-web 执行其余生成工程 | 在 scaffold 任务执行 `pnpm exec node scripts/check-ci-gates.mjs`，查看各组数量，用真实 Vitest 收集结果比对文件、名称和次数 |
| 部署 | deploy 执行中间件、代理和夹具等测试。deploy-fullstack 保持首次部署、增量更新和回滚顺序。deploy-apps 执行 API、管理端与移动端的独立部署 | 同一脚本也比对部署用例。本地检查需安装工作区依赖并启动容器引擎 |

所有分组使用独立阶段标识、输入指纹和成功记录。每个矩阵关闭 fail-fast，任一组失败、跳过或取消都不得作为通过记录，最终汇总必须等待所有矩阵。本地分别运行 `pnpm --filter @h-ai/cli test:scaffold-gates` 和 `pnpm --filter @h-ai/cli test:deploy-gates`，不传过滤参数时各自执行整组。根 `pnpm e2e` 包含前者和部署 SDK，CLI 部署及[独立故障演练](../../docs/usage/governance/verification.md#repository-deployment-tests)另行执行。

每个 runner 有自己的工作区、容器引擎、端口和测试数据。根单元入口内部仍遵守容器资源预算：普通包有界并发，容器包串行。CLI 在 Windows 使用单个文件 worker，避免生成工程时争抢磁盘。浏览器矩阵关闭全局 fail-fast，以保留其他应用的独立结果。`pnpm e2e` 的本地串行入口保留，避免在同一工作区同时重写产物。

Agent 浏览器测试使用 Playwright 的两个分片。每个分片在独立 runner 上启动预览服务，使用各自的测试数据与限流计数。两个分片都纳入必需汇总，且共同受所有 Agent 浏览器用例的输入变化影响，因为用例变化可能重新分配分片。

单元阶段固定使用 Ubuntu 24.04。脚本 `.github/scripts/ci-acp-test.mjs` 先检查中间件测试需要的 Docker，再构建 Codex、DSH、Goose 和四个独立工具镜像。可信 Linux `main` 推送用 rootless Podman，PR 的本地 HTTP 模型夹具用 Docker。两种引擎都显式构建 Codex 的 `standard` 阶段，使镜像内的版本与清单的默认版本一致。镜像构建和适用的沙箱预检通过后，脚本运行工具协议测试和四个镜像的启动检查，再执行不含真实模型凭据的 `node scripts/run-tests.mjs --ci-group=unit --output-logs=errors-only`。该组覆盖三个原生 Agent 的受管会话、工具作业、卷、会话恢复和 Git 测试。任一前置或测试失败均阻断发布。Turbo 将启用变量纳入测试缓存身份。用例回收本轮容器与卷，临时 runner 销毁时回收镜像。

可信 `main` push 额外使用 Actions secret `OPENROUTER_APIKEY` 对接真实模型。调用方仅在该事件传递可选 secret，复用工作流只在执行验证步骤注入，安装依赖、Docker 构建和普通根测试均不接收它。夹具门禁通过后，脚本按 manifest 安装固定版本的宿主 Codex/dsh，定向运行 `ai-acp-openrouter.e2e.test.ts` 和 `ai-acp-goose.e2e.test.ts`，强制启用 Codex/dsh 的 embedded/builtin-service 四组及 Goose HTTP/WS 两组真实验收；缺密钥、模型配置或任何一组最终失败均阻断发布。每组在初始和恢复两轮分别执行固定的写入、独立工具读回请求，检查精确文件内容和完整的测试标记。Codex 与 dsh 的夹具使用每次生成的普通库存记录。写入确认可以是完成摘要，读回必须包含原样内容。当前模型为 `z-ai/glm-5.3-flash`，该模型在 OpenRouter 有多个供应商，已核对 Responses 和 Chat Completions 的工具调用与容量元数据。请求预算由测试单独限制。手工 dispatch 和 PR 继续只跑夹具，避免未授权分支触发真实调用。

当前模型请求明确报告 OpenRouter `429` 且夹具清理成功时，用例等待 30 秒后以新会话和新工作区重新执行整组验收，最多重试两次。工作流在成功和失败后渲染各用例的最终 JSON 记录。已重试的记录保留在 `attempts/`，与最终 JSON、HTML 和 PNG 一起上传至 `acp-openrouter-<sha>-<attempt>` 制品，保留三天。证据需要脱敏。

### 镜像准备与共享构建

`browser-admin-console` 检查 LDAP 镜像，`unit-data` 和 `deploy` 检查数据库、Redis 镜像，`deploy` 还检查 RustFS。仅在本机明确缺失镜像时拉取。超时、连接重置、临时解析失败、传输中断或临时网关错误最多尝试三次，每次限时 180 秒，两次间隔分别为 2 和 4 秒。认证、镜像名、引擎或最终检查失败直接阻断。测试断言不参与下载重试。

Linux 构建任务只从本轮 Turbo 摘要选缓存。两种制品都含 `packages/*/dist` 与 `apps/*/dist`，使用相同的 `build-state.tar.zst` 文件名、双线程 zstd 和零二次压缩。消费任务按本轮 run ID 与 attempt 精确下载，解压失败即停止。

| 任务 | 制品 | 其余内容 |
| --- | --- | --- |
| 类型、契约、单元与容器 | `ci-build-state-<runId>-<attempt>` | 应用 build、SvelteKit、适配器输出和本轮完整任务缓存 |
| 脚手架、部署、SDK、浏览器和默认启动 | `ci-runtime-<runId>-<attempt>` | 仅本轮 `@h-ai/*` 任务的缓存。CLI 仍按依赖图核对输入。浏览器按各应用自己的配置构建 |

修改分组时在干净检出中安装锁定依赖，只解压该组拿到的制品。确认默认启动、生成项目、真实浏览器及 SDK 不借用其他目录的构建输出。npm 发布继续读取独立的 `build-artifacts.tgz`，Pages 使用单独的官网制品。

官网构建输入包含 `GITHUB_SHA`，上传前核对 `build-metadata.json` 的提交号。官网 lint 复用 CLI 基础模板的 ESLint 规则，`apps/framework-website/turbo.json` 将共享文件纳入 lint 输入。用 `pnpm exec turbo run lint --filter=framework-website --dry=json` 检查共享文件和官网源码都在清单中。

可信 Linux runner 使用 Ubuntu 的 HTTPS 软件源安装 bubblewrap 和 AppArmor 工具。先检查主源是否可达，失败时依次尝试 kernel.org 和 Princeton 的镜像。各源沿用 runner 的发行版、组件和 Ubuntu 包签名配置。安装成功后加载发行版的 `bwrap-userns-restrict` profile。Codex 镜像将各自固定版 CLI 自带的 bubblewrap 安装到 `/usr/bin/bwrap`，与宿主 AppArmor 配置匹配，并使 CLI 能识别容器内的 `/proc` 挂载错误。容器预检在断网的一次性 Podman 容器中运行 `codex sandbox`，验证工作区内读写成功且工作区外写入被拒绝。宿主预检在独立临时工程及 `CODEX_HOME` 下验证工作区读写。两项预检均不接收上游密钥，失败即阻断真实验收。 [Codex 官方沙箱说明](https://learn.chatgpt.com/docs/sandboxing)

### 官网制品怎样进入 GitHub Pages

共享构建任务在校验 `build-metadata.json` 中的提交号后上传 `framework-website-<SHA>`。可以先到该次 CI 的 Artifacts 下载制品，离线检查三语深链接、静态图片和搜索索引。

`Documentation website` 由 CI 的完成事件触发。仅当来源是本仓库 `main` 推送且 CI 最终结论为成功时，发布任务才从该次运行读取同一 SHA 的制品。查询到更新的成功运行时跳过较旧制品。到 GitHub 的 `github-pages` 环境核对发布结果及上线地址。 [构建工作流](../../.github/workflows/ci.yml) · [Pages 工作流](../../.github/workflows/pages.yml) · [官网本地预览](../../apps/framework-website/README.md#github-pages-构建与预览)

## 修复后复用哪些结果

通过记录是独立阶段的成功证据，并不要求该轮所有其他阶段也成功。例如某轮单元通过而 Admin E2E 失败，修正 Admin 的独立 Playwright 用例后，符合条件的单元结果仍可复用。

仅当以下条件同时成立，main 推送才复用该阶段：

1. 有精确缓存键对应的成功记录，格式、仓库、阶段、来源提交和运行编号完整。
2. 记录属于本次推送前的实际 main 头提交，GitHub 最新的对应阶段检查仍为成功。恢复键直接使用基线中的提交 SHA。API 缺失、不完整或最新检查失败、取消、跳过、未结束时重新执行，旧缓存不能遮蔽后来失败。
3. 该阶段的 Git 路径、内容及文件权限指纹一致。依赖锁、工作流、共享脚本、配置与未明确隔离的文件均参与指纹。
4. UTC 日期、runner 系统/架构/镜像版本和实际 Node 版本一致。
5. 未选择强制全量，且不是重跑同一轮的失败任务。

记录只在 main 推送的阶段实际成功或完成上述复用校验后写入，并保留原始执行来源，不含 token、环境值或测试数据。按提交保存记录，可连续传递等价结果；不会用任意历史提交的旧通过覆盖本次基线失败。缓存缺失、损坏、环境身份缺失或变化时重新执行，不根据文件名直接宣称通过。PR、手工验证和失败任务重跑实际执行阶段；PR 不写入可复用的成功记录。GitHub 的分支缓存隔离见[官方缓存说明](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)。

目前明确隔离的用例是七个已登记应用的 `e2e/**/*.spec.ts`。这些文件由 Playwright 执行，不进入应用的单元或类型检查：

| 修改 | 实际执行与复用 |
| --- | --- |
| 仅修改 Admin `e2e/ui-gallery-scenes.spec.ts` | 运行 lint 和 Admin 浏览器阶段；其余阶段仅在证据和环境匹配时复用。构建仍校验任务输入并更新官网元数据 |
| 修改公共 UI、API、配置、依赖锁或 CI 自身 | 保守使所有阶段通过记录失效，重新验证 |
| 修改共享 E2E helper、CLI 中混合收集的测试或未知应用 | 保守重新验证，不把它们等同于已隔离的 Playwright 文件 |
| 其他阶段失败，但本阶段命令已成功且记录完整 | 下次可复用本阶段；失败阶段没有成功记录，继续运行 |
| 缓存淘汰、跨日、runner 镜像或 Node 改变 | 重新验证 |

不得让单元测试导入上述隔离的浏览器 spec。新增应用、修改 Vitest 收集范围、引入交叉读取时，同步审查 `.github/scripts/ci-plan.mjs` 的输入归属与回归用例；不确定的文件保留在所有相关指纹中。构建缓存与成功记录不同：恢复构建缓存不能自行使验证阶段通过。CI内部桥接变量属于该脚本所在的`.github`目录，不进入应用公开配置清单或生成应用的`.env.example`。

CLI 测试从 Skill 正文提取示例，使用框架公开类型编译。包内模板由 Turbo 默认跟踪，仓库级模块范本和编译脚本列在 [CLI 测试输入](../../packages/cli/turbo.json) 中。新增跨目录示例时，用 `pnpm exec turbo run test --filter=@h-ai/cli --dry=json` 核对 `@h-ai/cli#test` 的 `inputs` 是否包含实际读取的文件。

## 查看结果与重新运行

GitHub Release 保持 `prerelease: false`，包含版本名带 `-alpha`、`-beta`、`-rc` 的发布；这不改变版本的 SemVer 含义。npm 预发布版先进入 `alpha`、`beta`、`rc` 或 `next`，正式版先进入 `release`；发布包的步骤不直接改写 `latest`。自动发布在现有写入互斥锁内核对 npm `latest` 与 GitHub Latest 的真实 Git tag 来源：只有当前默认来源均为目标来源的祖先或同版本，才将 GitHub Release 设为 Latest 并推进 npm `latest`。未知 tag 或分叉来源保守保留默认值；迟到的旧流水线仍可补齐该版制品，不会覆盖更新的默认版本。判断使用 Git 祖先关系，不以历史预发布名称的 SemVer 排序代替发布顺序。

只需要调整默认安装版本时，先查询 `pnpm view @h-ai/cli dist-tags`，再使用 **Promote npm latest → Run workflow** 填写已存在的目标版本。该人工入口显式传入 `--allow-downgrade`，允许操作者选择回退；自动入口使用 `--automatic`，创建 GitHub Release 前的判定使用 `--check-automatic`。脚本从不可变的 `v<版本>` 标签读取公开包名单，先确认所有目标包版本已存在、所有当前标签可查询，再逐包更新并复核。该流程不安装依赖、不构建、不发布 tarball、不移动 Git 标签；与自动发布共用写入互斥组。npm 标签更新没有跨包事务，中途失败时可以重跑，已完成项不会重复写入。原始发布来源和同版包的内容保持不变。

npm 会在包可安装前进行扫描，发布回执可能先于版本查询可见；[官方说明](https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/)指出通常约五分钟，高峰期可能超过十五分钟。GitHub Latest 判定和 npm 标签更新使用同一套预检。目标版本返回 404，或新包的 npm `latest` 仍是[临时占位版本](https://docs.npmjs.com/staged-publishing/) `0.0.0-stage` 时，每十秒复查，单次预检总共最多等待三十分钟。等待期间不改标签、不重发包。超时会列出受影响的包并让发布失败，注册表就绪后才重新读取 GitHub Latest 和 Git 标签并核对来源。发布任务保留四十五分钟预算，覆盖安装、扫描等待及标签核验。认证、网络或服务错误继续立即报错。

等待超过上限时先核对注册表。即使版本暂时查不到，重新发布也可能返回 `409 Cannot publish over previously staged version`，这不能当作发布完成。应等待目标版本可查询，再从原始发布提交重跑失败阶段；只有全部目标版本可确认后才开始修改标签。已发布版本的内容和来源标签保持原样。

**CodeQL** 在独立工作流中与 CI 并行，按 `security-extended` 查询分析 JavaScript/TypeScript，无需构建或安装应用依赖，结果上传到 GitHub Security。工作流成功代表分析和上传完成，发现项仍需逐项审查。**Leak Checker** 是现有私有词表检查，作用与 CodeQL 不同；两者均不能替代授权边界和实际部署测试。CodeQL Action 固定到已核验的 v4 提交，仓库生成产物不参与分析。

DaisyUI 使用包含 [join 焦点/悬停层级修复](https://github.com/saadeghi/daisyui/issues/4851)的 5.8.1 发布版，工作区与 CLI 模板统一版本，不再携带依赖补丁。`scripts/tests/daisyui-join-css.test.mjs` 仍通过真实 Tailwind compile→optimize 检查两条层级规则均保留且没有警告；保持 CSS 优化开启。

`deepmerge@4.3.1` 的 [GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4) 已于 2026-11-16 撤回，公告明确不构成安全漏洞。工作区与生成应用使用上游发布文件，已移除本地补丁、注册及只验证该自定义补丁的测试。

应用和 CLI 模板复用 `packages/cli/templates/shared/` 中真实运行所需的 Node 启动、原生名称和公开运行配置脚本。默认启动检查、进程所有权和多场景编排位于 `packages/cli/tests/helpers/`，仅供框架仓库测试使用，不随 CLI 模板发布或复制到用户工程。Turbo 将共享目录纳入全局输入，Native delivery 的 `packages/**` 触发规则覆盖这些文件。

- 每个阶段的日志和 Job Summary 明确写出实际运行，或复用的来源运行编号、提交及阶段。复用不应报告成当前提交重新执行了全部测试。
- 同一提交的瞬时环境故障，可在 Actions 使用 **Re-run failed jobs**，保留其他独立阶段的结果。断言失败应先定位并修复；新提交按输入指纹决定复用范围。
- 浏览器阶段先用 Playwright 的 `chrome` 通道实际启动 runner 上的 Chrome 并打开空白页。启动超时为 30 秒，首次探测失败后再验证一次预装浏览器。两次均失败才进入安装流程，最多安装三次，每次安装后重新探测。Chrome 无法启动时阻断该阶段。应用测试的失败不自动重试。脚手架和部署浏览器失败时保留截图、页面上下文及 trace，方便区分下载故障与应用错误。
- 在 Actions 的 **CI → Run workflow** 手工运行时，`full` 的两个取值都会执行全部验证阶段。构建任务继续使用自己的缓存。npm 和 Pages 发布需要 `main` 推送。
- 新流程首次执行、CI 自身改变或没有可信记录时，需要建立一次完整基线；不能用旧串行流程没有生成的记录冒充命中。

汇总沿用原必需检查名称 **Typecheck, Lint, Build, Test and E2E**，兼容已有分支保护。缺失、失败、取消和跳过都不能作为必需阶段成功；main 汇总还核对同一提交的 Leak Checker 已成功，扫描词表仍只在原独立扫描流程使用，不向 PR 或验证脚本公开。只有汇总成功才进入 npm 发布；Pages 仍只使用本仓库 main 推送且**完整 CI 成功**的指定提交制品。发布来源 tag、Beta 标签、缺包恢复及旧官网防回退规则保留。

工作流复用与矩阵语法依据 [GitHub 官方说明](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows)。workflow、输入归属、缓存可信边界或阶段命令改变时，应同步此页、三语 README、仓库规范、相关 Skills 和测试，并用真实 GitHub 运行验证。
