# @h-ai/tools

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tools 在 Node 和浏览器中定义、校验、授权和调用业务工具。Node 服务可以用宿主文件接口生成和读取产物。需要将工具调用放进持久队列时，由宿主安装 [Tools Runner](../tools-runner/README.md)。

[框架首页](../../README.md)

## 快速开始

在使用本模块的项目中安装。

```sh
pnpm add @h-ai/tools zod@^4
```

[依赖与接入顺序](../../docs/usage/function/tools.md#module-dependencies) · [定义并执行一个求和工具](../../docs/usage/function/tools.md#quick-start)

## 配置清单

直接定义或登记工具。使用产物工厂时由宿主提供已经授权的文件读写接口。 [配置入口](../../docs/usage/configuration/tools.md)

## 功能说明

| 任务               | 调用入口                     | 专节                                                       |
| ------------------ | ---------------------------- | ---------------------------------------------------------- |
| 定义输入与执行函数 | `tools.define`               | [用法](../../docs/usage/function/tools.md#definitions)     |
| 注册并授权         | `tools.createRegistry`       | [用法](../../docs/usage/function/tools.md#registry)        |
| 校验后执行         | `registry.execute`           | [用法](../../docs/usage/function/tools.md#registry)        |
| 在 Node 处理文件   | `tools.createArtifactTools`  | [用法](../../docs/usage/function/tools.md#artifact-jobs)   |
| 在 Node 修改原型   | `tools.createPrototypeTools` | [用法](../../docs/usage/function/tools.md#prototype-tools) |

[全部接口、参数与示例](../../docs/usage/function/tools.md#api-reference)

使用已安装包的 [容器作业](jobs/README.md) 时，从 `jobs/` 构建镜像。`preview_build` 随包提供 `npm-shrinkwrap.json`，镜像内通过 `npm ci` 安装预览编译器。

## 数据结构

定义和注册器留在当前进程。宿主保存产物字节、版本和业务归属。 [进程内数据与产物](../../docs/usage/data/tools.md)

## 开发测试

在仓库根目录执行。先激活 Python 虚拟环境。作业测试还需要 Office 库和独立的预览编译器。

```sh
pnpm exec turbo run typecheck lint build test --filter=@h-ai/tools
python3 -m pip install -r packages/tools/jobs/tests/requirements.txt
npm ci --prefix packages/tools/jobs/preview_build --ignore-scripts --no-audit --no-fund
pnpm --filter @h-ai/tools test:jobs
```

## 许可证

Apache-2.0
