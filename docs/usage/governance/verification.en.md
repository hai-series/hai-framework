# Select checks and record results

Choose an observable outcome for the change. For a new order status filter, use orders in several states and try filtering, reloading, and an empty result. Cover denied access and request failures separately. For a release, verify reads, writes and recovery on the target backend.

## Match the check to the change

| Change | Check | Observable result |
| --- | --- | --- |
| Public types, defaults, or entry points | Type checks, consumer checks, and schema cases | The call shape matches and defaults reach the code that uses them. |
| Order queries or state changes | Unit, real-data integration, and failure cases | Queries return only permitted records. Transactions and business state remain consistent on failure. |
| Pages, navigation, or documentation links | Browser against actual build output | Navigation, anchors, search, keyboard use, and recovery behave as expected. |
| Templates | Generate, install, build, and run a project | A user can run the generated project's own scripts. |
| Deployment, shared dependencies, native apps, or providers | Verify on the target infrastructure or device | Health, permissions, receipts, concurrent operations, and recovery meet expectations. |

Run relevant type checks and lint first, build when applicable, then run the selected tests and E2E flows. Record the command, commit, and environment. Record blocked checks when a prerequisite fails, and rerun the affected checks after a fix. See repository CI for full release coverage and required environments. [Repository CI](../../../.agents/instructions/ci.md) · [Validation workflow](../../../packages/cli/templates/skills/hai-app-tests/validation.md)

<a id="production-release"></a>

## Check a production release

Choose a real task, such as signing in and finding orders for the current tenant. Record the installed versions, candidate commit, lockfile, runtime and data source. Use the same orders in the existing app and a newly generated project. Check authorized access, denial, a timeout and recovery.

- **Packages.** Install the actual archives in a clean project outside the repository. Compile and run it. Check public subpaths, behavior without optional dependencies, error codes and defaults against the guide.
- **CLI and samples.** Use the matching CLI to generate the default project and affected options. Follow each README to install, start and build. Check dependencies and routes again with each option off. Record the options, startup results and a completed user task.
- **Configuration and data.** Trace each setting from its schema through YAML and environment overrides to its consumer. Try omitted, explicit and invalid values. Update two different fields of one record concurrently. After both writes succeed, use a separate connection to verify both changes and the untouched fields. Keep redacted effective values, rejection outcomes, restored records and external receipts.
- **UI and guides.** Use the keyboard on narrow and desktop screens to search, correct errors and return. Switch between Chinese, English and Japanese, find the same section through search, reload and copy the example. Record the locale, viewport, focus, request count and deep links in all three languages.
- **Delivery and operations.** Match the commit to required CI stages, artifacts and deployment ID. Check health, latency, error logs and rollback on the target backend. Record the source of executed and reused results, comparable workloads, stop conditions and recovery outcomes.

A single-node cache can support a test of order filters. To assess scaling, send requests alternately to two instances using the target shared backend. Stop one instance and check sessions, access decisions and the final effects of duplicate submissions. [Shared state and backends](../../../.agents/instructions/distributed-state.md) · [Deployment and rollback](../operations/deployment.en.md#deliver-and-verify)

A timed-out write may have taken effect. Look up the final record and any external receipt by business ID. Before restoring traffic, use a fresh ID to test a write and read it back on each instance. See [authentication across instances](../getting-started/build.en.md#iam-readiness) and [transactions](../function/reldb.en.md#transactions).

List failures, blocked checks and checks you did not run separately. Hold deployment to the affected environment if a critical flow could allow unauthorized access, lose data, charge twice or leave recovery unverified. Record the inputs and conditions needed to repeat the scenario after a fix.

<a id="repository-deployment-tests"></a>

## Verify deployments in this repository

At the repository root, `pnpm e2e` checks default startup, application browser flows, CLI scaffolding and the deployment SDK. Run CLI deployment integration tests separately with a working container engine.

```sh
# Compare test inventories, then run the CLI deployment suite.
pnpm exec node scripts/check-ci-gates.mjs
pnpm --filter @h-ai/cli test:deploy-gates
```

If a Linux container cannot resolve download hosts, set `HAI_CLI_DOWNLOAD_GATE_NETWORK=host` for `pnpm e2e`. Only the CLI scaffold download test uses this network. The SSH deployment tests use `HAI_DEPLOY_E2E_NPM_MIRROR` to select an npm registry.

If setup fails with `ENOSPC`, use `df -h` and `df -i` on the filesystem containing the failing path. A filesystem with free space can still run out of inodes and refuse new files. Point the test process’s `TMPDIR` at a dedicated directory with sufficient space and inodes. Check the container engine’s temporary directory separately.

Check that each file and test name collected locally occurs exactly once across the CI groups. Check middleware and proxies, incremental full-stack deployments and rollback, and offline application bundles. Report empty inventories, skips and setup failures separately.

[Multi-instance recovery drills](../../../examples/deployment/ha/README.md#演练与验收) and [Agent tests with two workers](../../../apps/agent/deploy/README.en.md) have separate prerequisites. Use the [receipt and events](../data/agent.en.md#events) to compare stored results with external effects.

## Example for documentation site changes

Run these selected checks from the repository root. Prepare dependencies according to the site README, including the browser selected by its Playwright configuration.

```sh
# Check site types and lint rules.
pnpm --filter framework-website typecheck
pnpm --filter framework-website lint
pnpm --filter framework-website test
# Playwright runs build and start before checking the static pages.
pnpm --filter framework-website test:e2e
```

When updating AI usage materials, also check links and run `pnpm check:skills`. Use `pnpm check:usage-examples` for complete configuration examples marked with a schema, and verify the target service separately. For CLI templates, run `pnpm --filter @h-ai/cli test:scaffold-gates`. [Site commands](../../../apps/framework-website/README.md)

<a id="evidence"></a>

## Record a result someone else can reproduce

```text
Scope = order filter and empty results         # Record the commit, implementation version, and test data.
Environment = Chromium with test data          # Include the language, theme, and viewport used.
Result = filtering and reload passed           # Mark each check passed, failed, skipped, or blocked.
Pending = production database recovery         # Specify the environment and action required.
```

A screenshot illustrates an operation or a state. Include the language, device, and scenario. This example shows the message during a simulated conflict. The diagnostics control reveals the trace ID on request.

![Readable recovery prompt after a conflict](../images/feedback-conflict.png)

Release evidence includes the actual version, deployment ID, and business receipts. Use authorized test accounts for payment, mail, and model providers. In a multi-node environment, check clocks, leases, and the final commit. Install the actual signed native package to verify permissions, secure storage, and push notifications. Record whether you used a fixture, a real service, or the target environment so the check can be repeated at the same level. [Runtime prerequisites](../overview/environment.en.md) · [Release verification](../operations/deployment.en.md#deliver-and-verify)
