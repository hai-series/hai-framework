# hai-framework usage guide

Build an order console in TypeScript. Save an order, look it up, process it, and get the app ready to ship. If you already have an app, go straight to the development guides, settings, and APIs.

[Build the order console](getting-started/README.en.md) [See what the framework can do](overview/README.en.md#application-structure)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="chapters"></a>
<a id="start-by-task"></a>

## Start with your task

- **[Build the order console](getting-started/README.en.md)**
  Start with one scaffold and add an order API, sign-in, attachments, background jobs, and AI before building a release.
- **[Develop a feature](development/README.en.md)**
  Connect APIs, identity, and data. Follow use cases for models, agents, payments, and native features.
- **[Deploy and troubleshoot](operations/README.en.md)**
  Inspect the target and dependencies, release changes, and verify recovery. Use feedback to connect logs, requests, and user actions.
- **[Maintain the framework](governance/README.en.md)**
  Review public contracts, access boundaries, and evidence for a change.

<a id="reference"></a>

## Look up a module

| What you need | Where to look |
| --- | --- |
| Where settings live and when changes take effect | [Configuration manual](configuration/README.en.md), starting with [sources and precedence](configuration/README.en.md#configuration-lifecycle) |
| Which entry point to call and how it reports success or failure | [Module APIs](function/README.en.md), with dependencies, quick starts, and interface lists |
| Where records are kept and who cleans them up | [Data structures](data/README.en.md), with tables, cache keys, files, and return shapes by module |

<a id="versions-and-examples"></a>

## Versions and examples

Commands use npm distribution tags. Run `pnpm view @h-ai/cli@latest version` to find a specific version to pin. Check the public contract for the version you have installed before copying an example. The [verification guide](governance/verification.en.md) describes what screenshots, test doubles, and real providers can establish.
