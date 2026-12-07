# Select checks and record results

Choose an observable outcome for the change. For a new order status filter, use orders in several states and try filtering, reloading, and an empty result. Cover denied access and request failures separately. For a release, also verify existing data and the recovery path in the target environment.

## Match the check to the change

| Change | Check | Observable result |
| --- | --- | --- |
| Public types, defaults, or entry points | Type checks, consumer checks, and schema cases | The call shape matches and defaults reach the code that uses them. |
| Order queries or state changes | Unit, real-data integration, and failure cases | Queries return only permitted records. Transactions and business state remain consistent on failure. |
| Pages, navigation, or documentation links | Browser against actual build output | Navigation, anchors, search, keyboard use, and recovery behave as expected. |
| Templates | Generate, install, build, and run a project | A user can run the generated project's own scripts. |
| Deployment, shared dependencies, native apps, or providers | Verify on the target infrastructure or device | Health, permissions, receipts, concurrent operations, and recovery meet expectations. |

Run relevant type checks and lint first, build when applicable, then run the selected tests and E2E flows. Record the command, commit, and environment. Record blocked checks when a prerequisite fails, and rerun the affected checks after a fix. See repository CI for full release coverage and required environments. [Repository CI](../../../.agents/instructions/ci.md) · [Validation workflow](../../../packages/cli/templates/skills/hai-app-tests/validation.md)

## Example for documentation site changes

Run these selected checks from the repository root. Prepare dependencies according to the site README, including the browser selected by its Playwright configuration.

```sh
# Check site types and lint rules.
pnpm --filter framework-website typecheck
pnpm --filter framework-website lint
# Generate the GitHub Pages output before running the browser checks.
pnpm --filter framework-website compile:pages
pnpm --filter framework-website test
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
