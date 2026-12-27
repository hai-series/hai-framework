# Contributing

Use this guide when contributing to framework packages, sample apps, CLI templates, or documentation in the hai-framework repository. Start with the root `AGENTS.md` and describe affected consumers and verification results when submitting a change. [Workspace conventions](../../../.agents/instructions/workspace.md)

<a id="public-contracts"></a>

## Find the contract and its callers

Trace a public package export, configuration schema, or template entry point to its consumers. For example, run `rg -n 'FeedbackListInput' packages apps docs/usage` at the repository root to find the feedback list input type, its callers, and its documentation.

For lifecycle modules, check startup dependencies and shutdown order. Review HTTP factories, adapters, and pure functions against their own public contracts. For operations that return `HaiResult`, check that callers branch on `success` and handle expected business failures. [Module conventions](../../../.agents/instructions/module-conventions.md)

## Explain the impact and update references

For changes to configuration, behavior or inputs and outputs, core logic, tables or cache structures, types, or module boundaries, describe the proposal, impact on consumers, and verification scope. Obtain explicit maintainer approval before implementation. Update affected consumers, examples, templates, documentation, and applicable translations. [Change approval workflow](../../../.agents/skills/hai-change-plan/SKILL.md) · [Module documentation conventions](../../../.agents/instructions/module-documentation.md)

## Verify the change

Choose checks according to what callers can observe. For a new default feedback page size, exercise calls that omit `pageSize` and calls that specify it, using the same dataset, and identify adjustments needed in existing screens and templates. Cover denial and recovery paths when changing permissions, writes, or external actions. [Verification and evidence](verification.en.md) · [Access and recovery review](security-review.en.md)

[Production release checks](verification.en.md#production-release)

<a id="design-history"></a>

## Trace design and release decisions

Use the public types, reference documentation, and release artifacts for your version. Run `git log -- <path>` to find the change and `git show <commit>` to see the decision and evidence at the time. The repository conventions cover CI stages, reuse of results, and release verification. [Repository CI](../../../.agents/instructions/ci.md)
