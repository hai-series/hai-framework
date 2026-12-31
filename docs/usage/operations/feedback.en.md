# Triage feedback and incidents

If a user says nothing happened after submitting an order, check whether the order was saved and whether the page received the result. Match the time, request path, and trace ID in the report with the server records.

[Trace requests across services with OpenTelemetry](tracing.en.md)

<a id="feedback-walkthrough"></a>

## Follow a report with two accounts

Use a test environment with Feedback enabled. Prepare a submitter and a staff member in the same business scope. The submitter needs `feedback:create`. Staff need both `feedback:read` and `feedback:process`.

1. As the submitter, open the feedback form and describe what happened and what you expected. Review screenshots, logs, and replay data before sending them. Remove unrelated material and opt in to server logs if needed. In My feedback, confirm the report is pending.
2. As staff, open the same report, request more information, and attach reproduction steps. Refresh and check that the report is awaiting the user.
3. As the submitter, read the steps and reply with a screenshot that uses test data. Staff should see the new message on refresh, and the report should return to pending.
4. As staff, reply with the outcome and mark the report handled. The submitter can read the reply in the same report. An account outside the report's authorized scope should be denied access to the attachment.

![Staff view of the feedback list](../images/feedback-list.png)

<a id="troubleshoot-feedback"></a>

## Choose the next check

| Reported symptom | What to check |
| --- | --- |
| The connection dropped while submitting | Retry the feedback with its original report UUID. If the connection dropped while replying, use the original message UUID. A saved operation returns the existing record. Check the order itself by its business ID. |
| The list loads but the detail or attachment fails | Check the current account, business scope, retention period, and staff permissions. Attachment access uses both the report ID and the attachment ID. |
| An attachment is too large or logs are missing | Check `_feedback.yml` and gateway limits. Initial diagnostic files count toward the total. Reloading clears unsent material collected on the page. Server logs are scoped to the current instance and trusted business context. |
| The page only says “Internal error” | Record the time, request path, and trace ID returned in the response. Find the request in the application logs. Confirm whether the write completed before deciding how to recover. |

The following example shows what an on-call operator can record in an incident ticket.

```text
Action = submitted an order, no success message  # Describe what happened and omit private order fields.
Trace ID = copy from the error response           # Find the same request in the application logs.
Order state = verify by business ID               # If saved, recover with a read or page refresh.
Feedback status = awaiting user                   # Match the status shown in the app.
```

[Configuration and attachment limits](../configuration/feedback.en.md) · [Feedback workflow and integration](../function/feedback.en.md#feedback-workflow) · [Feedback data structures](../data/feedback.en.md)
