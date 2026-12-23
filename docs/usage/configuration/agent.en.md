# Hai Agent Configuration

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[Quick start](../function/agent.en.md#quick-start) · [API reference](../function/agent.en.md#api-reference) · [Data structures](../data/agent.en.md)

[Agent compatibility](../development/ai-acp.en.md#agent-compatibility)

<a id="configuration-entry"></a>

## Configuration entry points

When started from `apps/agent`, Core reads `./config/_*.yml` and validates the configuration before initializing modules. Highest precedence is the process environment, followed by `.env.<mode>.local`, `.env.local`, `.env.<mode>`, `.env`, and YAML. Store private values in ignored local files or deployment secrets and restart the affected nodes after a change. Examples are relative to the application directory. [Environment loading](runtime.en.md) · [Complete environment example](../../../apps/agent/.env.example)

| File | Application defaults and consumers |
| --- | --- |
| `_core.yml`, `_kit.yml`, `_iam.yml` | Core supplies application information, locale, and logging. Kit handles trusted proxies, access rules, and a default limit of 360 requests per client per 60 seconds. IAM handles login with registration disabled by default. Set `HAI_IAM_REGISTER_ENABLED=true` for local registration. The application uses cookies and same-origin protection with `kit.transport: false`. [Kit](kit.en.md) · [IAM](iam.en.md) |
| `_db.yml`, `_cache.yml`, `_vecdb.yml`, `_storage.yml` | Development defaults to SQLite, an in-memory cache, LanceDB, and local files. Production requires shared PostgreSQL or MySQL, plus Redis, Qdrant, and S3 across web and execution nodes. [RelDB](reldb.en.md) · [Cache](cache.en.md) · [VecDB](vecdb.en.md) · [Storage](storage.en.md) |
| `_ai.yml` | Defaults to `llm: {}` and `acp: {}`. Register the model, protocol, endpoint, credentials, adapter, and Runner environments. The workbench lists enabled agents that have `environmentIds`. Audio, image generation, and retrieval use their configured model scenarios. [AI](ai.en.md) |
| `_runner.yml` | Local defaults are `nodeId: agent-local`, `executor: true`, `engine: podman`, and `environments: []`. Register pinned images with capabilities, networks, and limits. Use a unique, restart-stable node ID in production and `executor: false` on web-only nodes. [Runner](runner.en.md) |
| `_agent.yml` | Application settings. Override with `HAI_AGENT` JSON or supported `HAI_AGENT_*` paths. Per-task model, approval, and session settings are covered in [Task settings](../function/agent.en.md#task-settings). |

Set `HAI_AGENT_WORKBENCH_TOOLS=false` in `apps/agent/.env.dev.local` and restart to disable tools while keeping the artifact setting. Use `HAI_AGENT_WORKBENCH_ENVIRONMENTS='{"documents":"docs-offline"}'` to select an environment registered in Runner. The JSON replaces the full mapping. Include any other mappings you need to keep.

<a id="workspace-settings"></a>

## Workbench settings

Paths use `agent` as the root. Omit that prefix inside `_agent.yml`. A configuration ID contains 1–100 letters, digits, underscores, periods, or hyphens.

| Path | Type and conditions | Default | Effect |
| --- | --- | --- | --- |
| `agent.tenant` | Configuration ID | `agent` | Scopes tasks, files, memories, and Runner operations. Changing it selects the new tenant's data. |
| `agent.toolUrl` | Optional URL | Unset | MCP Broker URL reachable from worker containers. Allows Task Settings to query enabled tools. |
| `agent.toolPort` | Optional integer from 1024 through 65535 | Unset | Broker listener. It also requires `toolUrl`, `runner.executor`, and `workbench.tools`. |
| `agent.tools` | Up to 32 objects | `[]` | Approved external MCP mappings used by manual tools and agents. |
| `agent.tools[].id` | Required, 1–50 characters. Starts with a letter, followed by letters, digits, underscores, or hyphens. | None | Produces the catalog name `mcp_<id>`. |
| `agent.tools[].serviceId` / `.tool` | Required registered MCP service ID / original tool name of 1–128 characters | None | The server uses these to invoke the external tool. |
| `agent.tools[].description` / `.inputSchema` | Required description up to 500 characters / JSON Schema object | None | The catalog shows the description and validates submitted arguments against the schema. |
| `agent.tools[].fileArguments` | Up to 8 strings | `[]` | Parameters checked as private resource UUIDs owned by the caller. |
| `agent.workbench.artifacts` | Boolean | `true` | Controls the artifact workbench, managed artifact access, and built-in tools that depend on artifacts. |
| `agent.workbench.tools` | Boolean | `true` | Controls the tools workbench and enabled calls. |
| `agent.workbench.selection.groups` / `.tools` / `.exclude` | Up to 128 configuration IDs each | Omitting `selection` selects `documents,image,audio,web,video,analysis,mcp` | Groups and named tools are combined, then exclusions apply. An explicit `selection: {}` disables all tools. |
| `agent.workbench.environments` | Object whose `documents/office/ocr/browser/web/preview/video` values are registered Runner environment IDs | `{}` | Container tools appear when their environments exist. Office and OCR are in `documents`. Browser and preview are in `web`. |
| `agent.workbench.browserProxy` | URL up to 2048 characters. Web and browser jobs check `http://dotted-decimal-IPv4:port`, the root path, and supported network ranges. | Unset | Trusted host proxy. Web and browser tools require both a working proxy and an environment. |
| `agent.skills` | Up to 24 objects | `[]` | Skills offered in the composer. |
| `agent.skills[].id` / `.title` / `.content` | Required configuration ID, label, and body up to 8000 characters | None | The turn receives the skills selected by the user. |
| `agent.projects` | Up to 30 objects | `[]` | Registered projects for snapshots and task branch publication. |
| `agent.projects[].id` / `.title` / `.directory` | Required configuration ID, label, and trusted Git directory | None | Use an absolute repository path and give the deployment read-only access for snapshots. |
| `agent.projects[].revision` / `.remote` | Git ref / optional registered remote | `refs/heads/main` / unset | The ref supplies the snapshot. Publication requires a remote and publish permission. |
| `agent.projects[].readers` / `.publishers` | Arrays of IAM usernames. `readers` must have at least one entry. | `readers` required / `publishers: []` | Readers can select the project. Publishers must also be readers. |

In a split deployment, set `HAI_AGENT_RUNNERAPI` on each node. Web uses `{"role":"web","origin":"http://runner-api:3000","token":"<service token>"}` and API uses `{"role":"api","token":"<same service token>"}`. Worker uses `{"role":"worker"}`. Tokens contain 32–256 letters, digits, underscores, or hyphens. Enable `runner.executor` on the workers. The optional `HAI_AGENT_CONTAINERTESTS` JSON binds an administrator-only test environment using `agentId` and `environmentId`. By default both settings are absent and the process serves its own workspace API. [Runnable configuration and deployment diagram](../../../apps/agent/deploy/README.en.md)

<a id="enable-agent"></a>

## Scenario: Register a release review agent

Start with local data and sign in before configuring a model. Login, task history, and enabled standalone resources can be exercised on their own. To send the first turn, build the image from the repository root and record its `imageId`. Prepare the container engine and a private network that can reach the model gateway. [Image builds](../../../packages/ai/models/agents/README.md) · [Workbench startup](../function/agent.en.md#quick-start)

```bash
pnpm --filter @h-ai/ai agent:build codex-acp
```

Replace both `sha256:333…` values with the same pinned image ID. Use your network in place of `agent-internal`. The environment ID `release-agent` links the configurations.

```yaml schema=@h-ai/runner:RunnerConfigSchema
# apps/agent/config/_runner.yml
nodeId: agent-local
executor: true
engine: podman
environments:
  - id: release-agent
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
```

Replace `your-responses-model` and `baseUrl` with the real Responses model and endpoint. Inject `MODEL_API_KEY` into the node's private environment.

```yaml schema=@h-ai/ai:AIConfigSchema
# apps/agent/config/_ai.yml
llm:
  models:
    - id: release-model
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: release-review
      name: Release review assistant
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [release-model]
      defaultModelId: release-model
      environmentIds: [release-agent]
```

Restart and create a task. Select the new agent in Task Settings and preview its execution plan. The result should show `release-agent` and `release-model`. Send a short message and verify the receipt and eventual reply. The workbench displays plans, tools, commands, and ACP session settings based on the agent's events. Native terminal logs require a host `readTerminal` callback. [Managed ACP interactions](../development/ai-acp.en.md#managed-acp-interactions)

<a id="enable-workbench"></a>

## Scenario: Enable the tools this deployment needs

Select groups in `config/_agent.yml` and map `environments` to Runner IDs. First register an offline `document-tools` environment with `documents.extract`. The example exposes document extraction and eligible analysis tools.

```yaml
workbench:
  artifacts: true
  tools: true
  selection:
    groups: [documents, analysis]
  environments:
    documents: document-tools
```

Restart and read the Tools workbench catalog. Choose an authorized file and submit document extraction. Check the queued, running, and completed states. Setting `workbench.tools` to `false` suspends tools while existing artifacts remain accessible through the Artifacts page. Agent tool use also requires the Broker, task permissions, and required environments. [Tool container configuration](tools-runner.en.md) · [Assets and tools](../function/agent.en.md#assets-and-tools)

<a id="production"></a>

## Production deployment

- Use the same build, scope, shared services, and project baseline across web and execution nodes. Execution nodes need a container engine and sufficient registered capacity. Publishing project patches also requires Git and credentials for the permitted branches.
- Use a TLS reverse proxy that removes supplied forwarding headers before adding trusted values. For uploads, give the proxy and Node enough request-body capacity, for example `BODY_SIZE_LIMIT=12M`.
- Keep model credentials server-side or in a restricted relay and inject only scoped credentials into containers. The host sets the web proxy and agent input cannot override it. [Deployment guide](../operations/deployment.en.md)
