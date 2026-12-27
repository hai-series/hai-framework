# Build an order operations console

Use one full-stack project to build a feature from database and typed API through to the browser. After completing the core steps, you can create orders as `business_operator`, then verify read-only access as `audit_admin`. Later steps cover audit events, attachments, notifications, AI, and deployment, with prerequisites listed where needed.

[简体中文](tutorial.md) · [日本語](tutorial.ja.md)

**Already running the app?** Keep `my-app`. Read `order-console` as `my-app` and `orderConsoleContract` as `myAppContract`. Go straight to [verify the accounts](create.en.md#first-run-check).

<a id="first-order"></a>

## Start with one order

Complete the first three chapters to enter an order for CNY 12.50 and read it from a second account. The first section of chapter four adds an audit event to new orders. Attachments, notifications, AI and deployment are independent extensions.

| What you can do after this chapter | Framework features |
| --- | --- |
| [Start the service and sign in](create.en.md) | CLI, Core configuration, full-stack template |
| [Store orders in a database and expose an API](serv.en.md) | RelDB, API Contract, Serv, IAM |
| [Create an order in the browser and test with different accounts](kit.en.md) | API Client, Svelte and Hai UI, IAM sessions, Crypto |
| [Record audit events and plan attachments and daily summaries](develop.en.md) | Audit, Storage, Scheduler, Reach, Feedback |
| [Let AI answer order questions with controlled data access](acp-tools.en.md) | AI, Tools, Tools Runner, Runner, ACP |
| [Verify your changes and hand them over to a test environment](build.en.md) | CLI builds, Deploy, upgrade preflight |

<a id="tutorial-scope"></a>

## Prerequisites and scope

Prepare Git, Node.js, pnpm, a browser and npm registry access as described in [Requirements](../overview/environment.en.md). Use the generated local settings. If you created `order-console` in the quick start, [check the two business accounts](create.en.md#first-run-check).

The tutorial assumes one operations team. The server generates order IDs, and amounts are integers in fen (1/100 of a yuan). Before serving multiple merchants, resolve the merchant scope from the session and enforce that scope in order queries and attachment authorization. SQLite, in-memory caching, and test settings work locally. Use shared services before deploying multiple nodes.

If you have an existing project, start with the chapter you need. A SvelteKit app can use the same order service from a Kit server route. Each chapter links to the relevant configuration and API reference. [Framework overview](../overview/README.en.md) · [Module APIs](../function/README.en.md)

<a id="extend-orders"></a>

## Extend the same order workflow

| What you need | Where it connects and which data it uses |
| --- | --- |
| [Import contracts or CSV files](../function/datapipe.en.md) | Use DataPipe to extract or clean approved columns. Preview the results and require an authorized operator to confirm writes. |
| [Find earlier receipts](../function/vecdb.en.md) | Index receipts only after authorization. After VecDB returns IDs, check scope and access against the order database. |
| [Run multiple service nodes](../function/cache.en.md) | Use shared Cache for sessions, rate limits, and encryption handshakes. Keep order transactions in RelDB. |
| [Take payment online](../function/payment.en.md) | Read the amount server-side and call Payment. Verify signatures, match the order, and reconcile before changing its status. Process duplicate notifications only once. |
| [Capture receipts in the field](../function/capacitor.en.md) | Reuse the order page in Capacitor and handle camera permission and selection failures. Upload with the same attachment authorization and clear private state on sign-out. |
| [Record a note or listen to a summary](../function/ai.en.md#audio) | Use a transcription or speech model on an authorized device. Save audio with the order only after confirmation. |
| [Delegate work between systems](../function/ai.en.md#a2a) | Expose managed capabilities with A2A or connect a workspace with ACP. Resolve identity from authentication and allow only the required tools for each turn. |
| [Let operators report problems](../function/feedback.en.md) | Associate feedback with order and request IDs. Work through the Feedback entry and check access to private attachments. |

[Scaffold the project](create.en.md) · [Quick start](README.en.md)
