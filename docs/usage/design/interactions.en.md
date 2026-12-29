# Interaction examples

Run the same acceptance task on both sides. Search for Lin, open page 3 and select Dormant. The counterexample stays on page 3. The recommended version retains Lin and returns to page 1. Review the reason and fix, compare both versions under **Source** and adapt the recommended example. Expand **Full guide and related components** for the checks. Verify permissions, failures, input methods and on-screen keyboards in your app.

<a id="query"></a>

## Search and act on records

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Text composition](https://framework.hai-infra.com/ui/en/filter-bar/) | Press Enter to accept a candidate, then again to search | Only the second keypress sends one request |
| [Filter draft](https://framework.hai-infra.com/ui/en/crud-filter-bar/) | Set dates, close and reopen the filter | Draft dates remain. Applied filters describe the displayed results |
| [Status shortcut](https://framework.hai-infra.com/ui/en/crud-page/) | Search a name, visit page 3 and choose Dormant | Page 1 opens with the same name, sort and page size |
| [Sort with a draft](https://framework.hai-infra.com/ui/en/data-table/) | Search Lee, type Park without submitting and sort a column | The request uses Lee. Park remains in the field |
| [Last row](https://framework.hai-infra.com/ui/en/pagination/) | Delete the only test record on the final page | The count updates and focus lands on a populated page |
| [Review records](https://framework.hai-infra.com/ui/en/crud-detail-panel/) | Open row two, dismiss its details and inspect the next row | Return to the same area with filters and scroll intact |

![Check details alongside the list](../images/ui-table-details.en.png)

<a id="editing"></a>

## Entry, editing and confirmation

![Edit a record in a side drawer](../images/ui-crud-edit-drawer.en.png)

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Format error](https://framework.hai-infra.com/ui/en/form-field/) | Omit @ from an email, blur and correct it | An example explains the format. The error clears without resetting other fields |
| [Reveal password](https://framework.hai-infra.com/ui/en/password-input/) | Toggle visibility in a test password | The value remains. The accessible name describes the next action |
| [Conflicting edits](https://framework.hai-infra.com/ui/en/crud-edit-panel/) | In an app with conflict detection, save one record from two tabs | The later edit is retained with instructions to reconcile the conflict |
| [Long form](https://framework.hai-infra.com/ui/en/drawer/) | Focus the last field in a phone drawer | The field, error and submit action remain reachable above the keyboard |
| [Cancel deletion](https://framework.hai-infra.com/ui/en/crud-delete-confirm/) | Open deletion for a test role and press Escape | The role and impact are clear. Focus returns and no write is sent |
| [Double submit](https://framework.hai-infra.com/ui/en/form/) | Save twice on a slow test connection | Only one write and one result message |

<a id="recovery"></a>

## Waiting, empty states and recovery

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [First visit](https://framework.hai-infra.com/ui/en/skeleton/) | Throttle the first orders request | Placeholders reserve space and controls stay in place |
| [No results](https://framework.hai-infra.com/ui/en/empty/) | Compare a new space with an unmatched query | Offer creation if authorized in the first case and reset in the second |
| [Query fails](https://framework.hai-infra.com/ui/en/result/) | Fail the second query and retry | Previous data is marked stale. Retry uses the failed query |
| [Partial upload](https://framework.hai-infra.com/ui/en/file-upload/) | Interrupt one of two files and retry it | Progress and errors are per file. The successful one is untouched |
| [Session expires](https://framework.hai-infra.com/ui/en/session-recovery-dialog/) | Expire a session during editing | Prompt for authentication, restore eligible drafts and avoid duplicate writes |
| [Missing measurement](https://framework.hai-infra.com/ui/en/chart/) | Supply a time series with a gap and an actual zero | The gap differs from zero, with units and a readable summary |

<a id="access"></a>

## Keyboard, touch and themes

![Selection and actions in a table](../images/ui-component-table-selection.en.png)

| Scenario and demo | Try it | Check |
| --- | --- | --- |
| [Horizontal links](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Choose three items, focus the first, press Right then Enter | Focus moves first. Activation changes content and marks the current link |
| [Search a group](https://framework.hai-infra.com/ui/en/workspace-navigation/) | Choose 16 items, search for Orders and select the match | The parent and match remain visible during search. Selection closes the phone drawer |
| [Modal focus](https://framework.hai-infra.com/ui/en/modal/) | Open, cycle Tab and Shift+Tab, then press Escape | Focus stays inside until it returns to the opener |
| [Theme comparison](https://framework.hai-infra.com/ui/en/theme-selector/) | Inspect the menu in light, dark and high contrast | Selection, hover, disabled and focus differ. Swatches match the page |
| [Thumb reach](https://framework.hai-infra.com/ui/en/bottom-nav/) | Tap the outermost destination on a phone with safe insets | Gestures do not hide targets. The last content scrolls into view |
| [Long translation](https://framework.hai-infra.com/ui/en/workspace-layout/) | Switch language and resize text to 200% | Titles remain readable, actions reachable and the page free of unintended sideways scrolling |

[Design guidelines](README.en.md) · [Layout examples](layouts.en.md)
