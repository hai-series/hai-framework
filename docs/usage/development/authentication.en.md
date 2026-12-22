# Sign-in and authorization

Operators can view their own orders after signing in. Support staff can cancel eligible orders after confirming their identity. IAM verifies the person, the route guard checks permission to perform the operation, and the order service checks access to the specific order.

<a id="sign-in-page"></a>

## Connect sign-in and sign-out

Generated apps include standard sign-in. In a custom host, initialize RelDB, Cache, and IAM in that order. Check each result before moving on. Pass only the successful public policy from `iam.getPublicConfig()` to `AuthPanel`. A separate API uses API Client's auth actions. With a same-site SvelteKit app, use Kit's auth actions. Test the notification channel or directory service before enabling email codes or LDAP.

![Split sign-in layout in the admin application](../images/auth-login-split.png)

Sign in, refresh, and sign out with a test account. Call the server's logout endpoint before cleaning up the client. Use independent browser contexts to verify that sessions expire according to policy. [IAM API](../function/iam.en.md) · [Identity configuration](../configuration/identity.en.md) · [Browser and API sessions](../function/api-client.en.md)

<a id="check-permissions"></a>
<a id="resource-authorization"></a>

## Check operation permission and order access on the server

Save the [order summary contract](frontend-backend.en.md#choose-host) as `orders-contract.mts` in the same directory. Use this example in the API host and supply your application's `findInScope`. The query should restrict results by tenant and owner. This example assumes IAM user IDs are unique in the application, and the app supplies the tenant boundary through its query context. An unknown order and an order owned by someone else return the same result.

```ts
import { core, HaiCommonError } from '@h-ai/core'
import { type ServContext, serv } from '@h-ai/serv'
import { contract } from './orders-contract.mjs'

type Order = { id: string, ownerId: string, status: 'pending' | 'paid' | 'shipped' }

export function createOrdersProcedures(findInScope: (userId: string, orderId: string) => Promise<Order | null>) {
  return serv.implement(contract).context<ServContext>()
    .route('orders.summary').permission('orders:read')
    .handle(async ({ input, context }) => {
      // Query with both the user ID and order ID. Return the same response for an order outside this user's scope.
      const order = await findInScope(context.session.userId, input.orderId)
      if (!order)
        return core.err(HaiCommonError.NOT_FOUND)
      // Expose only the status allowed by the contract.
      return core.ok({ status: order.status })
    })
    .build()
}
```

Wire Serv to initialized IAM through `auth.iam` or supply an equivalent trusted verifier through `auth.verifyToken`. In SvelteKit's `+server.ts`, wrap the handler with `kit.handler` and enforce the same operation with `kit.guard.require(event.locals.session && { ...event.locals.session }, 'orders:read')` and use the same application query. For a cancellation that needs reauthentication, check the operation permission and the order scope before consuming proof tied to that session and operation. [Serv authorization](../function/serv.en.md#authentication) · [Kit sensitive-operation guard](../function/kit.en.md#kit-sensitive-guard)

Call this from your Serv cancellation handler after checking the operation and order access. Register the sensitive operation `orders.cancel` in IAM and send the one-time proof in the `X-Hai-Reauthentication` request header.

```ts
import type { HaiResult } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { type AuthenticatedServContext, serv } from '@h-ai/serv'

export async function confirmCancellation(
  context: AuthenticatedServContext,
  commitCancellation: () => Promise<HaiResult<{ cancelled: boolean }>>,
) {
  // Check proof for this session and orders.cancel. On failure, leave the order unchanged.
  const proof = await serv.guard.requireSensitive(iam, context, 'orders.cancel')
  if (!proof.success)
    return proof
  // Commit the authorized cancellation, checking the order state again in the transaction.
  return commitCancellation()
}
```

<a id="change-initial-password"></a>

## Check first-time password changes and old sessions

Issue a password marked as an initial credential to a test employee. At their first sign-in, try reusing the current password, then enter a different password that meets policy. After the change, use another browser to test the old session and sign in with the new password. The credential state determines whether an existing account must change its password.

![At 390 pixels, the form rejects reuse of the current password](../images/auth-initial-password-390.png)

<a id="check-session-limits"></a>

Before release, test the endpoint with each kind of identity.

| Test | Expected result |
| --- | --- |
| Query as a guest, then as an account without permission | Authentication and authorization failures are distinguishable |
| Query an order belonging to another account while holding read permission | Order fields stay private |
| Cancel an order with permission but an expired or consumed proof | The order stays in its original state |
| Open another browser after reaching the session limit | Policy rejects the extra sign-in. Closing an allowed session lets you retry |

[Account, lockout, and source policies](../configuration/identity.en.md)
