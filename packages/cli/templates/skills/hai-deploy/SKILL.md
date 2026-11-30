---

name: hai-deploy
description: "构建并发布或交付已有镜像：完整离线包、按服务更新、SSH 密钥/密码与跨平台手工部署、失败恢复；也支持 Vercel prebuilt。"
---

# hai-deploy

交付角色统一为 `serv`（独立 API 后端）、`web`（静态或 SSR 浏览器站点）、`app`（Android/iOS 手机安装包）、`desktop`（桌面安装包）。Fullstack 容器为 serv + 可选 web，API 为 serv，admin/website/h5/mobile-app 的浏览器镜像为 web；原生 app/desktop 不作为服务器 Compose 服务。`--images` 与 `--services` 使用 serv/web，`--target app` 与 `--target desktop` 生成原生包。API workspace 的服务目录为 `apps/<项目>-serv`。镜像与容器共用工程根 `package.json.name` 的归一化身份（去 scope、转小写、非法字符合并为连字符）；名称缺失或无效时报错，不回退目录名。镜像为 `localhost/hai-<项目>-<角色>:<buildId>`，容器为 `hai-<项目>-<环境>-<角色>`，镜像可跨环境复用。

## 能力契约

| 项目 | 契约 |
| --- | --- |
| 能力 | 配置环境与中间件，交付完整离线包或发布选中服务 |
| 适用场景 | 一体化构建发布、独立打包、隔离网络手工部署、增量更新与故障排查 |
| 输入 | package.json、hai.json、运行依赖锁文件、目标环境、已有制品或明确构建要求 |
| 输出 | 含 tar、清单、配置和跨平台入口的单一交付目录与分步结果，或经过 HTTP 检查的部署结果 |
| 限制 | SDK 只消费产物；CLI --build 显式先构建。首次安装必须完整交付，packaged 不代表服务器 ready。云资源需要外网。 |

Vercel API/文件上传只请求官方入口，拒绝重定向，每次请求和完整 JSON 读取共用 30 秒期限；超时先查询平台实际状态，不无条件重复发布。此期限没有配置开关。写入云资源前检查预构建制品，平台报告环境变量部分失败时停止发布。云开通替换整段连接时，先检查项目是否存在会覆盖新连接的历史变量名，发现冲突时返回失败。Vercel 的失败或取消返回失败，仍在构建时保留平台部署 ID 并显示进行中。

--plan 和 --inspect-remote 从 CLI 完整透传，只读失败不得退回部署。target.runtime 只表示远端配置。

## 操作流程

部署和恢复涉及配置项、核心流程或数据表、缓存结构变更时，实施前按 [hai-change-plan](../hai-change-plan/SKILL.md) 取得具体方案的人工确认。命令的 `--yes` 参数只控制交互，人工确认仍须来自用户。

全量和增量部署都须在变更服务前核对实际卷及后端家族。已有卷须匹配 `persistent-backends`，缺少记录或活动卷时停止部署，先恢复核验过的备份。服务启动前写入账本，移除服务、首次安装失败和恢复都会保留。账本与 `managed-secrets.env`、数据卷成套备份。`previous-state-backends` 用于恢复前重新验证原绑定。

部署目标须使用固定的 SSH 用户、本机引擎和存储。普通 Docker 使用 `default` context，本机 Podman 可由普通用户运行。Rootless Docker 在 `remote` 指定 `runtime: docker` 与 `dockerMode: rootless`，由同一个非 root 用户启动引擎并写入 `baseDir`。部署及核对固定使用该用户的 `$XDG_RUNTIME_DIR/docker.sock`（变量未设置时取 `/run/user/<uid>/docker.sock`）。生产明确选择 `remote.runtime`。有意更换服务、服务器或存储时单独安排数据迁移。构建打包使用操作机所选引擎。

