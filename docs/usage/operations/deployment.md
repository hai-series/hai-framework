# 发布、验收与回退

以下以启用了 Deploy 的 Fullstack 订单运营台为例。部署命令在工程根执行，`test` 指已经配置的隔离环境。SSH 目标需要先准备容器运行时、SSH 身份、目录和端口。初次上线还要确认 DNS、HTTPS、持久数据和备份。 [目标服务器配置](../configuration/delivery.md)

<a id="inspect-release-plan"></a>

## 先核对环境、制品和服务

用本地计划确认目标和制品，用远端检查确认是否已有成功基线。

```sh
# 只读本地配置、目标、服务选择和可用制品。
pnpm run deploy --env test --plan
# 通过 SSH 读取远端成功基线。
pnpm run deploy --env test --plan --inspect-remote
```

`baseline.state` 为 `verified` 时，`baseline.release` 标出已确认的远端发布。看到 `not-inspected` 就查远端，看到 `unavailable` 就核对连接，首次上线出现 `missing` 时走全量。准备上线的环境与计划中的目标要一致。密码和令牌通过操作机私有环境或项目配置的安全来源提供，排错时按字段名查。 [环境与秘密来源](../configuration/delivery.md#环境和秘密的来源)

<a id="deliver-and-verify"></a>

## 做一次完整发布

首次上线或改变服务拓扑时，执行全量。下面三个命令适用不同交付方式，选其中一个。示例需有相应构建产物或可工作的容器构建环境。

```sh
# 构建应用镜像并更新 SSH 目标。
pnpm run deploy --env test --build

# 只生成完整交付包，后续按包内 README.txt 选择上传或离线安装。
pnpm run deploy --env test --build --bundle-only

# 使用已构建镜像时，用构建输出中真实的批次路径替换下面示例。
pnpm run deploy --env test --artifact-dir .hai/build/docker/example-build-id
```

完整交付包默认包含 `.tar.gz` 和配套脚本。若只带归档到 Linux，解包后读 `APPLY.txt`。启用或改变 HTTPS 布局要走全量，使用已有证书或准备满足要求的域名与 Certbot 环境。 [打包与手工部署](../configuration/delivery.md#只复制归档时手工部署) · [HTTPS 配置](../configuration/delivery.md#可选https证书)

通过一次业务操作验收。打开公开入口，用测试账号登录，确认旧订单仍可查询、筛选结果正确，刷新后再查看一次。记录部署 ID、实际地址、验收账号角色和结果。下面的截图展示生成的 Fullstack 应用的登录入口。

![生成的 Fullstack 应用部署后的登录入口](../images/deployment-login-desktop.png)

## 只更新订单页面

已有成功全量基线，且本次变更只涉及 `web` 时，可以增量更新。先检查计划的更新和保留范围，再执行实际发布。更改服务布局、切换随包和外部中间件时，从全量流程重新开始。

```sh
# 只读检查，预期更新 web，保留 serv 和已有中间件。
pnpm run deploy --env test --plan --inspect-remote --services web
# 更新 web，然后重复登录、筛选和查询旧订单。
pnpm run deploy --env test --build --services web
```

<a id="manage-containers"></a>

## 在服务器查看当前发布

首次成功后，部署工具会在目标机部署根目录安装 `start.sh`、`stop.sh`、`restart.sh`、`status.sh` 和 `logs.sh`。使用原部署账号，脚本会从 `current` 找到当前发布。启停或重启与发布共用锁，锁正在占用时等待当前操作结束。

```sh
# 用目标配置的部署目录替换下面示例。
cd /opt/hai/apps/order-console-test
./status.sh
# 这是后端逻辑服务名，需与当前发布里的服务名一致。
./logs.sh --tail 50 serv
```

<a id="restart-with-config"></a>

替换运行配置前备份服务器部署根的 `config/.env.runtime`。Serv 后端改完后运行 `./restart.sh serv`，SvelteKit SSR 使用 `./restart.sh web`。重启后检查健康和受影响业务，再将长期配置同步回源环境。失败时恢复备份并重启。静态 Web 配置和端口、挂载或代理变化走重新部署。 [运行配置的生效方式](../configuration/runtime.md#部署后重启加载运行配置)

<a id="recover-a-release"></a>

## 失败时先确认远端实际状态

在目标机核对 `result-<部署ID>.json`、`current` 和实际容器。操作机断网或公网复查失败时，重新连接并先做只读检查。远端已经完成并推进 `current` 时，继续核对防火墙、DNS 和公开路径。恢复状态为 `passed` 时，仍要用旧版完成业务操作。状态为 `failed`、`stopped` 或无法确认时，保留日志和结果文件，再查失败阶段。

在服务器部署根目录读取这一轮的记录。

```sh
# 将示例值换成 CLI 输出的部署 ID。
DEPLOYMENT_ID=example-deployment-id
# 结果文件含 stage、exitCode 和 recoveryStatus。
if [ -f "result-$DEPLOYMENT_ID.json" ]; then
  cat "result-$DEPLOYMENT_ID.json"
fi
# current 记录最后一次健康检查成功的部署。
if [ -f current ]; then
  cat current
fi
```

首次发布尚未成功时，`current` 和管理脚本可能还不存在。

成功发布后主动回退需要匹配的旧应用制品和配置，以及兼容的数据和 Schema。由当前 CLI 将它们作为新的全量发布交付。命令只指定旧制品，不附带 `--build` 或 `--services`。用新部署 ID 验证回退后的健康和业务。部署工具恢复容器与配置，数据库迁移、已发送的通知和已完成的付款各有自己的恢复流程。备份数据卷、凭据与服务器后端账本，保持它们成套可用。 [恢复状态与回退步骤](../configuration/delivery.md#失败恢复与发布后回滚)
