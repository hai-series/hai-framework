# Interface design guidelines

Start with an action. A support agent needs to find a dormant account on a phone, verify the identity and restore access. Which accounts can they see? What must they compare? Can they undo the change? Use those answers to arrange navigation, search, details and confirmation on both phone and desktop.

Choose **Compare** in Pages and try the same input on both sides. For a field error, submit 4 on each side. One message just says the input is invalid. The recommended example keeps the value and explains the three-item limit. Review the reason and fix, then try 2 and check that the error clears. Views retain each side’s state. **Reset** restores both.

Under **Source**, switch between the two Svelte 5 implementations and copy either in the current language. Counterexample code carries a warning and is for diagnosis only. Duplicate requests and lost focus are simulated locally.

The examples run locally. [Set up `@h-ai/ui` and its styles](../function/ui.en.md) first. Sign-in and session recovery also use `@h-ai/core`. Move labels into your translations and replace simulated operations with your app’s permission checks, validation and requests.

[Try 1, 3, 8 and 16 pages](https://framework.hai-infra.com/ui/en/workspace-navigation/) · [Explore six layouts](https://framework.hai-infra.com/ui/en/layouts/) · [Integration code](../function/ui.en.md#workspace-navigation)

[12 visual and copy examples](#examples) · [15 layout examples](layouts.en.md) · [24 interaction examples](interactions.en.md)

<a id="layout"></a>

## Choose a layout by task

Define the user, the action and an observable sign of completion. Keep the main action near its subject. Put infrequent controls behind a clear disclosure. Distinguish restricted data, an empty dataset and a missing integration.

| Task | Components | Narrow screens |
| --- | --- | --- |
| Resume work after sign-in | `AuthShell` and `AuthPanel` | Show the form first, with errors beside fields |
| Triage work | `WorkspaceLayout`, `MetricCard` and `WorkspaceLink` | Lead with urgent counts linked to matching records |
| Manage people or orders | `CrudPage` | Cards for single actions, scrollable tables for comparison |
| Process a queue | `MasterDetail` or `FeedbackList` | Show one layer at a time. Restore selection and scroll on return |
| Update account details | `SettingsLayout` and `FormLayout` | Stack fields in reading order and keep drafts |
| Upload a photo | `AppBar`, `FileUpload`, `BottomNav` and `SafeArea` | Keep the result reachable with the keyboard open |
| Browse a guide | `PageLayout` | Collapse the outline and preserve deep links |

<a id="visual"></a>

## Visual hierarchy and themes

Align the header, body and footer. Tables use available width. Limit line length in forms and articles. Use component defaults and spacing tokens first. Try 4–8 px between label and field, 12–16 px between fields and 24 px between groups. See [Fluent 2 layout](https://fluent2.microsoft.design/layout).

Use `base-*` for surfaces, `primary` for the main action, `success`, `warning` and `error` with text or icons for status, and `--hai-focus-color` for focus. Test translucent layers on their actual background. Give each page a semantic title. Prefer a specific verb and object such as “Save role”. Localize icon labels and hints. Expose full identifiers. Make pressed, hover, focus, selected and disabled states distinct. Check touch and reduced motion.

<a id="examples"></a>

## Visual and copy examples

These values illustrate an order console. Use real data, permissions and locale formatting in production.

| Situation | On the screen | Why |
| --- | --- | --- |
| Metric | Awaiting shipment **12**, linked to the same 12 orders | The count is verifiable. Hide restricted amounts |
| List | “Orders” in the header, “Create order” on the toolbar, “86 results” with the data | Each fact appears once |
| Applied filters | “Pending ×”, “Shanghai ×”, “Clear all” | Remove one or all conditions |
| Currency | “Paid (CNY)” with right-aligned `128.00` and `9.50` | Align decimal places for comparison |
| Missing value | “0 items”, “Unreported”, “Restricted” | Distinguish zero, missing data and access limits |
| Status | “Shipped” with a check, “Check address” with a warning icon | Meaning survives grayscale |
| Long identifier | “SO-2026…0418” in a row, full copyable value in details | Scan quickly and verify exactly |
| Field error | “You can return up to 3 items. Enter a whole number from 1 to 3.” | Give the limit and a remedy |
| No matches | “No orders match both filters” with “Clear filters” | Offer a next action |
| Failed refresh | “Update failed. Showing results from 14:20.” and “Retry” | Make data age visible |
| Destructive action | “Cancel order SO-0418? Stock will be released.” with “Keep order” and “Cancel order” | Focus the safe action first |
| Uncertain outcome | “Refund status unknown” with “View refunds” | Verify before resubmitting |

<a id="navigation"></a>

## Secondary navigation

Remove inaccessible pages and empty groups before counting. Route to the first allowed child and enforce access on the server. Use links for destinations and tabs for views on the same page. See [Ant Design navigation](https://ant.design/docs/spec/navigation).

| Available destinations | `WorkspaceNavigation` in `auto` |
| --- | --- |
| None or just the current page | Omit secondary navigation |
| 2–5 peers | Use a horizontal row when labels fit the remaining header space, otherwise a side pane |
| 6–12 peers | Show a scrollable, resizable and collapsible pane |
| Nested items or over 12 links | Enable search and group disclosure. Preserve original order in flat lists |
| Workspace narrower than 640 CSS px | Use a drawer. Embed the menu in an existing host drawer when available |

Width takes priority, then grouping, then count. Choose `horizontal` for short peers, `vertical` for a persistent directory and `tree` for searchable groups. Use native links, `aria-current="page"` and [disclosure buttons](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/).

<a id="lists"></a>

## Management lists

1. Place creation and search on the left, submit, reset and filter controls on the right. Closing filters keeps drafts. Enter and submit each run one query. Ignore Enter during text composition.
2. Show applied filters and their count once. New queries start on page one. Status changes retain committed search, other filters, sort and page size. Sorting and paging ignore drafts.
3. Keep pagination close to short lists. Scroll long or wide tables internally. Keep actions consistent across cards and rows. Use tables for bulk selection.
4. Expose supported operations only. Identify the object and impact before deletion. On failure mark stale data, disable unsafe actions and retry the failed query. See [Carbon data tables](https://carbondesignsystem.com/components/data-table/usage/).

<a id="forms"></a>

## Forms and overlays

Group fields by the questions users answer. Put units and limits at the field. Validate on blur or submit. Show a remedy, clear it when corrected and retain input on failure. See [Ant Design data entry](https://ant.design/docs/spec/data-entry).

Edit a single value inline. Use a modal for a short decision, a drawer for longer edits alongside the list, and a page for shareable or multi-step work. Keep drawer actions reachable. Handle unsaved work before closing. Move focus inside a [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) away from destructive actions. Cycle Tab and Shift+Tab inside. On dismissal return focus to the trigger, a surviving row or the list heading.

<a id="feedback"></a>

## States and recovery

Reserve space when loading and label refreshing results. Offer creation in an empty workspace and reset for no matches. Explain access limits or prompt for sign-in. Keep retry next to failures. Block duplicate submissions and confirm success once the response arrives. Separate transfer from processing and give a way to check uncertain results. Charts need scope, units and missing values. Allow users to stop streaming and preserve their reading position.

<a id="review"></a>

## Review before delivery

Test roles, long translations, [reflow at 320 CSS px](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) and 200% text resizing separately. Check Tab, Shift+Tab, Enter, Space, arrows, Home, End and Escape where appropriate. Keep [focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). Aim for 44 CSS px primary touch targets and review [exceptions below 24 × 24 CSS px](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Measure [contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) on real surfaces in light, dark and high contrast themes, at least 4.5∶1 for regular text and 3∶1 for large text. Record the role, steps, expectations and actual outcome. Verify focus, drafts and requests through real actions.
