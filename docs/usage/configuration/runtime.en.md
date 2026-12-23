# Runtime configuration and overrides

[简体中文](runtime.md) · [English](runtime.en.md) · [日本語](runtime.ja.md) · [Configuration index](README.en.md)

[Resolve a setting](#sources) · [Choose the default language](#app-locale) · [Log collection and privacy](#logging) · [Reload a deployed service](#restart) · [Verify the change](#apply)

<a id="sources"></a>

## Resolve a setting

Check the process first, then `.env.<mode>.local`, `.env.local`, `.env.<mode>` and `.env` in that order. Core applies `HAI_*` overrides before expanding remaining YAML placeholders and validating. For `config/_cache.yml` use `HAI_CACHE_KEYPREFIX` for `keyPrefix`. A valid setting takes effect when the host passes it to a module.

Within a source, `HAI_STORAGE_PUBLICENDPOINT` overrides the matching field in `HAI_STORAGE` regardless of line order. An object from a higher-priority source removes lower-priority overrides under that object. Specify each variable once per file.

The generated Node entry loads the environment files before `core.init()`. In a custom entry, check the result of `core.config.loadEnvFiles()` and install the returned values before initialization. With a registered schema, Core can locate fields omitted from the YAML. For an array, supply the complete list first. Index `0` addresses an existing first element and cannot append one.

[cache](cache.en.md)

<a id="required-values"></a>

### Values to check before enabling a module

Find the project in the [file and prefix map](README.en.md#file-map). Use `dev`, `test` or `prod`. An empty value overrides YAML, so omit the variable to keep its fallback. Supply secrets through a private server mode file or the process environment.

- For [Credential](credential.en.md), `HAI_CREDENTIAL_KEYS` must contain the ID in `HAI_CREDENTIAL_ACTIVEKEYID`. The sample `keys: {}` is a placeholder.
- For [S3](storage.en.md), check `HAI_STORAGE_BUCKET`, `HAI_STORAGE_REGION`, `HAI_STORAGE_ACCESSKEYID` and `HAI_STORAGE_SECRETACCESSKEY`. Agent Compose provides the bucket name. Supply one when starting the production service separately.
- The production example `HAI_REACH_PROVIDERS=[]` leaves the [Reach](reach.en.md) channels for the operator to configure. Provide a nonempty JSON array before using indexed overrides such as `HAI_REACH_PROVIDERS_0_TYPE`. The console provider only logs.
- The corporate website needs `HAI_PARTNER_PASSWORD` at startup. For AI support check `HAI_AI_LLM_APIKEY` and a valid service URL in `HAI_AI_LLM_BASEURL`.

<a id="app-locale"></a>

## Choose the default language

Set `defaultLocale` and the application identity in `config/_core.yml`. Open a fresh session to check the default language. For existing sessions check the saved preference and the request language.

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

Set `logging.level` and `logging.format` for the service. Add sensitive property paths to `logging.redact`. Keep customer details in structured fields because masking cannot remove values embedded in message text. Verify the output with synthetic contact details.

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

Back up `config/.env.runtime` in the Node deployment directory, update the file, and restart the affected service. Check its health and verify a public value through a real operation, such as the host of a temporary file URL. If validation fails, restore the backup and restart. Rebuild for changes compiled into browser code.

[deploy](deploy.en.md)

<a id="apply"></a>

## Verify the change

A reloaded config object does not reopen existing connections. Close dependent services first, recreate the connection, then restart dependents and repeat the original operation.

[core](core.en.md)
