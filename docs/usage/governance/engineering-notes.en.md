# Engineering design and verification records

[Maintenance and verification](README.en.md) · [简体中文](engineering-notes.md) · [日本語](engineering-notes.ja.md)

Use the guides for current setup and deployment. The records below explain design decisions, investigations, and verification environments. A design records the goals at the time. Measurements and conclusions apply to the recorded commit, versions, and test environment. Repository records linked below are in Chinese.

## Current maintenance guides

| Task | Guide |
| --- | --- |
| Review repository CI, reuse, releases, and Pages artifacts | [CI stages and reuse](../../ci.md) |
| Connect agents, tools, workspaces, and project sessions | [Agent workspace](../development/agent.md) · [Connect ACP agents](../development/ai-acp.en.md) · [Tools and artifacts workspace](../../tools-platform-guide.md) |
| Configure nested rootless Podman for authorized jobs | [Node configuration and verification](../development/ai-acp.en.md#nested-rootless-podman) |

## Records by topic

| Topic | Design and investigations | Implementation and verification |
| --- | --- | --- |
| Multi-user ACP runtime | [Platform plan](../../acp-multi-user-platform-plan.md) · [Runtime and authorization design](../../acp-platform-runtime-design.md) · [Call options draft](../../acp-call-options.md) | [Implementation record](../../acp-platform-tasks.md) · [Runtime review and follow-up](../../acp-runtime-review.md) |
| ACP startup and capacity | [Startup investigation](../../acp-startup-investigation.md) · [Resource and image evaluation](../../acp-capacity-evaluation.md) | Each record identifies measurements, estimates, and pending work |
| Agent conversations and charts | [Inline chart design](../../agent-genui-implementation-plan.md) | [Agent workspace implementation](../../agent-workspace-plan.md) · [Chart tasks](../../agent-genui-tasks.md) · [Weather and chart verification](../../tasks/agent-genui-T001-weather.md) |
| Tools and artifacts workspace | [Capability research](../../codex-capabilities-and-tools-plan.md) | [Tool platform tasks and verification](../../tools-platform-tasks.md) |
| Managed container tests | [Nested rootless Podman plan](../../harness-container-execution-plan.md) | [Task list](../../harness-container-tasks.md) · [Fixed-node proof of concept](../../tasks/harness-container-T001-poc.md) · [Runner integration](../../tasks/harness-container-T002-managed.md) · [Application pilot](../../tasks/harness-container-T003-pilot.md) |
