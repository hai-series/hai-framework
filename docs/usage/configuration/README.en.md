# Configuration reference

[简体中文](README.md) · [日本語](README.ja.md) · [Technical reference](../reference/README.en.md)

Find the files and environment variables an application reads, their field defaults, and when changes take effect. Look up call arguments, setup dependencies, callbacks, and component props in the [API reference](../function/README.en.md). See [data structures](../data/README.en.md) for response and storage fields.

<a id="configuration-lifecycle"></a>

## How settings take effect

A CLI-generated server project loads environment variables before calling `core.init()` to read `config/`. For example, `config/_db.yml` is registered as `db`. A database connection opens when the application passes that configuration to `reldb.init()`. Build and deployment commands read settings from `hai.json`.

The process environment takes precedence, followed by `.env.<mode>.local`, `.env.local`, `.env.<mode>`, and `.env` in that order. Core applies `HAI_*` overrides to YAML, expands remaining placeholders, and validates the result. Rebuild the frontend when changing a value compiled into browser code. See the relevant module page for runtime restart and reload behavior and defaults. [Loading and override rules](runtime.en.md#sources)

<a id="defaults-and-examples"></a>
<a id="check-a-configuration-change"></a>

An omitted field uses its schema or implementation default. A value already written by the template is a project setting, subject to the mode and override order. Follow the module guide to reload, restart, or rebuild. Verify the result with a test account. Run `pnpm check:usage-examples` to check schema-annotated examples. [Release verification and rollback](../operations/deployment.en.md)

## Configuration by task

| Area | Where to look |
| --- | --- |
| [Startup, logging, and lifecycle](runtime.en.md) | `_core.yml`, dotenv, application startup code |
| [Databases, caches, files, and text](data.en.md) | `_db.yml`, `_cache.yml`, `_storage.yml`, `_ai.yml.knowledge` |
| [Identity, sessions, and authorization](identity.en.md) | `_iam.yml`, including [session limits and deadlines](iam.en.md#session) |
| [HTTP, clients, and transport](http.en.md) | `_serv.yml`, `_kit.yml`, [request access policies](request-access.en.md) |
| [AI models and knowledge bases](ai.en.md) | `_ai.yml`, `_vecdb.yml`, explicitly configured stores |
| [Feedback, notifications, audit, and jobs](operations.en.md) | `_feedback.yml`, `_reach.yml`, `_audit.yml`, `_scheduler.yml` |
| [Pages, payments, and devices](experience.en.md) | `_payment.yml`, `capacitor.config.ts`, native project settings |
| [Build, deployment, and recovery](delivery.en.md) | `build` and `deploy` in `hai.json`, `PUBLIC_BASE_PATH`, [website subdirectory](delivery.en.md#subpath) |

<a id="modules"></a>

## Configuration by module

<a id="runtime-and-apis"></a>
<a id="ref-runtime"></a>

### Runtime and HTTP

[core](core.en.md) · [api-contract](api-contract.en.md) · [api-client](api-client.en.md) · [crypto](crypto.en.md) · [serv](serv.en.md) · [kit](kit.en.md)

<a id="ref-data"></a>

### Data and files

[reldb](reldb.en.md) · [cache](cache.en.md) · [storage](storage.en.md) · [vecdb](vecdb.en.md) · [datapipe](datapipe.en.md)

<a id="application-features"></a>
<a id="ref-business"></a>

### Application features and UI

[credential](credential.en.md) · [iam](iam.en.md) · [audit](audit.en.md) · [feedback](feedback.en.md) · [payment](payment.en.md) · [reach](reach.en.md) · [scheduler](scheduler.en.md) · [ui](ui.en.md) · [capacitor](capacitor.en.md)

<a id="ref-ai"></a>

### AI and tools

[ai](ai.en.md) · [tools](tools.en.md) · [tools-runner](tools-runner.en.md)

<a id="build-and-execution"></a>
<a id="ref-delivery"></a>

### Build, deploy and execute

[cli](cli.en.md) · [deploy](deploy.en.md) · [runner](runner.en.md)

<a id="ref-example"></a>

### Example application

[Hai Agent](agent.en.md)
