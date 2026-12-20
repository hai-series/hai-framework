# hai Framework

**Build TypeScript applications with sign-in and permissions, add AI where it helps, and deliver the same service to web, mobile, and desktop clients.**

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm latest](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)
[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

[Template previews](https://framework.hai-infra.com/#template-previews) · [Online guide](https://framework.hai-infra.com/docs/en/) · [Guide in the repository](docs/usage/README.en.md) · [Releases](https://github.com/hai-series/hai-framework/releases/latest)

## Create your first application

Use Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` and pnpm `>=12.11.2`. In Windows PowerShell, use `pnpm.cmd`.

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

This creates a web frontend, a Node service, and a shared API contract. The CLI installs dependencies and initializes Git by default. Open the web address printed in the terminal and sign in as `admin`. Find the random initial password under `HAI_ADMIN_DEFAULT_PASSWORD` in the project root's `.env.dev.local` and use the profile screen to change it after signing in. [Environment requirements](docs/usage/overview/environment.en.md) · [Quick start](docs/usage/getting-started/README.en.md)

`@latest` follows the npm distribution tag. For a reproducible installation, run `pnpm view @h-ai/cli@latest version` and put the returned version in the creation command.

### Choose a template

| What you want to build                        | Creation option                    | What the CLI creates                                                                        |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| A business app with clients that share an API | `--type fullstack --frontends web` | Node service, shared contract, and selected clients. `app` and `desktop` are also available |
| A standalone backend                          | `--type api`                       | Node service and an independently importable API contract                                   |
| A same-origin admin console                   | `--type admin`                     | SvelteKit app, sign-in, and administrative views                                            |
| A company or product website                  | `--type website`                   | SvelteKit site with SSR by default and a configurable static build                          |
| A mobile site or native app                   | `--type h5` / `--type mobile-app`  | SvelteKit mobile website / Capacitor client                                                 |

Templates install the dependencies they use. Add AI, payments, vector search, or text processing as needed. The mini-app option provides a starter outline. Native packages need their platform toolchain. [Templates and project layout](docs/usage/getting-started/create.en.md#project-layout) · [Native builds](docs/usage/getting-started/build.en.md#native-builds)

## Why hai

| Feature                                                       | How it works in a project                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI for development and in the application**                 | Generated projects include `AGENTS.md`, module Skills, and verification workflows. Applications can combine model calls, MCP tools, RAG, memory, images, and speech, and connect local, containerized, or remote agents over ACP.  |
| **Configuration selects the backing services**                | Set connections, models, and policies with YAML and `HAI_*` environment variables. Choose SQLite/PostgreSQL/MySQL, Memory/Redis, or Local/S3 for the relevant modules. Schemas validate the effective configuration at startup.    |
| **Authentication, authorization, and auditing work together** | Use IAM sessions and RBAC to assign account management, business operations, and audit access to distinct roles. Crypto supplies SM2/SM3/SM4 and application-layer transport encryption. The server checks access and permissions. |
| **Shared API contracts with private deployment**              | The service and its clients share input and output types. Release over SSH or build a bundle for offline deployment, update individual services, and recover services and configuration using the release baseline.                |

![How Fullstack project guidance, web/mobile/desktop clients, API contracts, and modules fit together](docs/images/framework-overview.en-US.svg)

### See how three applications use these features

| AI Playground                                                                       | Fullstack console                                                                       | Feedback diagnostics                                                          |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Model conversations and the current user's memory                                   | Separate roles for accounts, configuration, and auditing                                | An operator views a replay with input masked                                  |
| ![Model conversation and memory in AI Playground](docs/images/runtime-ai.en-US.png) | ![User administration in the Fullstack console](docs/images/runtime-identity.en-US.png) | ![Masked replay in a feedback report](docs/images/runtime-feedback.en-US.png) |
| [AI integration](docs/usage/development/ai.en.md)                                   | [Identity and permissions](docs/usage/development/authentication.en.md)                 | [Feedback and troubleshooting](docs/usage/operations/feedback.en.md)          |

The screenshots use demo accounts and data. The [Agent workspace](apps/agent/README.en.md) shows agents running tasks in managed workspaces, resuming events across nodes, running authorized tools, and saving editable artifacts.

### Build locally and release

With `hai.json`, the target environment, and deployment credentials configured, build an image and inspect the release plan.

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

The plan lists the target, services, and recovery conditions. Once checked, run `pnpm run deploy --env prod`. Add `--services` to select services for an incremental release or `--bundle-only` to create an offline bundle. Plan recovery separately for database migrations and external actions such as payments. [Build and deploy](docs/usage/operations/deployment.en.md) · [Delivery diagram](docs/images/delivery-flow.en-US.svg)

## Find modules by domain

Install `@h-ai/*` packages as needed. For generated projects, `hai add <module>` can add supported modules. Each module README links to setup order, runnable examples, configuration, APIs, and data ownership.

| Domain                  | Modules                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foundation and security | [core](packages/core/README.en.md) configuration, logs, and results · [crypto](packages/crypto/README.en.md) passwords and encryption · [iam](packages/iam/README.en.md) authentication, sessions, and RBAC                                                                                                                          |
| Data                    | [reldb](packages/reldb/README.en.md) SQL and transactions · [cache](packages/cache/README.en.md) caching and locks · [storage](packages/storage/README.en.md) files · [vecdb](packages/vecdb/README.en.md) vector search · [datapipe](packages/datapipe/README.en.md) text processing and chunking                                   |
| AI and tools            | [ai](packages/ai/README.en.md) models, MCP, RAG, memory, multimodal APIs, A2A, and ACP · [tools](packages/tools/README.en.md) tool definitions and authorization · [runner](packages/runner/README.en.md) durable jobs and container execution · [tools-runner](packages/tools-runner/README.en.md) tool jobs and resumable receipts |
| Business and operations | [feedback](packages/feedback/README.en.md) diagnostics · [audit](packages/audit/README.en.md) auditing and alerts · [reach](packages/reach/README.en.md) message delivery · [scheduler](packages/scheduler/README.en.md) scheduled tasks · [payment](packages/payment/README.en.md) payments                                         |
| APIs and clients        | [api-contract](packages/api-contract/README.en.md) shared contracts · [serv](packages/serv/README.en.md) Hono/oRPC services · [api-client](packages/api-client/README.en.md) typed clients · [kit](packages/kit/README.en.md) SvelteKit integration · [capacitor](packages/capacitor/README.en.md) native bridge                     |
| UI and delivery         | [ui](packages/ui/README.en.md) Svelte components and themes · [cli](packages/cli/README.en.md) scaffolding, generators, and upgrades · [deploy](packages/deploy/README.en.md) Vercel and Docker over SSH                                                                                                                             |

Use lifecycle modules in dependency order with `init → use → close`, checking `success` on calls that return `HaiResult`. Contracts, factories, and components have their own entry points. [Module API index](docs/usage/function/README.en.md)

## Reading paths

| Your task                                             | Reading path                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Evaluate or create an app                             | [Framework overview](docs/usage/overview/README.en.md) → [Quick start](docs/usage/getting-started/README.en.md)                |
| Work through a complete example                       | [Build an order operations console](docs/usage/getting-started/tutorial.en.md)                                                 |
| Implement a feature or integrate an agent             | [Develop application features](docs/usage/development/README.en.md) → [Module APIs](docs/usage/function/README.en.md)          |
| Manage configuration, deployments, or incidents       | [Configuration and defaults](docs/usage/configuration/README.en.md) → [Deploy and operate](docs/usage/operations/README.en.md) |
| Maintain the framework or work with coding assistants | [Project guidance](AGENTS.md) → [AI documentation index](LLMS.txt) → [Contributing](docs/usage/governance/README.en.md)        |

## Development

Use pnpm in this repository. `packages/*` holds framework packages, `apps/*` holds example apps and the documentation site, and `packages/cli/templates/` holds application templates and the Skills they ship.

```sh
pnpm install --frozen-lockfile
pnpm --filter admin-console dev
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @h-ai/cli test:scaffold-gates
```

CI checks types, builds, runtime behavior, and browser flows in stages. A separate workflow verifies native packaging. See the [CI guide](.agents/instructions/ci.md) and [verification guide](docs/usage/governance/verification.md) for requirements and evidence involving containers, middleware, models, and target devices. CI installs the pinned preview compiler separately before running the [Tools job tests](packages/tools/README.en.md#development-and-testing).

## License

[Apache-2.0](LICENSE)
