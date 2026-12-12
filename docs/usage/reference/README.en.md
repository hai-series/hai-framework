# Technical reference

Look up a package by name or task. Configuration pages describe settings and when they take effect. API pages cover dependencies, a quick start, and call signatures. Data pages explain response fields and who stores each kind of record.

[简体中文](README.md) · [日本語](README.ja.md)

[Configuration reference](../configuration/README.en.md) · [API reference](../function/README.en.md) · [Data structures](../data/README.en.md)

- **Missing an order ID in a file listing?** Compare [list entries and file details](../data/storage.en.md#listing-page), then [read the attributes by key](../function/storage.en.md#files).
- **Raising feedback attachment limits?** Adjust the [per-file and combined limits](../configuration/feedback.en.md#configuration-fields), [calculate transport budgets](../function/api-contract.en.md#feedback-budget) for your API prefix and check [the message and its attachments](../data/feedback.en.md#message-result).

<a id="ref-runtime"></a>

## Runtime and HTTP

| Package | Common tasks | Configuration | API | Data |
| --- | --- | --- | --- | --- |
| `@h-ai/core` | Load configuration, log, and handle `HaiResult` | [Configuration](../configuration/core.en.md) | [API](../function/core.en.md) | [Data](../data/core.en.md) |
| `@h-ai/api-contract` | Define API contracts shared by clients and servers | [Configuration](../configuration/api-contract.en.md) | [API](../function/api-contract.en.md) | [Data](../data/api-contract.en.md) |
| `@h-ai/api-client` | Call typed APIs and refresh sessions | [Configuration](../configuration/api-client.en.md) | [API](../function/api-client.en.md) | [Data](../data/api-client.en.md) |
| `@h-ai/crypto` | Encrypt data, hash values, and manage keys | [Configuration](../configuration/crypto.en.md) | [API](../function/crypto.en.md) | [Data](../data/crypto.en.md) |
| `@h-ai/serv` | Run a standalone HTTP service and mount contract routes | [Configuration](../configuration/serv.en.md) | [API](../function/serv.en.md) | [Data](../data/serv.en.md) |
| `@h-ai/kit` | Set up request handling, authentication and routes in SvelteKit | [Configuration](../configuration/kit.en.md) | [API](../function/kit.en.md) | [Data](../data/kit.en.md) |

<a id="ref-data"></a>

## Data and files

| Package | Common tasks | Configuration | API | Data |
| --- | --- | --- | --- | --- |
| `@h-ai/reldb` | Query SQL databases, run transactions, and manage tables | [Configuration](../configuration/reldb.en.md) | [API](../function/reldb.en.md) | [Data](../data/reldb.en.md) |
| `@h-ai/cache` | Cache values with expiration and coordinate distributed locks | [Configuration](../configuration/cache.en.md) | [API](../function/cache.en.md) | [Data](../data/cache.en.md) |
| `@h-ai/storage` | Store objects, control writes, and sign temporary download URLs | [Configuration](../configuration/storage.en.md) | [API](../function/storage.en.md) | [Data](../data/storage.en.md) |
| `@h-ai/vecdb` | Create collections, store vectors, and search by similarity | [Configuration](../configuration/vecdb.en.md) | [API](../function/vecdb.en.md) | [Data](../data/vecdb.en.md) |
| `@h-ai/datapipe` | Clean and split text for retrieval | [Configuration](../configuration/datapipe.en.md) | [API](../function/datapipe.en.md) | [Data](../data/datapipe.en.md) |

<a id="ref-business"></a>

## Application features and UI

| Package | Common tasks | Configuration | API | Data |
| --- | --- | --- | --- | --- |
| `@h-ai/iam` | Sign in and manage sessions, users, and permissions | [Configuration](../configuration/iam.en.md) | [API](../function/iam.en.md) | [Data](../data/iam.en.md) |
| `@h-ai/audit` | Record, query, and archive audit events | [Configuration](../configuration/audit.en.md) | [API](../function/audit.en.md) | [Data](../data/audit.en.md) |
| `@h-ai/feedback` | Submit and follow up on feedback with attachments | [Configuration](../configuration/feedback.en.md) | [API](../function/feedback.en.md) | [Data](../data/feedback.en.md) |
| `@h-ai/payment` | Create and query payment orders, handle callbacks and refunds | [Configuration](../configuration/payment.en.md) | [API](../function/payment.en.md) | [Data](../data/payment.en.md) |
| `@h-ai/reach` | Send notifications and handle deferred delivery and retries | [Configuration](../configuration/reach.en.md) | [API](../function/reach.en.md) | [Data](../data/reach.en.md) |
| `@h-ai/scheduler` | Schedule or trigger jobs and inspect execution records | [Configuration](../configuration/scheduler.en.md) | [API](../function/scheduler.en.md) | [Data](../data/scheduler.en.md) |
| `@h-ai/ui` | Use Svelte components, themes, and application UI | [Configuration](../configuration/ui.en.md) | [API](../function/ui.en.md) | [Data](../data/ui.en.md) |
| `@h-ai/capacitor` | Use secure storage, push notifications, and device features | [Configuration](../configuration/capacitor.en.md) | [API](../function/capacitor.en.md) | [Data](../data/capacitor.en.md) |

<a id="ref-ai"></a>

## AI and tools

| Package | Common tasks | Configuration | API | Data |
| --- | --- | --- | --- | --- |
| `@h-ai/ai` | Call models, retrieve knowledge, and integrate agent protocols | [Configuration](../configuration/ai.en.md) | [API](../function/ai.en.md) | [Data](../data/ai.en.md) |
| `@h-ai/tools` | Define, validate, and authorize tools | [Configuration](../configuration/tools.en.md) | [API](../function/tools.en.md) | [Data](../data/tools.en.md) |
| `@h-ai/tools-runner` | Submit durable tool jobs and track them by receipt | [Configuration](../configuration/tools-runner.en.md) | [API](../function/tools-runner.en.md) | [Data](../data/tools-runner.en.md) |

<a id="ref-delivery"></a>

## Build, deploy and execute

| Package | Common tasks | Configuration | API | Data |
| --- | --- | --- | --- | --- |
| `@h-ai/cli` | Create applications, add modules, build, and upgrade | [Configuration](../configuration/cli.en.md) | [API](../function/cli.en.md) | [Data](../data/cli.en.md) |
| `@h-ai/deploy` | Deploy built artifacts and verify the result | [Configuration](../configuration/deploy.en.md) | [API](../function/deploy.en.md) | [Data](../data/deploy.en.md) |
| `@h-ai/runner` | Run background jobs and persist states, events, and results | [Configuration](../configuration/runner.en.md) | [API](../function/runner.en.md) | [Data](../data/runner.en.md) |

<a id="ref-example"></a>

## Example application

See how the modules work together in a Hai Agent deployment.

[Hai Agent configuration](../configuration/agent.en.md) · [Hai Agent API](../function/agent.en.md) · [Hai Agent data](../data/agent.en.md)
