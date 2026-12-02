# Operate an application

The order console is ready to use. During a release, you need to know exactly which artifact went out. During an incident, you need to trace a report to the relevant request and decide whether to recover the service.

| What you need to do | Where to look |
| --- | --- |
| Perform a first release, update only web, or restore an older version | [Release, verify and roll back](deployment.en.md) |
| Investigate an order submission report or a missing attachment | [Triage feedback and incidents](feedback.en.md) |
| Look up environment variables, HTTPS, proxies, or release bundles | [Deployment configuration](../configuration/delivery.md) |
| Configure jobs, audit, notifications, or feedback | [Operations configuration](../configuration/operations.md) |

Keep a short record for every release so someone on call can take over. This is an example from a practice run.

```text
Environment = test                    # Use an isolated environment and test accounts throughout.
Change = order list status filter     # Identify the user workflow to verify.
Deployment ID = copy from CLI output  # Use it to find the server receipt.
Checks = sign in, filter, reload, read an old order  # Record the outcome of each check.
```

If the deployment connection drops, use the deployment ID to look up the server receipt. If a user's connection drops during submission, check the business record before deciding whether to retry.
