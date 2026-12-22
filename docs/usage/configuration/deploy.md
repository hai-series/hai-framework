# @h-ai/deploy 配置

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.md)

[最小接入](../function/deploy.md#quick-start) · [接口参考](../function/deploy.md#api-reference) · [数据结构](../data/deploy.md) · [配置项与归属](#configuration-fields)

<a id="deploy-配置"></a>

<a id="configuration-sources"></a>

<a id="configuration-entry"></a>

## 配置入口

CLI 从工程根的 `hai.json` 读取 `deploy` 对象。工作区工程向 `hai deploy` 传入实际的服务目录，以便读取该服务的依赖和 `config/_*.yml`。CLI 用 `--env` 或交互提示确定本次模式，非交互时须传 `--env`。目标目录中须存在 `.env.<模式>`，文件可以为空。默认环境目录取服务自己的 `.env` 所在目录或工作区根，可用 `--env-dir` 指定。 [CLI 工程配置](cli.md)

SDK 的 `deploy.init(config)` 接收同一个 `deploy` 对象的内容。`config.environment` 是 SDK 默认模式，单次调用的 `options.environment` 优先。显式选定模式时读取对应模式文件，并将模式名加到资源工程名，例如 `orders-test`。SDK 未指定模式时尝试读取 `prod` 环境，允许缺少 `.env.prod`，工程名仍为 `orders`。

同一设置从高到低依次取进程环境、`.env.<模式>.local`、`.env.local`、`.env.<模式>`、`.env`、配置文件值和 Schema 默认值。用 `HAI_DEPLOY_PROVIDER_SSH_HOST` 这样的 `HAI_DEPLOY_*` 变量覆盖部署设置。把实际凭据放在被 Git 忽略的模式私有文件，或从操作环境注入。实际交付时，CLI 将本机凭据文件中未被当前环境提供的值补入进程。只读计划跳过这一步。`.env.example` 用于维护变量清单。 [部署环境记录与凭据](../data/deploy.md#environment-records)

CLI 在下次运行时重新读取文件。SDK 修改目标配置后须重新初始化。Docker 目标的容器、公开入口和受管运行配置在应用新发布后更新。Vercel 上传已构建的输出，项目变量随部署流程同步到平台。构建镜像、下载源和原生安装包使用工程的其他配置分区。 [构建与下载配置](cli.md#haijson)

<a id="configuration-fields"></a>

## 配置清单

下表路径从工程根 `hai.json` 起算。传给 SDK 时去掉 `deploy.` 前缀。

<a id="environment"></a>

### 环境

| 路径 | 类型与取值 | 必填与默认值 | 用途 |
| --- | --- | --- | --- |
| `deploy.environment` | 字符串，首字符为英文字母或数字，其余可包含英文字母、数字、`_`、`-` | 可省略 | SDK 默认部署模式。`production` 映射到 `prod`，`development` 映射到 `dev`。`local` 与 `example` 为保留名。`test`、`preview` 等是工程自选模式 |

<a id="provider"></a>

### 平台

| 路径 | 类型与取值 | 必填与默认值 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider` | 对象 | 必填 | 保存部署平台配置 |
| `deploy.provider.type` | `docker-ssh`、`vercel` | 必填 | 选择容器主机或 Vercel 平台 |
| `deploy.provider.token` | 非空字符串 | Vercel 必填 | 访问该 Vercel 项目的令牌。可经 `HAI_DEPLOY_PROVIDER_TOKEN` 注入 |

Docker 目标消费镜像制品。Vercel 消费版本为 `3` 的 `.vercel/output`，SvelteKit 工程须安装并使用 `@sveltejs/adapter-vercel`。 [交付入口与状态](../function/deploy.md#delivery)

<a id="docker-connection"></a>

### Docker 主机连接和引擎

| 路径 | 类型与取值 | 必填与默认值 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider.ssh` | 对象 | 在线发布和远端核对必填，离线打包可省略 | 使用本机 OpenSSH 连接目标 |
| `deploy.provider.ssh.host` | 主机名、IP 或 OpenSSH 主机别名 | 提供 `ssh` 时必填 | 目标地址。无 HTTPS 配置时也用于生成默认访问地址 |
| `deploy.provider.ssh.username` | 以英文字母或下划线开头的登录名 | 提供 `ssh` 时必填 | 远端登录用户 |
| `deploy.provider.ssh.port` | 整数，1–65535 | `22` | SSH 端口 |
| `deploy.provider.ssh.auth` | `key`、`password` | 可省略。有非空密码时选密码，否则用密钥 | 显式 `key` 优先于同一配置中的密码 |
| `deploy.provider.ssh.password` | 非空字符串 | 密码认证必填 | 不能含 CR、LF 或 NUL，最多 1023 个 UTF-8 字节 |
| `deploy.provider.ssh.identityFile` | 非空路径 | 可省略 | 指定私钥。省略时使用 SSH agent 或 OpenSSH 默认密钥 |
| `deploy.provider.ssh.knownHostsFile` | 非空路径 | 可省略 | 指定主机指纹库。省略时使用 OpenSSH 默认位置 |
| `deploy.provider.ssh.strictHostKeyChecking` | 布尔值 | `true` | 普通发布采用 `accept-new`，接纳初见主机并拒绝已知指纹变更。设为 `false` 关闭严格校验 |
| `deploy.provider.ssh.connectTimeoutSeconds` | 正整数，秒 | `10` | SSH 连接超时 |
| `deploy.provider.remote` | 对象 | 可省略 | 保存目标目录和引擎设置 |
| `deploy.provider.remote.baseDir` | 绝对 Unix 路径 | `/opt/hai/apps` | 登录用户可写的根目录。不能包含 `..` 路径段 |
| `deploy.provider.remote.runtime` | `auto`、`docker`、`podman` | `auto` | 服务器引擎。`auto` 优先选择可用的 Podman |
| `deploy.provider.remote.dockerMode` | `default`、`rootless` | 省略时走默认引擎规则 | `rootless` 要求 `runtime: docker`，使用该 SSH 用户自己的 Docker 套接字 |

同一工程的首次发布、增量、核对和失败恢复须使用同一目标主机、登录用户和引擎存储。SDK 的分步发布入口还要求固定引擎、预置指纹的绝对 `knownHostsFile`，以及密钥认证时的绝对 `identityFile`。 [分步发布的目标约束](../function/deploy.md#programmatic-release-verification)

<a id="public-entry"></a>

### Docker 公开入口

| 路径 | 类型与取值 | 必填与默认值 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider.expose` | 对象 | Docker 目标必填 | 容器端口、宿主监听和可选 HTTPS |
| `deploy.provider.expose.type` | `port` | `port` | 按宿主端口发布 |
| `deploy.provider.expose.containerPort` | 整数，1–65535 | `3000` | 容器端口的回退值。制品中对应角色的端口优先 |
| `deploy.provider.expose.hostPort` | 整数，1–65535 | 必填 | 宿主 HTTP 端口。Hai 管理证书时须与 HTTPS 端口不同 |
| `deploy.provider.expose.hostAddress` | 具体 IPv4 或 IPv6 地址 | 与 `publicUrl` 一起填写 | 外部 HTTPS 网关的后端监听地址。排除通配绑定 |
| `deploy.provider.expose.publicUrl` | HTTPS origin，最多 300 字符 | 与 `hostAddress` 一起填写，与 `https` 互斥 | 公开协议、主机和可选端口。可带根斜杠，不能含账号、应用路径、查询或片段 |
| `deploy.provider.expose.https` | 对象 | 可省略，与 `publicUrl` 互斥 | 让 Hai 在目标机管理 TLS 入口 |
| `deploy.provider.expose.https.type` | `files`、`letsencrypt` | 配置 `https` 时必填 | 复制已有 PEM 文件或通过 Certbot 申请和续期 |
| `deploy.provider.expose.https.domain` | DNS 名称，最多 253 字符 | 配置 `https` 时必填 | 用于证书与公开入口。Let’s Encrypt 要求单个公网域名 |
| `deploy.provider.expose.https.port` | 整数，1–65535 | `443` | 宿主 HTTPS 端口 |
| `deploy.provider.expose.https.redirectHttp` | 布尔值 | `true` | 普通 HTTP 请求经 308 跳转。健康路径和 ACME 挑战按各自规则处理 |
| `deploy.provider.expose.https.certificateFile` | 非空路径 | `files` 必填 | 与域名匹配的 PEM 完整证书链。相对于工程根或绝对路径 |
| `deploy.provider.expose.https.privateKeyFile` | 非空路径 | `files` 必填 | 与证书匹配的未加密 PEM 私钥。相对于工程根或绝对路径 |
| `deploy.provider.expose.https.email` | 邮箱地址 | `letsencrypt` 必填 | ACME 账号联系邮箱 |
| `deploy.provider.expose.https.acceptTerms` | `true` | `letsencrypt` 必填 | 操作者同意服务条款后填写。HTTP-01 模式要求 `hostPort: 80` |
| `deploy.provider.trustedEdgeProxies` | IPv4、IPv6 或 CIDR 数组，最多 1000 项 | 可省略 | Hai 的 Nginx 只从这些实际对端接受受信转发信息。填写容器看到的代理地址，包含 Rootless 转发表现 |

公开应用路径来自制品 `webBasePath`。改造网站挂载目录时重新构建镜像。切换入口域名、绑定、TLS 或代理拓扑时制作新的全量部署包。 [Web 路径与发布拓扑](delivery.md#网站部署在子目录)

<a id="services"></a>

### 云中间件开通器

`deploy.services` 和下表每个服务对象均可省略。配置某个开通器时，该行字段全部必填且无默认值。除邮箱类型外，凭据、标识和名称均为非空字符串。实际应用只应为选定的云资源提供开通凭据。

| 路径 | 类型与取值 | 用途 |
| --- | --- | --- |
| `deploy.services.db.provisioner`、`deploy.services.db.apiKey` | `neon`、字符串 | 创建或复用 Neon PostgreSQL |
| `deploy.services.cache.provisioner`、`deploy.services.cache.email`、`deploy.services.cache.apiKey` | `upstash`、邮箱地址、字符串 | 创建或复用 Upstash Redis。新实例使用 AWS `us-east-1` 和 TLS，已有实例沿用其地域 |
| `deploy.services.storage.provisioner`、`deploy.services.storage.accountId`、`deploy.services.storage.apiToken`、`deploy.services.storage.accessKeyId`、`deploy.services.storage.secretAccessKey` | `cloudflare-r2`、4 个字符串 | 以 Cloudflare 账号和 API 令牌管理 R2 存储桶，以访问密钥连接 S3 API |
| `deploy.services.email.provisioner`、`deploy.services.email.from`、`deploy.services.email.apiKey` | `resend`、邮箱地址、字符串 | 复用 Resend。发件邮箱使用已验证域名，API 密钥须可读取域名列表 |
| `deploy.services.sms.provisioner`、`deploy.services.sms.signName`、`deploy.services.sms.accessKeyId`、`deploy.services.sms.accessKeySecret` | `aliyun`、3 个字符串 | 复用已开通的阿里云短信和审核通过的签名。初始化检查非空，真实发送用于核对权限 |

已有外部数据库、Redis、存储等连接由对应模块的运行配置和环境变量提供。开通器配置可同时用于 Docker 和 Vercel。 [项目运行环境与外部服务](delivery.md#连接已有数据库缓存和对象存储)

<a id="container"></a>

### 容器附加设置

| 路径 | 类型与取值 | 必填与默认值 | 用途 |
| --- | --- | --- | --- |
| `deploy.container` | 对象 | 可省略 | 保存 Docker 侧的自建 S3 与 Compose 选项 |
| `deploy.container.s3Engine` | `rustfs`、`minio` | `rustfs` | 选择随包运行的 S3 实现。应用仍用 `storage.type: s3` |
| `deploy.container.compose` | 对象 | 可省略，仅 Docker 目标可填 | 为已有应用角色附加 Compose 设置 |
| `deploy.container.compose.services` | 对象 | 使用 `compose` 时必填 | 包含现有拓扑中的 `serv`、`web`，可分别省略 |
| `deploy.container.compose.services.serv.extra_hosts` | 主机名到 IPv4/IPv6 的对象 | 可省略 | 为后端容器增加主机名映射 |
| `deploy.container.compose.services.web.extra_hosts` | 主机名到 IPv4/IPv6 的对象 | 可省略 | 为浏览器站点容器增加主机名映射 |

主机名最长 253 字符，按大小写不敏感方式判重。保留名为 `localhost`、`serv`、`web`、`gateway`、`certbot`、`db`、`cache`、`storage`、`vecdb`、`ldap`、`email`、`sms`。角色按制品记录的完整拓扑核对，增量制品可保留其他已有角色的配置。

<a id="configuration-examples"></a>

## 配置示例

以下 YAML 均为完整的 `deploy` 对象，可作为 SDK 输入。用于 CLI 时，转换为 JSON 后放入工程根 `hai.json` 的 `deploy` 字段，保留现有 `build` 等分区。域名、路径和邮箱均为示例值。

<a id="offline-http"></a>

### 生成测试环境的 HTTP 离线包

准备 `orders` 的完整镜像，仅在目标 Linux 主机开放 `8080`。这里使用 `3000` 作为容器端口回退值。将 `test` 选作部署模式，目标工程身份为 `orders-test`。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: test
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
```

准备 `.env.test` 后运行 `hai deploy --env test --plan`，核对工程、制品批次与端口。离线交付加 `--yes --bundle-only`，目标执行后访问 `http://目标主机:8080` 下的应用健康路径。需要在线传输时，在 `.env.test.local` 填入 `HAI_DEPLOY_PROVIDER_SSH_HOST`、`HAI_DEPLOY_PROVIDER_SSH_USERNAME` 和适用的认证设置。 [离线交付流程](../function/deploy.md#offline-delivery)

<a id="rootless-docker-external-https"></a>

### 用 Rootless Docker 发布到现有 HTTPS 网关

同机网关将 `https://app.example.com` 上的请求转发至 `http://127.0.0.1:18070`。SSH 用户须拥有自己的 Rootless Docker 服务，并可写入示例目录。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: docker-ssh
  ssh:
    host: deployment.example.com
    username: deploy
  remote:
    baseDir: /home/deploy/hai-apps
    runtime: docker
    dockerMode: rootless
  expose:
    hostAddress: 127.0.0.1
    hostPort: 18070
    publicUrl: https://app.example.com
```

配置网关证书、域名及 Host、客户端地址和协议头。需要 Hai 的 Nginx 接受转发的协议时，按容器实际看到的网关地址设置 `trustedEdgeProxies`。先用 `hai deploy --env prod --plan` 核对两层入口，再全量发布并通过公开域名检查健康路径和登录跳转。 [网关配置与验收](delivery.md#外部-https-网关)

<a id="managed-https"></a>

### 在目标机安装或申请 HTTPS 证书

要给隔离网络中的 `orders` 安装已有证书，准备与 `orders.example.com` 匹配的 PEM 完整链和私钥，并让端口 `8080`、`443` 可用。打包会核对证书，并将这些文件复制到私有归档。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
    https:
      type: files
      domain: orders.example.com
      certificateFile: certs/fullchain.pem
      privateKeyFile: certs/privkey.pem
```

有公网 DNS 和到 CA 的网络时，可改用 Let’s Encrypt。先把域名指向目标并开放 `80` 与 `443`。把示例邮箱换为实际联系人，确认接受条款后再使用此配置。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 80
    https:
      type: letsencrypt
      domain: orders.example.com
      email: ops@example.com
      acceptTerms: true
```

全量发布后从客户端校验证书、实际健康路径和普通 HTTP 请求的跳转。已有证书的私钥、签发状态和含证书的发布资料按私有文件管理。 [证书签发与切换](delivery.md#可选https证书)

<a id="container-host-mapping"></a>

### 让后端容器用原域名连接内网数据库

`orders` 的制品包含 `serv`。当目标网络要求把既有数据库域名解析到指定私网地址时，将主机映射加入完整发布。数据库连接与 TLS 校验继续使用同一个域名。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
container:
  compose:
    services:
      serv:
        extra_hosts:
          db.intranet.example: 192.0.2.25
```

换成真实可达地址，把数据库主机和凭据写入相应运行环境。全量发布后从后端容器核对该域名的解析，并通过实际业务请求检查数据库连接。 [数据库运行配置](reldb.md)

<a id="vercel-prebuilt"></a>

### 将预构建站点交付到 Vercel

用 Vercel adapter 生成 `.vercel/output`。将实际令牌填入 `.env.prod.local` 中的 `HAI_DEPLOY_PROVIDER_TOKEN`。示例应用依赖 PostgreSQL，并为它配置 Neon 开通器。将 Neon 密钥注入 `HAI_DEPLOY_SERVICES_DB_APIKEY`。模板引用由配置读取入口展开，SDK 直接初始化时传入解析后的值。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: vercel
  token: "${HAI_DEPLOY_PROVIDER_TOKEN}"
services:
  db:
    provisioner: neon
    apiKey: "${HAI_DEPLOY_SERVICES_DB_APIKEY}"
```

用 `hai deploy --env prod --plan` 核对 `serviceDir` 并校验预构建输出，再在线交付。交付时为扫描到的数据库开通或复用资源。根据返回的部署 ID 和状态检查 Vercel，并从公开网络访问使用数据库的页面。 [平台发布结果](../data/deploy.md#deployment-results)

<a id="http-rate-limit-deployment"></a>

### 部署启用了 HTTP 限流的 Serv 或 Kit

在应用自己的 `config/_serv.yml` 或 `config/_kit.yml` 设置 `http.rateLimit`，由应用启动时注入原子限流存储。多个实例共用 Redis、同一命名空间和限额。Hai 私有入口可用 `http.trustedProxies: auto`，自管入口填写实际代理的 IP 或 CIDR。从同一个客户端通过公开域名向不同实例发请求，确认它们消耗同一个额度。 [Serv 限流示例](serv.md#rate-limit-config-example) · [Kit 限流示例](kit.md#rate-limit-config-example)