排错与交付按[沟通与同步维护](../hai-app-create/collaboration.md)先说明实际影响、恢复步骤和验证边界，再附脱敏错误码/traceId/日志；配置、使用文档和截图随实际部署流程同步。

1. 读取项目 scripts、images/ 中的 Dockerfile、项目根 hai.json 的 build/deploy 与服务目录运行配置。构建与部署属于整个项目；服务目录只用于扫描运行依赖。创建默认带开发期部署工具；用户明确 --no-deploy 时不生成部署入口。构建细节见 [hai-build](../hai-build/SKILL.md)。
2. 选择环境，验证 .env.<mode> 存在，再处理部署目标与必要中间件。SSH 支持 key/agent 或 password，缺项按说明补齐，有效完整配置直接复用；--bundle-only 在构建和中间件配置后、打包前最后询问是否添加或修改 SSH 信息，保存并用于本次和后续 target；--yes 或跳过时复用已有配置。新私有参数写 .env.<mode>.local，共享 .env.local 保留本机私有值；私钥仅引用路径，密码隐藏输入并保留原值。Core、Node/Vite 和部署统一加载模式私有层，按来源先父后细项。优先级与认证边界见 [middleware.md](middleware.md)。
3. 先校验所选制品、版本、服务和SHA-256。--build只构建所选应用镜像；不带它时缺产物明确失败，不隐式补构建。制品使用格式 5，记录 `webBasePath`（域名根目录为空字符串）、appVersion、buildId、partial、hasWeb、镜像归档及显式配置的servContainerPort/webContainerPort，部分构建也保留未选镜像端口，缺省使用部署默认值。网站目录由构建进程PUBLIC_BASE_PATH确定，所有部分构建须保持一致；目录变化必须全量，健康与恢复按制品记录处理。具体步骤见[网站挂载目录](../hai-build/paths.md)。同一应用版本可重建，镜像引用区分实际内容；禁止latest与无版本镜像。
4. 完整包自动导出实际自建中间件镜像并去重；只更新 Web 不重新打包 API/中间件。打包机需容器引擎导出中间件，服务器仅 load，禁止 pull/build。外部连接及云开通不能伪称为离线自包含服务。
5. --services 使用目标服务器最后成功状态为基线，检查端口/拓扑及未选依赖，保留未选配置、凭据、网络和卷。脚本先按项目/服务标签仅删除选中旧容器（保留卷），再 up -d --no-deps --no-build --pull never --no-recreate 创建新容器并保留其他容器；先等待选中中间件健康，再启动 serv/Web，失败恢复同序，避免 Compose Provider 连带重建反向依赖，禁止整个项目 down。S3 可选 createBucket 在 storage.init 中检查并创建缺失桶，自建 S3 注入 HAI_STORAGE_CREATEBUCKET=true；仅更新 storage 无须应用镜像，新桶在下次应用初始化时创建。Compose 网络统一 hai-app，序列化不使用 YAML 锚点。
6. 每次交付只生成工程根 .hai/deploy/<环境>/bundle-<项目>-<部署ID>-<版本>/ 一个目录，外层仅含 tar、deploy.sh、deploy.ps1、deploy-target.json、read-target.awk、deploy-local.sh 和 README.txt；Compose、运行环境、web.conf 和 manifest 仅在 tar 内，README 记录部署 ID。--output release.tar 生成同目录的 release-<版本>/release-<版本>.tar，不能覆盖已有交付。--bundle-only 不连接 SSH，生成带逐项说明的 deploy-target.json，只引用 passwordEnv 而不含 SSH 密码值；修改 target 仅影响本包。Windows PowerShell 5+ deploy.ps1、Linux/macOS deploy.sh 读取该文件，上传并自动解包部署；隔离服务器复制整个目录后执行 sh deploy-local.sh，自动解包再执行 apply.sh。只复制归档时，解压后阅读同目录的 `APPLY.txt`，在该目录执行 `sh ./apply.sh`。脚本不依赖源码、Node 或 pnpm；本机运行 deploy.sh 需 sh、awk、ssh、scp、mktemp 及 sha256sum 或 shasum。Windows 使用 Get-FileHash。各 SSH 上传入口独占远端暂存目录，解包前校验传输的 SHA-256。manifest.partial/selectedServices 固化模式：完整构建且无 --services 为全量；部分构建或显式 --services 为增量，必须匹配服务器成功基线。
7. 工具预检、基线、上传、校验、镜像导入、服务更新和 HTTP 检查分别报告。失败返回非零退出码，结果文件保留失败阶段；只有检查成功才更新服务器 current。显式关闭 HTTP 健康端点时，仍检查已启动应用的容器状态。已有部署失败尝试恢复所选服务的旧容器和配置，并按旧发布端口/路径验证容器和 HTTP；result 的 recoveryStatus 为 not-needed/passed/failed/stopped。数据卷保留，已写业务数据和不兼容 Schema 迁移不回退。恢复验证失败不能表述为已回滚成功。禁止把本地打包记录当服务器成功状态。
8. 部署及恢复全程用 Linux flock 持有固定 `.deploy.lock`；不得删除/替换文件或按时间抢锁。父进程强杀后，继承 FD 的活跃子命令仍持锁；所有持有进程退出或重启后自动释放。强杀/断电不执行恢复 trap，缺结果文件须人工核对容器、镜像和 current 后用新包恢复，锁释放不代表副作用已回退。

