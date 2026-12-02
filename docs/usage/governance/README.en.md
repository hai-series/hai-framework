# Maintain public contracts

Start with the change a caller will experience. If the order console adds a filter field, the server, client contract, generated templates, default configuration, and examples may all need updates.

<a id="public-contracts"></a>

## Find the contract and its callers

Read the project's `AGENTS.md`, then inspect public exports, schemas, consumers, tests, and documentation.

```sh
# From the framework repository, find a real public type and its callers.
rg -n 'FeedbackListInput' packages apps docs/usage
# Find matching permission examples in the templates and guides.
rg -n 'feedback:read' packages/cli/templates docs/usage
```

Begin with public entry points and the code paths that run. Check initialization and cleanup for lifecycle modules. Follow the contracts of HTTP factories, adapters, and pure functions. Where an API returns `HaiResult`, confirm the caller checks `success` and preserves recoverable error information. [Workspace conventions](../../../.agents/instructions/workspace.md) · [Module documentation conventions](../../../.agents/instructions/module-documentation.md)

## Explain the impact and update references

For changes to framework, application, or CLI template configuration, behavior, inputs or outputs, core logic, tables or cache, types, or module boundaries, describe the proposal, impact, and verification and obtain explicit maintainer approval first. For example, a new default feedback page size changes what a caller sees when omitting `pageSize`. Point out affected screens, templates, and documentation. [Change approval workflow](../../../.agents/skills/hai-change-plan/SKILL.md)

Use this example to record the updates.

```text
Contract = default feedback page size       # Check the schema and the query.
Callers = pages that omit pageSize          # Find template, sample, and SDK code.
Check = default and explicit pagination     # Exercise both paths with the same data.
References = README, configuration, and API examples  # Update applicable translations.
```

After syncing the change and its documentation, verify the affected user path and record which environments and callers the checks cover. For changes involving access checks, writes, or external actions, exercise denial and recovery paths. [Access review](security-review.en.md) · [Verification records](verification.en.md)

<a id="design-history"></a>

## Trace design and release decisions

Use public types, the matching guide, and the release artifact for current usage. To trace a file or feature, use `git log -- <path>` and `git show <commit>` to see the decision and evidence at the time. The repository conventions describe CI stages, reuse conditions, and release verification. [Repository CI](../../../.agents/instructions/ci.md)
