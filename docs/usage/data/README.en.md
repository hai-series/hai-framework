# Data structures

[简体中文](README.md) · [日本語](README.ja.md) · [Technical reference](../reference/README.en.md)

Find database tables and indexes, cache keys and expiry, file metadata, response objects, and runtime records by module. Each page identifies who owns the data, when it is read, written, or cleaned up, and shows examples with time units and redaction details.

- Find user and authorization tables and the session cache when investigating login or access issues. [IAM data structures](iam.en.md)
- Locate attachment data and check how object keys and metadata fit together. [Storage objects](storage.en.md#object-storage)
- Interpret result and error fields in a response. [Core data structures](core.en.md)

When checking whether records are shared across instances or survive a restart, confirm which storage backend is in use. [Configuration reference](../configuration/README.en.md#modules)

<a id="runtime-and-apis"></a>
<a id="ref-runtime"></a>

## Runtime and HTTP

[core](core.en.md) · [api-contract](api-contract.en.md) · [api-client](api-client.en.md) · [crypto](crypto.en.md) · [serv](serv.en.md) · [kit](kit.en.md)

<a id="ref-data"></a>

## Data and files

[reldb](reldb.en.md) · [cache](cache.en.md) · [storage](storage.en.md) · [vecdb](vecdb.en.md) · [datapipe](datapipe.en.md)

<a id="application-features"></a>
<a id="ref-business"></a>

## Application features and UI

[credential](credential.en.md) · [iam](iam.en.md) · [audit](audit.en.md) · [feedback](feedback.en.md) · [payment](payment.en.md) · [reach](reach.en.md) · [scheduler](scheduler.en.md) · [ui](ui.en.md) · [capacitor](capacitor.en.md)

<a id="ref-ai"></a>

## AI and tools

[ai](ai.en.md) · [tools](tools.en.md) · [tools-runner](tools-runner.en.md)

<a id="build-and-execution"></a>
<a id="ref-delivery"></a>

## Build, deploy and execute

[cli](cli.en.md) · [deploy](deploy.en.md) · [runner](runner.en.md)

<a id="ref-example"></a>

## Example application

[Hai Agent](agent.en.md)
