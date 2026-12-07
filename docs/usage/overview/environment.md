# 环境要求

在本机运行 Hai 应用需要开发工具和浏览器。运行浏览器自动化、构建容器或打包原生应用时，再准备对应工具链。

<a id="准备本地环境"></a>
<a id="development-tools"></a>

## 运行开发命令

准备 Git、Node、pnpm 和本机可访问的 npm registry。当前仓库和 Fullstack 模板要求的 Node 范围是 `^22.23.4 || ^24.22.1 || ^26.12.1`，工具版本以当前项目的 `engines` 和 `packageManager` 为准。PowerShell 中把 `pnpm` 换成 `pnpm.cmd`。

```sh
# 对照项目的 engines 和 packageManager。
node --version
pnpm --version
git --version

# 如需固定 CLI 版本，先查询 registry 的发布版本。
pnpm view @h-ai/cli@latest version
```

创建项目后，在项目根目录运行 `pnpm exec hai --version`，查看当前项目使用的 CLI 版本。 [快速开始](../getting-started/README.md)

<a id="browser-tests"></a>

## 运行浏览器测试

先按项目的 Playwright 配置准备浏览器和测试依赖。有些测试会启动数据库、缓存或 LDAP 等夹具，需为本轮运行分配隔离的端口和数据。

```sh
# 已安装项目依赖且 Playwright 配置使用 Chromium 时，在工程根执行。
pnpm exec playwright install chromium
# 模板提供 test:e2e 脚本，脚本按项目配置启动应用和运行用例。
pnpm run test:e2e
```

<a id="container-deployment"></a>

## 构建和部署容器

构建机需运行 Docker 或 Podman。Windows 需要 Linux 容器。目标 Linux 需支持 Compose 的 `--pull never`，还需部署目录权限、端口、文件锁及系统工具。离线目标机通过归档加载镜像，运行依赖由镜像携带。 [服务器和离线前置](../configuration/delivery.md#离线交付与服务器条件)

<a id="native-tools"></a>

## 构建原生安装包

Android 需要 SDK、JDK 和签名配置。iOS 需要 macOS、Xcode 和相应签名。桌面包需要目标操作系统的 Rust、Tauri 工具链和系统依赖。`cap:sync` 更新原生工程里的 Web 资源。设备权限、推送和安全存储要安装实际构建的包后验证。 [原生交付参考](../configuration/delivery.md)
