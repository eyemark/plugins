---
name: data-views
description: Build or change a table, a data grid or a list of records (transactions, alerts, an inbox, a catalogue) so people can find, compare and act on rows. Use when a task adds or reworks a table, columns, filters, search, sorting, row actions or a list's empty, loading and error states. Not for a list of navigation links or a short static list.
---

# Data views

Most of a data-heavy product is lists of records: people scan them, narrow them, compare rows and
open one. A data view fails quietly. Nothing is broken, but finding the right row takes three
filters, the numbers don't line up, and a failed load looks like "no results".

Eyemark's plugin names this skill when an edited file holds a table or a data grid. Work through
the steps in order; each one is a decision you write down in one line before you build it.

## Inputs

- The task, and the brief if discovery wrote one.
- The rows' object: what one row is, in the product's own word (a transfer, an alert).
- The views the product already has for lists. Match the closest good one before inventing
  (principle `consistency`).
- With Eyemark's MCP: `get_principle` for `tables`, `states` and `search`, and `get_pattern` for
  the patterns named below when a step reaches them. `plan_feature` with the view's parts lists
  them all at once.

## Steps

1. **The job.** What do people do with this list: find one row, work through rows in order (an
   inbox, a review queue), or compare rows? That decides the rest: finding wants search first,
   working through wants the next row one key away, comparing wants columns that line up.

2. **Table or list.** A table when people compare values down columns. A list when each row is
   read on its own (a title, a line, a few attributes). Don't make a table of one text column, or
   a list of six numbers per row.

3. **The row.** It starts with what identifies it, in words, not an id or a status
   (`layout/row-leads-with-name`). Then a short description, then the attributes people compare.
   Each column earns its place by a decision it supports; the rest go in the detail. More than
   about seven columns: split the view or let people choose columns. Text aligns left, numbers
   right with tabular digits and one precision per column, units in the header
   (`layout/column-alignment`, `type/numbers-aligned`, `type/tabular-numbers`,
   `type/number-precision`). A relative time keeps the date within reach (`copy/relative-time`).

4. **Narrowing.** Search first, then filters behind one button, applied filters shown as chips
   that remove with one click (pattern `filter-bar`). Search, filters and sort live in the URL, so
   a reload or a shared link keeps them (pattern `filters-in-url`, `interaction/search-in-url`),
   and the view remembers them when people come back through the navigation
   (`interaction/state-memory`). Display settings (columns, density, grouping) sit apart from
   filters: they change how rows look, not which rows show.

5. **States.** Write one line each before building: first use (nothing yet, and how to add the
   first), loading (the layout holds, no flash for a fast load), empty after filtering (what
   filtered it out, and a way to clear it), error (says it failed, keeps what was there, offers a
   retry; a failed load is never an empty list), partial (some rows failed), too many (pagination
   or a count, and the header stays in view past about 15 rows). Checks: `interaction/empty-state`,
   `interaction/search-empty-state`, `interaction/error-as-empty`, `interaction/request-failure`,
   `interaction/spinner-flash`, `layout/long-table-header`. No count on the heading that repeats
   what the list shows (`layout/count-heading`).

6. **Opening a row.** Pick how the detail opens by how people move through the list: a full page
   for a record people work in for a while, a side panel for an inbox or a queue (the list stays,
   the next row is one key away), an inline expand for a glance (pattern `list-to-detail`). Back
   returns to the same scroll position and filters (`interaction/back-restores`).

7. **Acting on rows.** The common action is on the row, the rest in a menu at its end (pattern
   `row-actions`, `layout/row-actions`). Several rows at once: checkboxes and a bar that names how
   many are selected (pattern `bulk-selection`). Destructive actions follow pattern
   `destructive-action`.

8. **Long and narrow.** Long text truncates with a way to read it in full
   (`layout/recoverable-truncation`, `layout/long-content`); a cell stays on a line or two
   (`layout/long-cells`). At phone width the table scrolls inside its own box with the first
   column pinned, or each row becomes a short card. The page never scrolls sideways.

## Check it

Build, then run `measure` on the dev server with the view's routes. To look at this view's checks
first, pass `only` with the ids named above. Force the states you can: an empty account, a filter
that matches nothing, the API stopped for the error. Fix every error; say which warnings remain.
Then `critique` on the running view, with the brief.

## Before you finish

Ask the person one question: "Did this view teach something worth keeping, a pattern you'd want
the next list to follow?" If yes, add it to the product's design learnings (or DESIGN.md, under
Decided, if it's already a rule), with where it's applied.