成功后手工回退使用**当前 CLI**、旧应用 build 制品和匹配配置，省略 `--build`、`--services` 生成新全量 ID；离线也须重新打包，不能运行旧 bundle 或旧工具绕过账本。旧制品通常只保留 serv/web 镜像，中间件仍按当前 CLI 固定版本规划，不承诺精确回退全部中间件版本、DDL 或业务数据。确认主版本、Schema、拓扑和数据兼容并准备备份，再发布和验证。

`hai.json` 的 `deploy.container.compose.services` 支持给 `serv`、`web` 分别配置 `extra_hosts`，写主机名到 IPv4/IPv6 的映射。沿用环境插值、`--plan` 和离线归档校验，已有成功基线时可复用镜像制品只更新对应角色。恢复读取上次成功的 Compose 快照。

## 公开 HTTPS 入口

已有网关时，设置 `expose.hostAddress`、`hostPort`、`publicUrl`。例如 `127.0.0.1:18070` 接收网关转发，用户访问 `https://app.example.com`。目标脚本查内部健康，CLI 和 SDK 使用公开地址验收。由网关配证书并覆盖转发头，在 `trustedEdgeProxies` 填部署侧看到的可信来源。更换入口用全量包。

由 Hai 管理证书时配置 `deploy.provider.expose.https`。外部 HTTPS 与 Hai 管理证书二选一，两者都省略时使用 HTTP。files指定domain、certificateFile、privateKeyFile（相对工程根），校验域名/期限/密钥并复制到私有包。letsencrypt指定domain、email、acceptTerms:true，HTTP hostPort必须80，公网DNS、80入站及CA出站须可达。固定版本官方Certbot申请并每12小时检查续期，Nginx自动重载。仅单域名HTTP-01，无DNS/通配符。HTTPS默认443、redirectHttp默认true；--yes复用配置。启停或改模式/域名/端口/本地证书需全量。状态在服务器https/acme及按域名隔离的https/certificates目录，需备份；续期失败保留旧证书并须及时处理，隔离目标用已有证书。打包/plan不申请证书。

files 只接收末级无软链接或硬链接的普通 PEM 文件，每份最多 1 MiB，父目录仍须可信。Certbot `live/` 软链需安全复制为受控目录中的普通文件，或使用框架 `letsencrypt` 模式。

默认.tar.gz，显式--output release.tar为未压缩，README仅外层。镜像从解包目录导入，release只留配置/恢复状态；成功后清理本次incoming，失败保留诊断。中间件归档按镜像内容ID缓存且复用前验摘要。

