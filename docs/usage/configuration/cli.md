# @h-ai/cli 配置

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.md)

[最小接入](../function/cli.md#quick-start) · [接口参考](../function/cli.md#api-reference) · [数据结构](../data/cli.md) · [配置项与归属](#configuration-fields)

<a id="cli-配置"></a>

生成的服务在 `config/_core.yml` 中配置 `tracing` 与 `telemetry`。默认传播 W3C 链路，上报默认关闭。 [分布式追踪](../operations/tracing.md)

<a id="configuration-entry"></a>

## 配置入口

以 `hai create orders --type fullstack --frontends web --defaults` 生成的工程为例。`orders/` 就是这里说的「工程根」，也就是下列两个文件并排放的地方。

```text
orders/
├── package.json                         应用名字、版本和开发命令
├── hai.json                             构建和部署设置
├── .env.test                            测试环境的共享设置
├── .env.test.local                      你添加的测试环境私有覆盖
└── packages/orders-serv/config/_serv.yml  API 服务的运行设置
```

| 想做什么 | 去哪里改 |
| --- | --- |
| 让归档文件名带上版本 `1.2.3` | 在 [`orders/package.json`](#package-json) 改 `"version"` |
| 指定 Web 镜像用哪个 Dockerfile | 在 [`orders/hai.json`](#haijson) 找到 `build.images` 里 `name` 为 `web` 的那一项，改其中的 `dockerfile` |
| 只把测试环境的对外端口改成 `18080` | 在 [`orders/.env.test.local`](#deploy-environment-example) 设置端口 |
| 让这次 Web 构建用 `/orders` 作为网址前缀 | [运行命令时](#image-build-example)设置 `PUBLIC_BASE_PATH=/orders` |

`hai build` 默认执行当前目录 `package.json` 里的 `scripts.compile`。构建镜像、手机或桌面安装包时，CLI 从当前目录向上找最近的 `hai.json`，用它所在目录作为工程根。`hai deploy packages/orders-serv` 检查该服务包在 `pnpm-lock.yaml` 中的依赖和运行配置，再到工程根读 `hai.json` 的 `deploy`。

| 生成项目 | 运行配置目录 | 环境文件的默认目录 |
| --- | --- | --- |
| 单包应用 | 根目录的 `config/` | 工程根 |
| API workspace | `apps/<name>-serv/config/` | `apps/<name>-serv/` |
| Fullstack workspace | `packages/<name>-serv/config/` | 工程根 |

部署时，应用包存在 `.env` 就使用该包目录，否则使用锁文件根目录。`--env-dir` 可明确覆盖，路径相对 `--cwd`。`--env test` 要求对应目录存在 `.env.test`。`development` 与 `production` 分别解析为 `dev` 和 `prod`。`local` 和 `example` 保留给文件用途。

应用运行参数由所属宿主和模块读取。生成工程的覆盖优先级从高到低为进程变量、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML 或 `hai.json` 中的基础配置。私有值放在 `.env.<mode>.local` 或部署环境的秘密注入渠道。改完下次命令或启动时重新加载。 [环境文件与配置合并](runtime.md#配置从哪里来)

启用缓存的 SvelteKit 工程通过 Core 选择限流存储。`.env.example` 中的 `HAI_E2E` 和 `HAI_E2E_MOCK` 只作说明。仅在隔离的测试环境中设为 `1`，这会允许本地后端和内存限流。生产部署移除两个开关。`NODE_ENV` 或 `HAI_CORE_ENV` 任一为 `production` 时，Kit 登录 Cookie 始终启用 `Secure`。

<a id="configuration-fields"></a>

## 配置清单

<a id="package-json"></a>

### package.json（应用叫什么、有哪个版本）

`package.json` 是包管理器使用的工程文件，`hai create` 会生成它。下面是 `orders/package.json` 的节选。修改应用版本时，只在原文件中把生成的 `0.1.0` 改成 `1.2.3`，其他字段照常保留。

```json
{
  "name": "orders",
  "version": "1.2.3",
  "packageManager": "pnpm@12.31.0"
}
```

| `package.json` 里的字段 | 在这个例子里有什么作用 |
| --- | --- |
| `name` | 工程名。构建和部署需要有效名称。比如 `@shop/orders` 去掉 `@shop/` 后得到 `orders`，用来组成镜像名 `hai-orders-web` 和构建目录名 `build-orders-image-…` |
| `version` | 应用版本。镜像和原生打包必填，最长 80 字符，如 `1.2.3` 或 `1.2.3-beta.1`。构建后会看到 `web-1.2.3.tar` |
| `packageManager` | 写明用哪种工具装依赖、跑项目脚本。`pnpm@12.31.0` 表示工具是 pnpm，工具版本是 `12.31.0`。单包应用也可选 `npm` 或 `yarn` |

例如在 `orders/` 运行 `hai build` 会用 pnpm 执行这个文件里的 `scripts.compile`。CLI 先在执行脚本的目录查锁文件，依次看 `pnpm-lock.yaml`、`yarn.lock`、`package-lock.json`，再看 `packageManager`。前面都找不到时，有 `pnpm-workspace.yaml` 就使用 pnpm，编译命令也以 pnpm 作为最后的默认值。

<a id="haijson"></a>
<a id="工程标识与-haijson"></a>

### hai.json（构建什么、部署到哪）

以下字段都写在 `orders/hai.json`。例如 `build.images[].dockerfile` 的意思是打开 `build`，在 `images` 列表中找到要改的镜像，再改该项的 `dockerfile`。页面下方有 [完整的镜像设置示例](#image-build-example)。

| 路径 | 类型、默认值与适用条件 | 用途 |
| --- | --- | --- |
| `build.images` | 镜像构建必填。包含 1 到 2 项 | 列出要构建的镜像，例如 API 和 Web 各一项 |
| `build.images[].name` | 必填，`serv` 或 `web`，每种最多一项 | `serv` 为独立 API 服务，`web` 为静态站点或 SSR 应用 |
| `build.images[].dockerfile` | 必填，构建机上存在的文件路径。相对路径以工程根为起点 | 所选角色的镜像定义 |
| `build.images[].context` | 目录路径，默认 `.`。允许明确指定的项目外构建上下文 | 引擎可读取的文件范围。使用构建者控制的目录，并用 ignore 文件限定构建输入 |
| `build.images[].containerPort` | 可省略，整数 `1` 至 `65535` | 镜像内部监听端口。部署对外端口由 `deploy.provider.expose` 配置 |
| `build.app` | `--target app` 必填。项目内已有 Capacitor 工程的相对路径数组，至少一项 | 选择 Android 或 iOS 工程。独立移动项目可用 `["."]` |
| `build.desktop` | `--target desktop` 必填。项目内已有 Tauri 工程的相对路径数组，至少一项 | 选择桌面工程 |
| `deploy` | 部署必需。对象结构由 `@h-ai/deploy` 的 `DeployConfigSchema` 校验 | 保存目标平台、主机、入口和依赖服务设置。按目标环境注入连接和凭据 |

完整的部署字段和平台约束见[Deploy 配置](deploy.md#configuration-fields)。

<a id="download-settings"></a>

### 下载源与代理

下载配置用于镜像构建、容器内 Android 构建及 Docker SSH 依赖镜像准备。显式命令参数覆盖本次执行。首次交互时，CLI 可以询问未设置的项目默认值并保存到 `hai.json`。使用 `--yes`、镜像构建的 `--json` 或非交互终端时，按已保存配置和下表缺省值解析。

| 路径 | 类型、默认值与适用条件 | 用途 |
| --- | --- | --- |
| `build.sources.image.type` | `official`（缺省）、`cn`、`custom` | `official` 使用原镜像引用，`cn` 为 Docker Hub 和 GHCR 选用预置镜像站 |
| `build.sources.image.registries` | `custom` 必填。原仓库主机名到镜像仓库的非空映射 | 目标使用 HTTPS 仓库，可带路径前缀，例如 `mirror.example.com/docker.io`。为所用原仓库逐一配置映射 |
| `build.sources.npm.type` | `official`（缺省）、`cn`、`custom` | 默认使用 `https://registry.npmjs.org`，`cn` 使用 `https://registry.npmmirror.com` |
| `build.sources.npm.registry` | `custom` 必填。HTTP(S) URL，可带注册表路径 | 使用无账号密码、查询和片段的地址 |
| `build.proxy.mode` | `inherit`（缺省）、`system`、`custom`、`none` | 继承进程变量、读取 Windows/macOS 静态代理、使用指定代理或禁用。`system` 遇到 PAC 或不支持的平台时报错 |
| `build.proxy.url` | `custom` 必填，HTTP(S) 代理地址 | 使用构建环境可访问的主机和端口。自定义地址使用无认证、路径、查询和片段的形式。IPv6 地址写在方括号中 |
| `build.proxy.bypass` | 可省略，逗号分隔字符串 | 覆盖继承的代理例外列表。`none` 模式清空例外值 |

`inherit` 读取 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY` 及相应小写变量，大写值优先。HTTPS 代理缺省时沿用 HTTP 代理。Docker 或 Podman 引擎本身拉取镜像所需的代理在引擎侧设置。 [命令覆盖选项](../function/cli.md#download-switches)

<a id="build-environment"></a>

### 命令进程环境

| 变量 | 默认值与生效范围 | 用途 |
| --- | --- | --- |
| `HAI_CORE_DEFAULTLOCALE`、`LC_ALL`、`LC_MESSAGES`、`LANG` | CLI 依序使用第一个非空值。`zh`、`ja`、`en` 分别映射为三种语言，`C` 和 `POSIX` 映射为英语 | 选择终端消息。生成应用的语言由应用配置决定 |
| `HAI_BUILD_STATIC` | 省略或 `0` 使用正常编译。`1` 用于 website 模板的 `compile` 目标 | 启用静态预渲染，输出到 `build/` |
| `PUBLIC_BASE_PATH` | 空值表示站点根。非空值须为站内绝对目录，例如 `/orders`。用于 `compile` 或配置了 Web 角色的 `image` | 生成带前缀的 Web 地址。增量镜像使用与现有部署相同的值。末尾斜杠、查询、片段和 `.`、`..` 路径段会报错 |
| `HAI_CORE_NAME`、`HAI_CORE_ENV` | 原生名称和环境模式按 Core 配置和环境文件解析。可用进程变量覆盖 | 分别控制原生显示名与所读环境。Capacitor 或 Tauri 名称与原生制品文件名有各自来源 |
| `HAI_ANDROID_KEYSTORE`、`HAI_ANDROID_STORE_PASSWORD`、`HAI_ANDROID_KEY_ALIAS`、`HAI_ANDROID_KEY_PASSWORD` | Android 容器 Release 签名时必填，在运行构建命令的进程中提供 | 选择签名文件、别名和密码。Debug 使用调试签名 |
| `CARGO_TARGET_DIR` | 可省略。桌面端默认用原生工程的 `src-tauri/target` | 自定义 Rust 构建输出目录。相对路径以 `src-tauri/` 为起点 |
| `npm_config_registry` | `hai upgrade` 读取。默认 `https://registry.npmjs.org/` | 指定可选路径的 HTTPS 注册表，地址使用无认证形式。构建 npm 下载源由 `build.sources.npm` 单独配置 |

单独运行 `hai build` 时，Web 编译和镜像构建从命令进程读取上述公开构建开关。运行期 `PUBLIC_*` 和 `VITE_*` 值可被投影给浏览器，应用凭据应留在私有服务端配置。 [原生显示名和签名准备](../getting-started/build.md#native-builds)

<a id="configuration-examples"></a>

## 配置示例

<a id="image-build-example"></a>

### 为 orders 配置镜像

Fullstack 项目启用 Web 后，应用根具有一份 `hai.json`。下面展示镜像部分的完整设置。将 `build` 合并进已有文件，保留 `deploy` 及其它已有设置。两个 Dockerfile 需对应工程里的真实文件。

```json
{
  "build": {
    "images": [
      { "name": "serv", "context": ".", "dockerfile": "images/serv.Dockerfile", "containerPort": 3000 },
      { "name": "web", "context": ".", "dockerfile": "images/web.Dockerfile", "containerPort": 8080 }
    ]
  }
}
```

保存后在 `orders/` 用 POSIX shell 运行下面的命令。它给这次 Web 构建加上 `/orders` 前缀。部署后，访问网站首页要打开 `/orders/`。

```sh
PUBLIC_BASE_PATH=/orders hai build --target image --json
```

命令输出 JSON。看 `manifest.images`，应有 `serv` 和 `web` 两项，端口分别为 `3000` 和 `8080`。`manifest.webBasePath` 应为 `/orders`。 [镜像清单和输出路径](../data/cli.md#example-data)

<a id="native-build-example"></a>

### 分别构建移动端和桌面端工程

若创建 `orders` 时还选择了 `app` 和 `desktop`，在同一份 `hai.json.build` 中增加下面两个字段。路径必须指向已经存在的原生工程。

```json
{
  "app": ["apps/orders-app"],
  "desktop": ["apps/orders-desktop"]
}
```

Android 可以先用 `hai build --target app --platform android --runtime auto --debug` 核对调试包流程。在与目标平台匹配的主机上运行 `hai build --target desktop`，终端输出所生成的安装包路径。 [原生制品的目录](../data/cli.md#native-artifacts)

<a id="registry-example"></a>

### 容器构建使用公司的 npm 镜像

保留前例的 `build.images`，将下面的 `sources` 与 `proxy` 合并到 `build`。把示例 registry 地址换成构建机能访问的内部地址。

```json
{
  "sources": {
    "npm": { "type": "custom", "registry": "https://npm.example.com/" }
  },
  "proxy": { "mode": "none" }
}
```

下次镜像构建使用该 npm 下载源并直连。需要单次切回官方源时用 `hai build --target image --yes --npm-source official`，以后省略该选项即继续使用工程默认设置。自定义 Dockerfile 通过 `HAI_NPM_REGISTRY` 接收下载源，使用非官方源前应确认 Dockerfile 声明并消费该参数。

<a id="deploy-environment-example"></a>

### 为 test 选择交付设置

例如 Web 在容器里监听 `8080`，你也希望测试服务器默认对外开放 `8080`。在 `orders/hai.json` 找到顶层的 `"deploy"`，在它的 `"provider"` 下设置 `"expose": { "hostPort": 8080 }`。下面是这份文件中 `"deploy"` 的完整示例值，可用于先制作离线交付包。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "remote": { "runtime": "auto" },
    "expose": { "hostPort": 8080 }
  }
}
```

假如测试服务器的 `8080` 已被占用，在 `orders/.env.test.local` 单独设置 `18080`。保留同目录下生成的 `.env.test`，这样 CLI 才能选择 `test`。

```dotenv
HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=18080
```

完成镜像构建后，在 `orders/` 运行下面的命令，使用最近一次成功构建。计划里的 `target.hostPort` 应变成 `18080`，镜像清单里的 Web 容器端口仍是 `8080`。命令开头也可加 `HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=28080`，就能在这次计划中看到 `28080`，无需改文件。

```sh
hai deploy packages/orders-serv --env test --plan
```

实际连接 SSH 时，将 `HAI_DEPLOY_PROVIDER_SSH_HOST`、`HAI_DEPLOY_PROVIDER_SSH_USERNAME` 和相应认证设置放在私有环境文件中。交互向导保存整段 `HAI_DEPLOY_PROVIDER` 时，会清除同一文件中此前对这段配置的单项覆盖。 [离线交付场景](../function/cli.md#deployments)
