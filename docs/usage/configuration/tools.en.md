# @h-ai/tools Configuration

[简体中文](tools.md) · [English](tools.en.md) · [日本語](tools.ja.md) · [README](../../../packages/tools/README.en.md)

[Quick start](../function/tools.en.md#quick-start) · [API reference](../function/tools.en.md#api-reference) · [Data structures](../data/tools.en.md) · [Settings and owners](#configuration-fields)

<a id="h-aitools-file-configuration"></a>

## Configuration entry

The application passes options directly to Tools factories. Use `tools.define()` for the input schema, handler, and timeout. Set `authorize` when creating a registry with `tools.createRegistry()`. For artifact tools, pass the trusted principal and host file callbacks to the Node entry. [Call options](../function/tools.en.md#call-options) · [Artifact example](../function/tools.en.md#artifact-example)

Applications can read tool options from their own configuration and refresh factories through their normal loading flow. The host configures durable execution, database access, and container mappings.

<a id="configuration-fields"></a>

## Factory options and service settings

Pass `maxArtifactBytes` to the artifact factory. See [byte limits and pagination](../function/tools.en.md#artifact-byte-limit)

Prototype tools take a catalog, an optional component allowlist and authorized host callbacks. See [prototype tools](../function/tools.en.md#prototype-tools).

<a id="local-service"></a>
<a id="job-environments"></a>

See [Tools Runner configuration](tools-runner.en.md) for service selection and container environments.
