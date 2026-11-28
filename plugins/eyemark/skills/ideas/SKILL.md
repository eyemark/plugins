---
name: ideas
description: Build two or three directions for an open design call in the running page, behind a throwaway switcher, so the person decides by looking and trying instead of reading. Use during discovery when a call is visual and genuinely open (where something lives, how dense a view is, what the first layer shows, a side panel or a page), or when someone asks to see options, compare directions or try variants. Not for what a principle, the product's DESIGN.md or Eyemark's floor already decides.
---

# Ideas

Some calls are hard to make on paper. "A side panel or a full page" reads the same in a brief
either way; open both in the running product, with real data, and the answer is often obvious in
ten seconds. This skill builds the strongest options for one open call, puts a small switcher in
the page to flip between them, and removes all of it once the person chooses.

## When

- From discovery's step 10 (Calls), for a call that is visual and open: placement, density, what
  the first layer holds, which pattern carries a part (side panel, page or inline expand; tabs or
  one long page), how a flow is split into steps.
- When someone asks to see options, compare directions, or try a few versions.
- Never for what is already decided: by a principle or a pattern's rule, by the product's
  DESIGN.md or design references, or by Eyemark's floor (error-level checks, the generated-UI
  tells). Never for a detail one look settles (a label, a color within the system); make that
  call and write it down.

One call at a time. Two calls with two options each is four pages nobody can compare.

## Steps

1. **The call.** Write it as a question in one line ("Does the detail open in a side panel or
   on its own page?") and what would make one answer right (how people move through the list, how
   long they stay in one record).

2. **The directions.** Two, at most three, that differ in that decision and nothing else: same
   data, same copy, same states, the product's own components and tokens. Name each in a few words
   ("Side panel", "Full page"). Say which one Eyemark recommends and why, in one line. If you can't
   find a second direction worth building, there's no open call: make it and say so.

3. **Build them for real.** Each direction is a component of its own, next to the page it
   belongs to (`DetailPanel.tsx`, `DetailPage.tsx`), chosen in one place. Real data, the states
   that differ between them (an empty list, a long name, phone width). No mock-ups, no
   placeholders: the person judges what they'd ship.

4. **The switcher.** One small control, fixed in a corner, that only exists in development:
   - It carries `data-eyemark-variants="<the call, in a few words>"`. That mark is how Eyemark finds
     it later; `check_code` reports it as `quality/variant-switcher` until it's gone, so it can't be
     merged by accident. Eyemark's plugin doesn't stop your edits for it while you build.
   - Rendered only in development (`import.meta.env.DEV`, or `process.env.NODE_ENV !==
     "production"`), never in a build.
   - One button per direction, labelled with its name, the current one pressed (`aria-pressed`).
     The choice lives in the URL (`?variant=panel`), so a reload or a shared link keeps it, and it
     starts on the recommended one.
   - If the product has its own dev toolbar, put the switch there instead, with the same mark.

5. **Check each direction.** Run `measure` on the route once per direction
   (`/transfers?variant=panel`, `/transfers?variant=page`) and fix every error in each. The person
   compares directions, not bugs: a direction that fails the floor isn't shown.

6. **Show it.** Tell the person where to look (the URL), the call, each direction in one line,
   Eyemark's recommendation and its reason, and what to try (open a few rows in a row, go back,
   look at phone width). Then stop and wait for their choice.

7. **When they choose.** In this order:
   - Keep the chosen direction and put it where the switcher chose it.
   - Delete the switcher and every direction that wasn't chosen, with anything only they used.
   - Run `check_code` on the files: `quality/variant-switcher` is gone. Then `measure` on the route.
   - Write it in the brief, under Calls made: "<call>: <chosen> over <others>, because <the reason
     the person gave, or Eyemark's>".

   If they want a mix ("the panel, but with the page's header"), build the mix as the one
   direction, or as a new one beside the others if it's still open.

## Before you finish

Ask the person one question: "Is this a choice the next feature should make the same way?" If
yes, add it to the product's design learnings, or to DESIGN.md under Decided if it's a rule now,
with where it's applied.
