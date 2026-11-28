---
name: design
description: Guides for building a kind of interface part well, read while building it. Use when a task builds or reworks a form (fields, validation, errors, submitting, saving), and the other parts this index lists. Each guide is a short file in this skill's guides folder; read only the ones the task needs. Not for deciding what a feature is (that's discovery) or reviewing one that runs (that's critique).
---

# Design guides

One guide per kind of part people build. Each is a list of decisions in order, Eyemark's pick
where public guidelines disagree, and the check ids that verify it. Read the guide for the part
you're building, not all of them; Eyemark's plugin names the right one when an edited file holds
that part.

Work through the guide's steps in order and write each decision in one line before you build it.
Where the product's DESIGN.md or design references decided something, they win, except over
Eyemark's floor (error-level checks).

## Guides

| Guide | Read it when the task builds or changes |
|---|---|
| [guides/forms.md](guides/forms.md) | A form: fields, labels, choosing controls, validation, error messages, submitting, saving and leaving |

Tables and lists of records have their own skill for now, `data-views`.

## With Eyemark's MCP

`plan_feature` with the part lists the patterns and decisions for it, and `get_principle` and
`get_pattern` return any id a guide names. The guides stand on their own without the MCP; the
checks they name run with `measure` and `check_code`.

## Check it

Build, then run `measure` on the dev server with the routes the part touches (pass `only` with the
guide's check ids to see those first), fix every error and say which warnings remain. Then
`critique` on the running part, with the brief.