Serv 生产登录的刷新 Cookie 默认带 `Secure`。受控内网或 VPN 的 HTTP 部署可在所选 `.env.prod.local` 配置 `HAI_SERV_REFRESH_COOKIE_SECURE=false` 和实际 `HAI_SERV_CORS_ORIGIN`，再重新部署后端。仅在工程使用 Serv 且已交付 `hai-serv` 时读取该技能 `reference.md` 的“Cookie 规格”；Kit 应用按自己的 `hai-kit` 认证契约处理，不加载未交付的 Serv 技能。

## 后端运行配置重载

SvelteKit SSR 的 HTTP/HTTPS 部署均通过独立 `gateway`，SSR 容器不映射公开端口。网关覆盖 Host 与标准转发头；Compose 固定 adapter-node 的协议/主机/客户端地址信任，业务 `.env.runtime` 不能覆盖。adapter-node 6 不再读取运行期 `ORIGIN`，旧直接公开 SSR 的部署必须重新生成全量交付包；源应用默认不固定 `paths.origin`，保持镜像跨环境复用。

外层 TLS 终止时，受管 Web 代理和独立 gateway 只接受 `trustedEdgeProxies` 白名单真实对端的单值 `http` / `https` 协议；外层必须覆盖 Host/XFF/协议头。未授权来源或组合值使用 gateway 自身协议，不直接透传外部 Forwarded、主机/端口转发值。

交付 README 仅列初始账号变量名及所选环境文件或 `process.env` 来源，不打印密码。Fullstack 初始密码在创建工程时生成，部署带入已有值；已有账号不因环境变量变更重置密码或恢复旧职责，自定义应用以实际引导逻辑为准。

独立读取的核心环境、职责账号初始密码和传输密钥环保留进程语义，不能仅按前缀判定已失效；Node 启动参数及私有代理标记由部署装配提供，不在运行文件重复保留无效项。

生成端优先写细项，数组保留 JSON；手写 JSON 允许兜底，放在对应模块细项之前。同源细项覆盖 JSON，动态字典、JSON 文本和显式空对象保留原义；整体替换展开时以最上层 `{}` 标记阻止旧 YAML 字段恢复。容器路径只写交付配置，不反写工程源环境。

Node 后端（Serv / SvelteKit SSR）每次启动读取服务器 `<部署目录>/config/.env.runtime`。应用配置与托管连接在此合并，修改 `HAI_STORAGE_PUBLICENDPOINT` 等细项后重启对应后端即可；同一来源的细项覆盖父 JSON。配置目录只读挂载到 `/run/hai/config`，编辑器原子替换文件也会被下一次启动读取。私有代理标记和 Node 启动参数由部署装配管理；静态 Web、中间件原生环境、端口/挂载、Nginx 路由与限额变更仍需部署。仅更新 Web/中间件保留当前应用配置；后端局部更新保留服务器托管连接，其余值来自新包，全量更新采用新包并按已有凭据状态定稿。手工修改先备份，长期配置同步回源环境。

运行文件固定为 `<部署目录>/config/.env.runtime`，只读挂载目录到 `/run/hai/config`。各 release 保留配置快照。单文件不超过 1 MiB，缺失、不可读、重复变量或超限阻止启动。Node 启动器按字面规则加载 dotenv，行末的 `# hai:json` 用于恢复值中的回车等转义字符，编辑时保留。同源细项覆盖 JSON，显式进程 HAI 配置优先。修改后重启、验健康和受影响业务，失败恢复备份再重启。

每个部署包的外层 `README.txt` 和归档内 `APPLY.txt` 都包含文件索引、环境优先级、当前包的变量名和排障步骤。解包目录的 `config/.env.runtime` 是发布输入，部署根下的是当前运行配置，`releases/<ID>/` 下的是历史记录。外部 PostgreSQL 改密后更新项目源环境并发布后端。部署校验拒绝 URL 与分字段密码冲突，增量切换外部与随包中间件需要改用全量发布。 `HAI_SERV_REFRESH_COOKIE_SECURE` 独立于 `HAI_SERV` 父配置，容器部署接受 `true`、`false` 或空值。

