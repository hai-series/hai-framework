# End-to-end examples

- [Member CRUD](#members)
- [List and detail](#queue)
- [Multi-step form](#invite)
- [Batch actions](#batch)

Each example shares local data across its steps. Reset restores one example. Reload restores them all. **Copy for AI** includes the steps, design decisions, acceptance criteria and recommended source. Use fictional data.

<a id="members"></a>

## Create, read, update and delete team members (CRUD)

Admins find members by name or email. Reviewers can only read. Use `CrudPage` for the table, cards, details and form. Identify members by `id` because names and emails can change. Cards reuse the same row actions on narrow screens.

| Task and component | Try it | Expected result |
| --- | --- | --- |
| [Team member CRUD](https://framework.hai-infra.com/ui/en/crud-page/) | Create Lin with the taken address mina@example.com, then correct it to lin@example.com. Search for Lin, open details and rename the member to Lin Chen. Cancel removal once, then confirm. | The duplicate error appears beside the email and the name stays. Renaming keeps the Lin query. Cancel leaves Lin Chen searchable. Confirmation leaves no match. Clear the search to see all three original members. |

**Try generated cards.** Enable `responsiveCards`. Put the name first and the `email` field second. Switch to cards, edit Mina’s email and check the result in the table. In read-only mode only details remain. See the [custom directory](layouts.en.md#work) for a status beside the name. For long records, [use `cardFields` to select five fields](layouts.en.md#cards).

**Integration**　After creation or editing, the component refreshes the committed query. Show the target and consequence in `CrudDeleteConfirm` and refresh once after removal. Switch to read-only mode to verify that details remain available and write actions disappear. The service must check access to the ID, enforce email uniqueness and handle concurrent changes. Distinguish initial query, write and refresh results.

**Compare**　The counterexample updates by row position after filtering. Create Lin, search and rename the member, then clear the search to see who changed. Test validation, conflicts and repeat submissions in [Editing and confirmation](interactions.en.md#editing).

<a id="queue"></a>

## Connect a review queue to its details

Use `MasterDetail` for a side-by-side queue and detail on desktop and a back path on narrow screens. The selected ID determines what to show. Each record owns its draft.

| Task and component | Try it | Expected result |
| --- | --- | --- |
| [Review one at a time](https://framework.hai-infra.com/ui/en/master-detail/) | Open R-41 and type “Add date” without saving. Open R-42, enter a different note and save. Return to R-41. On a phone, go back to the list to switch records. | R-42 starts blank. Only its badge changes on save. R-41 keeps its draft. On a phone, focus returns to the selected row. |

**Integration**　Match every response to its record ID so a late save updates the right record. Decide whether drafts survive leaving the page according to the product requirements.

<a id="invite"></a>

## Send an invitation in steps

Use `Steps` for entry, review and result. Changing steps sends nothing. Show the recipient on the review screen.

| Task and component | Try it | Expected result |
| --- | --- | --- |
| [Review before sending](https://framework.hai-infra.com/ui/en/steps/) | Enter lin@example.com. Review, go back and change it to sam@example.com. Review again, send and retry after the first simulated failure. | Going back keeps the original input. The failure retains sam@example.com. Success shows that address and the result, and removes the send action. |

**Integration**　Disable submission while waiting. Retry directly only after definite non-delivery. If the outcome is unknown, check delivery records first. This example sends no email.

<a id="batch"></a>

## Review a batch with partial failures

Use the `CrudPage` table for selection across pages and show the targets before submission. Sam’s first review fails in this example. Others can succeed independently.

| Task and component | Try it | Expected result |
| --- | --- | --- |
| [Review selected members](https://framework.hai-infra.com/ui/en/crud-page/) | Select Mina and Sam. Change pages and return. Review the selection, check the outcome and submit again. | The first submission includes Mina and Sam. Mina is complete and disabled. Only Sam stays checked. The next submission includes only Sam and clears selection on success. |

**Integration**　Submit stable IDs from `selectedKeys`. Here, filtering preserves the selection and the user can inspect its scope. Return a result per item. The current page’s positions and count cannot identify the selected records.

[Principles and AI generation](README.en.md) · [More layouts](layouts.en.md) · [More interactions](interactions.en.md)
