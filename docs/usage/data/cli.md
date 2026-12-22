# @h-ai/cli 数据结构

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.md)

[最小接入](../function/cli.md#quick-start) · [接口参考](../function/cli.md#api-reference) · [配置](../configuration/cli.md)

<a id="cli-数据结构"></a>

刚构建完 `orders`，想找到可交付的文件？从终端输出的目录开始找。下面从一次镜像构建讲起，再看部署时怎么选同一批文件。CLI 把构建结果写到磁盘，把计划和预检报告打印到终端。应用的订单等业务数据由应用模块保存，CLI 自身有 0 张数据库表和 0 类缓存键。

<a id="files"></a>

## 文件产物

### 刚构建的文件在哪

先为 [示例工程配置两个镜像](../configuration/cli.md#image-build-example)。在 `orders/` 用 POSIX shell 执行以下命令。`>` 把平时打印在终端的 JSON 存到你指定的文件 `.hai/build-receipt.json`。

```sh
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

一次成功构建后的目录如下。`build-orders-image-…/` 是这次构建的文件夹，下面称它为「批次」。两个 `.tar` 是可以带到另一台机器的镜像文件。`manifest.json` 是这两份文件的清单，列出了版本、文件名和用于检查复制是否完整的摘要。

```text
orders/.hai/
├── build-receipt.json
└── build/docker/
    ├── latest
    └── build-orders-image-20261130-101300-a17f4d-1.2.3/
        ├── manifest.json
        ├── serv-1.2.3.tar
        └── web-1.2.3.tar
```

构建成功后，用回执里的 `artifactDir` 找到确切批次，再打开清单。

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
cat "$batch_dir/manifest.json"
```

`latest` 是个文本文件，内容是上图中的文件夹名。下一次构建成功后，它会改指新目录。要把刚检查过的镜像交给部署，用上一条命令读出的 `batch_dir`，两次构建即使同为 `1.2.3` 也能区分。

### 哪些文件由哪些命令写入

| 路径或记录 | 由谁写入 | 如何读取与保留 |
| --- | --- | --- |
| 工程源文件、`package.json`、`pnpm-workspace.yaml`（适用时） | `create` 生成。`add` 补依赖和 catalog，`generate` 写入业务骨架 | 一般纳入工程的版本管理。安装时由所选包管理器维护锁文件 |
| `hai.json`、`config/_<module>.yml`、`.env*` | `create` 提供模板。`add`、`init` 按命令补文件。部署向导可保存所选环境 | 应用和部署工具按各自入口读取。公共样例与私有覆盖分开存放 |
| `AGENTS.md`、`.agents/skills/` 及桥接入口 | `create`、`add`、`init` | 供开发工具在工程根读取。添加模块和补初始化时保留现有自定义文件 |
| `<context>/images/dependencies/` | 镜像构建准备的依赖输入副本 | Dockerfile 用它在复制源码前安装依赖。由构建机维护 |
| `.hai/build/docker/<batch>/` | 镜像目标 | 存放 `manifest.json` 和镜像 tar。部署从选定目录读取，并核对摘要 |
| `.hai/build/app/<platform>/<variant>/<batch>/`、`.hai/build/desktop/<platform>/<variant>/<batch>/` | 原生打包目标 | 存放该平台和变体的安装包与清单 |
| 镜像或原生批次父目录下的 `latest` | CLI 成功发布该类型的一个批次后写入 | 文本内容为一个相对批次目录名。成功的批次可按目录选择和保留 |
| 部署计划和升级预检报告 | `hai deploy --plan` 或 `hai upgrade` 输出到 stdout | 调用者可用重定向保存。部署记录另在执行交付后产生 |

<a id="project-files"></a>

### 工程文件的归属

想确认 `hai add ai --no-install` 往哪里写了东西？在 `orders/` 运行后，到 `packages/orders-serv/package.json` 找 `@h-ai/ai` 的依赖声明，到 `packages/orders-serv/config/_ai.yml` 看配置，在根目录的 `.agents/skills/` 找 AI 指引。执行 `hai add deploy` 时，部署工具依赖和 `hai.json` 里的 `deploy` 则放在根目录。API 模板的服务包在 `apps/<name>-serv/`，服务 YAML 和环境文件也随服务包放。 [按工程类型找配置](../configuration/cli.md#configuration-entry)

<a id="example-data"></a>

## 镜像批次、清单与回执

比如已经部署过一整套 `orders`，现在只重新构建 Web，可用 `PUBLIC_BASE_PATH=/orders hai build --target image --images web --json`。这次新目录里会有 `web-1.2.3.tar` 和 `manifest.json`。看 `images` 就知道这次带了哪些镜像，看 `primaryService` 和 `hasWeb` 就知道项目平时有哪些服务。下表解释如何读清单。

| 清单字段 | 类型与取值 | 核对内容 |
| --- | --- | --- |
| `version` | 数字常量 `5` | 镜像清单格式 |
| `appVersion`、`buildId` | 字符串 | 应用根清单的版本与本次构建编号 |
| `source.commit` | Git 提交 SHA 或 `unknown` | 构建时识别的工程源码提交 |
| `source.dirty` | `true`、`false` 或 `null` | 工程或本次构建输入是否有未提交变更。无法可靠判断时为 `null` |
| `primaryService` | `serv` 或 `web` | 工程主角色。工程配置了 `serv` 时取 `serv` |
| `partial` | 布尔值 | 本次是否只构建了工程的部分镜像角色 |
| `hasWeb`、`webBasePath` | 布尔值和字符串 | 完整工程的 Web 拓扑和挂载目录。空字符串表示域名根 |
| `servContainerPort`、`webContainerPort` | 可省略，整数 `1` 至 `65535` | 工程声明的容器内端口，增量构建也会保留 |
| `images` | 1 到 2 项，角色唯一 | 本次实际导出的镜像。每项含角色 `name`、相对文件名 `file`、批次镜像引用 `imageRef` 和 64 个十六进制字符的 `sha256`。CLI 另写入镜像的 `platform`，如 `linux/amd64`，并在已配置时写入 `containerPort` |

每个批次放在 `.hai/build/docker/build-<工程>-image-<buildId>/`。`buildId` 由构建机本地时间 `YYYYMMDD-HHmmss`、六位十六进制随机串和应用版本组成。构建或更新 `latest` 失败时，CLI 尝试回收本次输出，之前成功的批次仍可选用。

以下是 `orders` 版本 `1.2.3` 的增量清单。提交与摘要为文档样例。真实部署用实际归档的 SHA-256 校验文件内容。

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-101530-4c92ae-1.2.3",
  "source": {
    "commit": "0123456789abcdef0123456789abcdef01234567",
    "dirty": false
  },
  "partial": true,
  "hasWeb": true,
  "webBasePath": "/orders",
  "servContainerPort": 3000,
  "webContainerPort": 8080,
  "images": [
    {
      "name": "web",
      "file": "web-1.2.3.tar",
      "imageRef": "localhost/hai-orders-web:20261130-101530-4c92ae-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 8080
    }
  ]
}
```

读这份清单时，`appVersion: "1.2.3"` 是 `orders/package.json` 的版本，`version: 5` 是清单格式版本。`partial: true` 和 `images` 中只有 `web` 表示这次只带了 Web。在已有完整部署的服务器上，可以用这批文件单独更新 Web。`source.dirty: false` 表示构建时未发现未提交的改动。

前面保存的构建回执用另一套格式，`schemaVersion` 为 `1`。下例节选这次 Web 构建的绝对路径，完整回执还包含上面那份 `manifest`。

```json
{
  "schemaVersion": 1,
  "artifactDir": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3",
  "manifestPath": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3/manifest.json"
}
```

自动化可读取 `artifactDir` 来选定构建结果。使用 TypeScript SDK 时，可以从可信工程路径和所需角色出发校验回执、清单和 tar 摘要，再交付制品。 [程序化制品核验](../function/deploy.md#programmatic-release-verification)

<a id="native-artifacts"></a>

## 原生安装包清单

如果要把 `orders` 的 Windows 桌面程序发给同事，在配好 [Tauri 工程和构建工具](../configuration/cli.md#native-build-example) 的 Windows x64 主机上进入 `orders/` 并执行以下命令。

```sh
hai build --target desktop --platform windows --arch x64
```

终端打印的路径就是要发给同事的安装文件。也可以在 `.hai/build/desktop/windows/release/` 中找到本次批次，在其中的 `manifest.json` 查看 `files`。下面的 `file` 是相对批次目录的路径，实际文件名是 `orders-windows-x64-release-1.2.3-setup.exe`。

原生制品按目标、平台和 `debug`／`release` 变体分目录保存。`manifest.json` 中 `kind` 为 `app` 或 `desktop`，`platform` 记录目标平台，桌面包另有 `arch`。`buildId`、`appVersion` 和 `commit` 标记本次构建。`files[].file` 相对批次目录。安装包文件附 `sha256`，目录形式的 macOS `.app` 只列相对路径。

下面节选一个 Windows 桌面安装包的记录，其中路径和摘要为文档样例。

```json
{
  "kind": "desktop",
  "platform": "windows",
  "arch": "x64",
  "variant": "release",
  "files": [
    {
      "file": "apps/orders-desktop/nsis/orders-windows-x64-release-1.2.3-setup.exe",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

<a id="deployment-records"></a>

## 部署计划和交付记录

要先确认「这次部署会用哪两个镜像、用什么端口」，在 `orders/` 运行下面的命令。使用上面保存的两镜像回执，先准备 [测试环境配置](../configuration/cli.md#deploy-environment-example)。`--plan` 只打印计划。

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
hai deploy packages/orders-serv --env test --plan --artifact-dir "$batch_dir"
```

看 `environment` 是否为 `test`，`artifact.directory` 是否是你已检查过的批次，`target.hostPort` 是否为测试服务器要开的端口。例如测试配置改成了 `18080`，计划就应显示 `18080`。这也能确认 `serviceDir` 指向 `orders/packages/orders-serv`。

`hai deploy --plan` 输出的 `root` 与 `serviceDir` 分别标识工程根和实际扫描的应用包。`environment` 为所选环境，`configuration.files` 和 `configuration.environmentKeys` 列出文件与变量名。容器计划还报告制品、目标、选中和保留的服务，以及现有发布基线。下面节选一次 Web 增量计划的字段。

再看一个只更新正式环境 Web 的例子。选中上面只包含 Web 的批次，加上 `--services web --plan --inspect-remote` 核对目标。假设服务器上已有完整发布，并且 API 服务和数据库都要保留，计划会像下面这样。字段有节选。

```json
{
  "projectName": "orders-prod",
  "environment": "prod",
  "serviceDir": "/workspace/orders/packages/orders-serv",
  "artifact": {
    "version": "1.2.3",
    "buildId": "20261130-101530-4c92ae-1.2.3",
    "verified": true
  },
  "selected": ["web"],
  "retained": ["serv", "db"],
  "baseline": { "required": true, "state": "verified", "release": "orders-prod-42" }
}
```

在这份计划里，`selected` 表示将替换 `web`，`retained` 表示沿用 `serv` 和 `db`。`artifact.verified: true` 表示本地文件通过校验。`baseline` 是服务器上供本次更新沿用的完整发布。`verified` 表示找到了符合要求的发布。`not-inspected` 表示还没读远端，`missing` 表示没找到，`unavailable` 表示远端无法核实。

`artifact.verified` 表示本地制品通过校验。远端基线由 `baseline.state` 描述，取值包括 `not-inspected`、`verified`、`missing`、`unavailable`。用 `--plan --inspect-remote` 读取远端基线。实际发布会再核验部署条件。离线打包输出制品归档、应用脚本及交付目标文件。以应用版本 `1.2.3` 和 `--output .hai/orders-test.tar` 为例，终端会报告 `.hai/orders-test-1.2.3/orders-test-1.2.3.tar` 的绝对路径。SSH 交付后的发布记录、步骤和结果由远端保存，可按终端打印的部署 ID 查询。 [部署产物、步骤与结果](deploy.md)

<a id="upgrade-report"></a>

## 升级预检报告

例如准备把 `orders` 升到团队选定的 `1.2.3`，先用 `hai upgrade 1.2.3` 查看目标版本的发布和本地依赖。命令把报告打印到终端。例中的版本用于说明字段，运行时换成已发布的精确版本。

| 字段 | 数据与读法 |
| --- | --- |
| `version`、`releaseComplete`、`modified` | 请求的精确版本、检查范围内发布是否齐备、预检是否修改工程。`modified` 固定为 `false` |
| `releases[]` | 包名、可用标志和问题列表。`release-or-artifact-unavailable` 表示注册表发布或制品检查失败 |
| `drift[]` | 按消费方 `package.json` 记录包名、解析后的声明版本、可选的已安装版本与问题。问题包括 `declared-version-drift`、`installed-version-drift`、`not-installed`、`lock-version-drift` |
| `skills[]` | 模板 Skill 名称和状态。`missing` 表示未落盘，`current` 表示与目标发布一致，`customized-or-older` 表示内容有差异 |
| `dirtyFiles[]`、`customizations` | Git 状态行和检测到的 overrides、patches 名称。用于升级前检查本地改动 |

下面是虚构目标版本的一段报告，展示发布齐备而本地仍有依赖差异时的读法。

```json
{
  "version": "1.2.3",
  "releaseComplete": true,
  "modified": false,
  "drift": [
    {
      "package": "@h-ai/core",
      "source": "packages/orders-serv/package.json",
      "declared": "1.2.2",
      "installed": "1.2.2",
      "issues": ["declared-version-drift", "installed-version-drift", "lock-version-drift"]
    }
  ]
}
```

`releaseComplete` 为 `true` 时，命令可以成功退出并同时列出依赖差异。核对 `drift` 后再决定要更新哪些工作区。 [升级预检命令](../function/cli.md#diagnostics)
