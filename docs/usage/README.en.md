<a id="hai-framework-usage-guide"></a>

# Hai Framework documentation

Hai is a modular TypeScript application framework. Use the CLI to create projects with typed APIs, authentication, authorization, and data access, then integrate AI where you need it. Existing projects can adopt individual `@h-ai/*` packages. The Fullstack template shares an API contract across web, mobile, and desktop clients.

[Quickstart](getting-started/README.en.md) [Framework overview](overview/README.en.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="chapters"></a>
<a id="start-by-task"></a>
<a id="start-with-your-task"></a>

## Learn and develop

| Section | What you can do |
| --- | --- |
| [Overview](overview/README.en.md) | Explore the framework and choose an application architecture or adoption path. |
| [Quickstart](getting-started/README.en.md) | Create and run a local web app with sign-in. |
| [Tutorials](getting-started/tutorial.en.md) | Build a complete example that combines data, APIs, authorization, and AI. |
| [Development guides](development/README.en.md) | Implement pages, APIs, authentication, transactions, file uploads, model calls, or agents. |
| [Deployment and operations](operations/README.en.md) | Build and release apps, verify deployments, and investigate feedback and incidents. |
| [Contributing](governance/README.en.md) | Review public contracts, authorization boundaries, and verification results for framework and template changes. |

<a id="reference"></a>
<a id="look-up-a-module"></a>

## Technical reference

Find the interfaces, settings, and storage contracts for each module. [Reference index](reference/README.en.md)

| What you need | Reference |
| --- | --- |
| Configuration files, environment variables, defaults, and precedence | [Configuration reference](configuration/README.en.md) |
| Module dependencies, methods, parameters, results, and examples | [API reference](function/README.en.md) |
| Database tables, cache keys, and files managed by each module | [Data structures](data/README.en.md) |

## Versions and examples

The `@latest` commands use the npm distribution tag. To pin the CLI, run `pnpm view @h-ai/cli@latest version` and use that version in the create command. When adopting a package, use the public interfaces for the version installed in your project. [Environment requirements](overview/environment.en.md)
