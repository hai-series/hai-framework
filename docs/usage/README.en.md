# hai-framework usage guide

Run a TypeScript app with sign-in, then connect the database, AI, and deployment services you need. If you already have an app, look up module setup, fields, and return values directly.

[Create and run your first application](getting-started/create.en.md) [See what the framework can do](overview/framework.en.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="chapters"></a>
<a id="start-by-task"></a>

## Start with your task

- **[Create an app](getting-started/README.en.md)**
  Choose a template, sign in for the first time, and build a feature you can verify and deliver.
- **[Develop a feature](development/README.en.md)**
  Connect APIs, identity, and data. Follow use cases for models, agents, payments, and native features.
- **[Deploy and troubleshoot](operations/README.en.md)**
  Inspect the target and dependencies, release changes, and verify recovery. Use feedback to connect logs, requests, and user actions.
- **[Maintain the framework](governance/README.en.md)**
  Find public contracts, verification procedures, CI, and historical design records.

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
