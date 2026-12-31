# Layout examples

Choose **Compare** and test both examples at the same width. In the member directory, switch between the table and cards and check whether details remain accessible. Select **Phone** or narrow the browser, then review the fix and verification steps. Use **Source** to compare both implementations. Expand **Full guide and related components** for images and component links.

<a id="navigation"></a>

## One navigation, four menu sizes

Open [Workspace navigation](https://framework.hai-infra.com/ui/en/workspace-navigation/). Changing presets resets the demo. To test draft retention, change projects or resize within a preset.

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [1 page · Direct](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Select the single project | The title stays visible without an empty pane |
| [3 pages · Top row](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Switch to Analytics and back | The underline moves and each project keeps its checks |
| [8 pages · Side pane](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Drag the divider, then use Left and Right | The directory resizes and content remains usable |
| [16 pages · Groups](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Search for Orders, clear it, expand Operations | Results keep their parents. Clearing restores prior expansion |

![Sixteen projects grouped by area with the active checklist](../images/ui-component-workspacenavigation.en.png)

Compare Horizontal and Vertical. Move with Left/Right across a row or Up/Down through a list. Home and End reach the edges. Enter opens a page. On a phone, open the drawer and pick a project or press Escape.

<a id="work"></a>

## Administration and queues

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Admin shell](https://framework.hai-infra.com/ui/en/layouts/#admin) | Go from Settings to Team members | The side pane disappears and the list widens |
| [Settings](https://framework.hai-infra.com/ui/en/layouts/#settings) | Switch between account and notifications | The section list stays put while the form changes |
| [Inbox](https://framework.hai-infra.com/ui/en/layouts/#inbox) | Open the second message, then narrow the window | One task stays in focus, with a route back |
| [Directory](https://framework.hai-infra.com/ui/en/crud-page/) | Choose Quick filters and cards, filter and switch views | Both views use the same records and actions |
| [Row details](https://framework.hai-infra.com/ui/en/data-table/) | Expand a member and finish one task | Only that member’s progress changes |
| [Dashboard](https://framework.hai-infra.com/ui/en/dashboard-grid/) | Narrow the metric area | Cards reflow with each label beside its value |

**Compare two card layouts.** [Member CRUD](workflows.en.md#members) generates cards from fields. The Quick filters and cards preview below also uses `tableCell` for a status badge. The Directory example in this section uses `card` to place the name, status and actions on one line. Check that clicking the name and the details button opens the same person. See [field mapping and custom cards](../function/ui.en.md#responsive-records).

![Member status and actions remain available on cards](../images/ui-crud-responsive.en.png)

<a id="cards"></a>

## Show 5 of 14 fields on a card

Use the name, email, department, position and status to identify a member. Open details or switch to the table for the employee ID, project and last sign-in. Set `cardFields` to control the selection and order on cards.

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Choose card fields](https://framework.hai-infra.com/ui/en/crud-page/) | Switch to cards. Turn “Show all card fields” on and off. View Mina’s details and return to the table. | The card switches between 5 and 14 fields. Employee ID HA-0138 remains in the details and table when the card shows 5 fields. |

**Choosing fields.** Start with the name, then contact information and facts that guide the next action. Usually 4–6 fields suffice. In the counterexample, setting `inList: false` also removes the ID column from the table. See the [directory](#work) to change the entire layout.

![Member cards show five fields and keep all 14 in the table and details](../images/ui-crud-card-fields.en.png)

<a id="entry"></a>

## First use and mobile tasks

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Sign-in](https://framework.hai-infra.com/ui/en/layouts/#auth) | Open password recovery and use phone preview | Fields and a way back stay visible |
| [Mobile home](https://framework.hai-infra.com/ui/en/layouts/#mobile) | Switch tasks using bottom navigation | Selection is visible. The last item clears the fixed bar |
| [Portal](https://framework.hai-infra.com/ui/en/layouts/#portal) | Resize to phone width | The main action and reading order remain clear |
| [Two-column form](https://framework.hai-infra.com/ui/en/form-layout/) | Shrink to drawer width | Fields stack and instructions wrap |
| [Editor](https://framework.hai-infra.com/ui/en/code-workspace/) | Choose a file, fold the tree and reopen it | The file remains available. Long lines scroll inside the editor |

[Integration code](../function/ui.en.md#workspace-navigation) · [Interaction examples](interactions.en.md)
