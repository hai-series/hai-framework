# Framework overview

<a id="meet-hai"></a>

Hai is a modular TypeScript framework for business and AI applications. Start a new project with a CLI template, or add individual `@h-ai/*` packages to an existing project.

## Core capabilities

| Capability | How it fits into an application |
| --- | --- |
| **Shared API contracts** | Declare inputs and outputs in API Contract, implement routes in Serv, and share types across web, mobile, and desktop with API Client. [Pages and APIs](../development/frontend-backend.en.md) |
| **Identity, authorization, and auditing** | Manage sign-in, sessions, and roles with IAM. Check access to resources on the server and use Audit to keep a record of sensitive actions. [Sign-in and authorization](../development/authentication.en.md) |
| **Composable data and AI modules** | Choose the storage your app needs with RelDB, Cache, Storage, and VecDB. Add model calls, streaming, retrieval, and tool calls with AI, or connect agents via ACP. [Data and transactions](../development/data.en.md) · [Application AI](../development/ai.en.md) · [ACP and agents](../development/ai-acp.en.md) |
| **Project setup and delivery** | The CLI provides scaffolding, initial configuration, `AGENTS.md`, and module Skills. Build a release process with deployment tooling for SSH delivery and offline deployments. [Build and deploy](../operations/deployment.en.md) |

<a id="application-structure"></a>
<a id="choose-an-application-structure"></a>

## Choose an application architecture

| Goal | Starting point |
| --- | --- |
| Share a backend across web, mobile, and desktop | The Fullstack template generates a Serv backend, a shared contract, and the clients you select. |
| Provide administration pages and APIs in one web app | The Admin template uses SvelteKit and Kit for same-origin routes and sign-in. |
| Build a standalone HTTP service | The API template generates a Node service and an independently importable contract. |
| Publish a company or product website | The Website template uses SvelteKit and supports server-side rendering and static builds. |
| Add a specific capability to an existing app | Install the package you need, then follow its dependency and quickstart instructions. |

[Quickstart](../getting-started/README.en.md) · [CLI reference](../function/cli.en.md)

<a id="adopt-one-feature"></a>
<a id="follow-one-operation-through-the-modules"></a>

## How modules work together

Consider a protected API. The client sends a request using the contract. The server validates the input, identifies the caller through IAM, and applies the application's authorization rules to the requested action. The business service writes the data with RelDB and returns the result after the transaction commits. It can record a separate audit event if the action needs a trace.

RelDB, Cache, and IAM require initialization and resource cleanup. Serv provides an HTTP server factory, Kit provides SvelteKit integration, and UI provides components. Each public interface documents its parameters, results, and lifecycle. [API reference](../function/README.en.md)

<a id="reading-paths"></a>
<a id="find-your-next-step"></a>

## Continue reading

- Create a project and verify that sign-in works. [Quickstart](../getting-started/README.en.md)
- See how the modules fit together in a working application. [Tutorials](../getting-started/tutorial.en.md)
- Add modules for a particular task and look up their configuration, APIs, and data. [Development guides](../development/README.en.md) · [Technical reference](../reference/README.en.md)

<a id="production"></a>

Before deploying, check persistent storage, shared state, credentials, health checks, and recovery procedures for the modules you use. [Deployment and operations](../operations/README.en.md)