部署归档顶层包含 `apply.sh`、`APPLY.txt`、`manifest.json`、`config/`、`images/` 和 `.hai/`。`config/.env.runtime` 是唯一应用环境文件；`manifest.json.metadata` 集中保存依赖、布局、健康路径、镜像列表、受管绑定等非敏感元数据。`.hai/compose.json` 是完整服务快照；局部更新在服务边界替换并保留未选服务，不串联历史 Compose 文件。`.hai/` 还存原生环境、加载器、Nginx/TLS、策略和校验和，秘密不写入 manifest。辅助脚本合入 `apply.sh`。失败时先恢复原应用配置再恢复服务，凭据、后端账本和数据卷继续保护。部署归档的 `bundleFormat` 为 `2`。

目标机部署成功后，以原部署账号在实际部署根运行 `./status.sh` 查询容器状态，或运行 `./logs.sh --tail 100 -f serv` 跟随服务日志。`./start.sh` 使用本地镜像启动或恢复容器，`./stop.sh` 停止容器，`./restart.sh` 重启现有容器。五个脚本均可指定服务名，默认操作 `current` 所指发布的全部服务。启停和重启与发布共用 `.deploy.lock`，容器停止后保留数据卷。已有目标下一次成功发布时获得脚本。

## CLI

```sh
# 构建当前应用并使用本次批次发布 prod，全量部署失败时命令返回非零。
pnpm run deploy --env prod --build
# 为应用配置的容器角色构建镜像制品，构建失败返回非零。
pnpm build --target image
# 将所选构建编号对应的 artifactDir 赋给 deploy_artifact_dir，目录可从 hai build --target image --json 的输出取得。
# 复用对应制品交付 prod，制品不匹配时停止。
pnpm run deploy --env prod --artifact-dir "${deploy_artifact_dir:?请先设置所选构建的制品目录}"
# 生成 prod 离线包，不连接目标执行发布。打包失败返回非零。
pnpm run deploy --env prod --bundle-only
# 仅构建 web 角色镜像，角色不存在或构建失败时停止。
pnpm build --target image --images web
# 仅发布 web 角色。只有远端成功基线符合本次计划时才更新。
pnpm run deploy --env prod --services web
```

镜像制品统一使用格式 5，`webBasePath` 为空字符串时表示域名根目录。`primaryService` 记录主服务，`hasWeb` 记录完整 Web 拓扑。部署身份来自工程根 `package.json.name`。只有 `serv` 与 `web` 同时存在时才生成同源 API 代理。

`--build` 将本次镜像构建返回的批次直接用于交付。复用旧制品时，CLI 在选定目录后使用同一个批次完成核对和交付。向导保存目标或 HTTPS 时会替换所选环境中的 `HAI_DEPLOY_PROVIDER` 整段配置。

上传脚本先复用操作机密码；缺失或为空时直接隐藏输入并继续本次部署，输入不落盘；非交互调用明确失败且不等待。无效输入显示变量名和约束；SCP 上传期间通过 SSH 查询远端归档大小，显示已接收/总字节与百分比，成功后才显示 100%。增量部署先恢复已停止或 Compose down 的既有完整基线，复用本地镜像且不重建正在运行的容器，再检查依赖和更新选中服务；恢复失败须检查诊断，不能推进 current。

