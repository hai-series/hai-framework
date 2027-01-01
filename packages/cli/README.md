# @h-ai/cli

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

用 `hai` 创建应用、添加模块、生成基础代码，并构建 Web、API 与原生制品。完整操作流程和配置含义见[使用指南](../../docs/usage/README.md)。

[框架首页](../../README.md)

## 快速开始

在开发环境安装 CLI。

```sh
pnpm add -g @h-ai/cli@latest
```

使用符合 `engines` 的 Node.js（`^22.23.4 || ^24.22.1 || ^26.12.1`）和 pnpm `>=12.31.0`。安装后运行 `hai --version`，或用 `pnpm view @h-ai/cli@latest version` 查询当前发布标签。PowerShell 使用 `pnpm.cmd`。

[依赖与接入顺序](../../docs/usage/function/cli.md#module-dependencies) · [生成并启动一个网站](../../docs/usage/function/cli.md#quick-start)

## 配置清单

生成的服务在 `config/_core.yml` 中配置 `tracing` 与 `telemetry`。默认传播 W3C 链路，上报默认关闭。 [分布式追踪](../../docs/usage/operations/tracing.md)

命令行选项控制本次执行，工程中的 `hai.json` 保存构建与发布配置。

生成工程的 `.env.example` 列出运行入口。带缓存的 SvelteKit 工程还列出共享状态的测试开关，生产部署须移除这些开关。

创建全栈工程时，只有选中的移动端和桌面端会在各自的应用目录下生成 `.env.example`，其中仅包含公开的连接配置。

在[模块配置清单](../../docs/usage/configuration/cli.md)中查阅配置入口、默认值、取值限制和生效条件。

## 功能说明

| 任务                     | 调用入口     | 专节                                                     |
| ------------------------ | ------------ | -------------------------------------------------------- |
| 创建应用与工作区         | `hai create` | [用法](../../docs/usage/function/cli.md#projects)        |
| 选择管理界面与跨端列设置 | `hai create` | [用法](../../docs/usage/function/cli.md#admin-templates) |
| 补齐已声明模块的配置     | `hai init`   | [用法](../../docs/usage/function/cli.md#projects)        |
| 给 Hai 工程添加模块      | `hai add`    | [用法](../../docs/usage/function/cli.md#projects)        |
| 生成交付制品             | `hai build`  | [用法](../../docs/usage/function/cli.md#builds)          |

[全部接口、参数与示例](../../docs/usage/function/cli.md#api-reference)

生成工程从 `AGENTS.md` 进入本项目的开发规范。在工程根运行 `pnpm lint`，先执行 `check:app`，再执行 ESLint。单独运行子包 lint 会漏掉跨文件检查。用 `pnpm check:app --base origin/main` 检查受影响的包和未跟踪源码，完整检查省略基线。见[应用检查与结果处理](../../docs/usage/function/cli.md#app-checks)。

## 数据结构

模块没有自建数据库表。

查看[数据结构](../../docs/usage/data/cli.md)，了解生成的工程、配置、构建缓存和发布记录。

## 开发测试

在仓库根目录执行。

```sh
pnpm --filter @h-ai/cli typecheck
pnpm --filter @h-ai/cli lint
pnpm --filter @h-ai/cli build
node packages/cli/dist/index.js create ../my-app
pnpm --filter @h-ai/cli test
pnpm check:skills
pnpm --filter @h-ai/cli test:scaffold-gates
pnpm --filter @h-ai/cli test:deploy-gates
```

脚手架门禁实际安装、编译并运行生成项目的测试和浏览器流程。下载源用例和部署门禁需要 Podman 或 Docker。Linux 门禁安装依赖时默认使用 ONNX 的 CPU 运行库，可以通过 `ONNXRUNTIME_NODE_INSTALL_CUDA` 指定 CUDA 版本。

浏览器用例使用本机 Google Chrome。可以运行 `pnpm --filter @h-ai/cli exec playwright install chrome` 准备系统 Chrome。Linux 上也可以通过 Bubblewrap 使用 Playwright 缓存的 Chrome for Testing，挂载仅对本次门禁进程可见。

```sh
pnpm --filter @h-ai/cli exec playwright install chromium
chrome=$(pnpm --filter @h-ai/cli exec node --input-type=module -e 'import { chromium } from "playwright"; process.stdout.write(chromium.executablePath())')
bwrap --bind / / --dev-bind /dev /dev --proc /proc --tmpfs /opt \
  --ro-bind "$(dirname "$chrome")" /opt/google/chrome \
  -- pnpm --filter @h-ai/cli test:scaffold-gates
```

如果 Linux 的容器桥接网络无法解析下载源，将 `HAI_CLI_DOWNLOAD_GATE_NETWORK=host` 传给门禁。该选项将下载源用例的构建网络设为宿主网络。设置 `CI=true` 可让该用例使用官方源。根目录的 `pnpm e2e` 只向 CLI 脚手架测试透传这个网络选项，直接运行 `test:scaffold-gates` 时也可设置。

在仓库运行 SSH 部署门禁时，可用 `HAI_DEPLOY_E2E_NPM_MIRROR` 指定宿主和构建容器都能访问的 npm 源。测试把它传给安装命令和 CLI 的 `--npm-registry`，覆盖首次构建、增量构建和离线包。省略时沿用默认源。

`--generate` 和 `--i18n` 分别定向检查生成路由及终端语言。测试后端与用户配置隔离。生产数据、第三方服务和真实设备交互须在各自环境验证。Windows 原生门禁需要 Rust/MSVC，并显式设置 `HAI_CLI_NATIVE_BUILD=1`。

## 许可证

Apache-2.0
