# @h-ai/deploy 数据结构

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.md)

[最小接入](../function/deploy.md#quick-start) · [接口参考](../function/deploy.md#api-reference) · [配置](../configuration/deploy.md)

<a id="deploy-数据结构"></a>

构建机用 `buildId` 标识一批已导出的镜像。打包机针对选定环境生成 `deploymentId`，目标机用它命名步骤日志、结果和发布目录。同一 `buildId` 可以生成多个部署包。操作者按前者校验交付输入，按后者核对目标上的执行和恢复。

<a id="files"></a>
<a id="文件产物"></a>

## 文件与运行记录

Deploy 自有 SQL 表和缓存键均为 0。应用业务数据由中间件保存在各自的数据卷或外部服务中。Vercel 和云开通器创建的资源由相应平台保管，部署进程返回资源标识供调用方查询。

| 位置 | 写入方与用途 | 读取与保留 |
| --- | --- | --- |
| 工程环境目录 | 项目维护者和部署向导保存目标连接与应用变量 | CLI 和 SDK 按模式读取，维护者管理公开与私有文件 |
| `~/.hai/credentials.yml` | `deploy.credentials` 保存操作机上的部署凭据 | CLI 或显式调用 `deploy.credentials.load()` 的进程读取。由本机用户维护，模块不按时间过期 |
| `.hai/build/docker/build-<工程>-image-<buildId>/` | CLI 构建时发布镜像 tar 和 `manifest.json` | 部署器按批次读制品。`.hai/build/docker/latest` 的一行内容是最近发布的批次目录名，如 `build-orders-image-20261130-093015-a1b2c3-1.2.3` |
| `.hai/cache/images/` | 打包机按引擎、镜像内容身份和引用缓存中间件镜像 tar 及摘要 | 复用前校验摘要。可在无打包进程使用时清理，后续需要时重新导出 |
| 私有交付目录 | 打包机生成 `.tar.gz` 或 `.tar`、中转脚本和说明 | 由操作机或目标机读取。保留至交付和核对完成，按私有文件管理 |
| `<root>/` | 目标脚本保存执行记录、运行配置和持久绑定 | `<root>` 为 `<remote.baseDir>/<projectName>`，如 `/opt/hai/apps/orders-test`。运维据此查询、备份和清理 |

<a id="environment-records"></a>

### 环境文件与本机凭据

| 记录 | 格式与示例 | 读写规则 |
| --- | --- | --- |
| `.env.<mode>` | dotenv。例 `.env.test` 中的 `HAI_DB_HOST=db.intranet.example` | 显式部署模式的共享配置，允许空文件。`targetValues` 仅包含这里直接声明的键值 |
| `.env.<mode>.local` | 私有 dotenv。例 `.env.test.local` 中的 `HAI_DEPLOY_PROVIDER_SSH_HOST=staging.example.com` | 保存该模式的私有覆盖和凭据。写入私有层时确保 Git 忽略规则生效 |
| `~/.hai/credentials.yml` | YAML 标量映射。例 `HAI_DEPLOY_PROVIDER_SSH_USERNAME: deploy` | `deploy.credentials.saveAll()` 接收字符串值，仅接受 `HAI_DEPLOY_*` 名称。加载时只补充进程中未设置的键 |
| `DeploymentEnvironment` | `environment`（规范化模式）、`envDir`（绝对目录）、`values`（合并后的键值）、`targetValues`（目标公共文件的键值） | `deploy.loadDeploymentEnvironment()` 返回，可能含秘密。`values` 写入所选 `HAI_DEPLOY_ENVIRONMENT`，没有显式 Core 环境时按模式推导 |

保存环境时先准备替换内容和恢复副本。若后续文件写入失败，按逆序恢复已替换的文件和权限，删除本次创建的文件。若并发变更或恢复失败导致不能完整还原，错误返回 `ext.rollbackIncomplete: true`，必要时保留私有恢复副本及保护它的忽略规则。修复目录状态后重新读取环境再处理。 [环境加载与保存接口](../function/deploy.md#environments)

<a id="example-data"></a>
<a id="artifact-manifest"></a>
<a id="核对要发布的那一批文件"></a>

### 构建清单与回执

`DeploymentArtifact` 是镜像批次目录中的 `manifest.json`。应用版本取工程根 `package.json.version`。CLI 根据构建时间、随机串和应用版本生成批次 ID。

| 字段 | 类型、默认值与示例 | 用途 |
| --- | --- | --- |
| `version` | 固定值 `5` | 清单格式 |
| `primaryService` | `serv` 或 `web`，必填 | 主应用角色。独立站点用 `web`，同时有后端和站点时用 `serv` |
| `appVersion`、`buildId` | 语义版本（最多 80 字符）、批次标识（最多 128 字符），均必填 | 分别标识应用版本和本次构建 |
| `source.commit`、`source.dirty` | 可选 `source` 对象内的提交 SHA 或 `unknown`，以及布尔值或 `null` | 记录构建开始时看到的 Git 来源。`null` 表示无法判断工作区是否干净 |
| `partial`、`hasWeb` | 布尔值，默认均为 `false` | 分别表示本批是否只构建部分角色、完整工程是否有 Web。部分批次继续记录完整拓扑 |
| `webBasePath` | 必填字符串，如 `/orders`，空字符串表示站点根 | Web 构建使用的路径前缀。不能带末尾斜杠，且非空时要求存在 Web 角色 |
| `servContainerPort`、`webContainerPort` | 可选整数，1–65535 | 记录完整拓扑的显式监听端口，部分构建也保留 |
| `images[].name`、`images[].file` | `serv` 或 `web`、`<角色>-<appVersion>.tar` | 至少一个且每种角色最多一个。全量批次须包含完整拓扑的镜像 |
| `images[].imageRef`、`images[].sha256` | 含版本标签的引用、64 位小写十六进制 | 归档中的镜像引用和 tar 内容的 SHA-256。禁止 `latest` 标签 |
| `images[].platform`、`images[].containerPort` | 可选 `操作系统/架构`，如 `linux/amd64`，及可选端口整数 1–65535 | 记录构建引擎报告的平台和该镜像的容器端口 |

下面是 `orders` 的单后端批次。摘要为格式示例。真实交付时，部署器重新计算旁边的 `serv-1.2.3.tar` 的 SHA-256。

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-093015-a1b2c3-1.2.3",
  "partial": false,
  "hasWeb": false,
  "webBasePath": "",
  "images": [
    {
      "name": "serv",
      "file": "serv-1.2.3.tar",
      "imageRef": "localhost/hai-orders-serv:20261130-093015-a1b2c3-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 3000
    }
  ]
}
```

`hai build --target image --json` 成功时写一行 `BuildReceipt`。`schemaVersion: 1` 是回执格式版本，`artifactDir` 是批次绝对路径，`manifestPath` 是该目录下 `manifest.json` 的绝对路径，`manifest` 是上面的完整清单。自动化调用方保存回执，并以自己的工程根、角色和平台期望核对路径、清单和镜像内容。 [回执核对接口](../function/deploy.md#programmatic-release-verification)

<a id="deployment-bundle"></a>

### 私有部署包

离线交付目录包含归档、`deploy.sh`、`deploy.ps1`、`deploy-local.sh`、`deploy-target.json`、`read-target.awk` 和 `README.txt`。`deploy-target.json` 保存传输所需主机、用户和目标信息。密码方式保存环境变量名，例如 `HAI_DEPLOY_PROVIDER_SSH_PASSWORD`。归档内的 `APPLY.txt` 也记录如何在目标机手工应用。

| 归档路径或字段 | 内容与用途 |
| --- | --- |
| `manifest.json` 的 `bundleFormat`、`deploymentId` | 格式固定为 `2`。发布 ID 格式为 `YYYYMMDD-HHmmss-<6 位十六进制>`，例如 `20261130-094510-d4e5f6` |
| `manifest.json` 的 `deploymentTarget` | `projectName`、`directory`、`runtime`、`dockerMode`、`hostAddress`、`hostPort`、`publicUrl`，以及有 SSH 时的 `host`、`port`、`username` |
| `manifest.json` 的 `selectedServices`、`partial`、`images`、`metadata` | 选中的角色或服务、发布范围、随包应用镜像，以及布局、健康路径、依赖、代理和绑定等执行元数据 |
| `apply.sh`、`.hai/SHA256SUMS` | 目标侧执行脚本和各包文件的 SHA-256，例如 `images/serv-1.2.3.tar`。分步执行还校验由调用方保存的整个归档的摘要 |
| `config/.env.runtime`、`.hai/middleware-runtime.env` | 应用运行环境的发布输入和中间件原生环境。两者可能含私有值 |
| `.hai/compose.json`、`.hai/` 其他文件 | 所选服务的 Compose 定义，以及按需要生成的代理、TLS、请求策略、凭据候选、运行加载器 |
| `images/` | 本次选择的应用、网关及依赖镜像归档，由目标引擎导入 |

<a id="remote-records"></a>
<a id="让人查到发布进行到了哪一步"></a>

### 目标机的发布与进度

| `<root>` 下的路径 | 内容和写入时机 | 保留与查询 |
| --- | --- | --- |
| `incoming/` | 本次传输的归档和解包内容。每次传输使用独立子目录 | 成功后清理本次传输，失败或状态未知时可用于排障 |
| `.deploy.lock` | 发布、恢复及管理脚本启停或重启时持有的文件锁 | 保留同一锁文件，避免并发进程锁定不同文件 |
| `releases/<deploymentId>/` | Compose 快照、运维脚本 `.hai/manage.sh`、运行配置、元数据及恢复用文件。部分更新合并未选服务的定义 | 随发布保留，镜像由引擎保存。清理旧目录前核对活动挂载和恢复引用 |
| `current` | 一行最新服务器本地验证成功的部署 ID | 在提交点原子替换，增量、恢复和管理脚本据此查找发布 |
| `start.sh`、`stop.sh`、`restart.sh`、`status.sh`、`logs.sh` | 目标机通过健康检查后由 `apply.sh` 安装的可执行入口 | 用原部署账号执行。例如 `./status.sh serv` 查询当前发布的 Serv 容器 |
| `config/.env.runtime` | 当前应用实际使用的运行环境 | 应用时与发布输入协调并更新。失败恢复可还原旧文件 |
| `managed-secrets.env`、`persistent-backends` | 受管长效凭据，以及目标用户、引擎存储、后端家族和数据卷绑定 | 跨发布保留。服务移除和自动恢复都维持长期绑定记录，与数据卷成套备份 |
| `steps-<deploymentId>.jsonl`、`result-<deploymentId>.json` | 逐步追加的进度和原子发布的最终结果 | 通过部署 ID 查询。诊断日志 `diagnostics-<deploymentId>.log` 可能含容器输出，按私有日志管理 |

例如 `steps-20261130-094510-d4e5f6.jsonl` 中这一行表示 `health` 步骤用 2 秒通过。每行是一个 JSON 对象，`status` 为 `passed` 或 `failed`，`durationSeconds` 是该步骤耗时。

```json
{"stage":"health","status":"passed","durationSeconds":2}
```

<a id="terminal-result"></a>
<a id="整个发布最后是否成功"></a>

### 目标脚本最终记录

`result-20261130-094510-d4e5f6.json` 的 `deploymentId` 与文件名一致。`stage` 为脚本最后阶段，取值为 `preflight`、`credentials`、`recover`、`images`、`configuration`、`dependencies`、`start`、`https`、`health`、`complete`。`exitCode` 为 0–255 的整数，`durationSeconds` 是整次执行的非负整数秒数。

| `recoveryStatus` | 含义 |
| --- | --- |
| `not-needed` | 本次无需恢复 |
| `passed` | 旧服务及其本地 HTTP 核对通过 |
| `failed` | 恢复过程失败，读诊断文件查明状态 |
| `stopped` | 无旧成功发布，本次失败后停止已变更服务，保留数据卷 |

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "stage": "complete",
  "exitCode": 0,
  "durationSeconds": 42,
  "recoveryStatus": "not-needed"
}
```

示例记录的是服务器本地完成。外部调用方还需从实际客户端访问已登记的入口。应用数据备份和恢复由中间件运维负责。 [发布与恢复流程](../function/deploy.md#programmatic-release-verification)

<a id="api-records"></a>

## 接口返回与核对记录

<a id="scan-plan-records"></a>

### 扫描结果与计划

| 记录或字段 | 内容与用途 |
| --- | --- |
| `ScanResult` | `appName` 取工程根包名，`appDir`、`envDir` 标明实际读取位置。`isSvelteKit`、`adapterInstalled`、`nodeAdapterInstalled` 用于核对构建条件。`haiModules`、`requiredServices`、`serviceBackends`、`middlewares` 表示依赖和选用后端 |
| `MiddlewareRequirement` | `service`、`backend`、`source`、`configName`、`configPath`、`envPrefix`、`config`。例如 `db` 的 `postgresql` 使用 `HAI_DB` 变量前缀。`config` 可能含秘密 |
| 计划的 `projectName`、`root`、`serviceDir`、`environment`、`target` | 例如 `orders-test`，其中 `root` 是工程根，`serviceDir` 是实际服务配置和依赖目录。`target` 提供选定平台及适用的主机、目录、引擎和公开入口 |
| 计划的 `artifact`、`selected`、`retained` | Docker 制品路径、版本、批次、镜像引用和已校验摘要。选中和保留的服务列表 |
| 计划的 `containers`、`composeManagedServices`、`logicalVolumes`、`middleware` | 预计的运行对象、逻辑卷与中间件处理方式 |
| 计划的 `configuration`、`baseline`、`recovery` | 配置文件路径和环境变量名。`baseline.state` 为 `not-inspected`、`verified`、`missing` 或 `unavailable`。恢复信息包括成功发布基线与数据卷保留边界 |

下例是 `orders` 测试环境的 Docker 计划节选。`artifact.verified` 表示本机制品已通过校验，`baseline.state` 显示尚未检查远端。

```json
{
  "projectName": "orders-test",
  "environment": "test",
  "artifact": {
    "buildId": "20261130-093015-a1b2c3-1.2.3",
    "verified": true
  },
  "selected": [
    "serv"
  ],
  "retained": [],
  "baseline": {
    "required": false,
    "state": "not-inspected"
  }
}
```

<a id="deployment-results"></a>

### 部署与开通结果

`DeployResult` 的 `deploymentId` 来自部署包或平台。`url` 为应用入口，打包时为空。`envVarsSet` 只含设置的变量名。Docker 结果的 `provider` 标明目标类型，`bundlePath` 指向本地归档，打包结果带 `instructions`。

| 状态 | 调用方能确认的结果 |
| --- | --- |
| `ready` | Docker 目标已执行本地检查和已配置的公开探测，Vercel 报告就绪。Docker 的 `healthCheck` 为 `passed` 或 `container-only`，分别表示公开健康检查通过、未配置可用的公开 HTTP 检查而只核对容器 |
| `packaged` | 包已生成，可转交操作方。`healthCheck` 为 `skipped` |
| `building` | Vercel 已受理，轮询结束时尚未确认就绪。根据平台 ID 继续查询 |

`DeployResult` 的类型也允许 `error`。当前交付流程中的终态错误通过 `HaiResult.success: false` 返回。云中间件的 `ProvisionResult` 包含 `serviceType`、`provisionerName`、`resourceStatus`（`created` 或 `reused`）、`resourceInfo` 和 `envVars`。例如 Neon 结果记录 `db`、`neon`、`created`，连接变量的值应作为凭据处理。

下例为一次仅打包的结果节选。把 `bundlePath` 所在目录和 `deploymentId` 交给目标操作员。

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "url": "",
  "status": "packaged",
  "provider": "docker-ssh",
  "healthCheck": "skipped",
  "envVarsSet": [],
  "bundlePath": "/workspace/orders/.hai/orders-test-1.2.3/orders-test-1.2.3.tar"
}
```

<a id="execution-state"></a>
<a id="连接中断后还能确认什么"></a>

### 中断与恢复记录

`DeployCommandState` 的 `reason` 为 `timeout`、`aborted`、`output`、`input`、`spawn`、`exit` 或 `configuration`。`localTermination` 表示本地进程树已退出（`confirmed`）、未知（`unknown`）或未启动（`not-started`）。SSH 中断时 `remoteExecution` 通常为 `unknown`。读到同一 ID 的完整终态后可得到 `finished`，并读出 `remoteExitCode`、`remoteStage`、`remoteRecovery`。

```json
{
  "reason": "timeout",
  "localTermination": "confirmed",
  "remoteExecution": "unknown",
  "deploymentId": "20261130-094510-d4e5f6",
  "resultFile": "/opt/hai/apps/orders-test/result-20261130-094510-d4e5f6.json"
}
```

示例的调用机进程已退出，目标脚本可能仍在执行。用 `resultFile` 指向的同一 ID 查终态。`DeployRecoveryInfo` 另记录失败阶段 `stage`、`projectName`、可选 `platformProjectId`，及开通资源的类型、开通器、资源标识和 `created`、`reused` 或 `unknown` 状态，供失败后核对和保留资源。

<a id="verification-result"></a>

### 独立核对结果

`verifyDeployment()` 按本次请求的 ID 返回 `DeployReleaseVerificationResult`。终态回执使用目标脚本最终记录的字段。

| `status` | 携带字段和含义 |
| --- | --- |
| `pending_verify` | `deploymentId`。证据尚不足以确认运行版本，继续按同一 ID 查询 |
| `failed` | `deploymentId`、`receipt`。例如首次发布失败，服务器没有成功基线且已留下可确认的终态 |
| `succeeded` | `deploymentId`、`receipt`、`proof`。公开健康入口、当前发布及本次运行镜像身份均通过 |
| `restored` | `deploymentId`、`receipt`、`proof`。本次请求失败，证据确认前一发布运行 |

例如更新失败且旧版恢复时，顶层 `deploymentId` 可为 `20261130-094510-d4e5f6`，`proof.deploymentId` 为仍在运行的旧版 `20261130-090000-112233`。`proof.runtime` 是实际引擎，`proof.images` 按角色记录 `reference`、`imageId` 和 `archiveSha256`。`imageId` 是镜像配置内容的 SHA-256，`archiveSha256` 是整份本地镜像归档的 SHA-256。调用方保留可信输入和对应的核对结果。 [按回执分步执行和核对](../function/deploy.md#programmatic-release-verification)
