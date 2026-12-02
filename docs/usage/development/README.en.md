# Development guide

Your order operations console is running. Use these guides to let operators find their orders, download receipts, get updates, or ask an assistant to explain the handling policy. Each chapter stands on its own. To build the same app from an empty folder, start with the [order console tutorial](../getting-started/README.en.md).

| What I want to do | Guide | What to verify |
| --- | --- | --- |
| Build the list and connect the web app to the API | [Pages and APIs](frontend-backend.en.md) | The live API supplies the filtered results, with distinct loading, empty, and failure states |
| Sign users in and restrict access to their orders | [Sign-in and authorization](authentication.en.md) | Guests, users without permission, and users requesting someone else's orders are handled correctly |
| Save orders, reserve stock, and serve attachments | [Data, transactions, and attachments](data.en.md) | Failed writes roll back, and only authorized users can read attachments |
| Classify orders, stream answers, and cite policy documents | [Models, streaming, and retrieval](ai.en.md) | Users can cancel a response and trace citations to a published policy |
| Let an agent use tools in an authorized workspace | [ACP and Agent workspaces](ai-acp.en.md) | Users can recover a task after refresh and distinguish approval, cancellation, and completion |
| Connect payments, notifications, and mobile devices | [Payments, notifications, and native apps](integrations.en.md) | Repeated payment events trigger fulfillment once, and push arrives on a real device |

Before changing application logic, establish who issues and verifies each order, user, and tenant ID. A browser can submit an order ID. The server identifies the requester from the session and then checks access to that order. See the [configuration reference](../configuration/README.en.md) for defaults, the [module APIs](../function/README.en.md) for signatures and return types, and the [operations guide](../operations/README.en.md) for rollout steps.
