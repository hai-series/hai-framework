# Meet Hai

Hai is a set of TypeScript framework packages you can combine as needed. An order console can start with sign-in and an order list, then add approvals, notifications, attachments, or an AI assistant. An existing application can also adopt one capability at a time, such as using RelDB for transactions or AI for model calls.

<a id="application-structure"></a>

## Choose an application structure

| What you need | Where to start | Example in the order console |
| --- | --- | --- |
| Pages and endpoints in one web app | SvelteKit + Kit | Serve pages and endpoints on the same origin and check the session before showing orders. |
| A backend shared by web, mobile, and desktop | Fullstack template + Serv | Define the order endpoint in API Contract, call it from API Client, and enforce permissions and order transitions on the server. |
| One capability in an existing service | Install the package you need | Call AI from your existing backend to generate a summary and keep the model key server-side. |
| A site for published content | Static website template | Prerender product pages and documentation and publish them to a static host. |

A browser application can use static hosting or a service deployment, depending on its template and backend. Android, iOS, and desktop packages have their own build and signing requirements. [Set up your environment](environment.en.md)

<a id="adopt-one-feature"></a>

## Follow one operation through the modules

When a user approves an order, the page sends its ID to the server. The server validates the input, checks that the account can approve that order, and saves the new state. The page refreshes the list after success. A background task can deliver an approval notification and record the delivery outcome.

```text
User submits an approval
  → API validates input and access   # Check the session, role, and order scope on the server.
  → RelDB commits the new state      # Other instances can read the committed result.
  → Page renders the outcome        # On failure, show the next action and keep retryable inputs.
```

RelDB, Cache, and IAM have initialization and shutdown steps. Serv provides an HTTP factory, Kit integrates with SvelteKit, Datapipe provides text functions, and UI provides components. Use the module examples to check how to initialize, handle results, and release resources for the API you call. [Module APIs](../function/README.en.md)

<a id="reading-paths"></a>

## Find your next step

| Your task | Start here |
| --- | --- |
| Try Hai for the first time | [Build the order console from scratch](../getting-started/README.en.md) |
| Add an application feature | [Examples by development task](../development/README.en.md) |
| Look up settings, defaults, and precedence | [Configuration reference](../configuration/README.en.md) |
| Release or investigate a running app | [Application operations](../operations/README.en.md) |
| Change the framework or review code | [Public contracts, access, and verification](../governance/README.en.md) |

<a id="production"></a>

Before a production release, check persistent storage, shared state, credentials, health checks, and recovery for the modules you use. Verify payments, notifications, and model calls with authorized test accounts and real responses in the target environment. [Release checks](../operations/deployment.en.md) · [Verification scope](../governance/verification.en.md)
