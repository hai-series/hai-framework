# Verify behavior and record evidence

[Maintenance and verification](README.en.md) · [CI stages (Chinese)](../../ci.md)

Choose a check that exercises the behavior you plan to report. Record the commit, command, environment, and result for each check.

## Match the check to the claim

| Check | What it establishes | Follow-up evidence |
| --- | --- | --- |
| Types, lint, exports, and links | Call shapes, rules, published entry points, and references | Run business calls to verify results and permissions |
| Configuration schema | Field names, nesting, required values, ranges, and defaults | Check the actual address, certificate, credentials, and provider |
| Unit tests and injected failures | Deterministic logic, rejection conditions, error preservation, retries, and cleanup | Run against the target backend or device |
| Local integration | Real operations in SQLite, memory cache, local files, or controlled HTTP services | Test PostgreSQL/MySQL, Redis, S3, and remote services in the target environment |
| Browser E2E | User steps, state, layout, keyboard access, locales, and integration across layers | Check actual devices, assistive tools, and production topology separately |
| Deployment fixtures | The released scripts, checksums, locks, file state, exit codes, and failure branches | Verify real containers, data recovery, and the public entry point |

Use CI and delivery evidence for the exact commit. Report skipped, blocked, filtered, or unknown checks separately. Check npm for published versions.

## Choose scope and set up the run

Work from the change, direct callers, and affected user flows. Collect typecheck, lint, the relevant build, tests, and E2E in that order where applicable. Group failures by cause and rerun affected checks. Build the current dependencies before testing against their output. Use the whole suite when a full release or explicit acceptance requires it.

For generated projects use `pnpm --filter @h-ai/cli test:scaffold-gates` from the framework repository. It covers actual generation, dependency installation, types, lint, build, tests, and browser flows. For the deploy SDK use `pnpm --filter @h-ai/deploy test:e2e` with its runner and required services.

Test default startup with the project's normal `pnpm dev`, its public and private environment files, and YAML. In an isolated copy, supply overrides only for the run's resources, ports, and credentials. A page or health request must initialize the server and the browser must execute the frontend. Test specialized scenarios on the built output with `start:test` or `preview`. Report default development startup, test-mode artifacts, and real backends separately.

For mounted sites verify both `/` and the intended subdirectory. Exercise assets, sign-in, anonymous API rejection, routing and refresh, and test the actual gateway and incremental release separately. [Subdirectory configuration (Chinese)](../configuration/delivery.md#网站部署在子目录)

`pnpm test:release-local` runs the full local pre-release sequence from lockfile installation through types, lint, build, unit tests, Chrome readiness, E2E, and the mandatory deployment gate. It stops on the first failure and preserves the exit status. It leaves the version and publication state intact. Use `pnpm.cmd` on PowerShell.

Remove only this run's temporary projects, processes, containers, images, and data during cleanup. Keep redacted logs and artifacts through the review.

## Read the example screenshots

The guide uses isolated test data. Toasts show a readable explanation and can reveal a trace identifier. Screenshots mask secrets, stacks, and SQL. Configuration and command examples remain copyable text.

![Default feedback message](../images/feedback-conflict.png)

![Feedback with expanded diagnostics](../images/feedback-conflict-diagnostics.png)

The screenshots show the steps and UI states. The accompanying diagrams explain mechanisms such as precedence, signed downloads, or audit retention. The screenshots use demo accounts and language settings. Access detailed log evidence through the test report for that run.

## Run checks in the target environment

- **Network and shared services.** Check TLS, minimum permissions, restart, failover, and multi-node concurrency for the actual database, cache, object, and vector stores. Verify lease ownership and commit, clock differences, cleanup, and unknown outcomes.
- **Providers and devices.** Use authorized test accounts, sandboxes, and real receipts for models, payments, notifications, and webhooks. Install the signed Android, iOS, or Desktop package on its target and verify permissions, push notifications, and secure storage. The independent Native delivery workflow checks packaging for Windows, Android debug, and iOS simulator artifacts.
- **Release and data recovery.** Rehearse full and incremental deployments, invalid artifacts, health failures, disconnects, and rollback in an isolated target. Inspect the result, `current`, and actual containers. Verify database and volume backups and schema compatibility. Handle external effects as part of the app's recovery process.
- **UI and accessibility.** Check real pages across languages, widths, themes, and assistive software. Exercise loading, empty states, errors, retry, duplicate submission, and keyboard paths.
