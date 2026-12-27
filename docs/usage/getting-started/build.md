# 验证、发布与升级

[教程目录](tutorial.md) · [上一步](acp-tools.md)

用同一个 `order-console` 验收。先证明订单录入和审计权限仍然可用，再生成交付给测试环境的镜像。分别记录应用版本和镜像构建编号，方便出问题时追到那次构建。

<a id="browser-startup"></a>
<a id="浏览器启动检测"></a>

## 从浏览器复测到编译

停掉开发进程，在项目根运行。生成项目的浏览器测试需要 Google Chrome。生成测试覆盖模板功能，订单新增流程用自己的用例或按下表复测。

```sh
# 检查契约类型和应用代码。
pnpm typecheck
pnpm lint

# 编译交付源码，依次构建契约、服务与前端。
pnpm build

# 执行模板测试和浏览器回归。
pnpm test
pnpm test:e2e
```

| 场景 | 期望结果 |
| --- | --- |
| 运营人员录单并刷新 | 金额和订单号不变 |
| 审计员读取并尝试创建 | 可读，创建返回业务 403 |
| 同一版本用低版本浏览器访问 | 命中版本门槛后，独立升级页显示当前版本、可核对的稳定版发布日期、最低要求、官方更新入口和内网指引 |

<a id="verify-artifact"></a>
<a id="统一命名"></a>
<a id="在自动化中使用本次结果"></a>

## 生成测试环境要用的镜像

准备 Docker 或 Podman 以及目标环境配置。镜像构建可以一次同时生成 `serv` 和 `web`。停掉正在发布的自动化或避免复用同一个输出文件。

```sh
# 直接用 CLI，成功时 stdout 是本次构建结果。
pnpm exec hai build --target image --json > build-result.json

# 构建后将 manifest 和归档路径随发布记录保存。
# 在替换路径后查看 test 发布计划，不写目标机器。
pnpm exec hai deploy packages/order-console-serv --env test --artifact-dir /path/to/this-build --plan
```

`build-result.json` 的 `artifactDir` 是本次归档目录，`manifestPath` 指向清单。核对镜像角色、版本、平台和 SHA-256，再把具体路径传给 `pnpm exec hai deploy`。首次部署需要完整的服务组合。测完健康、登录、旧订单和新订单，再决定生产部署。回退前确认旧应用能读取当前数据库。 [发布与回退指南](../operations/deployment.md) · [构建与部署配置](../configuration/delivery.md)

<a id="upgrade"></a>

## 升级同一个应用

在升级分支保留当前锁文件和配置。使用已发布的目标版本做预检，再检查报告中各包、配置和 Skills 的差异。

```sh
# 把已核对的精确版本填入变量。命令只检查，不改工程。
target_version=$(pnpm view @h-ai/cli@latest version)
pnpm exec hai upgrade "$target_version"
```

从版本报告看 `releaseComplete`、`releases` 和本项目自定义项。依赖与配置改动走同一份验证清单。用数据副本验证迁移后仍能查询既有订单、登录和审计。保留旧镜像及上线前备份，以便在满足回退条件时恢复。 [CLI 预检说明](../function/cli.md)

<a id="iam-readiness"></a>

### 验证多实例登录和权限

在隔离环境启动两个连接同一数据库和共享缓存的实例。用测试账号从 A 登录，在 B 查询有权访问的资源，再访问无权查看的资源并确认拒绝。通过 A 注销后，在 B 复用原凭据，确认已撤销的会话不能继续访问。

停掉 A，通过 B 重新登录，记录写入和读取结果。A 恢复后核对用户编号、角色、锁定状态和会话。遇到初始化失败 `hai:iam:901` 时查看服务端根因。若同时出现 `hai:reldb:020`，先对照[账号表](../data/iam.md#table-hai-iam-users)检查实际结构。权限数据异常按[共享缓存恢复步骤](../data/iam.md#iam-read-cache-recovery)核对。

<a id="stored-text-and-time"></a>

### 升级已有的长文本和时间列

仅处理当前应用使用的表。停止写入和队列消费者，备份数据库、索引定义和对应的应用版本，先在副本演练。建表时的 `IF NOT EXISTS` 不会扩展旧列。H5 的 `vision_records` 必须有可空的 `user_id`。缺列时先由部署者补列，未知归属保留 NULL。检查 `created_at` 为非负、可安全表示的有效整数毫秒，旧数字文本允许全零小数部分。发现其他格式先停止并核对来源。

MySQL 只执行适用于本库的语句。下例采用示例工程的表名和可空性。列变更会隐式提交，不能依赖事务回滚。

```sql
ALTER TABLE partner_leads MODIFY message LONGTEXT NOT NULL;
ALTER TABLE hai_reach_template MODIFY body LONGTEXT NOT NULL;
ALTER TABLE hai_reach_send_log
  MODIFY body LONGTEXT NULL, MODIFY vars_json LONGTEXT NULL, MODIFY extra_json LONGTEXT NULL;
UPDATE vision_records SET created_at = SUBSTRING_INDEX(created_at, '.', 1)
  WHERE created_at REGEXP '^[0-9]+[.]0+$';
ALTER TABLE vision_records
  MODIFY prompt LONGTEXT NULL, MODIFY analysis LONGTEXT NOT NULL,
  MODIFY tags_json LONGTEXT NOT NULL, MODIFY created_at BIGINT NOT NULL;
```

PostgreSQL 和 SQLite 的长正文沿用 `TEXT`。PostgreSQL 使用 `ALTER TABLE vision_records ALTER COLUMN created_at TYPE BIGINT USING created_at::numeric::bigint`。SQLite 在事务中按新表定义建立临时替代表，显式列名复制数据并对时间使用 `CAST(created_at AS INTEGER)`，核对行数与字段后换表，重建 `idx_vision_records_user_created(user_id, created_at)` 及其他自定义索引、触发器。

恢复写入前核对所有者、记录数、历史排序、长正文回读和待投递队列。校验失败时保持停写，恢复备份与匹配的应用版本。若已有新增长数据，先导出并对账，直接缩列会截断内容。

<a id="native-builds"></a>
<a id="原生和离线条件"></a>

## 准备原生构建和离线交付环境

本教程只生成 Web 前端。需要 App 或 Desktop 时，创建工程时选择相应的前端，再复用共享订单页。在已有工程加宿主时，参照同版本模板迁移。Android 需要 SDK/JDK 或容器，iOS 需要 macOS/Xcode，桌面依赖目标平台的 Tauri 工具链。

```sh
# 先在启用相应宿主的工程中生成调试包装到真机。
pnpm build --target app --platform android --runtime auto --debug
# 桌面例在 Linux 主机上打 x64 包。
pnpm build --target desktop --platform linux --arch x64
```

<a id="原生应用名称"></a>

### 设置原生应用的显示名称

Fullstack App/ Desktop 的显示名默认读取服务包的 `config/_core.yml`，可用 `HAI_CORE_NAME` 覆盖。工程标识与发布版本仍以项目 `package.json` 为准。已有原生工程需同步 Android/iOS 平台显示名。

<a id="desktop-updates"></a>

### 桌面应用更新

Linux x64 AppImage 与 Windows x64 NSIS 支持可选更新。准备受保护的签名密钥和 HTTPS 更新清单，再到隔离设备验证旧包提示、签名、安装和重启后的版本。 [桌面更新配置](../configuration/experience.md)