成功发布后需回退业务版本时，使用保留的旧完整制品和与其匹配的配置/私有环境备份。恢复配置后，将清单中构建编号与目标旧版本匹配的制品目录赋给 `previous_deploy_artifact_dir`，再执行 `pnpm run deploy --env prod --artifact-dir "${previous_deploy_artifact_dir:?请先设置旧完整构建的制品目录}"`。省略 --build 和 --services，以旧制品创建新的全量交付包和部署 ID，再经历锁、校验、健康验证。不要重跑已使用的旧包、手动覆盖 current 或只改镜像 tag。发布前验证数据库迁移向后兼容或准备匹配的数据备份；保留外部服务凭据与卷身份，未知状态先检查实际服务。此路径不是自动的数据恢复命令。

## 请求访问策略

Serv/SvelteKit 后端的策略快照、只读挂载、环境覆盖、代理信任和增量保留见[请求访问配置手册](https://framework.hai-infra.com/docs/configuration/request-access/)，也可读取工程交付的 `hai-core/request-access.md`；纯客户端由实际后端管理这些设置。默认快照模式通过新包更新，恢复使用原成功发布文件，不覆盖旧发布目录。需要运维文件重启加载时，先按变更方案确认流程说明启动方式和优先级变化；独立外部文件需另行备份，SDK 回滚不恢复它。

## 自建对象存储直连

签名下载误入静态网站回退或在 SSR/API 网关收到应用 404 时，Nginx 返回独立的 404 提示页。重复失败时，检查生效的 `HAI_STORAGE_PUBLICENDPOINT` 和实际代理路由，再签发新链接验证。升级已有代理规则使用完整交付包，独立静态 Web 镜像从更新后的模板重建。

S3 的内部 endpoint 与预签名 publicEndpoint 分开；后者无默认，填用户可访问的 HTTP(S) origin，不含桶名或网站目录。全栈 Web Nginx 及 SSR/API gateway 将实际桶路径原样代理至 storage，不经过 Serv，保留签名 Host/URI/query，关闭对象缓冲和签名日志。桶与网站/API 路径不能重叠；外层反向代理也须转发桶路径，不能把网站 base 加到签名 URL。跨源 CORS 在 S3 配置，私有桶保持签名授权；外部 S3 不生成本地路由，Local 不开放目录。

自建保留 bucket/region/prefix/publicEndpoint/publicUrl/operationLog。增加 gateway 或改变这些访问配置需全量基线，增量摘要不一致在更新前拒绝；选中范围不改变完整拓扑规划。应用/Storage 增量刷新保留代理 DNS，恢复使用旧发布拓扑。验证真实 S3+Nginx 大文件、Range、PUT、匿名/篡改/过期拒绝，并核对外层日志和回滚；不能用只检查生成字符串代替网络验证。

## SDK

deploy.init 后检查 HaiResult.success，deploy.deployApp 接收 artifactDir、bundleOnly、selectedServices、runtime 与 onProgress；finally 中 deploy.close。deploy.scan 和 deploy.credentials.* 不依赖 init。Vercel 只消费已有 .vercel/output，不执行源码构建，也不支持 Compose 离线/部分更新。

编排平台先用 `deploy.verifyBuildReceipt` 核对 CLI v1 回执和 v5 归档，再持久化私有包的部署 ID、路径和摘要。对同一个已登记的 SSH 目标调用 `deploy.executeBundle`，随后用 `deploy.verifyDeployment` 独立核对远端终态、运行镜像和健康入口。已断线或只有 `pending_verify` 时继续只读核对。框架校验冻结归档和实际运行容器的镜像身份。经典 Docker、Podman 与 Docker containerd 都使用 `deploy.verifyDeployment`。containerd 从实际容器的平台清单核对配置摘要。原包丢失时可重新从已登记制品准备归档。

下载源由 `--image-source official|cn|custom` 控制构建和打包中间件，`--npm-source` 只随 `--build` 作用于 Corepack/pnpm。SDK 的 DeployAppOptions.imageSource 接收 `{ type, registries? }`，proxy 接收 `{ mode, url?, bypass? }`；resolveImageReference / resolveDownloadProxy 是无 init 的解析工具。配置、优先级与代理边界见 [hai-build 下载源与代理](../hai-build/reference.md#下载源与代理)。SDK 拉取子进程会覆盖代理变量，远程引擎仍需自身设置；镜像归档保持原始标签。

内部命令工具须显式枚举 `secrets`（包括转换后的敏感字面量），成功/失败/回调均跨块脱敏；不得向日志附加原始异常 cause。捕获默认每流末尾 1 Mi 字符，结构化消费先检查截断标志；异步输出回调按序等待并保持 pipe 背压。进度每行最多解析 512 字符，超时后确认远程执行状态。详细边界见 [middleware.md](middleware.md#命令输出)。

超时或输入/输出失败会终止本地受管理 Job/进程组并等待核验。Windows 用系统 PowerShell/.NET 内嵌 Job，先挂起创建、分配成功才恢复，失败不降级裸进程。POSIX 后代须保留继承的进程组。`terminationTimeoutMs` 默认 10000、最大 60000 毫秒，核验失败返回 unknown。失败分支用 `deploy.getDeployCommandState(error)` 读取 localTermination 和 remoteExecution，CLI 分别显示。仅新连接读到完整、ID 匹配的原子结果才确认远端 finished，并给出结果路径和退出码。状态未知时，先核对 current、步骤和实际服务，再决定是否重跑发布或回滚。

终态包含 credentials/recover 等真实阶段。`remoteRecovery` 透传已匹配结果的恢复状态；passed 只证明旧容器和 HTTP 通过。服务器本地健康通过并提交 current 后，SDK 还从操作机检查公开地址；此时网络/防火墙造成失败会保留 remoteStage=complete、remoteExitCode=0，不自动撤销服务器成功部署，须核对结果和外部网络。

## 离线交付与验证

Linux 预备 Docker/Podman、支持 --pull never 的 Compose（Docker Compose v2 或 podman-compose 1.6.0 及以上）、sh、tar、sha256sum、GNU realpath（支持 -m）和 mv（支持 -T）、awk、curl、util-linux flock 及目录/容器权限，部署目录文件系统须支持 flock。完整 tar 包含全部自建中间件归档；目标架构须匹配。包中有私有配置，安全搬运，不提交 Git。离线构建额外准备基础镜像、Linux 依赖缓存、工具链与原生预编译包；Windows node_modules 不能替代。

按 [分轮验证与集中修复](../hai-app-tests/validation.md) 收集适用的 typecheck、lint、build、test、scaffold gates 和 test:deploy-gates，汇总后集中修复、再验证。实际验证无 registry 网络的首次部署、登录刷新、同版本重发、只更新 Web/API、停止/down 后增量恢复、缺密码隐藏输入、上传进度、损坏归档、缺基线、健康失败与恢复。Windows/Linux/macOS 上传入口分别执行验收；原生安装包在对应 OS 验证。测试临时工程、容器、镜像、数据和进程在 finally/teardown 清理，只清理测试拥有的资源；日志、截图和报告保留到分析和交付结束再清理。

部署前可 hai deploy --env prod --plan，只读校验真实制品和执行范围，显示工程根root、服务源码/配置目录serviceDir、项目/环境、版本/构建、配置文件及键名、保留范围、基线要求和恢复目录；不构建、不创建凭据、不连接或改变目标。远端 current 未读取标 not-inspected；不得把计划或本地打包当真实基线成功。数据库与业务数据不随 Compose 恢复回退。

需要核对目标真实基线时加 --inspect-remote（必须配合 --plan），仅 SSH 读取 current/成功发布目录，按 verified/missing/unavailable 与真实发布 ID 报告，不写目标；不能把未检查当作成功。

资源名称取实际编排规则：containers 只列显式名称，LDAP/SMTP 等由 Compose 命名的服务见 composeManagedServices；logicalVolumes 是逻辑键，不能冒充引擎卷名。核对 keep 内部连接、跳过、局部更新与云开通配置；只读计划不创建或读取中间件凭据缓存文件。
