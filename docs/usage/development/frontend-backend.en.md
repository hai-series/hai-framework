# Pages and APIs

Get “find an order by ID” working with a few records. Then add a list, pagination, and a status filter. The form collects query fields, the HTTP layer checks inputs and identity, and the order service decides which record the requester can read.

<a id="choose-host"></a>

## Choose where HTTP requests arrive

| Application shape | Integration | When to choose it |
| --- | --- | --- |
| Admin pages and API ship together | Use SvelteKit file routes and wire Kit in `hooks.server.ts` | One site serves pages, sessions, and application routes |
| Web, mobile, and desktop share an API | Define endpoints with API Contract, mount them in Serv, and use API Client on each client | Deploy the API and its clients independently |
| A separate API already serves a SvelteKit admin app | Keep the shared contract and mount handlers where needed | Migrate clients in stages |

Install `@h-ai/api-contract` and `zod@^4` in a TypeScript package that both sides can import, then save this example as `orders-contract.mts`. The server uses the schema to parse the query and validate its output. The browser uses the same contract to create a typed client.

```ts
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'

export const contract = apiContract.create({
  orders: {
    // Require a nonempty order ID and expose only its status.
    summary: apiContract.route({ method: 'GET', path: '/orders/summary' })
      .input(z.object({ orderId: z.string().min(1).max(80) }))
      .output(apiContract.haiResultSchema(z.object({
        status: z.enum(['pending', 'paid', 'shipped']),
      }))),
  },
})
```

When a client supplies an order ID, the server takes the user ID from the authenticated session and queries orders that user may access. See [sign-in and authorization](authentication.en.md#resource-authorization) for the two checks. [Serv setup](../function/serv.en.md) · [Kit setup](../function/kit.en.md) · [API Client](../function/api-client.en.md)

This example assumes a same-origin browser app with standard IAM routes. At startup, call `ordersApi.init({ baseUrl: '/api/v1', auth: {} })` and check the result. Pass the instance to `apiClient.createAuthActions(ordersApi)` for sign-in and call `ordersApi.close()` when the app is destroyed.

```ts
import { apiClient } from '@h-ai/api-client'
import { apiContract } from '@h-ai/api-contract'
import { contract } from './orders-contract.mjs'

// Combine the application contract with standard IAM routes so sign-in and order requests share a client.
export const ordersApi = apiClient.create({ ...contract, iam: apiContract.iam })

export function readOrderStatus(orderId: string) {
  // The typed client sends orderId using the contract. Check success before reading data.status.
  return ordersApi.orders.summary({ orderId })
}
```

<a id="ui"></a>

## Build a query page with a retry

Save this as `OrderQuery.svelte`. The page supplies translated `fieldLabel` and `submitLabel` and connects `onsearch` to the declared order endpoint. The page controls the request state and passes `pending` while it runs.

```svelte
<script lang="ts">
  import { FormField, FormLayout, Input } from '@h-ai/ui'

  let {
    fieldLabel,
    submitLabel,
    pending = false,
    onsearch,
  }: {
    fieldLabel: string
    submitLabel: string
    pending?: boolean
    onsearch: (orderId: string) => void
  } = $props()
  let orderId = $state('')

  function submit(event: SubmitEvent) {
    event.preventDefault()
    // Let the parent page fetch the order. Keep the input for retrying a failed request.
    const query = orderId.trim()
    if (!pending && query)
      onsearch(query)
  }
</script>

<form onsubmit={submit}>
  <FormLayout columns={1}>
    <FormField label={fieldLabel} for="order-id">
      <Input id="order-id" bind:value={orderId} maxlength={80} required />
    </FormField>
  </FormLayout>
  <button type="submit" disabled={pending}>{submitLabel}</button>
</form>
```

For a list, use `CrudPage` for filters, pagination, and display states. Keep filter changes as drafts until the user presses Enter or clicks Search. Pagination keeps the submitted filters. On failure, keep those filters and the retry action in place. Use the root layout's `ToastContainer` for feedback. Passing the safe application error to `ui.notifyError(error)` preserves its trace ID.

Let SvelteKit load route data. Standalone clients can use `ui.createCrudController` or keep their existing shared query state. Avoid a second query on mount. Put business services under `src/server/modules/<domain>` and delegate from the validated, authorized procedure. Run `pnpm check:app`, then verify the requests for initial load, filters and pagination and the feedback in all three languages.

![Admin component example showing a failed query and retry button](../images/ui-list-error.png)

<a id="code-workspace"></a>

For longer diagnostic reports, use `CodeWorkspace` to show files the server has authorized. The host controls file access and cancellation. The component handles the file tree, tabs, and selections. Combine `MetricCard`, `DashboardGrid`, and `ReportCard` for reporting views. [Page and workspace components](../function/ui.en.md)

## Verify the deployment entry point

- Request the health check through the address the browser will use. Verify the proxy, paths, and listening port. Sign in, then query an authorized order, someone else's order, and an invalid input.
- Cross-origin cookies require an explicit allowed origin and credentials configuration. Verify which proxy addresses may supply the client IP and which headers you accept from them.
- Exercise timeouts, network failures, empty results, and retries. Double-click a write action and check the database. The app should recognize repeated submissions using a stable business identifier.

[HTTP configuration](../configuration/http.en.md) · [Access, rate limits, and request encryption](../configuration/request-access.en.md) · [Deployment and rollback](../operations/deployment.en.md)
