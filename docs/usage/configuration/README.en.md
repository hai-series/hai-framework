# Configuration reference

Find the files and environment variables an application reads, their field defaults, and when changes take effect. Look up call arguments, setup dependencies, callbacks, and component props in the [API reference](../function/README.en.md). See [data structures](../data/README.en.md) for response and storage fields.

<a id="configuration-lifecycle"></a>

## How settings take effect

A CLI-generated server project loads environment variables before calling `core.init()` to read `config/`. For example, `config/_db.yml` is registered as `db`. A database connection opens when the application passes that configuration to `reldb.init()`. Build and deployment commands read settings from `hai.json`.

The process environment takes precedence, followed by `.env.<mode>.local`, `.env.local`, `.env.<mode>`, and `.env` in that order. Core applies `HAI_*` overrides to YAML, expands remaining placeholders, and validates the result. Rebuild the frontend when changing a value compiled into browser code. See the relevant module page for runtime restart and reload behavior and defaults. [Loading and override rules](runtime.md#配置从哪里来)

## Configuration by task

| Area | Where to look |
| --- | --- |
| [Startup, logging, and lifecycle](runtime.md) | `_core.yml`, dotenv, application startup code |
| [Databases, caches, files, and text](data.md) | `_db.yml`, `_cache.yml`, `_storage.yml`, `_ai.yml.knowledge` |
| [Identity, sessions, and authorization](identity.md) | `_iam.yml`, including [session limits and deadlines](iam.en.md#session) |
| [HTTP, clients, and transport](http.md) | `_serv.yml`, `_kit.yml`, [request access policies](request-access.md) |
| [AI models and knowledge bases](ai.en.md) | `_ai.yml`, `_vecdb.yml`, explicitly configured stores |
| [Feedback, notifications, audit, and jobs](operations.md) | `_feedback.yml`, `_reach.yml`, `_audit.yml`, `_scheduler.yml` |
| [Pages, payments, and devices](experience.md) | `_payment.yml`, `capacitor.config.ts`, native project settings |
| [Build, deployment, and recovery](delivery.md) | `build` and `deploy` in `hai.json`, `PUBLIC_BASE_PATH`, [website subdirectory](delivery.md#网站部署在子目录) |

<a id="modules"></a>

## Configuration by module

### Runtime and APIs

[core](core.en.md) · [api-contract](api-contract.en.md) · [api-client](api-client.en.md) · [crypto](crypto.en.md) · [serv](serv.en.md) · [kit](kit.en.md)

### Data and files

[reldb](reldb.en.md) · [cache](cache.en.md) · [storage](storage.en.md) · [vecdb](vecdb.en.md) · [datapipe](datapipe.en.md)

### Application features

[iam](iam.en.md) · [ai](ai.en.md) · [tools](tools.en.md) · [tools-runner](tools-runner.en.md) · [audit](audit.en.md) · [feedback](feedback.en.md) · [payment](payment.en.md) · [reach](reach.en.md) · [scheduler](scheduler.en.md) · [ui](ui.en.md) · [capacitor](capacitor.en.md) · [Hai Agent](agent.en.md)

### Build and execution

[cli](cli.en.md) · [deploy](deploy.en.md) · [runner](runner.en.md)

## Defaults and examples

An omitted field uses the default defined by its schema or implementation. A CLI-generated project may already specify a different value in its configuration file. Example addresses, credential placeholders, capacities, and timeouts are specific to each scenario. Supply required values for the target environment and check the units and permitted ranges.

## Check a configuration change

1. Find where the setting is read and which mode the process uses. Check for overrides from higher priority sources. Keep credentials in the target environment's private configuration.
2. Validate the settings and reload, restart, or rebuild as documented. Use test accounts and isolated data to check expected results, denial conditions, and recovery.
3. Record the deployed version, verification results, artifacts, and backups needed for recovery. [Release verification and rollback](../operations/deployment.en.md)

Run `pnpm check:usage-examples` to validate schema-annotated examples. Check external connectivity and business results in the running application.
