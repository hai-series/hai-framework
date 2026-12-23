# @h-ai/deploy 功能说明

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/deploy.md) · [数据结构](../data/deploy.md)

[识别项目](#lifecycle) · [核对计划与制品](#read-only-plan) · [执行发布](#delivery)

`@h-ai/deploy` 在 Node.js 中扫描应用的依赖和部署环境，核对已有制品，并生成 Docker 交付物或发布预构建的 Vercel 应用。计划、打包、执行与核对可由不同操作者分步完成。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js | 运行 SDK 和 CLI | SDK 与 CLI | 使用包支持的 Node.js 版本（`^22.23.4`、`^24.22.1` 或 `^26.12.1`），在操作机安装 deploy |
| `@h-ai/core`、`@h-ai/api-contract`、`@h-ai/crypto` | 解析配置、诊断、交付契约和受管入口 | 随 deploy 安装 | 由 deploy 调用。其 SDK 辅助函数可直接使用 |
| pnpm 锁文件 | 从实际导入项识别运行依赖与 adapter | 扫描、计划与交付 | 先在工程安装依赖，提供具有对应工作区导入项的 `pnpm-lock.yaml` |
| `@h-ai/cli` | 构建镜像产物、读取工程配置、运行部署向导 | 使用 `hai build` 或 `hai deploy` | 脚手架工程使用已安装的 CLI。其他工程按需安装 |
| Docker 或 Podman、打包工具、OpenSSH | 导出镜像、生成 tar、通过 SSH 交付 | Docker 镜像构建和打包需要相应工具，在线执行和远端核对需要 SSH | 先启动操作机引擎并准备 `tar`。在线发布准备 SSH 账号、主机指纹和连接参数。POSIX 上传脚本还用 `mktemp` 和 `sha256sum` 或 `shasum`，PowerShell 使用 `Get-FileHash` |
| 目标 Linux 引擎和 Compose | 导入、启动、探活和恢复容器 | Docker 目标执行发布时 | 准备本机 Docker Compose v2 或 Podman 配合 podman-compose 1.6.0 以上、`sh`、`tar`、`sha256sum`、`awk`、`curl`、`flock`、`mktemp`、支持 `-m` 的 GNU `realpath` 和支持 `-T` 的 GNU `mv`，以及可写发布目录与引擎权限 |
| Vercel 和云服务账号 | 发布预构建应用或开通中间件 | 实际使用该平台或开通器时 | 先准备平台凭据。Vercel 的 SvelteKit 工程先配置 `@sveltejs/adapter-vercel` 并完成构建 |

<a id="最小接入示例"></a>
<a id="quick-start"></a>

## 快速开始

在已安装依赖的 pnpm 工程中运行 `pnpm add -D @h-ai/deploy`。将示例保存为 `scan-release.mts`，执行 `node scan-release.mts`。如果是工作区，传入实际服务目录，如 `node scan-release.mts packages/orders-serv`。

```ts
import { deploy } from '@h-ai/deploy'

const appDir = process.argv[2] ?? process.cwd()
// 扫描给定服务目录的依赖和配置，成功时输出需要的服务类型。
const scanned = await deploy.scan(appDir)
if (!scanned.success)
  throw new Error(scanned.error.message, { cause: scanned.error })
process.stdout.write(JSON.stringify(scanned.data.requiredServices) + '\n')
```

例如配置了 PostgreSQL 的订单后端可得到 `["db"]`。只读扫描可直接调用。要经 SDK 发布，再初始化目标并在操作完成后关闭模块。 [扫描输出](../data/deploy.md#scan-plan-records)

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

<a id="lifecycle"></a>

### 扫描工程与初始化目标

在工作区中，扫描服务目录的依赖和配置，以工程根 `package.json.name` 作为发布身份的来源。扫描按锁文件的运行依赖识别中间件，构建依赖可用于检测 adapter。本地 SQLite、内存或已禁用的后端按应用配置处理。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.scan(appDir, options?)` | 读取应用依赖、环境和中间件 | `appDir` 是实际服务目录。`options.environment` 显式指定模式时要求对应环境文件，省略时尝试 `prod`。`options.envDir` 可覆盖默认目录 | `Promise<HaiResult<ScanResult>>` | `await deploy.scan(appDir, { environment: 'test' })` |
| `deploy.normalizeProjectName(name)` | 得到镜像和部署资源使用的规范名称 | `name` 为工程根包名，可含 npm scope | `string`，去 scope 后规范为小写名称。没有可用字符时抛出错误 | `deploy.normalizeProjectName('@demo/orders')` |
| `DeployConfigSchema.safeParse(input)` | 校验完整目标、开通器与容器设置 | 待验证的 `deploy` 对象，不带外层字段 | Zod 结果。成功数据带默认值 | `DeployConfigSchema.safeParse(configInput)` |
| `ProviderConfigSchema.safeParse(input)` | 单独校验一份目标及入口设置 | 完整 `provider` 对象 | Zod 结果。成功数据为解析后的目标 | `ProviderConfigSchema.safeParse(configInput.provider)` |
| `deploy.init(config)` | 校验目标并准备发布工作流，按配置认证平台与开通器 | 必填 `DeployConfigInput`，各项默认值见配置页 | `Promise<HaiResult<void>>`。初始化失败时保留之前可用的配置 | `await deploy.init(configInput)` |
| `deploy.config` | 读取当前生效的解析配置 | 只读属性 | `DeployConfig` 或 `null`，可能含凭据 | `deploy.config?.provider.type` |
| `deploy.isInitialized` | 检查当前是否已有可用工作流 | 只读属性 | `boolean` | `if (deploy.isInitialized) { /* ... */ }` |
| `deploy.close()` | 清除当前工作流 | 无参数。完成在途操作后调用 | `Promise<void>`。已经开始的操作各自完成 | `await deploy.close()` |

`deploy.config` 是独立的配置快照。修改嵌套的端口或服务参数不会改变当前部署目标，切换目标请用新配置调用 `deploy.init()`。

#### 场景：在不连接服务器时核对 SDK 目标

下面为订单项目校验仅打离线包需要的目标。来自配置向导的 `input` 可作为待验证的对象传入。Docker 初始化此例无需 SSH。配置了真实云账号的 `init()` 可访问对应平台。

```ts
import { DeployConfigSchema, deploy } from '@h-ai/deploy'

export async function inspectTarget(input: unknown) {
  // 应用完整配置的默认值。字段无效时返回 Zod 的问题描述。
  const parsed = DeployConfigSchema.safeParse(input)
  if (!parsed.success)
    return { issues: parsed.error.issues.map(issue => issue.path.join('.')) }
  // 用解析后的配置准备工作流，检测初始化失败。
  const initialized = await deploy.init(parsed.data)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // 读取当前状态与目标类型，供接入程序核对。
    return { initialized: deploy.isInitialized, provider: deploy.config?.provider.type }
  }
  finally {
    // 清除本例的工作流，close 没有业务返回值。
    await deploy.close()
  }
}
```

传入 HTTP 离线包的配置时返回 `{ initialized: true, provider: 'docker-ssh' }`。生产代码从可信配置读取实际连接。 [HTTP 离线包配置](../configuration/deploy.md#offline-http)

<a id="delivery"></a>

### 计划、打包和发布已有制品

Docker 目标使用 CLI `image` 制品，Vercel 目标使用版本为 `3` 的 `.vercel/output`。此处的 SDK 计划和发布以已构建产物为输入。需一步完成镜像构建和发布时使用 CLI `hai deploy --build`，CLI 用本次新回执确定批次。 [CLI 构建与发布选项](cli.md#deployments)

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.createDeploymentPlan(appDir, input, options?)` | 只读核对服务范围、目标、产物和基线 | `appDir` 为服务目录，`input` 为目标配置。`options` 可选用下表中的环境、产物和范围，另可指定 `inspectRemote`（默认 `false`） | `Promise<HaiResult<…>>`，计划含路径和变量名，隐藏变量值。远端核对失败报告基线 `unavailable` | `await deploy.createDeploymentPlan(appDir, input, { artifactDir })` |
| `deploy.deployApp(appDir, options?)` | 准备所需中间件，然后交付 Docker 包或上传 Vercel 产物 | 先 `init`。`appDir` 为服务目录。`options` 见下表 | `Promise<HaiResult<DeployResult>>`。成功状态为 `ready`、`packaged` 或 `building`，未初始化或发布失败返回错误 | `await deploy.deployApp(appDir, { artifactDir, bundleOnly: true })` |

##### SDK 发布选项

| 字段 | 默认值与适用条件 | 用途 |
| --- | --- | --- |
| `environment`、`envDir` | 使用初始化配置的模式和自动发现的目录 | 覆盖本次模式或环境文件目录。模式显式时要求模式文件存在 |
| `artifactDir` | Docker 省略时从工程 `.hai/build/docker/latest` 选择批次 | 用已验证的镜像批次目录作为输入 |
| `selectedServices` | 完整产物默认选择适用的全部服务。部分产物默认选其镜像角色 | Docker 按服务名选择非空的范围，例如 `['web']`。增量需要已成功的完整发布基线 |
| `serviceModes` | 每项 `default`、`custom` 或 `keep`，缺省 `default` | 可按变量前缀或服务名设置。前缀优先。未选服务或跳过处理中间件时保留原连接 |
| `skipMiddleware` | `false` | 跳过中间件开通与选择，应用仍须能连接其依赖 |
| `runtime` | `auto`，也可用 `docker`、`podman` | 控制操作机准备依赖镜像的引擎。服务器引擎由 `provider.remote.runtime` 设置 |
| `imageSource`、`proxy` | 官方镜像源、继承代理 | 准备缺失的依赖镜像时使用。具体值见[下载设置](#download-settings) |
| `bundleOnly` | `false`，仅适用于 Docker | 只交付本地包，不连接目标 SSH |
| `output` | 默认生成带项目、部署 ID 和版本的 `.tar.gz` | 指定 Docker 归档位置和名称，支持 `.tar` 或 `.tar.gz`。返回值给出最终路径。重名交付目录会报错 |
| `onProgress` | 可省略 | 回调按流程接收 `packaging`、`preflight`、`images`、`dependencies`、`start`、`https`、`health`、`complete` 中达到的阶段。回调收到过的阶段用于进度展示，终态由结果确认 |

<a id="detailed-workflow"></a>
<a id="read-only-plan"></a>
<a id="只读部署计划"></a>

#### 场景：核对只读部署计划

为订单服务准备完整镜像批次和 `.env.test`。计划复用执行端的制品校验、所选服务和卷定义。逻辑卷清单展示完整拓扑的声明，包括仍使用的旧卷。

```sh
mkdir -p .hai
hai build --target image --json > .hai/orders-build.json &&
  artifact_dir=$(node -p "require('./.hai/orders-build.json').artifactDir") &&
  hai deploy --env test --plan --artifact-dir "$artifact_dir"
```

在工程根用项目安装的 `hai` 运行这些命令，也可用 `pnpm exec hai`。先确认 `projectName` 为 `orders-test`，再核对 `serviceDir`、`artifact.buildId`、`selected` 和 `retained`。查看远端基线时，在已有 SSH 配置的同一计划命令加 `--inspect-remote`。默认只执行本地核对。远端核对开启后，通过 SSH 读取 `current` 和成功发布的 Compose 定义。执行增量时会再次核对基线。 [计划字段](../data/deploy.md#scan-plan-records)

<a id="offline-delivery"></a>

#### 场景：给隔离主机制作离线包

本例在构建机使用已有完整制品。在操作机准备打包所需的引擎和镜像，在目标 Linux 准备运行引擎并预留公开端口 `8080`。图中准备制品和归档由发起方完成，导入和核对由目标端脚本执行。计划使用已经存在的构建产物。

![Docker 部署流程，计划、准备交付包、启动与验证，失败时检查恢复结果](../images/function-deploy-delivery.svg)

```ts
import { deploy } from '@h-ai/deploy'

export async function packageOrders(appDir: string, artifactDir: string, output: string) {
  // 以 HTTP 8080 为目标初始化。这个离线目标可以省略 SSH。
  const initialized = await deploy.init({
    environment: 'test',
    provider: { type: 'docker-ssh', expose: { hostPort: 8080 } },
  })
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // 校验 test 的构建批次并生成归档，失败时停止交付。
    const packaged = await deploy.deployApp(appDir, { artifactDir, bundleOnly: true, output })
    if (!packaged.success)
      throw new Error(packaged.error.message, { cause: packaged.error })
    if (packaged.data.status !== 'packaged' || !packaged.data.bundlePath)
      throw new Error('Expected a deployment bundle')
    return { id: packaged.data.deploymentId, path: packaged.data.bundlePath }
  }
  finally {
    // 关闭本次使用的已初始化工作流。
    await deploy.close()
  }
}
```

调用时将上一个场景回执里的 `artifactDir` 和本地输出名（如 `.hai/orders-test.tar`）传入。成功时按返回路径转交整份目录。两机连通时，操作者从 Linux/macOS 运行 `deploy.sh`，或在 Windows 运行 `deploy.ps1`，由脚本上传并启动。两机隔离时，经批准的介质复制交付物，按 `APPLY.txt` 在目标机应用。CLI 可用 `hai deploy --env test --yes --bundle-only --artifact-dir "$artifact_dir"` 获得同类交付物。 [离线包内容](../data/deploy.md#deployment-bundle) · [离线交付与目标要求](../configuration/delivery.md#离线交付与服务器条件)

<a id="online-delivery"></a>
<a id="失败恢复与发布后回滚"></a>

#### 场景：在线全量发布，再更新 Web

为选定模式准备主机和认证配置，在上面的计划命令核对制品后运行 `hai deploy --env test --yes --artifact-dir "$artifact_dir"`。首次安装用完整的镜像和发布范围。成功后访问返回的域名和实际应用健康路径。若只更新浏览器应用，先构建 `hai build --target image --images web --json`，再对该批次用 `--services web` 计划和发布。保持发布工程、入口布局、Web 挂载路径和既有依赖一致。有容器拓扑、TLS 模式或挂载路径变化时改用全量。

完整的 Serv 与 Web 拓扑使用同源 API 代理。代理及运行文件按本次发布定稿。应用迁移、外部数据及数据卷由其运维管理，失败恢复只恢复部署管理的配置与服务。外部 HTTP 核对失败时，服务器可能已经提交 `current`。此时按部署 ID 查询。 [运维生效与恢复](../operations/deployment.md) · [按回执核对发布](#programmatic-release-verification)

<a id="vercel-delivery"></a>

#### 场景：上传一个预构建的 Vercel 站点

先用配置好的 adapter 构建站点，准备 `.env.prod` 和私有令牌。CLI 用 `hai deploy --env prod --plan` 校验工程的预构建输出，再用 `hai deploy --env prod --yes` 交付。SDK 使用同一目标初始化后调用 `deploy.deployApp(appDir)`。`ready` 表示平台报告就绪，`building` 需要按部署 ID 继续查询。平台终态失败会保留可核对的 ID。若项目变量同步中途失败，先检查平台已保存的变量与资源再处理。 [Vercel 配置](../configuration/deploy.md#vercel-prebuilt) · [结果与状态](../data/deploy.md#deployment-results)

<a id="provisioning"></a>

### 为工程单独开通云资源

`deployApp` 按扫描结果、服务选择和 `default` 模式为本次发布计算开通范围。单独开通时由调用方提供项目名和服务范围，检查创建或复用结果。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.provisionAll(projectName, services?)` | 执行已初始化的基础设施开通器 | `projectName` 是资源命名使用的工程名。`services` 为 `ServiceType[]`，省略时执行全部已配置开通器，`[]` 不执行开通 | `Promise<HaiResult<ProvisionResult[]>>`。失败可带已处理资源及待查询资源 | `await deploy.provisionAll('orders-prod', ['db'])` |

#### 场景：为订单生产环境预开通 PostgreSQL

将需要的 Neon 凭据配置在 `services.db`，初始化后只请求数据库服务。此操作可能访问真实账号并新建资源。妥善存储成功返回的连接值，并根据资源标识查询平台状态。 [云开通器配置](../configuration/deploy.md#services)

```ts
import { type DeployConfigInput, deploy } from '@h-ai/deploy'

export async function provisionDatabase(input: DeployConfigInput) {
  // 按提供的账号初始化和认证开通器。
  const initialized = await deploy.init(input)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // 为 orders-prod 仅开通 db。失败时提取资源恢复记录供核对。
    const provisioned = await deploy.provisionAll('orders-prod', ['db'])
    if (!provisioned.success)
      return { code: provisioned.error.code, recovery: deploy.getDeployRecovery(provisioned.error) }
    // 每项结果含连接凭据，由调用方保存到私有存储。
    return { resources: provisioned.data }
  }
  finally {
    // 释放这次开通所用的工作流。
    await deploy.close()
  }
}
```

<a id="credentials"></a>

### 管理操作机的私有凭据

凭据文件属于运行命令的本机用户。项目专用秘密还可通过所选环境的私有文件传入。这些本机操作可在初始化前调用。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.credentials.getPath()` | 取得凭据文件路径 | 无参数 | `string`。位置为当前用户的 `~/.hai/credentials.yml` | `deploy.credentials.getPath()` |
| `deploy.credentials.load()` | 将可用凭据作为进程环境的默认值 | 无参数。已有进程变量和覆盖它的父配置优先 | `HaiResult<string[]>`，成功时列出文件中识别的键 | `deploy.credentials.load()` |
| `deploy.credentials.save(key, value)` | 写入一个本机凭据 | `key` 是 `HAI_DEPLOY_*` 名称，`value` 是操作者提供的字符串 | `HaiResult<void>` | `deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)` |
| `deploy.credentials.saveAll(entries)` | 将一组键合并到凭据文件 | `entries` 是 `Record<string, string>`，只接受 `HAI_DEPLOY_*` 名称 | `HaiResult<void>`。保留其余凭据 | `deploy.credentials.saveAll(entries)` |

#### 场景：保存并在下一次 CLI 调用加载部署令牌

运维程序从私有输入接收实际令牌，使用 `deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)`。成功后本机文件持久化并更新当前进程。批量轮换用 `saveAll(entries)`。POSIX 平台上的替换文件权限为 `0600`。新 CLI 进程实际交付时读取凭据，用当前项目和进程里已经提供的值优先。若读取或保存返回失败，用 `getPath()` 确认文件位置并核对权限或 YAML 格式。 [记录格式与优先级](../data/deploy.md#environment-records)

<a id="environments"></a>

### 读取、合并和保存部署环境

环境辅助函数按显式提供的目录和模式处理变量。调用方可读取 `hai.json` 中的分区或运行配置 YAML。`values` 和连接对象可含私有值，日志只选业务需要的字段。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.loadDeploymentEnvironment(options)` | 读取指定模式的变量层 | `options.environment`、`envDir` 必填。`requireFile` 默认 `true`，设为 `false` 允许模式文件缺失 | `HaiResult<DeploymentEnvironment>` | `deploy.loadDeploymentEnvironment({ environment: 'test', envDir })` |
| `deploy.mergeEnvironmentLayers(layers, prefix?)` | 按来源归并环境变量 | `layers` 是从低到高排列的变量映射。`prefix` 省略则合并所有变量，提供时选择同名键及下划线子项 | 合并后的 `Record<string, string>` | `deploy.mergeEnvironmentLayers([base, overrides], 'HAI_DB')` |
| `deploy.loadDeploymentConfig(name, path, values)` | 读取配置并展开覆盖 | 必填模块名 `name`、JSON 或 YAML 路径 `path` 与覆盖变量映射 `values`。JSON 只读取同名根分区 | `HaiResult<Record<string, unknown>>`。调用方再用目标 Schema 验证 | `deploy.loadDeploymentConfig('deploy', configPath, environment.values)` |
| `deploy.saveDeploymentEnvironment(environment, values, options?)` | 保存所选模式的变量 | 必填环境快照 `environment`、变量对象 `values`。`options` 见下表 | `HaiResult<string[]>`，成功时返回本次保存的键名 | `deploy.saveDeploymentEnvironment(environment, { HAI_DB_HOST: 'db.intranet.example' })` |
| `deploy.saveMiddlewareEnvironment(environment, options)` | 保存选择的中间件连接 | 必填环境快照与应用目录、后端及配置位置。`options` 见下表 | `HaiResult<string[]>`。完整连接替换所选模式的原连接字段 | `deploy.saveMiddlewareEnvironment(environment, { appDir, requirement, backend: 'postgresql', configuration })` |

<a id="deployment-environment-options"></a>

##### 保存选项

| 字段 | 默认值与适用条件 | 用途 |
| --- | --- | --- |
| `saveDeploymentEnvironment.options.private` | `false` | 默认分流识别出的秘密。设为 `true` 时把本次所有值写入 `.env.<mode>.local` |
| `saveDeploymentEnvironment.options.replace` | 空列表 | 在目标模式的共享与私有文件中，清除列出的整项及其下划线子项，再写本次值 |
| `saveMiddlewareEnvironment.options.appDir`、`requirement`、`backend` | 必填 | 服务目录、扫描返回的中间件需求、选择的后端 |
| `saveMiddlewareEnvironment.options.configuration`、`updates` | 可省略，云开通前可省略连接 | 完整连接对象以及一并保存的额外变量。LDAP 禁用时保留既有连接 |

保存环境变量时，后续文件写入失败会按逆序恢复已替换的环境文件和忽略规则。若恢复未完整完成，检查 `error.ext?.rollbackIncomplete`。保留的私有副本用于人工核对。`saveMiddlewareEnvironment` 还可在应用 YAML 中先补齐配置节点。处理该接口失败时同时核对 YAML 和模式环境文件。 [保存与恢复记录](../data/deploy.md#environment-records)

#### 场景：给测试环境设置已有数据库的主机名

使用订单工程的环境目录，`.env.test` 中已有其余连接参数。把主机名写入测试模式，保持认证凭据由私有配置或秘密注入提供。

```ts
import { deploy } from '@h-ai/deploy'

export function setTestDatabaseHost(envDir: string) {
  // 读取已有 .env.test 和覆盖层。文件缺失时返回失败。
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!loaded.success)
    return loaded
  // 把普通主机名写入共享层。成功数据为本次保存的键名。
  const saved = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB_HOST: 'db.intranet.example' })
  if (!saved.success)
    return saved
  return saved.data
}
```

成功返回 `['HAI_DB_HOST']`。重新加载测试环境可以核对有效主机名，再用只读计划确认应用、中间件与配置位置。已发布应用的运行环境要随相应发布更新。 [变量来源和生效时机](../configuration/deploy.md#configuration-sources)

<a id="middleware-fields"></a>

### 校验中间件的连接选择

用扫描需求定位数据库、缓存、对象存储、邮件、短信、向量库或 LDAP。向导的 `default` 使用模块默认处理和可用开通器，`custom` 使用显式连接选择，`keep` 沿用目标环境已有连接。应用可用下面的能力实现同样的表单检查。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `DEPLOY_MIDDLEWARE` | 查询各服务后端及其字段 | 以 `db`、`cache`、`storage`、`email`、`sms`、`vecdb`、`ldap` 索引目录 | `Record<ServiceType, MiddlewareBackend[]>`，含字段、可用开通器和容器支持情况 | `DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')` |
| `deploy.describeMiddlewareBackend(backend)` | 取得后端用途文案 | 目录条目或含 `purpose` 的对象 | 当前语言的用途说明 | `deploy.describeMiddlewareBackend(backend)` |
| `deploy.canKeepMiddleware(requirement, backend, environment)` | 确认所选模式可以保留该后端 | 扫描需求、目录后端和环境快照均必填 | `boolean`，根据目标模式的显式配置与所需连接值判断 | `deploy.canKeepMiddleware(requirement, backend, environment)` |
| `deploy.validateMiddlewareField(options)` | 检查字段输入 | 字面字符串 `value`、字段定义 `field` 与后端名 `backend` | `boolean` | `deploy.validateMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |
| `deploy.parseMiddlewareField(options)` | 将表单输入转换为配置值 | 同校验项，可选 `managed`（默认 `false`） | `HaiResult<unknown>`，按字段类型转换，允许的空输入为 `undefined` | `deploy.parseMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |

<a id="middleware-field-options"></a>

##### 字段定义

`MiddlewareField` 以 `name` 标识字段。`defaultValue` 是表单可用的字面默认值，`required`、`secret`、`managed` 分别表示必填、私有、由目标定稿。`kind` 取 `port`、`boolean`、`number` 或 `url`。端口范围为 1–65535，数值字段可声明 `minimum` 和 `maximum`。解析时 `managed: true` 允许托管秘密尚未生成。保留连接时，后端与所需公开字段由选中模式明确声明，秘密值可来自合并环境。

#### 场景：解析 PostgreSQL 的连接端口

读取目录里的 PostgreSQL 设置，根据操作者输入检查端口。用 `5432` 时得到数值 `5432`，用 `70000` 时得到带字段诊断的失败结果。连接其他字段时继续按目录定义解析。

```ts
import { DEPLOY_MIDDLEWARE, deploy } from '@h-ai/deploy'

export function parsePostgresPort(value: string) {
  // 取 PostgreSQL 连接表单声明的端口约束。
  const backend = DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')
  const field = backend?.fields.find(item => item.name === 'port')
  if (!backend || !field)
    throw new Error('PostgreSQL port field is unavailable')
  // 按实际后端解析字面输入。端口超出范围时保留字段错误。
  const parsed = deploy.parseMiddlewareField({ value, field, backend: backend.backend })
  if (!parsed.success)
    return parsed
  return parsed.data
}
```

<a id="download-settings"></a>

### 为镜像准备选择下载源和代理

这里的设置用于操作机准备镜像时的子进程。容器引擎使用它自己的拉取和代理设置。CLI 的项目默认值和临时标志由 CLI 解析后传入。 [CLI 下载设置](../configuration/cli.md#download-settings)

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.resolveImageReference(reference, source?)` | 把镜像引用换成指定源的拉取引用 | `reference` 为原引用。`source.type` 可为 `official`（缺省）、`cn` 或 `custom` | `string`。输入无效或缺少所需映射时抛出 `Error` | `deploy.resolveImageReference('nginx:1.28', source)` |
| `deploy.resolveDownloadProxy(config?)` | 生成下载子进程的代理变量 | `config.mode` 可为 `inherit`（缺省）、`system`、`custom` 或 `none` | `Record<string, string>`，包含大小写代理变量。配置无效或系统代理不可用时抛出 `Error` | `deploy.resolveDownloadProxy({ mode: 'none' })` |

镜像名填写单个引用，如 `nginx:1.28`。原始引用和镜像站映射结果都不能以 `-` 开头，不能包含空白或空路径段。打包时，即使镜像已经缓存在本机，框架也会在查询缓存前检查原始引用。

`cn` 为 Docker Hub 与 GHCR 提供预置映射。`custom` 的 `registries` 键为原仓库主机，值为允许的 HTTPS 镜像主机及可选路径。`inherit` 优先大写变量，`system` 读取 Windows 或 macOS 静态代理，`custom` 要求 `url` 为无认证的 HTTP(S) 代理地址，`none` 清空代理变量。可选 `bypass` 为逗号分隔的例外，`none` 模式不使用它。

#### 场景：只为本次打包使用内网镜像站并直连

```ts
import { deploy } from '@h-ai/deploy'

// Docker Hub 的官方镜像加上 library 路径，再映射到内网镜像站。
const image = deploy.resolveImageReference('nginx:1.28', {
  type: 'custom',
  registries: { 'docker.io': 'mirror.example.com/docker.io' },
})
// 给直接联网的下载子进程提供清空后的代理变量。
const environment = deploy.resolveDownloadProxy({ mode: 'none' })
process.stdout.write(JSON.stringify({ image, noProxy: environment.NO_PROXY }) + '\n')
```

该示例输出 `mirror.example.com/docker.io/library/nginx:1.28` 和空的 `noProxy`。用构建网络实际可达的镜像站替换示例主机，将解析结果交给下载命令或把源选项直接传给 `deployApp`。

<a id="artifacts-recovery"></a>

### 检查制品摘要和失败信息

构建清单和实际 tar 分开验证。业务失败通过 `HaiResult` 返回。判断 `success` 后取 `error.code` 和 `error.message`，需要进一步处理时读取安全的恢复记录。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `DeploymentArtifactSchema.safeParse(input)` | 校验镜像清单数据 | 候选清单对象 | Zod 结果。成功表示结构有效 | `DeploymentArtifactSchema.safeParse(manifest)` |
| `deploy.artifactChecksum(file, signal?)` | 流式计算文件的 SHA-256 | 本地文件路径，可选 `AbortSignal` | `Promise<string>`。读取失败或取消时抛出错误 | `await deploy.artifactChecksum(bundlePath)` |
| `deploy.readDeploymentArtifact(directory, signal?)` | 验证清单和相邻镜像 tar | 批次目录，可选 `AbortSignal` | `Promise<DeploymentArtifact>`。缺文件、非法清单、镜像摘要不符等情况会抛错 | `await deploy.readDeploymentArtifact(artifactDir)` |
| `HaiDeployError` | 按稳定错误码识别失败阶段 | 公开错误定义，如 `CONFIG_ERROR`、`NOT_INITIALIZED`、`REMOTE_COMMAND_FAILED`、`HEALTH_CHECK_FAILED` | 每项提供 `code` 等定义字段 | `error.code === HaiDeployError.CONFIG_ERROR.code` |
| `deploy.getDeployCommandState(error)` | 从错误提取本地、远端命令状态 | 失败分支的 `HaiError` | `DeployCommandState` 或 `undefined` | `deploy.getDeployCommandState(result.error)` |
| `deploy.getDeployRecovery(error)` | 从错误提取开通和发布的恢复信息 | 失败分支的 `HaiError` | `DeployRecoveryInfo` 或 `undefined` | `deploy.getDeployRecovery(result.error)` |

#### 场景：交接前重新核对镜像批次

从构建回执取 `artifactDir`，调用 `await deploy.readDeploymentArtifact(artifactDir)`，确认返回的 `buildId` 和应用角色与交付单一致。读取或摘要失败时停止交接，回到具体制品来源。档案入库后可用 `artifactChecksum(file)` 复核原归档的摘要。

命令失败时从结果读取命令状态。若本地进程退出而远端为 `unknown`，先按 `resultFile` 和原部署 ID 查询。若服务器记录已完成而公开探测失败，按入口检查 DNS、端口和实际健康路径。平台开通错误中出现 `unknown` 资源时按标识查询是否已存在。 [中断与终态记录](../data/deploy.md#execution-state)

<a id="programmatic-release-verification"></a>

### 按回执分步执行和核对发布

自动化将构建、打包、传输和后续核对拆开时，先从可信工程校验构建回执，再持久化包和目标。目标须为 Docker SSH，固定选择 Docker 或 Podman，使用预录主机指纹的绝对 `knownHostsFile`，启用严格校验。密钥认证时传绝对 `identityFile`。执行端使用约定的指纹核对主机身份。打开连接前持久化目标、发布 ID、包和镜像的绝对路径与摘要，核对进程使用同一份记录。 [回执、归档与结果字段](../data/deploy.md#artifact-manifest)

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `deploy.buildReceipt(projectDir, projectName, manifest)` | 构造 CLI 镜像构建同格式的回执 | 工程目录、工程根包名和完整清单对象，均必填 | `HaiResult<BuildReceipt>`，成功时返回按工程计算的绝对路径和清单 | `deploy.buildReceipt(projectDir, 'orders', manifest)` |
| `deploy.verifyBuildReceipt(stdout, expected)` | 核对 CLI 单行回执与磁盘制品 | `stdout` 为镜像构建的 JSON 回执原文。`expected` 从可信工程和构建请求获得 | `Promise<HaiResult<BuildReceipt>>`。校验路径、来源约束、清单和镜像摘要 | `await deploy.verifyBuildReceipt(stdout, expected)` |
| `deploy.executeBundle(input, options?)` | 校验并上传已登记的包，由目标执行一次 | `input` 为 `DeployBundleExecution`。`options.signal` 可用于取消本地工作 | `Promise<HaiResult<{ deploymentId: string }>>`。SSH 中断时根据原 ID 核对 | `await deploy.executeBundle(input, { signal })` |
| `deploy.verifyDeployment(input, options?)` | 按部署编号只读核对目标、入口及运行镜像 | `input` 为 `DeployReleaseVerification`。`options.signal` 可用于取消查询 | `Promise<HaiResult<DeployReleaseVerificationResult>>`。结果含 `pending_verify`、`failed`、`succeeded` 或 `restored` | `await deploy.verifyDeployment(input, { signal })` |

##### 回执与发布输入

| 输入 | 必填、默认值与用途 |
| --- | --- |
| `BuildReceiptExpectation.projectDir`、`projectName` | 必填。可信工程根的绝对路径与工程包名 |
| `BuildReceiptExpectation.appVersion`、`sourceCommit`、`cleanSource`、`platform`、`imageRoles`、`complete` | 可选的版本、提交、工作树状态、平台、精确镜像角色集合与全量要求。省略时不加对应限制 |
| `BuildReceiptExpectation.signal`、`onIdentified` | 可取消。可在回执路径和基本身份校验后登记本次产物，回调返回 `false` 时拒绝该回执。实际文件校验随后进行 |
| `DeployBundleExecution.deploymentId`、`bundlePath`、`bundleSha256`、`target` | 必填。打包返回的部署编号、已保存私有归档的绝对路径及 SHA-256、含 `projectName` 与已解析 `provider` 的固定目标 |
| `DeployReleaseVerification.target`、`release`、`previous` | 固定目标和本次冻结记录必填。更新时可提供前次发布的冻结记录用来确认恢复。每份记录均有 `deploymentId` 和 `images`，每镜像给出 `role`、`reference`、`archivePath`、`archiveSha256` |
| `DeployReleaseVerification.healthUrl`、`caFile`、`prepareImages` | 必填 `healthUrl` 与登记的公开入口同源，包含真实健康路径，不能带凭据、查询或片段。可选 `caFile` 是 HTTPS 自有 CA 的绝对路径。可选回调根据实际待核对的 ID 准备私有镜像归档 |

#### 场景：启动后按同一个部署 ID 核对

订单发布编排先用 `hai build --target image --json` 得到回执，执行上文的离线打包并用 `artifactChecksum(bundlePath)` 保存私有归档摘要。此处打包时提供固定引擎和 SSH 目标，以便包内清单与执行记录一致。调用方在自己的私有存储中持久化下图输入，然后由执行和核对步骤读取。目标脚本用文件锁保护发布和恢复，成功后由调用方独立核对公开入口。

![编排端保存发布输入，目标机在锁内执行并写结果，核对端按同一部署 ID 查询并检查入口与镜像](../images/function-deploy-release-verification.svg)

```ts
import type { DeployBundleExecution, DeployReleaseVerification } from '@h-ai/deploy'
import { join } from 'node:path'
import { deploy } from '@h-ai/deploy'

export async function freezeImages(stdout: string, projectDir: string, deploymentId: string) {
  // 回执必须来自 orders 的完整 Linux 后端构建，摘要校验成功才登记路径。
  const verified = await deploy.verifyBuildReceipt(stdout, {
    projectDir,
    projectName: 'orders',
    complete: true,
    imageRoles: ['serv'],
    platform: 'linux/amd64',
  })
  if (!verified.success)
    throw new Error(verified.error.message, { cause: verified.error })
  return {
    deploymentId,
    images: verified.data.manifest.images.map(image => ({
      role: image.name,
      reference: image.imageRef,
      archivePath: join(verified.data.artifactDir, image.file),
      archiveSha256: image.sha256,
    })),
  }
}

export async function launchPersistedBundle(input: DeployBundleExecution, signal?: AbortSignal) {
  // 上传已登记的归档。SSH 失败时保存原 ID 和经过校验的命令状态。
  const launched = await deploy.executeBundle(input, { signal })
  if (!launched.success) {
    const state = deploy.getDeployCommandState(launched.error)
    return { deploymentId: input.deploymentId, errorCode: launched.error.code, state }
  }
  return { deploymentId: launched.data.deploymentId }
}

export async function checkPersistedRelease(input: DeployReleaseVerification, signal?: AbortSignal) {
  // 用同一 ID 核对服务器终态、公开健康入口与容器镜像。无效输入返回错误。
  const checked = await deploy.verifyDeployment(input, { signal })
  if (!checked.success)
    throw new Error(checked.error.message, { cause: checked.error })
  return checked.data
}
```

把 `freezeImages` 的结果作为 `release` 保存。第一次查询可能返回 `pending_verify`，保留原编号并继续只读核对。同一部署 ID 已被执行登记时，目标拒绝重复应用。`succeeded` 的 `proof` 对应这次发布，`restored` 的 `proof` 对应提供的前一发布。执行或核对端取消时保留记录，便于由其他进程继续查询。完整核验后，按业务留存要求清理临时归档和日志，保护仍被当前发布、恢复和挂载引用的文件。 [独立核对结果](../data/deploy.md#verification-result)
