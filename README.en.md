# Hai Framework

**Build full-stack AI applications in TypeScript for web, mobile, and desktop.**

Svelte pages and a Node.js service share one API contract. All three clients reuse the same business UI. Expose existing queries as tools and users can look up orders, chart trends, and check the sources in a conversation.

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![npm latest](https://img.shields.io/npm/v/%40h-ai%2Fcli?label=npm%20latest)](https://www.npmjs.com/package/@h-ai/cli)
[![CI](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hai-series/hai-framework/actions/workflows/ci.yml)

**[Create an app](#first-app)** · [AI agents](#ai-agent) · [Full-stack example](#fullstack) · [Client previews](#clients) · [Add a package](docs/usage/getting-started/package.en.md)

![Hai architecture. An AI agent uses authorized tools while web, mobile, and desktop clients share a business API and its data.](docs/usage/images/hai-framework.png)

<a id="why-hai"></a>
<a id="see-how-three-applications-use-these-features"></a>
<a id="ai-agent"></a>

## Give an AI assistant access to your data and tools

“Which day had the most orders this week, and how did it compare to the day before?” In [Hai Agent](apps/agent/README.en.md), users can switch between bar and line charts in the conversation and expand each tool call to check its inputs and results.

![Hai Agent shows daily orders alongside the order query and chart tool calls](docs/usage/images/runtime-agent.en-US.png)

_Hai Agent with sample data and simulated tool results. Saturday had 168 orders, up 63 from Friday, a 60% increase._

- **Connect models.** Use a [common chat API](docs/usage/function/ai.en.md#chat) for Chat Completions, OpenAI Responses, and Anthropic Messages. Stream text, request structured output, or add [speech](docs/usage/function/ai.en.md#audio) and [images](docs/usage/function/ai.en.md#images).
- **Show the sources.** Index files in a [knowledge base](docs/usage/function/ai.en.md#knowledge). Use [retrieval-augmented generation (RAG)](docs/usage/function/ai.en.md#rag) to supply the model with passages the user can access. The workspace displays citations and keeps [memory](docs/usage/function/ai.en.md#memory) separate for each account.
- **Delegate work.** Register business functions as [tools](docs/usage/getting-started/acp-tools.en.md#order-tool) or connect [MCP services](docs/usage/function/ai.en.md#mcp). Connect [Codex, DeepSeek Harness, or another agent](docs/usage/development/ai-acp.en.md#agent-compatibility) through ACP to approve actions, review code changes, and download artifacts in the workspace.

[Run Hai Agent](docs/usage/function/agent.en.md#quick-start) · [See the AI playground](docs/images/runtime-ai.en-US.png) · [Connect an order assistant](docs/usage/getting-started/acp-tools.en.md)

<a id="follow-one-order-from-form-to-api"></a>
<a id="fullstack"></a>

## One API contract across the stack

The Fullstack template includes sign-in, user management, and role-based access. The [order console tutorial](docs/usage/getting-started/tutorial.en.md) adds a feature to that project, from the Svelte form to the database.

![A Svelte form submits 1,250 cents. The service checks the request and permissions. The operator receives an order ID. The auditor has read-only access.](docs/usage/images/order-flow.en-US.svg)

1. **Define the input and result once.** Use Zod in the [shared contract](docs/usage/getting-started/serv.en.md). The field `amountCents` takes a positive integer, so the client sends $12.50 as `1250`. The client gets typed calls and the server validates each request against the same schema.
2. **Enforce permissions on the server.** A [business operator](docs/usage/getting-started/kit.en.md) can submit the order and receive its ID. An auditor can read it. A direct creation request from the auditor returns `success: false` and `error.httpStatus: 403`.
3. **Make the same order available to the assistant.** Expose a [read-only lookup tool](docs/usage/getting-started/acp-tools.en.md#order-chat). The server checks access and the tool returns only the order ID and amount. The customer’s name stays on the server.

[See the order form](docs/usage/images/fullstack-order.png) · [Add transactions, auditing, and notifications](docs/usage/getting-started/develop.en.md) · [Build and deploy](docs/usage/operations/deployment.en.md)

<a id="clients"></a>

## Ship three clients from one project

Keep pages, menus, translations, and API calls in the `*-shared` package. All three clients connect to one Node.js service. Run the web client in the browser, build Android and iOS apps with Capacitor, and package desktop apps for Windows, macOS, and Linux with Tauri.

![Fullstack clients showing a user table on the web, a card layout on mobile, and role management on desktop](docs/usage/images/terminals.en-US.png)

_Browser previews of all three clients. The left and middle views show the same user directory at different widths. The desktop client on the right shows role management._

Use `--frontends web,app,desktop` when creating a project to generate all three, or select only the clients you need. [Project layout](docs/usage/getting-started/create.en.md#project-layout) · [Mobile and desktop toolchains](docs/usage/getting-started/build.en.md#native-builds)

<a id="first-app"></a>

## Create your first application

Use Git, Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` and pnpm `>=12.11.2`. In Windows PowerShell, use `pnpm.cmd`.

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

This creates a web frontend, a Node service, and a shared API contract. The CLI installs dependencies and initializes Git by default. Open the web address printed in the terminal and sign in as `admin`. Find the random initial password under `HAI_ADMIN_DEFAULT_PASSWORD` in the project root's `.env.dev.local` and use the profile screen to change it after signing in. [Environment requirements](docs/usage/overview/environment.en.md) · [Quick start](docs/usage/getting-started/README.en.md)

Search for `admin` in User management. Once your account appears, [trace the request through the app](docs/usage/getting-started/README.en.md#project-layout). If the app fails to start, see [Troubleshooting](docs/usage/getting-started/README.en.md#troubleshooting).

`@latest` follows the npm distribution tag. For a reproducible installation, run `pnpm view @h-ai/cli@latest version` and put the returned version in the creation command.

The generated `AGENTS.md` and Skills guide coding assistants to API contracts, callers, and verification commands. The [Hai Agent workspace](apps/agent/README.en.md) shown above is a separate application with its own model and execution environment setup.

## Choose a template

| What you want to build                        | Creation option                    | What the CLI creates                                                                        |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| A business app with clients that share an API | `--type fullstack --frontends web` | Node service, shared contract, and selected clients. `app` and `desktop` are also available |
| A standalone backend                          | `--type api`                       | Node service and an independently importable API contract                                   |
| A same-origin admin console                   | `--type admin`                     | SvelteKit app, sign-in, and administrative views                                            |
| A company or product website                  | `--type website`                   | SvelteKit site with SSR by default and a configurable static build                          |
| A mobile site or native app                   | `--type h5` / `--type mobile-app`  | SvelteKit mobile website / Capacitor client                                                 |

Templates install the dependencies they use. Add AI, payments, vector search, or text processing as needed. The mini-app option provides a starter outline. Native packages need their platform toolchain. [Templates and project layout](docs/usage/getting-started/create.en.md#project-layout) · [Native builds](docs/usage/getting-started/build.en.md#native-builds)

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

The plan lists the target, services, and recovery conditions. Once checked, run `pnpm run deploy --env prod`. Add `--services` to select services for an incremental release or `--bundle-only` to create an offline bundle. Plan recovery separately for database migrations and external actions such as payments. [Build and deploy](docs/usage/operations/deployment.en.md) · [Delivery diagram](docs/images/delivery-flow.en-US.svg)

[Diagnose feedback](docs/usage/operations/feedback.en.md) · [Session replay](docs/images/runtime-feedback.en-US.png) · [Contributing](docs/usage/governance/README.en.md) · [LLMS.txt](LLMS.txt)

[Template previews](https://framework.hai-infra.com/#template-previews) · [Online guide](https://framework.hai-infra.com/docs/en/) · [Guide in the repository](docs/usage/README.en.md) · [Releases](https://github.com/hai-series/hai-framework/releases/latest)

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

CI checks types, builds, runtime behavior, and browser flows in stages. A separate workflow verifies native packaging. See the [CI guide](.agents/instructions/ci.md) and [verification guide](docs/usage/governance/verification.en.md) for requirements and evidence involving containers, middleware, models, and target devices. CI installs the pinned preview compiler separately before running the [Tools job tests](packages/tools/README.en.md#development-and-testing).

## License

[Apache-2.0](LICENSE)
