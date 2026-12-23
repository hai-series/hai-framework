# Technical reference

Look up a package by name or task. Configuration pages describe settings and when they take effect. API pages cover dependencies, a quick start, and call signatures. Data pages explain response fields and who stores each kind of record.

[简体中文](README.md) · [日本語](README.ja.md)

[Configuration reference](../configuration/README.en.md) · [API reference](../function/README.en.md) · [Data structures](../data/README.en.md)

- **Missing an order ID in a file listing?** Compare [list entries and file details](../data/storage.en.md#listing-page), then [read the attributes by key](../function/storage.en.md#files).
- **Raising feedback attachment limits?** Adjust the [per-file and combined limits](../configuration/feedback.en.md#configuration-fields), [calculate transport budgets](../function/api-contract.en.md#feedback-budget) for your API prefix and check [the message and its attachments](../data/feedback.en.md#message-result).
- **Which process can stop?** Match the [node heartbeat](../data/runner.en.md#table-hai-runner-nodes) generation with the [drain status](../function/runner.en.md#drain) and [reconcile unresolved jobs](../operations/nodes.en.md).

<a id="ref-runtime"></a>

## Runtime and HTTP

| Package | Common tasks | Quick start | Configuration | API | Data |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/core` | Load configuration, log, and handle `HaiResult` | [Try it](../function/core.en.md#quick-start) | [Configuration](../configuration/core.en.md) | [API](../function/core.en.md) | [Data](../data/core.en.md) |
| `@h-ai/api-contract` | Define API contracts shared by clients and servers | [Try it](../function/api-contract.en.md#quick-start) | [Configuration](../configuration/api-contract.en.md) | [API](../function/api-contract.en.md) | [Data](../data/api-contract.en.md) |
| `@h-ai/api-client` | Call typed APIs and refresh sessions | [Try it](../function/api-client.en.md#quick-start) | [Configuration](../configuration/api-client.en.md) | [API](../function/api-client.en.md) | [Data](../data/api-client.en.md) |
| `@h-ai/crypto` | Encrypt data, hash values, and manage keys | [Try it](../function/crypto.en.md#quick-start) | [Configuration](../configuration/crypto.en.md) | [API](../function/crypto.en.md) | [Data](../data/crypto.en.md) |
| `@h-ai/serv` | Run a standalone HTTP service and mount contract routes | [Try it](../function/serv.en.md#quick-start) | [Configuration](../configuration/serv.en.md) | [API](../function/serv.en.md) | [Data](../data/serv.en.md) |
| `@h-ai/kit` | Set up request handling, authentication and routes in SvelteKit | [Try it](../function/kit.en.md#quick-start) | [Configuration](../configuration/kit.en.md) | [API](../function/kit.en.md) | [Data](../data/kit.en.md) |

<a id="ref-data"></a>

## Data and files

| Package | Common tasks | Quick start | Configuration | API | Data |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/reldb` | Query SQL databases, run transactions, and manage tables | [Try it](../function/reldb.en.md#quick-start) | [Configuration](../configuration/reldb.en.md) | [API](../function/reldb.en.md) | [Data](../data/reldb.en.md) |
| `@h-ai/cache` | Cache values with expiration and coordinate distributed locks | [Try it](../function/cache.en.md#quick-start) | [Configuration](../configuration/cache.en.md) | [API](../function/cache.en.md) | [Data](../data/cache.en.md) |
| `@h-ai/storage` | Store objects, control writes, and sign temporary download URLs | [Try it](../function/storage.en.md#quick-start) | [Configuration](../configuration/storage.en.md) | [API](../function/storage.en.md) | [Data](../data/storage.en.md) |
| `@h-ai/vecdb` | Create collections, store vectors, and search by similarity | [Try it](../function/vecdb.en.md#quick-start) | [Configuration](../configuration/vecdb.en.md) | [API](../function/vecdb.en.md) | [Data](../data/vecdb.en.md) |
| `@h-ai/datapipe` | Clean and split text for retrieval | [Try it](../function/datapipe.en.md#quick-start) | [Configuration](../configuration/datapipe.en.md) | [API](../function/datapipe.en.md) | [Data](../data/datapipe.en.md) |

<a id="ref-business"></a>

## Application features and UI

| Package | Common tasks | Quick start | Configuration | API | Data |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/credential` | Scoped access | [Try it](../function/credential.en.md#quick-start) | [Configuration](../configuration/credential.en.md) | [API](../function/credential.en.md) | [Data](../data/credential.en.md) |
| `@h-ai/iam` | Sign in and manage sessions, users, and permissions | [Try it](../function/iam.en.md#quick-start) | [Configuration](../configuration/iam.en.md) | [API](../function/iam.en.md) | [Data](../data/iam.en.md) |
| `@h-ai/audit` | Record, query, and archive audit events | [Try it](../function/audit.en.md#quick-start) | [Configuration](../configuration/audit.en.md) | [API](../function/audit.en.md) | [Data](../data/audit.en.md) |
| `@h-ai/feedback` | Submit and follow up on feedback with attachments | [Try it](../function/feedback.en.md#quick-start) | [Configuration](../configuration/feedback.en.md) | [API](../function/feedback.en.md) | [Data](../data/feedback.en.md) |
| `@h-ai/payment` | Create and query payment orders, handle callbacks and refunds | [Try it](../function/payment.en.md#quick-start) | [Configuration](../configuration/payment.en.md) | [API](../function/payment.en.md) | [Data](../data/payment.en.md) |
| `@h-ai/reach` | Send notifications and handle deferred delivery and retries | [Try it](../function/reach.en.md#quick-start) | [Configuration](../configuration/reach.en.md) | [API](../function/reach.en.md) | [Data](../data/reach.en.md) |
| `@h-ai/scheduler` | Schedule or trigger jobs and inspect execution records | [Try it](../function/scheduler.en.md#quick-start) | [Configuration](../configuration/scheduler.en.md) | [API](../function/scheduler.en.md) | [Data](../data/scheduler.en.md) |
| `@h-ai/ui` | Use Svelte components, themes, and application UI | [Try it](../function/ui.en.md#quick-start) | [Configuration](../configuration/ui.en.md) | [API](../function/ui.en.md) | [Data](../data/ui.en.md) |
| `@h-ai/capacitor` | Use secure storage, push notifications, and device features | [Try it](../function/capacitor.en.md#quick-start) | [Configuration](../configuration/capacitor.en.md) | [API](../function/capacitor.en.md) | [Data](../data/capacitor.en.md) |

<a id="ref-ai"></a>

## AI and tools

| Package | Common tasks | Quick start | Configuration | API | Data |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/ai` | Call models, retrieve knowledge, and integrate agent protocols | [Try it](../function/ai.en.md#quick-start) | [Configuration](../configuration/ai.en.md) | [API](../function/ai.en.md) | [Data](../data/ai.en.md) |
| `@h-ai/tools` | Define, validate, and authorize tools | [Try it](../function/tools.en.md#quick-start) | [Configuration](../configuration/tools.en.md) | [API](../function/tools.en.md) | [Data](../data/tools.en.md) |
| `@h-ai/tools-runner` | Submit durable tool jobs and track them by receipt | [Try it](../function/tools-runner.en.md#quick-start) | [Configuration](../configuration/tools-runner.en.md) | [API](../function/tools-runner.en.md) | [Data](../data/tools-runner.en.md) |

<a id="ref-delivery"></a>

## Build, deploy and execute

| Package | Common tasks | Quick start | Configuration | API | Data |
| --- | --- | --- | --- | --- | --- |
| `@h-ai/cli` | Create applications, add modules, build, and upgrade | [Try it](../function/cli.en.md#quick-start) | [Configuration](../configuration/cli.en.md) | [API](../function/cli.en.md) | [Data](../data/cli.en.md) |
| `@h-ai/deploy` | Deploy built artifacts and verify the result | [Try it](../function/deploy.en.md#quick-start) | [Configuration](../configuration/deploy.en.md) | [API](../function/deploy.en.md) | [Data](../data/deploy.en.md) |
| `@h-ai/runner` | Run background jobs and persist states, events, and results | [Try it](../function/runner.en.md#quick-start) | [Configuration](../configuration/runner.en.md) | [API](../function/runner.en.md) | [Data](../data/runner.en.md) |

<a id="ref-example"></a>

## Example application

See how the modules work together in a Hai Agent deployment.

[Hai Agent configuration](../configuration/agent.en.md) · [Hai Agent API](../function/agent.en.md) · [Hai Agent data](../data/agent.en.md)
