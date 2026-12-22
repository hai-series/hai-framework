# Review access and recovery

Choose an actual workflow. Follow its request, access checks, writes, and external actions. For an order approval that notifies the submitter, check which order the user can see and what proves the notification was delivered.

## Verify the server's access decision

In a test environment, prepare an approver, a read-only operator, and a test account in another business scope. Use the same test order and record its state before and after each operation.

```text
Approver approves an order in scope  → One state change    # Check the response and stored state.
Read-only operator attempts approval → Access denied      # Order and records remain unchanged.
Other scope opens order detail      → Access denied      # Response contains no order or attachment data.
```

On the server, check identity, role or API key permissions, and ownership of the order or tenant. Where the workflow requires secondary verification, check its binding to the user, session, and purpose, and confirm it can be consumed only once. Inspect trusted proxy sources, cookies, CORS, and transport. Treat control visibility as a UI check. Use the server response and business state to verify access. [Identity configuration](../configuration/identity.en.md) · [HTTP configuration](../configuration/http.en.md)

## Check inputs and diagnostic material

Use a schema at the request boundary, parameters for SQL values, and an allowlist for sort identifiers. Check resource ownership before generating a short-lived file link. When an upload fails, check that its error is readable and that upload limits account for gateway and encryption overhead.

Use test data to review pages, error responses, logs, and feedback attachments. Users can provide a trace ID when needed. Retain the context useful for diagnosis and remove credentials, SQL, stack traces, and private business fields. Verify redaction against real log fields. [Attachment and data configuration](../configuration/data.en.md) · [Feedback triage](../operations/feedback.en.md)

## Verify outcomes after timeouts, concurrency, and maintenance

Send two approvals for the same pending test order at the same time. Check the final state under the transaction or state condition, and inspect audit and notification outcomes. After a delivery timeout, look up the provider's receipt by business ID before deciding how to proceed with the idempotency key. A lock or lease protects task ownership. Verify the final write constraint independently. [Job configuration](../configuration/operations.en.md)

Before a release, verify the dependencies in the artifact that will actually ship. Confirm that the backed-up credentials, volumes, and backend ledger match. Exercise a failed release in isolation and check prior-version health, persistent data, and external actions. [Release recovery](../operations/deployment.en.md#recover-a-release)

## Record a check that can be repeated

```text
Scenario = read-only user attempts to approve a test order  # State the role, test environment, and operation.
Evidence = server denial and the order state before and after  # Use a server-side result.
Retest = deny the read-only role and allow the approver      # Keep the authorized path in the check.
```

For a finding, add the actual result, affected users, and reproducible evidence. For notifications, payments, devices, and multiple nodes, identify the environment exercised. [Verification and evidence](verification.en.md#evidence)
