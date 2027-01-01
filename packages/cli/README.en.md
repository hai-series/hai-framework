# @h-ai/cli

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Use `hai` to create applications, add modules, generate starter code, and build Web, API and native artifacts. Follow the [usage guide](../../docs/usage/README.en.md) for the full workflow.

[Framework home](../../README.en.md)

## Quick Start

Install the CLI for local development.

```sh
pnpm add -g @h-ai/cli@latest
```

Use Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` and pnpm `>=12.31.0`. Run `hai --version` after installing or query the published tag with `pnpm view @h-ai/cli@latest version`. Use `pnpm.cmd` in PowerShell.

[Dependencies and setup order](../../docs/usage/function/cli.en.md#module-dependencies) · [Generate and run a website](../../docs/usage/function/cli.en.md#quick-start)

## Configuration Reference

Generated services configure `tracing` and `telemetry` in `config/_core.yml`. W3C propagation is automatic. Trace export is off by default. [Distributed tracing](../../docs/usage/operations/tracing.en.md)

Command-line flags configure the current run. The project’s `hai.json` stores build and deployment settings.

Generated projects list runtime inputs in `.env.example`. SvelteKit projects with caching also list the shared-state test flags. Unset these flags before deployment.

In a fullstack project, each selected mobile or desktop app gets its own `.env.example` with public connection settings only.

See the [configuration reference](../../docs/usage/configuration/cli.en.md) for configuration entry points, defaults, accepted values and when changes take effect.

## Features

| Task                                                 | Entry point  | Guide                                                        |
| ---------------------------------------------------- | ------------ | ------------------------------------------------------------ |
| Scaffold an app                                      | `hai create` | [Usage](../../docs/usage/function/cli.en.md#projects)        |
| Choose an admin template and configure shared tables | `hai create` | [Usage](../../docs/usage/function/cli.en.md#admin-templates) |
| Fill missing module settings                         | `hai init`   | [Usage](../../docs/usage/function/cli.en.md#projects)        |
| Add a module to a Hai app                            | `hai add`    | [Usage](../../docs/usage/function/cli.en.md#projects)        |
| Build artifacts                                      | `hai build`  | [Usage](../../docs/usage/function/cli.en.md#builds)          |

[All APIs, parameters and examples](../../docs/usage/function/cli.en.md#api-reference)

Start with `AGENTS.md` for the generated project's conventions. Run `pnpm lint` at the project root to run `check:app` before ESLint. Linting a child package alone skips the cross-file checks. Use `pnpm check:app --base origin/main` to scan affected packages including untracked source files. Omit the base for a full scan. See [Application checks and findings](../../docs/usage/function/cli.en.md#app-checks).

## Data Structures

The module creates no database tables of its own.

See the [data reference](../../docs/usage/data/cli.en.md) for generated projects, configuration, build caches and deployment records.

## Development and Testing

Use current source from the repository root:

```sh
pnpm --filter @h-ai/cli typecheck
pnpm --filter @h-ai/cli lint
pnpm --filter @h-ai/cli build
node packages/cli/dist/index.js create ../my-app
pnpm --filter @h-ai/cli test
pnpm check:skills
pnpm --filter @h-ai/cli test:scaffold-gates
pnpm --filter @h-ai/cli test:deploy-gates
```

Scaffold gates install and compile generated projects and run their tests and browser flows. The download-source case and deployment gates need Podman or Docker. On Linux, the gates install the ONNX CPU runtime by default. Set `ONNXRUNTIME_NODE_INSTALL_CUDA` to select a CUDA version.

Browser cases use local Google Chrome. Run `pnpm --filter @h-ai/cli exec playwright install chrome` to prepare system Chrome. On Linux, Bubblewrap can expose Playwright's cached Chrome for Testing to this test process.

```sh
pnpm --filter @h-ai/cli exec playwright install chromium
chrome=$(pnpm --filter @h-ai/cli exec node --input-type=module -e 'import { chromium } from "playwright"; process.stdout.write(chromium.executablePath())')
bwrap --bind / / --dev-bind /dev /dev --proc /proc --tmpfs /opt \
  --ro-bind "$(dirname "$chrome")" /opt/google/chrome \
  -- pnpm --filter @h-ai/cli test:scaffold-gates
```

If the Linux container bridge cannot resolve download hosts, set `HAI_CLI_DOWNLOAD_GATE_NETWORK=host` to give the download-source build the host network. Set `CI=true` to use the official sources for this case. The root `pnpm e2e` command forwards this network option only to the CLI scaffold tests. You can also set it when running `test:scaffold-gates` directly.

For the SSH deployment tests in this repository, set `HAI_DEPLOY_E2E_NPM_MIRROR` to an npm registry reachable from the host and the build containers. The tests pass it to the install command and to the CLI via `--npm-registry` for initial builds, incremental builds and offline bundles. Leave it unset to use the default registry.

Use `--generate` and `--i18n` to focus on generated routes and terminal locale. The test backends are isolated from user configuration. Verify production data, external providers and real devices in their own environments. Windows native gates require Rust/MSVC and `HAI_CLI_NATIVE_BUILD=1`.

## License

Apache-2.0
