# Development guides

Find the steps for integrating Hai modules into your application by task. Each guide covers prerequisites, example calls, and observable results. The order console examples show how business data, identity, and resource permissions come together in a request.

## Pages, APIs, and identity

| Task | Guide |
| --- | --- |
| Choose Serv or SvelteKit as the HTTP host, share a typed API contract, and handle loading, empty, and failure states | [Pages and APIs](frontend-backend.en.md) |
| Add sign-in and sign-out and check the session, action permission, and resource scope on the server | [Sign-in and authorization](authentication.en.md) |

## Data and external services

| Task | Guide |
| --- | --- |
| Update related records in a transaction, cache reads where appropriate, and issue download links to authorized users | [Data, transactions, and attachments](data.en.md) |
| Verify payment callbacks and duplicate events, send notifications, and check push delivery on a real device | [Payments, notifications, and native apps](integrations.en.md) |

## Models and agents

| Task | Guide |
| --- | --- |
| Constrain model output, show a cancellable stream, and cite sources from a knowledge base | [Models, streaming, and retrieval](ai.en.md) |
| Submit recoverable tasks over ACP, read events, and scope access to data, files, and tools | [ACP and Agent workspaces](ai-acp.en.md) |

To create an application from scratch, follow the [quickstart](../getting-started/README.en.md). Look up call signatures, return values, and environment settings in the [API reference](../function/README.en.md) and [configuration reference](../configuration/README.en.md).
