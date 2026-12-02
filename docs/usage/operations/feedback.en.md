# Handle and troubleshoot user feedback

[Deploy and operate](README.en.md) · [Feedback workflow](../function/feedback.en.md#feedback-workflow) · [Configuration](../configuration/feedback.en.md) · [Data](../data/feedback.en.md)

The reporter and the operator communicate in the same report. Use two test accounts to check the original report, follow-up replies, attachment access, and state changes together.

<a id="feedback-walkthrough"></a>

## Verify the flow with two accounts

1. Sign in as the reporter, perform a few actions, and open the feedback dialog. Review the screenshot, recent browser logs, and replay. Record a short video, remove unwanted material, opt in to attaching server logs, and submit. Open **My Feedback** and check that the report is pending and shows only the material sent.
2. Sign in as an operator with `feedback:read` and `feedback:process`. Open the same report and request more information with a file containing reproduction steps. The report moves to awaiting the reporter.
3. Refresh the report as the reporter, open the steps file, and reply with a screenshot. Check for the new message and the return to pending.
4. Refresh as the operator, preview the screenshot, reply, and mark the report resolved. The reporter can read the answer and continue replying in the original report.

<a id="troubleshoot-feedback"></a>

## Diagnose submissions, replies, and attachments

| Symptom | What to check |
| --- | --- |
| No feedback entry point | Confirm that the app mounts the feedback endpoints, the reporter has `feedback:create`, and the operator list is available to users with `feedback:read`. |
| Details, replies, or downloads fail | Check ownership, the scope assigned by the server, and expiration under `retention.days`. Processing another user's report requires both read and process permissions. A download is authorized against the report and attachment IDs together. |
| Attachments exceed the limit | Check `limits` in `_feedback.yml`. The default is 5 manual attachments per request, 5 MiB per file, and 10 MiB total. Material captured for the original report counts toward the total. Check the route's request-size limit if the app uses transport encryption or a gateway. |
| The report is missing logs or a replay | Reloading clears material collected in the current page. Server logs require reporter consent and are filtered by the serving instance, trusted user, and scope. Check the log time and request context. |
| Screen recording is unavailable | Use a browser that supports screen sharing and grant permission for the selected surface. Screenshots and manual attachments can still accompany the original report. |
| A network interruption leaves the outcome unknown | Retry with the original report or message UUID. If that ID was saved, the existing record is returned. |
| The page only reports an internal error | Note the request path, time, and response trace ID. Look up the corresponding request in the application logs. |

The app initializes RelDB before initializing Feedback with its configured application ID. The original message, retained capture material, and manual attachments are saved in one database transaction. [Limits and permissions](../function/feedback.en.md#feedback-limits)
