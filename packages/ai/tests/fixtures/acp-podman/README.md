# 双层 Rootless Podman 验收

这里存放验收使用的测试夹具。模型响应、镜像和离线依赖由夹具准备，验收入口启动实际执行环境并检查结果。

## Runner 节点验收

在具备两块独立任务盘的 Linux x64 执行节点运行。测试用模型网关返回固定的 Responses 工具调用。ACP、Codex CLI、`hai create`、Podman、数据库和生成的应用均实际运行。

在仓库根目录构建当前代码并准备测试镜像。

```sh
pnpm exec turbo run build '--filter=@h-ai/*' --continue=dependencies-successful
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
bash packages/ai/tests/fixtures/acp-podman/prepare.sh sha256:<imageId> localhost/hai-acp-podman-test:local
```

将 `sha256:<imageId>` 换成构建返回的完整镜像 ID。准备脚本使用仓库 CLI 生成同名工程，将仓库包打成 tarball，按现有安装策略解析第三方依赖，再将锁文件、离线包缓存和固定摘要的数据库镜像装入测试镜像。测试时 Codex 会在一个新工作区再次执行 `hai create`。请先检查执行节点的挂载、账户和容量。 [节点准备](../../../../../docs/usage/development/ai-acp.md#nested-rootless-podman)

```sh
HAI_ACP_NESTED_PODMAN_IMAGE=localhost/hai-acp-podman-test:local \
HAI_ACP_NESTED_PODMAN_SLOTS=/srv/hai-runner/slot-1:/srv/hai-runner/slot-2 \
HAI_ACP_NESTED_PODMAN_RESULTS="$PWD/tmp/hai-acp-podman-results" \
pnpm --filter @h-ai/ai test:acp-podman
```

任务磁盘的单盘容量加 193 MiB 须落在测试的 11000 MiB 预留内。测试产物包含 ACP 工具事件、模型夹具收到的工具结果和从工作区补丁读回的应用验收记录。取消与失租用例会核对磁盘锁、外层引擎和记录最终状态。

## 工作台和双 Docker Worker 验收

```sh
pnpm --filter agent test:compose
HAI_AGENT_TEST_DB=mysql pnpm --filter agent test:compose
```

工作台用例以 `compose` 参数调用 `prepare.sh`，使用 `model.mjs` 驱动两次 Codex 工具调用。每轮在独立的内层 Podman 上使用 `compose/compose.yaml` 启动 PostgreSQL 和 Redis，并在测试容器中完成应用集成测试、构建、启动及读写检查。工作台用例核对 SSE、两个 Worker 的回执和最终界面。 [部署与截图验收](../../../../../apps/agent/deploy/README.md#双-worker-验收)
