# 构建、部署配置与失败恢复

[简体中文](delivery.md) · [English](delivery.en.md) · [日本語](delivery.ja.md)

[配置入口和角色](#roles) · [网站部署在子目录](#subpath) · [静态website与GitHub Pages](#pages) · [环境和秘密的来源](#environment) · [SSH、端口、中间件与云服务](#ssh) · [外部 HTTPS 网关](#gateway) · [可选HTTPS证书](#certificate) · [全量和增量怎样选择](#release) · [离线交付与服务器条件](#offline) · [持久凭据、数据和发布成功基线](#baseline) · [失败恢复与发布后回滚](#rollback)

[配置手册](README.md) · [应用创建步骤](../getting-started/create.md) · [部署操作指南](../operations/deployment.md)

全量部署更新项目的所有服务。增量部署以服务器上一次成功发布的版本为基础，只更新命令中选中的服务。两种方式都保留已有数据卷。准备回滚时分别记录旧的容器版本和数据库备份，恢复旧容器不会撤销已经写入的数据。

<a id="roles"></a>

## 配置入口和角色

项目构建、下载源和代理见 [CLI 配置清单](cli.md#配置清单)。目标、端口和服务开通参数见 [Deploy 配置清单](deploy.md#配置清单)。

`package.json.name`是项目资源身份，去scope、转小写并规范非法字符；不能通过目录名猜测，缺失会报错。应用根`version`用于制品版本。`hai.json.build`描述编译/镜像/原生打包，`hai.json.deploy`描述部署；服务目录仅用于扫描依赖和运行配置。

`deploy.environment` 或命令 `--env` 选择 `.env.<环境>` 的部署模式，例如 test/prod；`local` 与 `example` 不是可部署模式。它不选择构建期密钥，也不把一份制品变成已验证的生产版本。

中间件向导选择默认或自定义时，保留同后端的完整有效配置，表单未展示项也会传到运行环境：数据库连接池/操作日志、S3 的 `publicEndpoint/publicUrl/prefix`、Redis 重试/键前缀、向量检索选项、SMTP 发件人和 LDAP 属性映射。自建与云开通只定稿实际连接及凭据，切换后端清除不兼容字段。生成端优先输出细项，同来源细项覆盖手写 JSON 基础。配置合并在 Core，字段 Schema 与业务验证属于所属模块；CLI 部署向导只收集输入并调用 SDK。

### 连接已有数据库、缓存和对象存储

按需在目标服务配置 [RelDB](reldb.md)、[Cache](cache.md) 和 [Storage](storage.md)。

在部署向导中为对应服务选择“自定义”，填写已有服务的连接信息。部署会保留同一后端的连接池、TLS、Redis 库编号与键前缀、S3 对象前缀和公开下载地址，不会另外创建该服务的本地容器或数据卷。

| 服务 | 先准备什么 | 部署后怎样确认 |
| --- | --- | --- |
| PostgreSQL / MySQL | 后端容器能访问的地址、数据库、账号、密码和 TLS 配置 | 用应用完成一次新增、查询和事务；保留应用初始化所需的表/索引权限 |
| Redis | 地址、认证、库编号和环境独立的 `keyPrefix` | 写入并读取一个带期限的缓存，核对使用了正确逻辑库 |
| S3 兼容存储 | `bucket`、区域、服务端 `endpoint`、访问凭据；浏览器下载另设 `publicEndpoint` | 上传、读取，再通过生成的签名地址从浏览器下载 |

PostgreSQL、MySQL、Redis 和 pgvector 可选「连接 URL」或「分字段」。连接 URL 模式不再询问主机、端口或账号。PostgreSQL 和 pgvector 从 URL 路径取得必需的数据库名，例如 `postgresql://db.example.com:5432/app`。Redis 将逻辑库写入 URL 路径，例如 `rediss://redis.example.com:6379/4`。连接 URL 输入时隐藏，保存后仅显示协议、主机和端口。分字段模式只写所选字段，并从当前环境移除旧 URL。保留现有配置可选「保持不变」。

自定义 S3 的 `endpoint` 是后端能访问的 S3 API 地址，例如 `https://objects.example.com:9000`。桶名只填在 `bucket`，例如 `uploads`。AWS S3 可留空，由 SDK 按 `region` 选地址。MinIO、RustFS 等通常使用 `forcePathStyle=true`，请求地址形如 `endpoint/uploads`。要求使用桶子域名的服务按其要求设为 `false`。Access Key ID 和 Secret Access Key 使用存储服务签发的一对凭据。

生产模板通过 `HAI_REACH_PROVIDERS='[]'` 要求显式设置通知 Provider。空列表时，交互式部署提示应填写的私有文件路径。把完整列表写入 `.env.prod.local` 后再运行 `deploy`，可以逐项配置邮件和短信。数组索引只能覆盖已声明的列表项，不能从空数组创建元素。列表位于环境私有文件时，向导将修改保存在同一文件。HTTP API 的请求头整体私密保存并以隐藏方式输入。例如邮件和短信都通过 HTTPS API 发送时，可按下列结构填写实际端点和所需认证。

```dotenv
HAI_REACH_PROVIDERS='[{"name":"email","type":"api","url":"https://mail.example.invalid/send","method":"POST"},{"name":"sms","type":"api","url":"https://sms.example.invalid/send","method":"POST"}]'
```

“已有服务的地址”是从目标后端容器看过去的地址，通常是内网域名或 IP。不要填写开发机的 `localhost`，也不要把仅 Compose 内可用的 `storage:9000` 当成浏览器下载地址。外部对象存储的公开入口、反向代理和跨域策略由该存储环境维护，部署工具不会替它创建本地文件网关。配置文件与凭据的保存位置见本章[环境和秘密的来源](#环境和秘密的来源)。

| 角色 | 用途 | 交付方式 |
| --- | --- | --- |
| serv | 独立API后端 | 容器服务 |
| web | 静态或SSR浏览器站点 | 容器服务，serv+web时配置同源代理 |
| app | Android/`iOS` | 原生安装包，不作为Compose服务 |
| desktop | 桌面应用 | 对应OS安装包，不作为Compose服务 |

```json
{
  "build": {
    "images": [
      { "name": "serv", "context": ".", "dockerfile": "images/serv.Dockerfile", "containerPort": 3000 },
      { "name": "web", "context": ".", "dockerfile": "images/web.Dockerfile", "containerPort": 8080 }
    ],
    "desktop": ["apps/orders-desktop"],
    "app": ["apps/orders-app"]
  },
  "deploy": {
    "provider": {
      "type": "docker-ssh",
      "remote": { "baseDir": "/opt/hai/apps", "runtime": "auto" },
      "expose": { "type": "port", "hostPort": 18080, "containerPort": 3000 }
    },
    "services": {},
    "container": { "s3Engine": "rustfs" }
  }
}
```

这是fullstack结构示例，先核对真实workspace路径，删除不存在的app/desktop项，配置所需环境。镜像需各自Dockerfile；构建不注入运行期密钥，不使用Windows node_modules替代Linux依赖。

`build.images` 每项的 `name` 为 serv/web，`context` 省略时是项目根，`dockerfile` 必填；`containerPort` 声明实际应用端口，部署据此核对布局。`desktop/app` 是原生工程目录数组。输入一个存在的服务Dockerfile及可信context，输出应包含该角色镜像和校验元数据；填不存在的目录或重复角色应在构建前修正，而不是手动补制品清单。

| build参数 | 默认/条件 | 影响 |
| --- | --- | --- |
| `--target` | compile | compile编译源码，`image`构建镜像，app/desktop生成对应原生制品 |
| `--images` | 按项目配置 | serv/web或逗号列表，部分构建保留完整`hasWeb`拓扑，不能直接作为首次完整安装 |
| `--concurrency` | 2；仅`image` | 同时构建的镜像数，只接受1或2；`deploy` `--build`也可使用 |
| `--runtime` | `image` 默认 `auto`；Android 省略时使用本机工具链 | `auto` 优先 Podman，显式 `docker` 或 `podman` 选择容器引擎 |
| `--network`/`--no-http-proxy` | 默认引擎网络/默认继承规则 | 按网络环境明确设置，完全离线还需基础镜像和依赖缓存 |
| `--platform`/`--arch` | 按目标工具链 | 原生包需对应OS/SDK/签名；同步资源不等于生成安装包 |
| `--debug` | app/desktop 默认 release | 生成对应平台的调试安装包 |
| `--json` | 默认不启用 | 镜像构建使用非交互模式，stdout仅给本次结果JSON，供自动化读取真实制品目录 |
| `--yes` | 默认交互确认未保存的下载设置 | 非交互复用已保存值，首次未配置使用官方源；不表示授权忽略输入或构建失败 |

构建工具会自动记录应用版本、本次构建编号、Git 来源、镜像 OS/架构、网站目录、服务组合及镜像校验和。部署工具据此检查交付内容，用户无需填写或修改清单格式。CLI 与应用框架依赖保持匹配版本；全部镜像导出成功后，才会更新本地最近构建记录。自动化可直接读取本次构建返回的制品位置。[构建结果](../getting-started/build.md#在自动化中使用本次结果)

原生包批次位于 `.hai/build/app/<平台>/<构建类型>/` 或 `.hai/build/desktop/<平台>/<构建类型>/`，完整归档后更新该目录的 `latest`。Android 容器分支复用镜像源、npm 源、网络与代理设置。签名配置与构建命令见 [原生和离线条件](../getting-started/build.md#原生和离线条件)。

批次目录统一使用 `build-<工程>-<目标>-YYYYMMDD-HHmmss-<随机串>-<版本>`，安装包使用工程标识、平台、Desktop 架构、类型和版本。`latest` 保存批次目录名，清单 `buildId` 是不含工程与目标前缀的短标识。完整示例见[统一命名](../getting-started/build.md#统一命名)。

### 构建并发和缓存

镜像构建仅使用可信且构建期间不会被其他主体替换的 context。各 context 的 `images/dependencies/` 是 CLI 管理的依赖缓存，`.managed.json` 跟踪清单读写上限为 16MiB。生成目录祖先不得使用符号链接或 Windows junction，文件不得是链接或多硬链接文件。归档按固定小块比较和复制，更新通过独占临时文件原子替换，未变化内容不重写；旧清单清理按实际规范路径限制在缓存树内，路径别名不会删除本次有效文件。错误消息区分路径类型、变化、读写失败和 JSON 损坏，并提供诊断码，不回显原文件内容。

被收集为依赖输入的 `package.json`、`.pnpmfile.cjs`、`.tgz` 和 `.patch` 源文件也须为普通单链接文件；硬链接不会用于把 context 外内容带入镜像。符号链接不作为普通源文件收集。遇到路径诊断时检查链接、权限和损坏清单，恢复受控普通文件后重新构建。

SQLite 原生二进制随完整 npm 包交付，跟随所选 npm registry 获取。离线构建需缓存完整 npm 包；含数据库的生成镜像实际打开内存数据库验证原生依赖。

`image` 目标默认最多并行两项镜像，资源紧张时用 `--concurrency 1`。Dockerfile 在源码 COPY 前安装依赖，前后端仅复制各自必要的源码，源码变化可复用下载与安装层。运行镜像移除应用自身的声明文件、源码映射与说明文件。打包按镜像内容 ID 在 `.hai/cache/images` 缓存中间件归档，复用前验证摘要，损坏则重新导出；应用镜像复制时同步计算摘要。速度取决于资源与缓存命中，不承诺固定比例。

`--target image` 选择镜像构建目标；`--runtime docker|podman` 选择引擎，镜像制品保存在 `.hai/build/docker`。

后端探针、模板镜像和 Fullstack 同源代理按最终健康路径生成，支持 `HAI_SERV_HTTP_HEALTH_PATH=/status`。同一来源先应用 `HAI_SERV` 父 JSON，再由叶字段覆盖；更高来源的父对象才会清除低来源细项，完整顺序见[运行时配置](runtime.md)。已启用的文档页面、OpenAPI JSON 与本地 Scalar 脚本会转发至后端，保留生产关闭与认证限制。路径和路由变更需要重新部署，同步 Nginx 与发布探针。

### 下载源和代理

项目保存的字段见 [CLI 构建配置](cli.md#haijson)。

Windows/PowerShell 下，构建入口会转发并规范子进程输出的换行；pnpm fetch/install 使用 `--reporter=append-only`，保留警告、错误和退出码。构建完成前等待输出流关闭，防止完成提示与最后几行交错。

在中国大陆构建镜像时，可以分别选择镜像和 npm 下载源：

```sh
pnpm build --target image --image-source cn --npm-source cn
pnpm run deploy --env prod --build --bundle-only --image-source cn --npm-source cn
```

两项均支持 `official`、`cn`、`custom`。镜像的大陆预设使用[毫秒镜像](https://1ms.run/guide/temp)：Docker Hub 映射到 `docker.1ms.run`，GHCR 映射到 `ghcr.1ms.run`；npm 使用 [npmmirror](https://npmmirror.com/)。公共服务可能限流或存在同步延迟，具体网络和固定版本应以实际下载为准。源选择覆盖应用基础镜像及打包时缺失的中间件镜像；中间件本地已存在时复用缓存，归档与 Compose 保留原始镜像引用。服务器仍从交付包导入镜像。

首次交互会保存尚未配置的选择，后续直接复用。优先级是本次命令参数 → `hai.json.build.sources` → 官方源；命令参数只覆盖本次，不回写默认。`--yes` 跳过选择，首次非交互未配置时使用官方源。

下面只展示 `hai.json` 的 `build` 下载分区，原有 `build.images` 与 `deploy` 等字段保留：

```json
{
  "build": {
    "sources": {
      "image": { "type": "cn" },
      "npm": { "type": "cn" }
    },
    "proxy": { "mode": "inherit" }
  }
}
```

自定义镜像按原仓库映射，可在目标地址中加入命名空间路径。命令中的逗号值在 PowerShell 中加引号：

```sh
pnpm build --target image --image-source custom --image-mirrors "docker.io=mirror.example.com/docker.io,ghcr.io=mirror.example.com/ghcr.io" --npm-source custom --npm-registry https://npm.example.com/registry
```

对应配置为 `image: { "type": "custom", "registries": { "docker.io": "mirror.example.com/docker.io", "ghcr.io": "mirror.example.com/ghcr.io" } }`、`npm: { "type": "custom", "registry": "https://npm.example.com/registry" }`。所需原仓库缺少映射时明确失败。镜像映射采用 HTTPS，npm registry 支持 HTTP(S)，地址不包含认证信息、查询或片段。registry 同时供 Corepack 下载 pnpm、pnpm 获取依赖使用；lockfile 中显式的 tarball、Git URL 和原生预编译包仍按各自地址下载。SQLite 13 的原生二进制随 npm 包提供，使用同一 npm 源，不再单独下载。

代理单独选择，不随下载源自动改变：

| 参数 | 行为 |
| --- | --- |
| `--proxy-mode inherit` | 默认继承 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY` 及小写变量 |
| `--proxy-mode system` | 读取 Windows/macOS 的静态系统代理；PAC、自动发现及其他平台改用继承或自定义 |
| `--proxy-mode custom --proxy-url http://127.0.0.1:10808` | 使用本次 HTTP(S) 代理；可保存为 `build.proxy` 的 `mode`、`url` |
| `--proxy-bypass "localhost,127.0.0.1,.example.com"` | 覆盖绕过列表，对应 `build.proxy.bypass` |
| `--proxy-mode none` / `--no-http-proxy` | 清空本次子进程与构建代理变量；引擎已有代理仍由引擎管理 |

自定义代理地址不含认证信息；认证代理通过进程环境继承，不写入项目。命令先检查本机代理端口，构建容器再检查实际代理连通性。Podman 默认网络保留调用者代理地址；显式选择 `--network pasta` 等隔离网络时将回环地址转换为 `host.containers.internal`。Docker 默认使用 `host.docker.internal`；显式 `--network host` 时保留原地址。构建与普通容器网络可能不同，不能用 `podman run` 的结果代替构建验证。默认网络不通时可显式尝试 `--network pasta`，或填写该构建网络可访问的代理地址。代理使用预定义构建参数，运行镜像不保存代理环境。

`docker pull` 和远程 `podman pull` 由引擎执行，构建参数不能配置该引擎的出口。CLI 单独提示预检结果；Docker Desktop 在代理设置中选择系统/手动代理，Linux Docker 在 daemon 服务中配置，Podman Machine/API 服务设置自身代理。[Docker 说明](https://docs.docker.com/engine/daemon/proxy/)和[Podman 说明](https://podman-desktop.io/docs/proxy)提供对应入口。修改这些设置及重启引擎需独立安排。

自定义 Dockerfile 声明全局 `HAI_NODE_IMAGE`、适用的 `HAI_NGINX_IMAGE`，以及构建阶段的 `HAI_NPM_REGISTRY`、`COREPACK_NPM_REGISTRY`、`npm_config_registry`、`pnpm_config_registry`，才能接收源配置。生成的 Dockerfile 在 `corepack prepare` 命令上设置 `NODE_USE_ENV_PROXY=1`，使 Corepack 下载包管理器时读取配置的构建代理。所选源与 Dockerfile 不匹配时，CLI 在构建前指出文件。修改后重新构建，交付包保持不可变。

<a id="subpath"></a>

## 网站部署在子目录

当访问地址是 `https://example.com/yyy/`，浏览器资源、页面路由和服务器守卫都要对应这个目录。只把一处script改为相对地址，还不足以保证登录、API和页面刷新可用。先确定使用哪类模板，再选择托管方式。

### 配置与真实默认值

| 能力 | 配置位置与默认值 | 设置以后的影响 |
| --- | --- | --- |
| SvelteKit的admin、h5、website | 构建进程的`PUBLIC_BASE_PATH`默认空字符串，`kit.paths.base`为空 | `/yyy`使页面、资源及生成模板中的认证地址、登录跳转和守卫都带此前缀；更改后重新构建 |
| Vite的Fullstack Web及独立mobile浏览器端 | `vite.config`默认base为`./`；`runtime-config.js`使用相对引用；页面使用hash导航 | 不指定目录时，同一份构建可以经剥离目录的网关挂载；显式`PUBLIC_BASE_PATH`会将Vite基址固定为该目录加`/` |
| App/Desktop原生包 | Vite资源使用`./`，原生build目标不接受`PUBLIC_BASE_PATH` | Android、iOS 和桌面应用从安装包读取本地页面。设备访问的 API 地址要单独设置 |
| SDK管理的网站目录 | `hai build --target image`读取构建进程的`PUBLIC_BASE_PATH`，默认根目录 | 只传给web镜像；设置后自动生成匹配的Nginx/SSR健康检查和带目录的访问地址 |

`PUBLIC_BASE_PATH`是公开的**构建期进程变量**。例如 `/yyy`、`/portal/admin`有效；根目录用空字符串。各段仅允许ASCII字母、数字、`_`、`.`、`-`，不接受末尾斜杠、外部URL、查询、片段、编码分隔符或单独的`.`/`..`段。`/`应改为空字符串。构建不会从根`.env`或私有`.env.local`读取这个控制值；请在当前终端或CI构建任务中显式设置。

SvelteKit由`kit.paths.base`处理资源和路由，模板不另设Vite base。Vite模板采用相对资源与hash导航，例如 `/yyy/#/roles`；自行引入history路由时，应同时配置固定基址、路由器basename及服务器回退，不能只修改script。

### SvelteKit：同时处理路由、认证与权限

以下以启用IAM的Admin项目为例。先创建项目、安装依赖，并核对开发所需服务；可生成一个受保护的测试API，便于验证匿名请求确实被拒绝：

```sh
# 按默认配置生成 admin 项目 portal，保留依赖清单，留待下一步安装。
hai create portal --type admin --defaults --no-install
cd portal
pnpm install
# 将 prefix-probe 生成到 src/routes/api，命令成功后可检查生成的路由文件。
hai generate api prefix-probe --output src/routes/api
```

然后检查开发路径，停止开发服务后恢复原环境值：

```powershell
$previousBase = $env:PUBLIC_BASE_PATH
try {
  $env:PUBLIC_BASE_PATH = '/yyy'
  pnpm.cmd dev --host 127.0.0.1 --port 5173
}
finally {
  $env:PUBLIC_BASE_PATH = $previousBase
}
```

访问 `http://127.0.0.1:5173/yyy/`，从导航进入登录页，再刷新登录或业务深链接。正式编译时在同样的`PUBLIC_BASE_PATH`下执行 `pnpm build`；生产服务仍须满足数据库、缓存、密钥等配置要求，开发可访问不代表生产配置已验收。

`kit.createHandle` 的 `protectedPaths`/`publicPaths`/`loginUrl` 和 `createAuthActions` 的 api/auth 地址都使用同一 base。自定义 fetch、链接、守卫与回调地址同样包含实际目录；守卫匹配实际 URL。带目录的私有 API 应返回401，页面应跳转到同一目录下的登录页。API 的401响应保留诊断信息，界面错误使用公共 Toast。

![SvelteKit子目录登录页](../images/subpath-sveltekit-login.png)

图为CLI实际生成的Admin在`/yyy/auth/login`的登录页。验收同时执行注册、登录和直接刷新，核对浏览器资源均位于`/yyy/`下；截图本身只展示页面状态。

### 前后端分离：网站目录与API地址分别配置

Fullstack Web的运行配置先于应用模块加载。源码使用 Vite 的公共资源路径 `/runtime-config.js`。未指定固定目录时，Vite 按 `base: './'` 输出 `./runtime-config.js`，允许页面挂在`/yyy/`下；网关将该前缀剥离后交给根目录静态服务。访问入口应规范为带末尾斜杠的`/yyy/`，hash导航和刷新保持在这个目录。

Web的API地址按显式`baseUrl`、`runtime-config.js`、构建时`PUBLIC_API_BASE`、当前`origin`的顺序选择；只提供`origin`时补`/api/v1`。独立托管Web时，在公开运行配置中设置实际API的完整地址及前缀，不放密钥。用 SDK 部署 Fullstack 时，SDK 按 `_serv.yml` 的 `http.apiPrefix` 写入 `apiBase`，并为启用加密的后端发布 `apiKeyExchangePath`。自管网关应将业务前缀和密钥交换的完整路径转发到同一个后端。网站部署在 `/yyy/` 时，API 和密钥交换仍使用各自配置的公开路径。详见[HTTP与客户端配置](http.md)。

![前后端分离应用的子目录入口](../images/subpath-vite-login.png)

图示 Fullstack Web 经 `/yyy/` 反代访问的页面。若 Serv 的 `http.apiPrefix` 为 `/yyy/api/v1`，网关应保留该 API 前缀，并按对外策略拒绝根路径 `/api/v1/` 与 `/health`；沿该入口检查管理业务、hash 深链接与刷新。

![子目录入口使用的公开 API 运行配置](../images/subpath-vite-runtime-config.png)

公开运行配置中的 `apiBase` 同样带 `/yyy/api/v1`，只包含可公开的地址。图中的名称、版本和回环地址由测试夹具指定，部署时使用实际公网地址。

### 所有对外业务路径必须带同一目录

如果网关只允许 `/somepath/`，仅设置前端 `PUBLIC_BASE_PATH` 不够。复用已有配置，把 Serv 的 API、健康和文档路径一起放入目录；不需要额外的 context path 开关：

```yaml
# 服务的 config/_serv.yml；原有 transport、CORS 等配置继续保留。
http:
  apiPrefix: /somepath/api/v1
  health:
    path: /somepath/health
    readyPath: /somepath/ready
  docs:
    path: /somepath/docs
    requireAuth: true
  openapi:
    path: /somepath/openapi.json
```

使用 `PUBLIC_BASE_PATH=/somepath` 构建完整制品，然后全量部署。SDK 从有效 Serv 配置生成 API 运行地址、精确代理和探活路径；上述文档在 `/somepath/_hai/scalar.js` 加载本地脚本，生产环境仍按应用策略关闭文档。显式访问规则和业务中手写的 URL 也须同步，避免旧父级环境变量遮蔽新 YAML。自建 S3 的 `publicEndpoint` 配成实际公开地址，例如 `https://app.example.com/somepath/files`。

额外网关将 `/somepath/` 原样转发给 SDK Web 入口，其他业务路径返回 404。不要只把 Nginx `location` 改成带目录的健康路径：无 URI 的 `proxy_pass` 会把整个路径交给后端，必须与 Serv 配置一致。`/_hai/web-health` 继续供内部探活，外层网关无需公开；Let’s Encrypt HTTP-01 的公网 80 端口及 `/.well-known/acme-challenge/` 则需要单独放行。

验收不仅检查首页：在根路径 `/api/v1/`、`/health` 被网关拒绝时，检查带目录的运行配置、匿名 API 拒绝、登录、导航刷新和文件上传下载。生成工程的浏览器门禁使用仅开放目录的网关，容器门禁另验证实际生成的 Nginx 配置。

### 容器、增量部署与反向代理

SvelteKit SSR 的 HTTP/HTTPS 部署统一通过独立 `gateway`，SSR 容器不映射公开端口。网关以实际连接覆盖 Host 和标准转发头，Compose 固定 `PROTOCOL_HEADER=x-forwarded-proto`、`HOST_HEADER=host`、`ADDRESS_HEADER=x-forwarded-for` 与 `XFF_DEPTH=1`，不信任客户端提供的转发值；`PORT_HEADER` 为空，端口保留在 Host 中。这些项由部署装配提供，不能在业务 `.env.runtime` 中覆盖。adapter-node 使用受信转发头还原来源，不读取运行期 `ORIGIN`；应用默认不固定构建期 `paths.origin`，同一镜像可跨环境复用。首次建立或改变网关拓扑时执行全量交付，普通环境变量重启不能代替拓扑更新。

外层负载均衡终止 TLS 时，将其实际来源 IP/CIDR 填入 `trustedEdgeProxies`，并由它覆盖 `Host`、`X-Forwarded-For` 与单值 `X-Forwarded-Proto`。受管 Web 代理和独立 gateway 只从白名单真实对端接受 `http` / `https`；其他对端、重复/组合协议值仍使用网关自身连接协议。不要把所有公网或不受控共享网段列为可信上游。

CLI 与 Deploy 使用匹配版本。即使只构建后端，也要传入与既有网站一致的公开目录，让增量包保留完整的网站信息：

```powershell
$previousBase = $env:PUBLIC_BASE_PATH
try {
  $env:PUBLIC_BASE_PATH = '/yyy'
  pnpm.cmd build --target image
  $buildDirectory = (Get-Content '.hai/build/docker/latest' -Raw).Trim()
  $manifestPath = Join-Path (Join-Path '.hai/build/docker' $buildDirectory) 'manifest.json'
  Get-Content $manifestPath -Raw | ConvertFrom-Json | Select-Object webBasePath, partial, hasWeb
}
finally {
  $env:PUBLIC_BASE_PATH = $previousBase
}
```

确认 `webBasePath` 为 `/yyy`。SDK 据此配置页面入口、运行配置、健康检查与返回地址；更改目录后重新构建镜像。目录不能占用同源代理的 API 或健康入口，冲突会提前报告。正式部署步骤见[部署操作指南](../operations/deployment.md)。

增量包必须保持既有目录。忘传或改变目录会在替换服务前拒绝；修正构建变量后重建，或在确需改目录时执行新的全量部署。自动失败恢复继续使用旧发布记录的端口与健康路径。容器恢复仍不撤销业务数据和Schema迁移。

额外网关转发到SDK已管理的目录入口时，**保留目录**。SvelteKit直接托管同样保留目录，例如已有`server`内的配置片段：

```nginx
location = /yyy {
  return 308 /yyy/$is_args$args;
}
location /yyy/ {
  proxy_pass http://127.0.0.1:18080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
# Fullstack同源API的实际前缀，按_serv配置同步修改。
location /api/v1/ {
  proxy_pass http://127.0.0.1:18080;
  proxy_set_header Host $http_host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

只有转发到**未配置固定目录、使用相对资源的Vite根目录服务**时，Web `location` 中的 `proxy_pass`才带末尾`/`，以剥离`/yyy/`；API仍单独转发到实际服务：

```nginx
location = /yyy {
  return 308 /yyy/$is_args$args;
}
location /yyy/ {
  proxy_pass http://127.0.0.1:8080/;
  proxy_set_header Host $http_host;
}
location /api/v1/ {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $http_host;
}
```

这些是已有网关`server`中的片段，替换为实际上游，并按[HTTP配置](http.md)设置HTTPS、公开源和可信代理。SvelteKit adapter-node 6 使用受信网关的协议和 Host；如需固定构建期 `paths.origin`，只填公网源，不附带路径。Vite剥离模式与SDK保留模式分别使用，不能叠加两次剥离。

![子目录SvelteKit手机布局](../images/subpath-sveltekit-mobile.png)

![子目录Vite手机布局](../images/subpath-vite-mobile.png)

两图来自390px真实浏览器，等待实际布局过渡结束后拍摄。Admin菜单按需打开，Escape关闭后焦点回到菜单按钮，导航选中项包含挂载目录。验收还核对运行配置、JS/CSS、注册登录、匿名拒绝、hash导航、页面刷新、无整页横向溢出；真实Nginx另验证多级目录、保查询的308跳转、页面回退和根目录运行配置404。Linux shell夹具验证匹配、遗漏、变化和异常目录元数据的增量边界；这些证据不代表已经在用户生产环境完成灾备演练。

<a id="pages"></a>

## 静态website与GitHub Pages

用于企业介绍、帮助和文档等纯展示站点。新建 website 默认 SSR，只安装 Core/Kit/UI，可直接切换静态构建；完整的注释配置及环境变量参考不启用模块。后续新增了服务端业务依赖、初始化或 API/`actions` 时，须先移除这些动态能力：

```sh
# 按默认配置生成名为 docs-site 的 website 项目；成功后进入该目录。
hai create docs-site --type website --defaults
cd docs-site
```

创建后先完成上述裁剪，保留 Core/Kit/UI，再执行静态构建。

| 构建值 | 默认 | 不同值的影响 |
| --- | --- | --- |
| `HAI_BUILD_STATIC` | 未启用；省略或0为SSR | 1启用website静态预渲染；其他含糊值拒绝，不放宽生产依赖守卫 |
| `PUBLIC_BASE_PATH` | 空，站点根路径 | 项目站填真实仓库路径，例如 `/docs-site`。每段只允许ASCII字母、数字、`_`、`.`、`-`；不含末尾斜杠、查询、片段、外部地址或单独的 `.` / `..` 路径段 |

`HAI_BUILD_STATIC`只用于compile；`PUBLIC_BASE_PATH`也可用于上述Docker网站构建，原生app/desktop目标不接受。两者都是显式公开的构建控制，不从私有`.env`读取。Linux/`macOS`可运行`HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/docs-site pnpm build`。PowerShell可在本次终端使用：

```powershell
$previousStatic = $env:HAI_BUILD_STATIC
$previousBase = $env:PUBLIC_BASE_PATH
try {
  $env:HAI_BUILD_STATIC = '1'
  $env:PUBLIC_BASE_PATH = '/docs-site'
  pnpm.cmd build
}
finally {
  $env:HAI_BUILD_STATIC = $previousStatic
  $env:PUBLIC_BASE_PATH = $previousBase
}
```

检查build/index.html、各页面目录、_app、favicon和.nojekyll，默认/api/`health`不发布。自定义API、`actions`、未预渲染页面及服务端业务模块会明确拒绝，不用SPA回退把深链404掩盖为首页。static是公开资产目录：图片、字体、CSS和.well-known等正常资源会原样发布，不能存放任何私密内容；检测到.env/.env.*或符号链接会停止静态构建。根`.env`及config/data不能随静态目录上传。

GitHub仓库Pages选择Actions，上传build时显式include-hidden-files:true保留.nojekyll，并使`PUBLIC_BASE_PATH`与实际项目子路径相同。预览并刷新首页、about/`services`/contact深链，确认CSS/图标和图片没有请求到域名根路径，再检查私有哨兵不在产物。联系表单只是模板演示，提交时通过Toast说明“在线留言尚未开通”并保留输入，纯静态站不会自动得到邮件/API能力；需要真实提交时，应接入实际留言服务，配置输入校验、限流及业务所需的访问控制，再验证加载、成功和失败状态。

下面两图展示生成 website 的静态联系页面。未接入留言服务时，提交只显示说明并保留输入，不发送 POST；未知页面与 API 路径返回404。部署时分别核对四个页面、深链刷新、JS/CSS/图片和真实公开目录。

![真实静态站联系页面：未接服务时说明下一步并保留输入](../images/website-static-contact-warning.png)

![同一静态页面在390像素宽度下：表单收拢，警告完整可读](../images/website-static-mobile.png)

图中为合成测试输入；应用页脚版本来自演示配置，不代表npm框架版本。验证入口是框架仓库的 `pnpm --filter @h-ai/cli test:scaffold-gates`；正式网站仍需在自己的Pages地址检查HTTPS、项目路径、缓存及实际业务服务。

<a id="environment"></a>

## 环境和秘密的来源

应用根需要 `.env.<环境>`，例如 `.env.prod`。Core、Node/Vite 和部署 SDK 使用相同来源规则。

| 配置类别 | 从高到低 |
| --- | --- |
| 全部 `HAI_*` | 进程 → `.env.prod.local` → `.env.local` → `.env.prod` → `.env` → YAML |

`${VAR:回退值}` 支持插值。所有模块按来源合并：高来源父对象清除低来源细项，同一来源先父后细项，与行序无关。Schema 字符串保留前后空格和前导零，不把密码转数字；环境值中的插值标记保持字面内容。

公共地址/后端选择放环境公共文件，新SSH与中间件私密值保存在忽略Git的`.env.<环境>.local`；生产密钥可由Secret Manager注入。生成模板可能提供初始凭据候选，部署前必须按本环境管理和轮换，不能因文件可提交就把真实生产秘密放入版本库。

运行时`.env.runtime`在交付tar内，属于私有产物；`NODE_ENV`默认dev→development、test→test、prod及其他模式→production，显式环境可覆盖。构建优化模式不改变部署运行默认。反向代理和加密预算从解析后的Serv/Kit配置推导，容量变化要同时验附件与页面/API。

Node 后端（Serv / SvelteKit SSR）每次启动读取服务器 `<部署目录>/config/.env.runtime`。这个文件同时保存应用设置及已开通的数据库、缓存等连接参数，修改 `HAI_STORAGE_PUBLICENDPOINT` 等细项后重启对应后端即可；例如同一文件里先读取 `HAI_STORAGE` 的整组 JSON，再用 `HAI_STORAGE_PUBLICENDPOINT` 改写其中的公开访问地址。配置目录只读挂载到 `/run/hai/config`，编辑器原子替换文件也会被下一次启动读取。私有代理标记和 Node 启动参数由部署装配管理；静态 Web、中间件原生环境、端口/挂载、Nginx 路由与限额变更仍需部署。仅更新 Web/中间件保留当前应用配置；后端局部更新保留服务器托管连接，其余值来自新包，全量更新采用新包并按已有凭据状态定稿。手工修改先备份，长期配置同步回源环境。

容器打包时，监听地址采用 `0.0.0.0`，端口采用制品声明值（未声明时采用部署配置），并生成 `HOST`、`PORT` 和 Serv 的对应细项。本机 `.env` 中的回环地址与开发端口继续用于本地运行。修改容器端口时更新制品与部署布局后重新部署。

Nginx 通过动态上游跟随应用和存储容器的 DNS 地址变化。共用的 `.hai/proxy-start.sh` 作为镜像入口钩子执行，保留镜像原有启动命令，并从容器 `/etc/resolv.conf` 读取解析器，HTTPS 时同时监视证书更新；Docker 与 Podman 均无需固定 DNS 地址。修改运行配置后重启后端，即使容器 IP 变化，代理也会自动恢复连接。

配置路径、保护、解析规则与检查方式见[重启加载运行配置](runtime.md#部署后重启加载运行配置)。请求策略也可引用运维独立 YAML，见[修改后重启生效](request-access.md#44-运维独立管理文件修改后重启生效)。

### 初始职责账号密码来自哪里

Fullstack 创建阶段为各环境生成独立的账号初始密码；打包阶段按实际环境与进程优先级带入运行配置，服务器部署不重新生成应用账号密码。交付说明仅列已配置的变量名及来源文件或 `process.env`，不显示密码。`HAI_CONFIG_ADMIN_PASSWORD` 用于配置管理员 `config_admin`，不是管理员账号密码的别名。

有对应引导逻辑的应用在启动时创建缺失且配置了初始密码的账号。已有账号不会因修改变量而重置密码或恢复原职责，正常改密仍走应用已有流程。自定义应用和业务项目以其实际引导逻辑为准；例如项目可以不使用模板中的业务操作员引导。配置来源优先级见本节，最终值位于该后端实际挂载的 `.env.runtime`。

### 修改配置后如何生效

生成运行配置文件时，部署工具先按来源优先级算出最终设置，再将结果写入服务器配置文件。若用整组 JSON 替换 YAML，工具会保留清除旧设置的标记，以免旧文件中原有的字段在重启后重新出现。应用启动代码还会直接读取环境标记、内置账号的初始密码和传输密钥列表。Node 启动参数与代理设置由部署工具写入。

交付目录的 `README.txt` 列出服务器固定配置路径 `<部署目录>/config/.env.runtime` 和本次快照路径。配置目录挂载到 `/run/hai/config`，备份后编辑其中的 `.env.runtime`。

| 内容 | 修改位置与生效方式 |
| --- | --- |
| 普通 Node 后端配置 | 实际挂载的 `.env.runtime`；修改后重启后端并验证业务 |
| HAI 父级对象内的字段 | 同源细项覆盖 JSON 基础；按模块把 JSON 放细项之前 |
| 服务器托管连接 | 统一在 `config/.env.runtime`；凭据、账本及实际中间件配置须一致，单改应用连接不能给中间件换密 |
| 仅 Compose `env_file` 注入的环境 | 修改后重新创建对应容器；通常不需重建镜像 |
| HTTPS 模式/域名/端口、挂载、Nginx 路由与容量 | 修改源配置，生成新全量部署包 |
| 网站 `PUBLIC_BASE_PATH` | 重新构建并全量部署 |

修改运行文件不会改写 SDK 策略快照、代理配置或镜像。恢复原文件并重启可撤销本次普通配置修改；长期设置同步回打包使用的源环境，下一次后端部署会重新生成配置。

<a id="ssh"></a>

## SSH、端口、中间件与云服务

连接、远端运行时、入口端口与自建服务字段见 [Deploy 配置清单](deploy.md#配置清单)。离线打包用 `--bundle-only` 时可以暂不提供 SSH 参数。发布时核对目标机的 SSH 指纹和防火墙。应用容器的监听端口应与镜像声明一致，服务器公开端口应可通过防火墙访问。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "environment": "test",
  "provider": {
    "type": "docker-ssh",
    "ssh": { "host": "server.example.invalid", "username": "deploy", "port": 22, "auth": "key", "identityFile": "/home/operator/.ssh/orders", "strictHostKeyChecking": true, "connectTimeoutSeconds": 10 },
    "remote": { "baseDir": "/opt/hai/apps", "runtime": "auto" },
    "expose": { "hostPort": 18080, "containerPort": 3000 }
  },
  "services": {},
  "container": { "s3Engine": "rustfs" }
}
```

示例是`deploy`对象本身，用于Schema校验，实际放`hai.json.deploy`。私钥路径是操作机路径，不能原样复制占位。SSH密码不得含CR/LF/NUL，UTF-8最多1023字节。离线target只记录`passwordEnv`名称，默认`HAI_DEPLOY_PROVIDER_SSH_PASSWORD`，不存密码值；交互缺失时隐藏输入且不落盘，无交互缺失明确失败。

`services`对象可为空，表示没有在这里声明云开通；并不表示应用无外部依赖。按扫描结果选择自建、已有或云服务，配置完备用`--skip-middleware`跳过向导。

数据库PostgreSQL/MySQL、文件RustFS/MinIO和向量库后端可能各自复用同一逻辑卷名。全量和增量都会核对实际卷与服务器长期保存的后端账本，拒绝把不兼容数据目录交给新引擎。服务从当前拓扑移除，不代表遗留卷变成空白环境；重新加入时仍核对原绑定。更换引擎需要独立身份、新卷及明确的数据迁移方案，不能靠改一个`type`绕过。具体故障处理见下文[持久凭据、数据和发布成功基线](#持久凭据数据和发布成功基线)。

云开通凭据见 [Deploy 服务配置](deploy.md#services)。

云开通需要外网和账号授权，不是完全离线自包含部署。自建中间件镜像随完整包交付，外部服务还需目标网络可达。

Vercel 仅上传已经生成的 `.vercel/output`，例如 `hai.json.deploy` 使用以下对象：

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": { "type": "vercel", "token": "${VERCEL_TOKEN}" }
}
```

Token 只在私有环境提供，输出为平台受理的部署结果；平台状态和实际公开地址还需核对。Docker-SSH 的 Compose、离线包及按服务增量不适用于该模式，不能因为配置校验成功就认为平台已部署。

Vercel API 和文件上传固定请求官方入口并拒绝重定向，每次请求与完整 JSON 响应读取共用 30 秒期限，没有新增配置项。超时后先到平台查询部署状态，再决定后续操作，不能据此断定部署未受理并无条件重发。

### 为容器设置主机名映射

Docker 和 Podman 部署可以在项目根 `hai.json` 的 `deploy.container.compose.services` 为 `serv` 和 `web` 分别配置 `extra_hosts`。下面的映射让后端容器用原域名连接内网数据库。

```json
{
  "deploy": {
    "container": {
      "compose": {
        "services": {
          "serv": {
            "extra_hosts": {
              "db.intranet.example": "${DEPLOY_DB_PRIVATE_IP}"
            }
          }
        }
      }
    }
  }
}
```

在本次部署的环境文件中设置 `DEPLOY_DB_PRIVATE_IP=10.20.30.40`，或在 `hai.json` 中直接填 IP。数据库连接配置仍使用 `db.intranet.example`。每项写主机名和纯 IPv4 或 IPv6 地址，端口仍在应用的连接配置中填写。映射只作用于对应容器的 `/etc/hosts`。每个主机名只配置一次，框架内部服务名和 `localhost` 为保留名称。

在 Fullstack 工程根目录运行 `pnpm run deploy --env prod --plan` 检查配置。打包会把映射纳入 `.hai/compose.json` 和归档校验和。首次部署使用全量包。已有成功基线时，可以用 `pnpm run deploy --env prod --bundle-only --yes --services serv` 复用已有镜像制品，解压后照常执行 `sh ./apply.sh`。删除映射后也需重新部署对应服务。增量包只更新选中服务的映射，部署失败并成功恢复时，对应服务会使用上次成功发布中的映射。

部署后可在后端容器里检查解析结果。将容器名换成实际名称，Podman 环境使用 `podman exec`。

```sh
docker exec hai-orders-prod-serv node -e 'require("node:dns").lookup("db.intranet.example", (error, address) => { if (error) throw error; process.stdout.write(address + "\n") })'
```

<a id="gateway"></a>

## 外部 HTTPS 网关

已有网关负责证书和域名时，在 `provider.expose` 一起填写 `hostAddress`、`hostPort` 和 `publicUrl`。例如同机网关把 `https://app.example.com/` 转发到 `http://127.0.0.1:18070`。网关不在同机时，选网关可达的具体私网地址，并用防火墙限制其访问。完整配置见[Rootless Docker 与外部 HTTPS 示例](deploy.md#rootless-docker-external-https)。

例如报表服务在 `_serv.yml` 配置 `audio: { path: /voice/orders }` 时，外层网关也应转发 `/voice/orders` 的 WebSocket `Upgrade`，并从访问日志中省略该请求的查询参数。受管 Fullstack 内层网关自动生成对应规则。浏览器领取票据后应收到 `101 Switching Protocols` 和音频帧。 [取票与播放](../function/serv.md#audio-ticket-example)

1. 由网关配置 DNS、TLS 和相应的 Web、API、健康路径。网关覆盖客户端提交的 Host、X-Forwarded-For 和单值 X-Forwarded-Proto。确认部署侧看见的网关地址后，再填入 `trustedEdgeProxies`。确认其它机器无法直连内部端口或伪造协议与客户地址。
2. 用 `hai deploy --env prod --plan` 检查监听地址和公开域名，再执行全量发布。服务器用内部监听检查应用启动和恢复。在线部署从操作机检查公开入口。若结果为「服务器已完成发布，但公开入口未通过」，排查网关的证书与路由，再核对发布结果。离线脚本完成后由运维从网关外部检查。
3. 用浏览器实际登录、刷新会话并调用 API。HTTPS 入口保留安全 Cookie 设置。修改网关域名或目标监听后，用新的全量包更新部署配置，旧域名跳转由网关维护。

<a id="certificate"></a>

## 可选HTTPS证书

所有 Docker-SSH 模板可选 HTTP、外部网关、已有 PEM 证书或 Let’s Encrypt。用 Hai 安装证书时配置 `provider.expose.https`。HTTPS 端口默认 443，`redirectHttp` 默认 true，HTTP `hostPort` 须与 HTTPS 端口不同。交互选择保存到当前环境私有文件，`--yes` 复用配置。

使用 Serv 刷新 Cookie 的生产应用在受控内网或 VPN 上通过 HTTP 提供登录时，在所选部署环境的 `.env.prod.local` 中设置 `HAI_SERV_REFRESH_COOKIE_SECURE=false` 和实际 `HAI_SERV_CORS_ORIGIN`，再重新部署后端。验证步骤见 [生产 HTTP 入口的 Serv 刷新 Cookie](http.md#生产-http-入口的-serv-刷新-cookie)。

该开关独立于 `HAI_SERV` 父配置，仅同名变量能覆盖它。容器交付接受 `true`、`false` 或空值，空值沿用 Serv 的环境默认策略。`--plan` 展示源环境变量名，归档的 `APPLY.txt` 列出本包实际写入的变量名。

已有证书配置（以下为 `hai.json.deploy` 的内容，也可用环境私有文件覆盖）：

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "files",
        "domain": "app.example.com",
        "certificateFile": "./certs/fullchain.pem",
        "privateKeyFile": "./certs/privkey.pem"
      }
    }
  }
}
```

相对路径以工程根为基准。打包校验证书域名、有效期和私钥匹配，并将证书与私钥复制到私有发布包，只读挂载给 Nginx。模板构建上下文排除证书和私钥，运行镜像不含它们。证书源文件变化后生成新的全量发布，不修改旧包或旧发布快照。使用私有 CA 时，访问客户端也须信任该 CA。

提供末级无软链接或硬链接的普通 PEM 文件，每份最多 1 MiB；父目录仍须可信。Certbot `live/` 的软链需安全复制为受控目录中的普通文件，或使用下述框架 `letsencrypt` 模式。

Let’s Encrypt 使用同一配置位置：

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "letsencrypt",
        "domain": "app.example.com",
        "email": "ops@example.com",
        "acceptTerms": true
      }
    }
  }
}
```

由域名持有者确认[Let’s Encrypt 服务条款](https://letsencrypt.org/repository/)，使公网 DNS 指向目标、外部 80 端口可达，并允许目标访问 CA。仅支持单域名 HTTP-01，不提供 DNS 自动化或通配符。固定版本的官方 Certbot 镜像随完整包交付；打包与 `--plan` 不申请证书。首次发布以临时自签证书启动代理，只有官方客户端申请成功并通过 HTTPS 检查才提交成功状态。

Certbot 每 12 小时检查续期，成功后发布新的证书对，Nginx 检测变化并自动重载。状态在服务器部署根的 `https/acme` 与按域名隔离的 `https/certificates/<域名>`，上级目录保持私有。续期失败保留原证书并写容器日志，需在到期前修复 DNS、80 端口或 CA 网络；无 CA 网络的隔离目标使用已有证书。备份证书状态，清理旧域名前确认没有发布引用。

部署包 `README.txt` 会明确列出是否启用 HTTPS、域名、端口、模式和本次目标服务器证书路径。未启用时没有证书附件，也不会申请证书。设部署根目录为 `R`：

| 模式 | 服务器位置 |
| --- | --- |
| `files`（含自签名） | `R/releases/<部署ID>/tls/fullchain.pem`、`privkey.pem` |
| `letsencrypt` 的 Nginx 证书副本 | `R/https/certificates/<域名>/fullchain.pem`、`privkey.pem` |
| `letsencrypt` 持久状态及证书入口 | `R/https/acme/`，当前入口为 `live/<域名>/`；备份整个状态目录 |

两种模式在 Nginx 容器内都挂载为 `/etc/nginx/tls/`。域名只填 `app.example.com`，不含协议、端口和 context path。交互全量部署选择 HTTPS 后收集域名、端口，并按模式收集证书路径或邮箱/条款确认；`--yes`、增量部署沿用配置。修改本地所选私有环境中的 `HAI_DEPLOY_PROVIDER.expose.https`，或未被覆盖的 `hai.json.deploy.provider.expose.https` 后生成新全量部署包。单改服务器 `.env.runtime` 并重启，不能开启 HTTPS 或给新域名申请证书。

HTTP 默认 308 跳转至 HTTPS，健康检查及 ACME 挑战保留 HTTP 路由。SDK 与服务器验证实际 HTTPS；SSR 从网关覆盖的协议和 Host 还原公开源，未明确指定的 API CORS `origin` 使用配置的 HTTPS 域名。自建 S3 的公开地址仍须配置为实际 HTTPS `origin`。首次启用/关闭 HTTPS、更改模式/域名/端口/本地证书需全量部署。证书状态不随应用版本回退，旧域名发布继续引用自己的证书目录。

![已有证书与 Certbot 两种 HTTPS 配置的部署关系](../images/deployment-https.svg)

<a id="release"></a>

## 全量和增量怎样选择

如果服务引用独立 IP/时间策略文件，部署器会把经过验证的文件作为该次发布的只读快照交付，并同步 `.env.runtime` 的容器内路径。更新后端时更换快照，只更新其他服务时保留后端原策略；恢复旧服务时使用它原有的快照。准备文件、环境变量覆盖和恢复条件见[独立请求策略的交付](request-access.md#4-运维人员携带独立-yaml-交付)。

| 场景 | 命令/条件 | 会改变什么 |
| --- | --- | --- |
| 首次安装、拓扑/端口变化 | 完整构建，不传`--services` | 完整服务组合，数据卷按稳定身份保留；旧孤立服务按Compose规则处理 |
| 仅更新web | `--services` web，已有兼容成功完整基线 | 替换web所选镜像/配置，其余服务保持 |
| 同时更新serv和web | `--services` "serv,web" | 两项一起更新，仍校验基线、未选依赖与布局 |
| 仅更新中间件 | 选择对应服务，如`storage` | 无需应用镜像，但必须核对数据/凭据兼容；新桶在下次应用init创建 |
| 使用部分构建制品 | 即使未显式`--services`也为增量 | 根据manifest.partial/`selectedServices`固定范围，首次安装拒绝 |

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
pnpm run deploy --env prod --artifact-dir .hai/build/docker/<批次目录>
pnpm run deploy --env prod --build --services web
```

最后两条实际修改目标，执行前核对环境。`--plan`只读，不生成凭据或连接目标；`--inspect-remote`配合plan才读取真实成功基线，不能把not-inspected当验证通过。

计划中的 `root` 是工程根，`serviceDir` 是部署服务源码与配置所在目录（fullstack 通常为 `packages/<项目>-serv`）。`target.https` 仅含模式、域名和端口。`containers` 是本次更新的显式容器名，`retained` 列出保留服务，自建 S3 或 HTTPS 的 SSR/API 网关也在其中。`logicalVolumes` 列出完整拓扑的卷声明，包括未选服务和应用继续挂载的数据卷，不表示要重新创建这些卷；未选中间件的 action 为 keep。对象直连的配置、网络和安全边界见[文件存储](data.md#配置人员区分三个访问地址)。

增量以服务器current成功状态为准，保留未选服务的配置、网络、卷和凭据。先恢复已停止/down的既有基线，检查未选依赖，再仅删除选中旧容器并up `--no-deps` `--no-build` `--pull` never `--no-recreate`；不会整个项目down。先中间件健康，再serv/web。容器替换有服务中断窗口，不能把该方式称为无停机发布；生产按可接受停机窗口安排，需零停机时另设计流量切换。

<a id="offline"></a>

## 离线交付与服务器条件

`--bundle-only`只打包，不连接SSH。默认归档为 `.tar.gz`，显式 `--output release.tar` 保留未压缩格式。交付目录包含归档、`deploy.sh`、`deploy.ps1`、`deploy-target.json`、`read-target.awk`、`deploy-local.sh` 和 `README.txt`。Compose、环境、manifest、`apply.sh` 和手工部署说明 `APPLY.txt` 在归档内。镜像从本次解包目录直接导入，release 不再复制镜像归档；自动上传流程成功后清理本次 incoming 上传与解包目录，失败保留诊断。恢复配置、结果与数据卷继续保留。目录在`.hai/deploy/<环境>/bundle-<项目>-<部署ID>-<版本>/`，自定义output按运行目录生成版本目录，不覆盖旧交付。

```sh
pnpm run deploy --env prod --build --bundle-only
# 到Linux隔离服务器，复制整个交付目录后：
sh deploy-local.sh
```

Windows上传运行`deploy.ps1`（PowerShell5+/OpenSSH），Linux/`macOS`运行`deploy.sh`（sh/awk/ssh/scp）。目标Linux需容器引擎、支持`--pull` never的Compose（Docker Compose v2或podman-compose≥1.6.0）、sh/tar/sha256sum/awk/curl/util-linux flock及目录/容器权限；文件系统支持flock，不需Node/pnpm。

### 只复制归档时手工部署

在 Linux 服务器以部署账户将归档解压到单独的临时目录。已经解压时，从包含 `apply.sh` 的目录开始，先读同目录的 `APPLY.txt`。它列出本次默认部署目录、引擎、部署 ID 和结果文件。

```sh
umask 077
work=$(mktemp -d)
tar -xf /path/to/release.tar.gz -C "$work"
cd "$work"
cat APPLY.txt
sh ./apply.sh
```

如需显式指定部署根目录，将最后一行改为 `sh ./apply.sh '/opt/hai/apps/my-app-prod'`，并替换为实际路径。更新已有环境时使用原部署账户、引擎和根目录。脚本校验文件、导入归档镜像并执行健康检查。成功后可清理此次手工解压目录，失败或中断时保留它并核对 `result-<部署ID>.json`、`steps-<部署ID>.jsonl` 和 `current`。

### 目标服务器的引擎身份

首次发布、增量、核对和恢复须由同一个 SSH 用户连接同一 Linux 服务器上的容器引擎与存储。普通 Docker 使用本机 `default` context。Podman 使用本机模式。选择 `remote.runtime: docker` 和 `remote.dockerMode: rootless` 时，框架验证 SSH 用户自己的 `$XDG_RUNTIME_DIR/docker.sock`，变量未设置时使用 `/run/user/<uid>/docker.sock`。运行目录需为该用户所有的私有目录，Docker 服务须报告 rootless。由运维准备 Docker 用户服务及可写的部署目录。

Rootless Docker 固定连接已校验的 Unix 套接字。普通 Docker 与本机 Podman 拒绝目标执行环境的连接和存储覆盖。操作机可用 Docker Desktop 或 Podman VM 构建、打包，目标引擎单独配置。

框架默认`remote.runtime`为auto，优先可用Podman。生产建议在`hai.json.deploy.provider.remote`中将`runtime`明确设为已经验收的docker或podman。若后续安装Podman，使auto从原Docker切换过来，身份检查会停止发布。先恢复原`runtime`、SSH用户和原存储再重试，无须立即新建项目；只有有意更换服务器、daemon或存储时，才规划独立身份和数据迁移。相同uid、路径或卷名不能证明跨daemon的数据身份，不要删除或编辑账本让检查通过。

### 服务器目录与清理边界

交付 `README.txt` 会列出实际部署根目录和本次 ID。根目录 `incoming/` 接收压缩包及 `.contents/`；正常成功后清理本次上传，失败或状态未知时保留供诊断。`releases/<ID>/` 保存运行配置、Compose 组合、元数据和恢复脚本，不复制镜像 tar。镜像由容器引擎保存，数据库和对象数据位于数据卷。

归档解压后包含六个顶层入口。

```text
apply.sh                # 部署入口，内嵌凭据和后端核验辅助脚本
APPLY.txt               # 在 Linux 手工执行 apply.sh 的说明
manifest.json           # 制品、选择服务及非敏感 metadata
config/.env.runtime     # 本次发布输入，应用后才生成服务器运行配置
images/                 # 本次镜像归档
.hai/                   # 内部运行资产与恢复证据
```

`manifest.json.metadata` 合并依赖、布局、健康路径、镜像列表、网关路径和托管绑定等非敏感信息，秘密不进入 manifest。`.hai/compose.json` 保存完整 Compose 快照，局部更新按服务替换并保留未选定义，不链接历史 Compose 文件。原生环境 `.hai/middleware-runtime.env`、加载器、Nginx/TLS、请求策略和 `.hai/SHA256SUMS` 属于内部生成文件。部署归档的 `bundleFormat` 为 `2`，由工具生成并校验。

每个部署包的外层 `README.txt` 和归档内 `APPLY.txt` 都包含文件索引、环境优先级、当前包的变量名和排障步骤。解包目录的 `config/.env.runtime` 是发布输入，部署根下的是当前运行配置，`releases/<ID>/` 下的是历史记录。外部 PostgreSQL 改密后更新项目源环境并发布后端。部署校验拒绝 URL 与分字段密码冲突，增量切换外部与随包中间件需要改用全量发布。

`current` 是普通文本，只有服务器本地部署健康通过后才更新。结合 `result-<ID>.json` 的 `stage`、`exitCode`、`recoveryStatus` 及 `steps-<ID>.jsonl` 判断结果，不能用 release 目录存在判断成功。增量部署可能继续引用旧 release 的只读内部挂载；清理前核对活动容器 Mounts、当前 `.hai/compose.json` 及恢复需要，不能简单删除所有非 current 目录。失败恢复先还原应用配置，再恢复旧服务。服务器凭据、账本和数据卷成套保护。

部署根目录的 `start.sh`、`stop.sh`、`restart.sh`、`status.sh` 和 `logs.sh` 通过 `current` 找到应操作的 Docker 或 Podman 发布。脚本由 `apply.sh` 在目标机健康检查通过后安装。 [服务器容器管理](../operations/deployment.md#manage-containers)

<a id="baseline"></a>

## 持久凭据、数据和发布成功基线

自建服务凭据存服务器`managed-secrets.env`（0600），打包机只给首次候选。部署锁内复用服务器值并定稿私有运行文件，交付tar保持不可变。有卷却缺受管凭据时，在改服务前拒绝，不能随机新密码覆盖旧数据。

除密码外，服务器还必须知道卷属于哪种后端。例如PostgreSQL被全量移除后，旧卷仍保留；下次选择MySQL时，即使密码相同，也不能把原目录交给MySQL。以下状态各有职责，需要与数据保护方案一起管理：

| 服务器状态 | 用途与保留方式 |
| --- | --- |
| `managed-secrets.env` | 服务器长期凭据，与数据卷成套备份 |
| persistent-backends | 长期保存项目、引擎/用户/存储身份和实际卷的后端家族，启动前原子保存；服务移除、首次失败和自动恢复均不清掉 |
| releases/部署ID/.hai/previous-state-backends | 新发布保存已确认的旧绑定，恢复前据此核对账本及旧卷；只作恢复核验，不回退长期账本 |
| current及result-部署`ID.json` | 分别表示最后成功发布和某次执行结果，不能替代数据卷或凭据备份 |

这些文件是私有部署元数据，没有新增公开配置API。保护访问权限，备份账本、凭据及数据卷，不手工编辑绑定、删除账本或复用旧工具强行认领。

已有卷必须与受保护账本中的服务、后端家族和卷名匹配。活动卷丢失或没有匹配的账本记录时，部署在变更服务前停止。核对原部署身份和存储引擎后，恢复经过验证的凭据、账本和数据卷备份。

部署用固定`.deploy.lock`内核锁覆盖更新和恢复，不能删/换锁文件或按时间抢锁。current只在服务器本地HTTP成功后原子推进。结果写result-<部署ID>.json，重复同一包会停止；同版本重建的新包可发布。

<a id="rollback"></a>

## 失败恢复与发布后回滚

| 情况 | 结果含义 | 下一步 |
| --- | --- | --- |
| 更新失败，旧版恢复且健康通过 | `recoveryStatus`/`remoteRecovery`=passed | 业务仍应按旧版验一次；修复新版本后生成新包 |
| 旧容器启动但旧健康失败 | failed | 不宣称恢复成功，保留日志/配置，检查依赖、数据兼容和旧端口路径 |
| 无旧成功版本的首次失败 | stopped或对应终态 | 核对本次残留与诊断，再生成修复后的新完整包 |
| 无需恢复 | not-needed | 根据实际失败阶段处理，不假定发布已完成 |
| 本地SSH退出/超时，远端无完整结果 | unknown | 新连接只读核对result/current/容器，不能自动重复发布或回滚 |
| 服务器stage=complete、`exitCode`=0，操作机公开地址复核失败 | 服务器可能已发布成功 | 先排查防火墙/DNS/外部网络；保留部署ID/result路径，不自动把成功状态改回失败 |

自动恢复时，部署工具先核对上一次发布记录中的数据卷映射和数据卷是否还在，再按原来的端口和健康检查路径启动并检查旧容器。记录损坏、卷找不到或同名卷指向另一处数据时，恢复会停止。容器能启动之后，仍须验证健康请求和业务数据。SDK通过`deploy.getDeployCommandState(error)`给出本地终止、远端执行和恢复状态，CLI分别展示。强杀/断电不执行trap，锁释放也不意味着副作用回退。

在隔离环境验证恢复时，分别模拟解包校验失败、服务更新失败、健康失败和 SSH 结果未知，核对上表状态以及实际业务和持久数据。源码仓库可用 `pnpm --filter @h-ai/deploy test:e2e` 检查脚本恢复分支；它启用所需夹具前置，但不能代替目标应用的真实数据库和业务恢复演练。

成功发布后需要主动回退时：

1. 确认目标版本与数据库Schema/数据兼容；不兼容则先停止写入，按已验证备份方案恢复数据。
2. 取出旧完整应用制品目录、匹配配置/环境备份，核对账本、受管凭据和项目/环境身份，保留当前诊断。
3. 恢复匹配配置，使用**当前CLI**和旧应用制品创建**新的全量发布**：

```sh
pnpm run deploy --env prod --artifact-dir .hai/build/docker/<上一批次目录>
```

4. 不加`--build`（防止把旧源码误构建为新制品），不加`--services`；让新部署ID走校验、更新和健康检查。
5. 核对新current指向回退发布、版本/API/登录/持久数据正确。不要只改current指针，不运行旧bundle或旧工具绕过账本与部署ID校验；离线同样先生成新包。

旧`buildId`通常保留serv/web应用镜像；重新打包的中间件仍由当前CLI固定版本规划，这一步不保证精确回退所有中间件版本。发布前单独核实引擎主版本、数据目录格式与Schema兼容；跨服务器、daemon或数据恢复也要独立验证。

回滚容器和配置之后，已保存的业务数据、数据库迁移、已发出的通知和已完成的付款仍然存在。生产发布前保留上一个发布包，备份数据库、数据卷、部署记录和凭据，安排维护窗口验证恢复步骤。
