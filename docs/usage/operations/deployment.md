# 应用部署与恢复操作指南

[发布与运维](README.md) · [构建和部署配置手册](../configuration/delivery.md)

先确认交付哪些服务、属于哪个环境、更新后怎样确认业务可用，再执行发布。配置字段、默认值、覆盖关系和生产条件集中在[部署手册](../configuration/delivery.md)，本页按操作顺序说明。

<a id="inspect-release-plan"></a>

## 先检查计划中的目标

从已配置 `hai.json` 的应用根目录执行以下两条只读命令。

```sh
pnpm run deploy --env test --plan
pnpm run deploy --env test --plan --inspect-remote
```

第一条检查本地制品、目标环境、更新和保留的服务。`root` 是工程根，`serviceDir` 是服务的源码和配置目录。第二条通过 SSH 核对远端最近一次成功发布。基线状态 `verified` 表示已确认，`not-inspected` 表示尚未查询，`missing` 表示没有基线，`unavailable` 表示无法核实。

开始发布前，按目标环境准备服务器、凭据、端口、HTTPS 和实际依赖。 [环境配置](../configuration/delivery.md#环境和秘密的来源) · [服务器条件](../configuration/delivery.md#离线交付与服务器条件)

## 区分编译、镜像和安装包

compile编译源码，`image`生成服务镜像，app/desktop生成原生包。核对根`name`/`version`和`hai.json.build`路径；serv/web是容器角色，app/desktop不是Compose服务。

```sh
pnpm build --target image
# 从构建输出复制实际路径，替换这里的示例路径。
ARTIFACT_DIR='.hai/build/docker/example-build-id'
pnpm run deploy --env test --artifact-dir "$ARTIFACT_DIR"
```

第二条实际修改目标。先在隔离环境验证，不能把打包成功当远端更新成功。

## SSH 与环境配置

按[SSH配置](../configuration/delivery.md#ssh端口中间件与云服务)检查身份、主机指纹、目标目录和暴露端口；私钥只存路径，密码走操作机私有环境/隐藏输入，target仅记录变量名。换操作系统后重新核对路径。SSH 上传使用独占暂存目录，归档通过 SHA-256 校验后才解包。操作机的 POSIX 脚本需要 mktemp 及 sha256sum 或 shasum，PowerShell 使用 Get-FileHash。目标 Linux 需提供 GNU realpath 和 mv。旧包继续使用打包时附带的脚本。

新连接与中间件私密值放`.env`.<环境>.local或Secret Manager，公开差异放`.env`.<环境>。部署来源与普通Core不同，先看[优先级](../configuration/delivery.md#环境和秘密的来源)，不要用打印完整环境排查。

排查打包或部署故障时，可在所选环境设置 `HAI_CORE_LOGGING_LEVEL=debug` 查看部署模块的诊断日志。

## 可选 HTTPS

部署可选择已有 PEM 证书和私钥（复制至发布包），或由官方 Certbot 申请、续期。首次启用和证书布局变更使用全量；`--yes` 复用保存设置。自动申请需确认条款、公网域名、80 端口和 CA 网络，隔离环境使用已有证书。详见[HTTPS 配置](../configuration/delivery.md#可选https证书)。

<a id="deliver-and-verify"></a>

## 完整包、增量包与生效检查

![构建、服务器预检、启动检查和运行配置重启](../images/deployment-lifecycle.svg)

```sh
pnpm run deploy --env test --build --bundle-only
pnpm run deploy --env test --build --services web
```

第一条生成默认 `.tar.gz` 完整交付，不连接SSH；复制整个目录，在Windows用`deploy.ps1`、Linux/`macOS`用`deploy.sh`上传，完全隔离Linux运行sh `deploy-local.sh`。第二条基于目标成功完整基线只更新web，实际修改目标。

如果只复制 `.tar.gz`，在 Linux 解压后阅读 `apply.sh` 同目录的 `APPLY.txt`，再按说明执行。[手工部署步骤](../configuration/delivery.md#只复制归档时手工部署)

容器需要内网域名映射时，在项目根的 `hai.json` 为对应镜像设置 `extra_hosts`，然后重新打包并部署该服务。已有成功基线时可以只更新该服务。[容器主机名映射配置](../configuration/delivery.md#为容器设置主机名映射)

检查manifest.partial/`selectedServices`、版本/构建ID、校验和、端口和保留范围。首次安装或拓扑改变用全量；增量不能改任意布局。已有后端不能原地换引擎复用旧卷，要独立目标和迁移。详见[全量/增量选择](../configuration/delivery.md#全量和增量怎样选择)。

成功后清理本次 incoming 归档与解包目录，release 保留恢复配置和结果，镜像由引擎保存；失败保留诊断。部署后核对`health`/ready、公开版本、登录、列表刷新和持久数据。服务器完成本地健康检查后推进 current。明确禁用 HTTP 健康端点时，仍验证应用容器在运行。操作机的公开地址复核失败时，远端可能已完成部署。先核对远端回执、防火墙、DNS 和网络。

从对外入口打开应用，先确认登录页面可用，再用当前部署环境的账号检查业务操作。下面展示生成的 Fullstack 应用启动后的登录入口：

![生成的 Fullstack 应用部署后的公开登录入口](../images/deployment-login-desktop.png)

<a id="manage-containers"></a>

## 在目标服务器管理容器

Docker 或 Podman 部署通过目标机健康检查后，`apply.sh` 会在实际部署根目录安装五个可执行脚本。已安装的环境在下一次成功发布时获得脚本。使用原部署账号运行，脚本每次从 `current` 找到当前发布的完整 Compose 快照，并核对容器存储身份。

```text
my-app-prod/
├── start.sh
├── stop.sh
├── restart.sh
├── status.sh
├── logs.sh
├── current
├── config/
└── releases/<部署ID>/
    ├── apply.sh
    ├── manifest.json
    └── .hai/compose.json
```

| 命令 | 用途 |
| --- | --- |
| `./start.sh [服务…]` | 使用本地镜像启动服务或恢复缺失的容器。保留现有容器和数据卷，随包服务的活动数据卷缺失时拒绝启动。 |
| `./stop.sh [服务…]` | 停止容器并保留容器和卷。 |
| `./restart.sh [服务…]` | 重启现有容器。 |
| `./status.sh [服务…]` | 显示运行、停止或缺失的容器。 |
| `./logs.sh [--tail N] [-f] [服务…]` | 默认查看每个容器最近 100 行日志。`--tail` 指定行数，`-f` 或 `--follow` 持续跟随。 |

省略服务名时管理当前发布的全部服务。启停和重启与发布共用 `.deploy.lock`。遇到锁竞争，等当前操作完成后重试。查看状态和跟随日志可以在发布期间运行。若发布预检提示已有同名自定义脚本，先将自定义文件移到其他位置再重新发布。

```sh
cd /opt/hai/apps/my-app-prod
./status.sh
./logs.sh --tail 50 -f serv
```

将示例路径与 `serv` 替换为实际部署根和服务名。按 `Ctrl+C` 结束日志跟随。

<a id="restart-with-config"></a>

## 修改运行配置后重启

Node 后端（Serv / SvelteKit SSR）每次启动读取服务器 `<部署目录>/config/.env.runtime`。应用配置与托管连接在此合并，修改 `HAI_STORAGE_PUBLICENDPOINT` 等细项后重启对应后端即可；同一来源的细项覆盖父 JSON。配置目录只读挂载到 `/run/hai/config`，编辑器原子替换文件也会被下一次启动读取。私有代理标记和 Node 启动参数由部署装配管理；静态 Web、中间件原生环境、端口/挂载、Nginx 路由与限额变更仍需部署。仅更新 Web/中间件保留当前应用配置；后端局部更新保留服务器托管连接，其余值来自新包，全量更新采用新包并按已有凭据状态定稿。手工修改先备份，长期配置同步回源环境。

当前文件固定为 `<部署目录>/config/.env.runtime`。修改前备份，在部署根目录运行 `./restart.sh serv` 重启 Serv。SvelteKit SSR 使用 `./restart.sh web`。重启后检查健康和受影响业务，失败时恢复文件再重启。各 release 保留配置快照。详见[运行配置](../configuration/runtime.md#部署后重启加载运行配置)。

每个部署包的外层 `README.txt` 和归档内 `APPLY.txt` 都包含文件索引、环境优先级、当前包的变量名和排障步骤。解包目录的 `config/.env.runtime` 是发布输入，部署根下的是当前运行配置，`releases/<ID>/` 下的是历史记录。外部 PostgreSQL 改密后更新项目源环境并发布后端。部署校验拒绝 URL 与分字段密码冲突，增量切换外部与随包中间件需要改用全量发布。

<a id="recover-a-release"></a>

## 凭据、数据卷与未知结果

将服务器 `managed-secrets.env`、`persistent-backends` 和数据卷成套备份。已有卷必须与账本记录的服务、卷名和后端家族匹配。记录缺失、身份冲突或活动卷丢失会停止部署，先恢复核验过的备份。

这些校验发生在 SSH 目标 Linux 服务器。生产明确选择 `remote.runtime`。启用 Rootless Docker 时再设 `remote.dockerMode: rootless`，使用部署账号自己的 Docker 用户服务。若安装新引擎使 `auto` 换到不同存储，先恢复原运行时、账号和存储再重试。更换引擎需迁移及验证数据。详见[服务器引擎身份](../configuration/delivery.md#目标服务器的引擎身份)。

失败时查result-<部署ID>.json/current/实际容器及`remoteRecovery`。passed表示旧端口和路径健康已验，failed表示恢复仍失败，unknown需新连接只读核对。固定flock不能删除/替换；强杀和断电不执行恢复trap，锁释放不证明业务回滚。

成功后回退，用**当前CLI**、旧应用制品和匹配配置生成**新全量部署ID**，不加`--build`/`--services`；不改current指针，不运行旧包或旧工具绕过保护。旧应用制品通常不包含全部中间件历史版本，重打包仍用当前CLI固定中间件，需单独核实主版本、数据格式和Schema兼容。数据需兼容或从备份恢复；容器回退不撤销已发通知/支付。完整步骤见[失败恢复与发布后回滚](../configuration/delivery.md#失败恢复与发布后回滚)。

此部署方式替换所选容器，可能短暂停机；生产安排维护窗口，准备旧制品、卷/数据库/凭据备份和恢复演练。零停机、滚动/蓝绿与自动数据库回退不在当前Compose承诺范围。
