# Interface design guidelines

Identify the user, object and action. Then choose a layout, components and recovery path. For an admin page, start with [team member CRUD](workflows.en.md#members) and substitute your fields and permissions. Enable `responsiveCards` to generate cards from the list fields. For longer records, [choose card fields with `cardFields`](layouts.en.md#cards). See the [directory](layouts.en.md#work) for a custom layout using `card`.

- [End-to-end examples](workflows.en.md)
- [Layouts](layouts.en.md)
- [Interactions](interactions.en.md)
- [Visuals and copy](#examples)

**Copy for AI** includes the steps, rationale, acceptance criteria and recommended Svelte 5 source in the current language. Try identical inputs in **Compare** and inspect both versions in **Source**. Use counterexamples only for diagnosis. **Reset** restores both sides.

[Components and styles](../function/ui.en.md) · [Try navigation](https://framework.hai-infra.com/ui/en/workspace-navigation/) · [Explore six layouts](https://framework.hai-infra.com/ui/en/layouts/) · [Offline rules in Chinese](../../../packages/cli/templates/skills/hai-ui-design/patterns.md)

Examples use local data. Sign-in and session examples also use `@h-ai/core`. Replace data and callbacks, keep built-in component translations and move business copy into your locale resources.

<a id="generation"></a>

## Page generation checklist for AI

| Question | Design decision | Acceptance check |
| --- | --- | --- |
| Who needs to do what, on which device? | Name the role, object and completion signal. Follow the layout and navigation of similar pages | Users can reach the result and find the same record on return |
| What deserves attention? | Use one task heading. Put the main action beside its object. Group with space, use theme tokens and label states in words | The action, scope and result are easy to find even on a narrow screen |
| Which component owns each operation? | Check the installed scene components and slots first. Supply business data, permissions, copy and callbacks | Each query, pager, confirmation and feedback event has one owner |
| Who may read or change each record? | Keep stable IDs. Scope data on the server. Hide unavailable actions and authorize every request | Filtering and paging preserve identity. A read-only user can inspect details and a direct write is denied |
| What survives a wait, failure or cancellation? | Distinguish drafts from applied values, no data from no match and write failure from refresh failure. Check unknown outcomes first | Invalid input is retained, cancel writes nothing and retry skips successful work |

Replace the brackets with project facts. List unresolved business decisions. Example data cannot determine permissions or APIs.

```text
Design [object and primary action] for [role] on [device and entry point]. Success means [observable result].
Follow [existing page] and the installed @h-ai/ui. Use [API and fields] within [authorized scope].
List the layout, components and app callbacks. State who owns selection, drafts and applied conditions.
Describe desktop and narrow-screen flows, keyboard use, read-only access, loading, empty results, validation, failure, retry and cancel.
Use [one dataset] for expected and observed outcomes. Identify untested cases.
```

<a id="flows"></a>

## Connect actions into a workflow

| Task | Components and responsibilities | Verify with one dataset |
| --- | --- | --- |
| Member CRUD | Use `CrudPage` for the list, details and editor. Use `ui.defineCrud` and `ui.createCrudController` on the client or reuse the route query. Update by ID. Show the name, email and consequence before removal | Create Lin, correct a duplicate email, search, inspect and rename to Lin Chen. Cancel removal, then confirm. Clear the empty search and verify Mina and others are unchanged |
| Review queue | Use `MasterDetail` for panes and back navigation. Store drafts, saved values and responses per ID | Leave a draft on R-41 and save R-42. Return to see R-41 unchanged and only R-42 complete |
| Multi-step invitation | Pair `Steps` with a shared draft. Write only on final confirmation and retain confirmed outcomes | Review, go back, change the address and submit. Retry only a known non-delivery. Success shows the new address and result |
| Batch review | Use the `CrudPage` table with `selectedKeys`, `isRowSelectable` and `batchActions`. Show scope. Authorize and return results per item on the server | Select Mina and Sam, page away and return. If Mina succeeds and Sam fails, retry only Sam |

Adapt the object, fields and read/write contract before changing controls. If a write succeeds but refresh fails, mark previous data and retry only the read. Give users a path back on cancellation, a way to request access after denial and a record to check for unknown results.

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

**Card layout**

- Identify the information people need to recognize an item and decide what to do next. With `responsiveCards`, `CrudPage` uses list fields by default. For longer records, select 4–6 useful fields in display order with `cardFields`. This is a guideline. The component applies no automatic limit.
- For a 14-field member record, try `cardFields={['name', 'email', 'team', 'role', 'status']}`. The first field is the title. A second email, phone or URL field goes below it. Align remaining labels and values. Check that the employee ID is still in the table and details.
- Use a semibold title and a quieter color for contact details. Keep actions together on the right. Let long names and addresses wrap. Separate the attributes with a single fine line above the group. Use a thin border and modest corner radius, one column on narrow screens and at least 12px between the last card and the pagination divider.
- Use `render` for one field. An existing `tableCell` takes over all fields. Supply `card` when the entire layout needs to change. Switch views and verify the same filters, page and allowed actions. Try a long email, a read-only account and a partially filled last row.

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
