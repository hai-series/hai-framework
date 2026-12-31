# @h-ai/core Configuration

[简体中文](core.md) · [English](core.en.md) · [日本語](core.ja.md) · [README](../../../packages/core/README.en.md)

[Quick start](../function/core.en.md#quick-start) · [API reference](../function/core.en.md#api-reference) · [Data structures](../data/core.en.md) · [Settings and owners](#configuration-fields)

<a id="core-settings"></a>

[Configuration API](../function/core.en.md#config-api)

`core.tracing` propagates W3C context. On Node, `core.telemetry.init()` reads OTLP settings from `_core.yml`. Call `core.telemetry.close()` on shutdown. [Trace requests across services with OpenTelemetry](../operations/tracing.en.md)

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

## Configuration entry

At Node startup, call `core.init({ configDir: './config' })` to read `config/_core.yml`. The validated settings are available under the name `core`. For example, `HAI_CORE_NAME` overrides the name in YAML.

<a id="configuration-fields"></a>

## Configuration reference

### Application settings

| Setting           | Default                              | Effect                                                                                                                          |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | `"hai Admin"`                        | Application name that page and startup code can display                                                                         |
| `version`         | `"0.1.0"`                            | Application version metadata. The package version used by the build is set in `package.json`                                    |
| `env`             | `"development"`                      | Environment metadata. Also accepts `production`, `test` and `staging`. Set `NODE_ENV` separately at process startup             |
| `defaultLocale`   | `"zh-CN"`                            | Pass it to `core.i18n.setGlobalLocale()` to select the Core message language                                                    |
| `logging`         | Omit to keep current logger settings | Write an object to apply its settings. In a new process the starting level and format are `info` and `pretty`                   |
| `logging.level`   | `"info"`                             | Minimum level. Choose `trace`, `debug`, `info`, `warn`, `error` or `fatal`                                                      |
| `logging.format`  | `"pretty"`                           | Terminal-friendly output. Node uses JSON if `pino-pretty` is unavailable. Explicitly choose `json` for line-oriented collection |
| `logging.context` | Optional                             | Fixed fields on each log record, such as the service name                                                                       |
| `logging.redact`  | `[]`                                 | Additional field paths to hide. A single `*` matches one level. Core always masks known credential fields                       |

<a id="request-access"></a>

### HTTP request access

The HTTP service applies the policy. Put it under `http.access` in `config/_serv.yml` for Serv or under `http.access` in `config/_kit.yml` for SvelteKit. Both use Core to check the policy when creating the HTTP application or request handler. The `_core.yml` validator rejects `access` and `global`.

Omit `access` or set it to `false` to disable this policy. To enable it, write `global` and/or `rules` inside `access`. You can instead use `access.file` to point to a YAML file with `global` or `rules` at the top level. The file is read at startup, has a 1 MiB limit and is resolved relative to the server's working directory.

<a id="request-policy-fields"></a>

| Host setting | Default | Constraints and behavior |
| --- | --- | --- |
| `http.access` | `false` | Optional. Choose an inline policy or a file. In a file, start with `global` and `rules` at the root. |
| `http.access.file` | — | Required for file mode. A `.yml` or `.yaml` path, 1–4096 characters after trimming. Read once at startup relative to the working directory, up to 1 MiB. |
| `http.access.global` | — | Optional conditions for all requests, including health checks. |
| `http.access.rules` | `[]` | Up to 1000 rules. Requests must pass the global conditions and all matching rules. |
| `http.access.rules[].id` | — | Required unique rule ID for logs. 1–64 ASCII letters, digits, underscores, dots or hyphens. |
| `http.access.rules[].paths` | — | Required 1–100 absolute paths of 1–2048 characters including deployment prefixes. Omit query strings. A trailing `/**` also matches descendants. |
| `http.access.rules[].methods` | `[]` | Up to nine entries. Empty matches all. `GET` excludes `HEAD`. `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `CONNECT`, `TRACE` |
| `http.access.rules[].encryption` | — | Inherits the host setting. `required` enforces Hai encryption. `disabled` uses the ordinary HTTP format. Keep HTTPS in production. Conflicting modes for the same path and method prevent initialization. |

These conditions apply both globally and per rule.

| Global path | Per-rule path | Default | Constraints and behavior |
| --- | --- | --- | --- |
| `http.access.global.allowIps` | `http.access.rules[].allowIps` | `[]` | Up to 1000 IPv4, IPv6 or CIDR entries. A nonempty list restricts access to these addresses. |
| `http.access.global.denyIps` | `http.access.rules[].denyIps` | `[]` | Up to 1000 addresses or CIDR ranges. Denies take priority. |
| `http.access.global.timezone` | `http.access.rules[].timezone` | `"UTC"` | Uses the server clock and an IANA zone such as `Asia/Shanghai`. |
| `http.access.global.windows` | `http.access.rules[].windows` | `[]` | Up to 100 allowed windows. Empty allows all day. |
| `http.access.global.windows[].days` | `http.access.rules[].windows[].days` | — | Required 1–7 entries per window. Monday is 1 and Sunday is 7. Use the starting day for overnight windows. |
| `http.access.global.windows[].start` | `http.access.rules[].windows[].start` | — | Required `HH:mm`, inclusive, 24-hour clock. |
| `http.access.global.windows[].end` | `http.access.rules[].windows[].end` | — | Required `HH:mm`, exclusive. An earlier time crosses midnight, e.g. `22:00` to `02:00`. Start and end must differ. |

## Configuration examples

### Application logging

```yaml schema=@h-ai/core:CoreConfigSchema
name: Orders
defaultLocale: en-US
logging:
  level: warn
  format: json
  redact: [customer.email]
```

This example writes warnings and higher-severity records as JSON and masks the email. Leaving out `format` selects `pretty`. Passing `logging` directly to `core.init()` takes precedence over the logging settings in YAML. After changing the file, restart the application or explicitly apply the new logger settings. `core.config.reload()` updates the stored configuration.

### HTTP policy examples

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

`global` checks every request handled by the service, including health checks. In the example, `192.0.2.7` is denied even though it belongs to the allowed subnet. A request for an order from `192.0.2.10` must also pass the weekday time rule. At 18:00 the window has ended. Use the same `http.access` block in `_kit.yml` for SvelteKit.

#### Restrict SvelteKit requests to business hours

Set the time window under `http.access` in `config/_kit.yml`. This example allows requests reaching the SvelteKit handler from 09:00 up to 18:00 on weekdays in Shanghai. To restrict only an API, put the window in a path rule so it does not cover the sign-in route.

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

#### Keep the policy in a separate file

Save this file as `config/security/request-access.yml`.

```yaml schema=@h-ai/core:RequestAccessPolicySchema
global:
  denyIps: [192.0.2.7]
```

In Serv, reference it in `config/_serv.yml`.

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

In SvelteKit, reference it in `config/_kit.yml`.

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

Put all rules in the referenced file when `file` is set. On another Node HTTP framework, call `core.access.createRequestCheck({ file: './config/security/request-access.yml' })` at startup. Pass the request path, method, and trusted client IP to the returned checker.

Restart the backend after editing the policy. For deployments with reverse proxies or a separate rule file, see the [request access guide in Chinese](request-access.en.md).
