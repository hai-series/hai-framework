<a id="hai-framework"></a>

# <img src="assets/brand/hai.svg" width="80" height="40" align="middle" alt="Hai" /> Framework

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm latest](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**Hai is an open-source TypeScript framework for full-stack AI apps.** Web, mobile and desktop clients share Svelte pages and a typed API contract with the Node.js service. Start with an order lookup in the UI, then let an AI assistant run the same query through a tool that checks permissions.

[Quick start](#first-app) · [Client previews](#clients) · [Order tutorial](#fullstack) · [AI tools](#ai-agent) · [Use one package](docs/usage/getting-started/package.en.md) · [Documentation](https://framework.hai-infra.com/docs/en/) · [Release notes and migration guide (Chinese)](CHANGELOG.md)

<a id="first-app"></a>

## Create your first application

Use Git, Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` and pnpm `>=12.31.0`. In Windows PowerShell, use `pnpm.cmd`.

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

The CLI installs dependencies, initializes Git and creates a web client, a standalone Node.js service and their shared contract.

1. Open the web URL printed by the terminal. Sign in as `admin` with the random `HAI_ADMIN_DEFAULT_PASSWORD` in `.env.dev.local` at the project root.
2. Search for `admin` in User management and check that your account appears. Open your account settings from the avatar menu to change the initial password.

[Requirements](docs/usage/overview/environment.en.md) · [Trace the first request](docs/usage/getting-started/README.en.md#project-layout) · [Troubleshoot startup](docs/usage/getting-started/README.en.md#troubleshooting)

<a id="why-hai"></a>
<a id="see-how-three-applications-use-these-features"></a>
<a id="clients"></a>

## One project, three clients

The command above creates the web client. Replace `--frontends web` with `--frontends web,app,desktop` to generate all three clients in one project. They share pages, menus and API calls in `*-shared`.

![Fullstack clients showing a user table on the web, a card layout on mobile, and role management on desktop](docs/usage/images/terminals.en-US.png)

In these browser previews, the user directory switches from a table to cards on a phone. The desktop client shows role management. Use Capacitor for mobile builds and Tauri for desktop builds.

[Project layout](docs/usage/getting-started/create.en.md#project-layout) · [Mobile and desktop toolchains](docs/usage/getting-started/build.en.md#native-builds)

<a id="follow-one-order-from-form-to-api"></a>
<a id="fullstack"></a>

## Add an orders page to the generated app

Follow the [order console tutorial](docs/usage/getting-started/tutorial.en.md) to build an orders page with [`CrudPage`](docs/usage/getting-started/kit.en.md#order-page) in the Fullstack template. Enter one grid notebook for CNY 12.50. Reload, search by the last six characters of the order ID, and open the details to check the full ID.

![The first column shows the last six characters of each order ID, followed by customer, product, quantity, total and order time. A CNY 12.50 notebook appears first.](docs/usage/images/fullstack-order.en-US.png)

1. **Define the input and result once.** Use Zod in the [shared contract](docs/usage/getting-started/serv.en.md). The field `amountCents` takes a positive integer, so the client sends CNY 12.50 as `1250`. The client gets typed calls and the server validates each request against the same schema.
2. **Enforce permissions on the server.** A [business operator](docs/usage/getting-started/kit.en.md) can submit the order and receive its ID. An auditor can read it. A direct creation request from the auditor returns `success: false` and `error.httpStatus: 403`.
3. **Make the same order available to the assistant.** Expose a [read-only lookup tool](docs/usage/getting-started/acp-tools.en.md#order-chat). The server checks access and the tool returns only the order ID and amount. The customer’s name stays on the server.

[Permission flow](docs/usage/images/order-flow.en-US.svg) · [Add transactions, auditing, and notifications](docs/usage/getting-started/develop.en.md) · [Build and deploy](docs/usage/operations/deployment.en.md)

<a id="ai-agent"></a>

## Ask an agent about the week’s orders

[Hai Agent](apps/agent/README.en.md) is a separate app with its own model and execution environment. Register a read-only order query as a tool. Ask “Which day had the most orders?” and open the tool calls to inspect the query and the chart data.

![Hai Agent shows daily orders alongside the order query and chart tool calls](docs/usage/images/runtime-agent.en-US.png)

_Hai Agent with sample data and simulated tool results. Saturday had 168 orders, up 63 from Friday, a 60% increase._

[Run Hai Agent](docs/usage/function/agent.en.md#quick-start) · [See the AI playground](docs/images/runtime-ai.en-US.png) · [Connect an order assistant](docs/usage/getting-started/acp-tools.en.md) · [Chat models](docs/usage/function/ai.en.md#chat) · [RAG](docs/usage/function/ai.en.md#rag) · [MCP](docs/usage/function/ai.en.md#mcp) · [ACP](docs/usage/development/ai-acp.en.md#agent-compatibility)

## Choose a template

| What you want to build                        | Creation option                    | What the CLI creates                                                                        |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| A business app with clients that share an API | `--type fullstack --frontends web` | Node service, shared contract, and selected clients. `app` and `desktop` are also available |
| A standalone backend                          | `--type api`                       | Node service and an independently importable API contract                                   |
| A same-origin admin console                   | `--type admin`                     | SvelteKit app, sign-in, and administrative views                                            |
| A company or product website                  | `--type website`                   | SvelteKit site with SSR by default and a configurable static build                          |
| A mobile site or native app                   | `--type h5` / `--type mobile-app`  | SvelteKit mobile website / Capacitor client                                                 |

Templates install the dependencies they use. Add AI, payments, vector search, or text processing as needed. The mini-app option provides a starter outline. Native packages need their platform toolchain. [Templates and project layout](docs/usage/getting-started/create.en.md#project-layout) · [Native builds](docs/usage/getting-started/build.en.md#native-builds)

`@latest` follows the npm distribution tag. For a reproducible installation, run `pnpm view @h-ai/cli@latest version` and put the returned version in the creation command.

The generated `AGENTS.md` and Skills point coding assistants to API contracts, callers and verification commands.

<a id="find-modules-by-domain"></a>

## Already using TypeScript?

Install `@h-ai/cache` to read back `Alice` in memory. Switch to Redis when processes need to share keys. Other starting points include shared APIs, sign-in, SQL transactions and retrieval.

[Add a package to an existing app](docs/usage/getting-started/package.en.md) · [Browse packages by task](docs/usage/reference/README.en.md)

## Configuration and environment variables

Find the [module file and variable prefix](docs/usage/configuration/README.en.md#file-map), then search the [workspace variable index](.env.example). Each example app reads its own environment files. To change Agent logging for local development, add `HAI_CORE_LOGGING_LEVEL=info` to `apps/agent/.env.dev.local` and restart `pnpm --filter agent dev`. A value set in the process environment takes precedence.

When maintaining this repository, build the affected packages first. Run `pnpm generate:env` to refresh the catalog and examples, then `pnpm check:env` to verify them. Check the [loading order and application startup code](docs/usage/configuration/runtime.en.md#sources) to confirm which values take effect.

<a id="reading-paths"></a>

## Build locally and release

With `hai.json`, the target environment, and deployment credentials configured, build an image and inspect the release plan.

```sh
pnpm build --target image
pnpm run deploy --env prod --plan
```

The plan lists the target, services, and recovery conditions. Once checked, run `pnpm run deploy --env prod`. Add `--services` to select services for an incremental release or `--bundle-only` to create an offline bundle. Plan recovery separately for database migrations and external actions such as payments. [Build and deploy](docs/usage/operations/deployment.en.md) · [High availability and recovery drills](examples/deployment/ha/README.md) · [Delivery diagram](docs/images/delivery-flow.en-US.svg)

[Diagnose feedback](docs/usage/operations/feedback.en.md) · [Session replay](docs/images/runtime-feedback.en-US.png) · [Contributing](docs/usage/governance/README.en.md) · [Production release checks](docs/usage/governance/verification.en.md#production-release) · [LLMS.txt](LLMS.txt)

[Template previews](https://framework.hai-infra.com/#template-previews) · [Guide in the repository](docs/usage/README.en.md) · [Brand assets](assets/brand/) · [Releases](https://github.com/hai-series/hai-framework/releases/latest)

[![CodeQL](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/codeql.yml)
[![Documentation website](https://github.com/hai-series/hai-framework/actions/workflows/pages.yml/badge.svg?branch=main)](https://framework.hai-infra.com/)
[![License](https://img.shields.io/github/license/hai-series/hai-framework)](LICENSE)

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

CI checks types, builds, runtime behavior, and browser flows in stages. The root `pnpm e2e` command covers scaffolding and the deployment SDK. Run [CLI deployment tests](docs/usage/governance/verification.en.md#repository-deployment-tests) separately with `pnpm --filter @h-ai/cli test:deploy-gates`.

Linux jobs download either the full or the smaller zstd build archive according to their needs. Pinned middleware image downloads retry only on transient failures. A separate workflow verifies native packaging. See the [CI guide](.agents/instructions/ci.md) and [verification guide](docs/usage/governance/verification.en.md) for requirements and evidence involving containers, middleware, models, and target devices. CI installs the pinned preview compiler separately before running the [Tools job tests](packages/tools/README.en.md#development-and-testing).

## License

[Apache-2.0](LICENSE)
