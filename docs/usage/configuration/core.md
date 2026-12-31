# @h-ai/core 配置

[简体中文](core.md) · [English](core.en.md) · [日本語](core.ja.md) · [README](../../../packages/core/README.md)

[最小接入](../function/core.md#quick-start) · [接口参考](../function/core.md#api-reference) · [数据结构](../data/core.md) · [配置项与归属](#configuration-fields)

<a id="core-配置"></a>

`core.tracing` 负责 W3C 上下文传播。`core.telemetry.init()` 在 Node 中按 `_core.yml` 启用 OTLP 上报，停机时调用 `core.telemetry.close()`。 [用 OpenTelemetry 追踪跨服务请求](../operations/tracing.md)

```yaml
tracing:
  traceHeader: X-Correlation-Id
  compatTraceHeaders: [X-Gateway-Id]
  propagateHeaders:
    - header: X-Region
      aliases: [X-Area]
      maxLength: 16
      allowedValues: [east, west]
      spanAttribute: app.region
telemetry:
  enabled: true
  serviceName: orders
  protocol: http/protobuf
  sampleRatio: 0.1
```

<a id="configuration-entry"></a>

## 配置入口

Node.js 应用启动时调用 `core.init({ configDir: './config' })`，Core 会检查 `config/_core.yml` 并把读取结果存为 `core`。应用代码可以用 `core.config.getOrThrow<CoreConfig>('core')` 取得这些值。部署时可以用 `HAI_CORE_NAME` 等变量覆盖 YAML 里的设置，覆盖顺序见[运行配置](runtime.md#配置从哪里来)。

`_core.yml` 保存应用名称、版本、运行环境、默认语言和日志设置。Core 自动检查这个文件的键名和取值。HTTP 请求的访问策略由运行 HTTP 服务的应用选择，具体见[请求访问策略](#请求访问策略)。

<a id="configuration-fields"></a>

## 配置清单

| 配置项            | 默认值                 | 说明                                                                                                                                 |
| ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `name`            | `"hai Admin"`          | 应用名称，可用在页面标题或启动日志。                                                                                                 |
| `version`         | `"0.1.0"`              | 应用报告的版本。构建产物的版本由项目的 `package.json` 决定。                                                                         |
| `env`             | `"development"`        | 应用可读取此值区分 `development`、`production`、`test`、`staging`。进程的 `NODE_ENV` 由启动命令单独设置。                            |
| `defaultLocale`   | `"zh-CN"`              | 应用期望使用的语言。启动代码把该值传给 `core.i18n.setGlobalLocale()` 后，Core 消息才会按这个语言输出。页面文案由应用的翻译文件决定。 |
| `logging`         | 省略时保留当前日志设置 | 有这个键时可以只写想调整的子项，例如 `logging: { level: warn }`。                                                                    |
| `logging.level`   | `"info"`               | 最低日志级别，可选 `trace`、`debug`、`info`、`warn`、`error`、`fatal`。                                                              |
| `logging.format`  | `"pretty"`             | `pretty` 便于在终端阅读。Node 找不到可选依赖 `pino-pretty` 时会输出 JSON。日志采集需要固定格式时，可显式填写 `json`。                |
| `logging.context` | 可省略                 | 每条日志附带的固定字段，例如 `{ service: 'orders-api' }`。                                                                           |
| `logging.redact`  | `[]`                   | 额外隐藏的日志字段，例如 `customer.email` 或 `recipients[*].phone`。`*` 匹配一层。已知凭据字段始终隐藏。                             |

<a id="request-access"></a>

### 请求访问策略

#### 策略写在哪个文件

Core 提供检查请求的函数。应用启动时把访问策略交给负责接收请求的服务，服务会用它检查每一次请求。

| 后端            | 配置位置                            | 启动代码怎样传入                                               |
| --------------- | ----------------------------------- | -------------------------------------------------------------- |
| 独立的 Serv API | `config/_serv.yml` 的 `http.access` | 将读取到的 `http` 传给 `serv.createApp({ http, ... })`。       |
| SvelteKit 服务  | `config/_kit.yml` 的 `http.access`   | 将读取到的 `http` 传给 `kit.createHandle({ http, ... })`。 |

`config/_core.yml` 只能填写上面配置清单中的字段。把 `access` 或 `global` 写进这个文件会触发配置校验错误。按上表选择真正接收请求的后端文件。省略 `access` 或将它设为 `false` 时，服务不会执行这些额外的地址及时段检查。

#### 请求访问策略字段

<a id="request-policy-fields"></a>

| 宿主配置路径 | 默认值 | 约束和作用 |
| --- | --- | --- |
| `http.access` | `false` | 可省略。启用时在内联策略和独立文件之间选一种。独立文件从 `global`、`rules` 写起，省略 `http.access` 外层。 |
| `http.access.file` | — | 独立文件模式必填。`.yml` 或 `.yaml`，去除首尾空白后 1–4096 字符。相对路径基于工作目录，启动时读一次，最大 1 MiB。 |
| `http.access.global` | — | 可省略的条件对象，覆盖此服务接收的所有请求，包括健康检查。 |
| `http.access.rules` | `[]` | 最多 1000 条规则。请求须通过全局条件和所有匹配规则。 |
| `http.access.rules[].id` | — | 必填且唯一，供日志定位。1–64 个英文字母、数字、下划线、点或连字符。 |
| `http.access.rules[].paths` | — | 必填 1–100 个含部署前缀的绝对路径，每项 1–2048 字符，不带查询串。末尾 `/**` 同时匹配该路径和子路径。 |
| `http.access.rules[].methods` | `[]` | 最多 9 项。留空匹配全部，`GET` 不含 `HEAD`。 `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `CONNECT`, `TRACE` |
| `http.access.rules[].encryption` | — | 省略时沿用宿主。`required` 要求请求加密，`disabled` 使用普通 HTTP 格式。生产仍用 HTTPS。同一路径与方法的加密要求冲突会导致初始化失败。 |

以下条件可同时用于全局和单条规则。

| 全局路径 | 单条规则路径 | 默认值 | 约束和作用 |
| --- | --- | --- | --- |
| `http.access.global.allowIps` | `http.access.rules[].allowIps` | `[]` | 最多 1000 个 IPv4、IPv6 地址或 CIDR 网段。非空时只允许名单内的地址。 |
| `http.access.global.denyIps` | `http.access.rules[].denyIps` | `[]` | 最多 1000 个地址或网段，拒绝优先于允许。 |
| `http.access.global.timezone` | `http.access.rules[].timezone` | `"UTC"` | 按服务器时钟和 IANA 时区（如 `Asia/Shanghai`）判断。 |
| `http.access.global.windows` | `http.access.rules[].windows` | `[]` | 最多 100 个允许时段。空数组允许全天。 |
| `http.access.global.windows[].days` | `http.access.rules[].windows[].days` | — | 每个时段必填 1–7 项，周一为 1，周日为 7。跨午夜用开始当天。 |
| `http.access.global.windows[].start` | `http.access.rules[].windows[].start` | — | 必填，24 小时制 `HH:mm`，含开始时刻。 |
| `http.access.global.windows[].end` | `http.access.rules[].windows[].end` | — | 必填 `HH:mm`，不含结束时刻。早于开始时跨午夜，如 `22:00` 至次日 `02:00`。起止时刻须不同。 |

<a id="configuration-examples"></a>

## 配置示例

### 应用日志

```yaml schema=@h-ai/core:CoreConfigSchema
name: Orders
version: 1.0.0
env: production
logging:
  level: warn
  redact: [customer.email]
```

服务启动后只输出 `warn` 及更高等级的日志，默认使用 `pretty`。如果日志系统要求每行一条 JSON，在 `logging` 下加上 `format: json`。两种格式都会把日志里的 `customer.email` 遮盖为 `[REDACTED]`。

以新启动的 Node 服务为例。

- 完全省略 `logging`。日志沿用启动时的 `info` 级别和 `pretty` 格式。
- 写 `logging: {}`。Core 应用默认日志设置，级别为 `info`，格式为 `pretty`，附加的脱敏路径为空。
- 写 `logging: { level: warn }`。级别改为 `warn`，格式仍为 `pretty`。

如果启动代码直接传了 `core.init({ logging: ... })`，本次启动以代码传入的日志设置为准。

### HTTP 请求策略

#### 示例一：在 Serv 中限制整个服务的来源，再限制订单接口的时间

在 `config/_serv.yml` 中填写以下配置。将示例网段替换为实际允许的客户端网段。

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  access:
    global:
      allowIps: [192.0.2.0/24]
      denyIps: [192.0.2.7]
    rules:
      - id: orders-hours
        paths: [/api/v1/orders/**]
        timezone: Asia/Shanghai
        windows:
          - days: [1, 2, 3, 4, 5]
            start: '09:00'
            end: '18:00'
```

`global` 对本服务处理的每个请求生效，包括健康检查。`192.0.2.7` 已列在拒绝名单里，一律拒绝。从 `192.0.2.10` 发出的订单请求还要满足 `orders-hours`，因此周一 10:00 可以通过策略，周一 18:00 就会被拒绝。其他路径只检查全局条件。

#### 示例二：在 SvelteKit 中让所有动态请求只在工作时段通过

在 `config/_kit.yml` 中设置 `http.access`。`global` 也可以只写时段，本例只限制进入 SvelteKit 请求处理函数的请求。

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  access:
    global:
      timezone: Asia/Shanghai
      windows:
        - days: [1, 2, 3, 4, 5]
          start: '09:00'
          end: '18:00'
```

此配置在上海时间周一到周五 `09:00` 至 `18:00` 之间允许访问，`18:00` 整即停止放行。只想限制部分接口时，可把这个时段条件移进 `rules` 的一条路径规则，避免影响登录页或健康检查。

#### 示例三：引用独立的规则文件

将策略写到 `config/security/request-access.yml`，从 `global` 或 `rules` 开始。

```yaml schema=@h-ai/core:RequestAccessPolicySchema
global:
  denyIps: [192.0.2.7]
```

Serv 在 `config/_serv.yml` 通过 `http.access.file` 引用它。

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

SvelteKit 在 `config/_kit.yml` 通过 `http.access.file` 引用它。

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

`access` 里写了 `file` 就把规则都放进该文件，大小上限为 1 MiB。相对路径从后端进程的工作目录起算。服务启动时读取文件，改完配置后重启后端。使用其他 Node HTTP 框架时，启动代码可以调用 `core.access.createRequestCheck({ file: './config/security/request-access.yml' })`，再将请求路径、方法和可信客户端 IP 交给返回的函数。

### 生效与核对

改了日志设置后，重启应用，再写一条测试日志核对级别、格式和脱敏字段。直接调用 `core.config.reload()` 只会更新 Core 保存的配置值。应在重启或应用明确重新调用日志配置后验证实际输出。

修改请求策略后，重启 [Serv](serv.md) 后端或 [Kit](kit.md) 服务，让它用新配置创建请求检查器。分别发送一条应通过和一条应拒绝的请求，确认策略生效。代理地址、文件挂载和验证步骤见[请求访问策略手册](request-access.md)。
