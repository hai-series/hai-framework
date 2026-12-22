# Runtime configuration and overrides

[简体中文](runtime.md) · [English](runtime.en.md) · [日本語](runtime.ja.md) · [Configuration index](README.en.md)

[Resolve a setting](#sources) · [Choose the default language](#app-locale) · [Log collection and privacy](#logging) · [Reload a deployed service](#restart) · [Verify the change](#apply)

<a id="sources"></a>

## Resolve a setting

Check the process first, then `.env.<mode>.local`, `.env.local`, `.env.<mode>` and `.env` in that order. Core applies `HAI_*` overrides before expanding remaining YAML placeholders and validating. For `config/_cache.yml` use `HAI_CACHE_KEYPREFIX` for `keyPrefix`. A valid setting takes effect when the host passes it to a module.

For the same source, a specific override such as `HAI_STORAGE_PUBLICENDPOINT` takes precedence over the corresponding property of `HAI_STORAGE`. An empty process variable is still an explicit input. Check which process starts the app before editing a file.

[cache](cache.en.md)

<a id="app-locale"></a>

## Choose the default language

Set `defaultLocale` in the application settings. Verify with a fresh browser session before inspecting stored user preferences or a per-request language.

Set the application identity and locale in `config/_core.yml`. Open a new session without a saved language preference and check the UI language.

```yaml schema=@h-ai/core:CoreConfigSchema
name: Orders
version: 1.0.0
env: production
defaultLocale: zh-CN
logging:
  level: info
  format: json
  context: { service: orders-serv }
  redact: [customer.email, customer.phone]
```

[core](core.en.md)

<a id="logging"></a>

## Log collection and privacy

Set `logging.level` and `logging.format` for the service. Add sensitive property paths to `logging.redact`. Write a test event with synthetic contact details, then inspect the actual sink. Avoid putting these values in free text.

Configure the nested fields to redact. Keep customer details in structured fields. These paths cannot remove a value already interpolated into a free-text message.

```yaml
logging:
  level: info
  format: json
  redact:
    - customer.email
    - recipients[*].phone
```

Check a JSON log from a test order. The order ID remains searchable. The masked fields should look like this excerpt.

```json
{
  "orderId": "order-42",
  "customer": { "name": "Alice", "email": "[REDACTED]" },
  "recipients": [{ "phone": "[REDACTED]" }, { "phone": "[REDACTED]" }]
}
```

[core](core.en.md)

<a id="restart"></a>

## Reload a deployed service

Back up `config/.env.runtime` before editing it on the target. Restart the affected service and check health and the resolved nonsecret value. Rebuild for a value compiled into browser code.

For a deployed Node service, update `config/.env.runtime` in the deployment directory and restart the affected service. Verify a harmless value through the operation that uses it, for example the public host of a temporary file URL.

[deploy](deploy.en.md)

<a id="apply"></a>

## Verify the change

A reloaded config object does not reopen existing connections. Close dependent services first, recreate the connection, then restart dependents and repeat the original operation.

[core](core.en.md)
