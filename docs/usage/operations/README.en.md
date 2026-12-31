# Deployment and operations

Deploy a Hai application to its target environment, verify the release, and use deployment receipts and business records to decide how to recover from a failure.

[Trace requests across services with OpenTelemetry](tracing.en.md)

## Deploy and verify

These steps apply to applications with Deploy enabled and a `deploy` script.

1. Identify the target environment, application artifact, and services to update. Before the first release, check the target runtime, SSH access, persistent data, domain, and HTTPS setup. [Deployment configuration](../configuration/delivery.en.md)
2. From the project root, run `pnpm run deploy --env test --plan`, where `test` is a configured environment. For an incremental update, add `--inspect-remote` to check the last successful release on the server. [Deployment planning and release](deployment.en.md#inspect-release-plan)
3. Check release health. Use a test account to exercise a workflow affected by the change and confirm existing data is still accessible. Record the environment, artifact version, deployment ID, and validation results. [Release verification](deployment.en.md#deliver-and-verify)

## Diagnose and recover

| Situation | Evidence to check | Guide |
| --- | --- | --- |
| The deployment stopped or the public entry point is unavailable | Deployment ID, `result-<deployment-id>.json` and `current` on the target host, running containers, and public URLs | [Deployment failure and rollback](deployment.en.md#recover-a-release) |
| A user action failed or an attachment is inaccessible | Report time, request path, trace ID, and business record state. Verify the original result before retrying a write | [Feedback and incident triage](feedback.en.md) |
| Retire an executor | Match `nodeId` and `generation`, then check `draining` and `active` | [Drain and reconcile](nodes.en.md) |

For failures involving jobs, auditing, notifications, or feedback, look up which module reads the relevant settings. [Operations configuration](../configuration/operations.en.md)
