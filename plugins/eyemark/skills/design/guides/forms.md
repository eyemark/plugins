# Forms

A form is the product asking questions, and every field is work for the person answering. Forms
fail in small ways that add up: a field nobody needed, a label that disappears, an error that
shows before anyone finished typing, a button that won't press and won't say why, a page that
forgets what was typed.

Principle `forms` holds the why. This guide is the order to decide things in while building one.
Where the public guidelines disagree, it says which way Eyemark goes and why.

## Steps

1. **The questions.** List every field and, for each, what its answer is used for. Remove any the
   product can infer, already knows, or can ask later (`forms` check `no-unneeded-fields`). Ask
   for each thing once in a journey.

2. **The shape.** Pick by how often people fill it and how long it is (pattern `creation-flow`):
   - A few fields in a product people use daily (create a project, edit a name): one short form,
     inline, in a sheet or a dialog.
   - A long form filled once (sign-up, an application, onboarding): one question or one decision
     per page, each with a back link and a Continue button. Ask the questions that rule people out
     first.
   - Settings: one row per setting, saved where it says it is (patterns `setting-row`,
     `settings-rail`).

   Long single pages group related fields under a heading, one column throughout.

3. **The field.** A visible label above the field: short, in sentence case, without a colon
   (`a11y/real-labels`). Tied to its field, so clicking it focuses the field (`a11y/label-control`,
   `a11y/label-target`). Help that people need before answering goes in a hint between the label
   and the field, linked with `aria-describedby`; one short sentence. The field's width matches the
   answer it expects: a postcode field is postcode-wide.

   No placeholders, except in a search field. They disappear as people type, aren't read by every
   screen reader, and their default grey fails contrast (`a11y/placeholder-contrast`). A format
   or an example goes in the hint. Vercel's guidelines allow an example placeholder; GOV.UK and the
   W3C don't, and Eyemark sides with them: it's the one text that's gone exactly when people check
   their answer against it.

4. **Required and optional.** When most fields are required, mark the optional ones with
   "(optional)" in the label, and mark nothing else. When most are optional, ask whether the form
   should exist. Never an asterisk alone: it needs a legend and people still miss it.

5. **The control.**
   - Text: the right `type` or `inputMode`, so phones show the right keyboard (`forms/input-type`).
     Codes and identifiers (phone, card, postcode, one-time code) are text with
     `inputMode="numeric"`, never `type="number"` (`forms/number-input`).
   - Autofill: every personal field carries a valid `autocomplete` token (`a11y/input-purpose`,
     `forms/autocomplete-valid`). Paste is never blocked; split code boxes take a pasted code
     (`forms/split-code-paste`). Spellcheck off for codes, usernames and keys (`forms/spellcheck`).
   - Choices: radios for up to about five options, all visible; a select beyond that; a searchable
     combobox for a long list (countries, people). A checkbox for one yes or no that's submitted
     with the form; a switch only for a setting that applies the moment it's flipped. A select
     never has an option with an empty value (`quality/select-empty-value`).
   - Groups: radios, checkboxes, and fields that answer one question (an address, a date) sit in a
     `fieldset` with a short `legend`.
   - Dates: a date people know by heart (a birthday, an issue date) is three text fields, day,
     month, year. A date close to now (a deadline, a booking) gets a calendar picker that also
     takes typing. One date format on the page (`copy/date-format`).
   - At phone width, fields are at least 16px, or iOS zooms in on focus (`type/input-size`). Enter
     in a field that acts on it checks for composition first (`forms/ime-enter`).

6. **Validation.** Eyemark's rule:
   - When a field is left, once there's an answer to check (an email with no @, a postcode too
     short). Never while someone is still typing, and never "required" on a field they only tabbed
     through.
   - On submit, everything again, and on the server too.
   - Once a field shows an error, clear it as soon as the answer is fixed, as they type.

   Why this way: the one published study with numbers (Wroblewski, 2009, 22 people, a sign-up
   form) found its best inline version beat submit-only (22% more successes, 22% fewer errors,
   42% less time), and checking when a field is left was faster than checking while typing. Baymard's checkout testing points the same way: no premature errors,
   check on leaving the field, clear the error on the keystroke that fixes it. GOV.UK and Adam
   Silver validate only on submit, from experience with slow typists and screen readers but with
   no published study; GOV.UK says its own research on this is incomplete. Their worry is kept:
   no error for an empty field someone tabbed past.

   Turn off the browser's own bubbles (`novalidate`) and show your own messages: the bubble shows
   one field at a time and disappears (`interaction/form-errors`).

7. **Errors.** Each message sits next to its field, says what's wrong and how to fix it, and stays
   until it's fixed: "Enter your email address", "Postcode must be 5 digits", not "Invalid input",
   "This field is required" or "Oops" (`copy/apologetic-error`). The field is marked
   `aria-invalid` and linked to its message (`forms/error-described`). What people typed stays.
   On submit, focus moves to where fixing starts:
   - A form that fits on a screen: the first field with an error.
   - A longer form: a summary at the top ("There is a problem", each error a link to its field),
     with focus on it, and every error still at its field. A summary alone, with nothing at the
     fields, is the anti-pattern principle `forms` names.

   No study compares the two; this is Eyemark's call. The W3C and Vercel move focus to the first
   field, GOV.UK always to a summary, even for one error. On a short form the field is right there;
   on a long one the first error may be off screen, and the summary tells people how many there
   are before they start. `interaction/form-errors` accepts either.

8. **Submitting.** The button names the action: "Create project", "Save changes", "Send invite",
   or "Continue" between the pages of a long form. One primary button per form.
   - Never disabled while the form is incomplete: people press it and learn what's missing
     (`forms/premature-disable`). If a control has to be disabled, it says why
     (`interaction/disabled-reason`).
   - Once pressed, it shows it's working within 100ms and a second press doesn't send twice
     (`interaction/busy-button`).
   - Every other button in the form is `type="button"` (`forms/button-type`). Enter submits.

9. **After, and leaving.** Say it worked where people look next: the new item in its list, the
   saved value in place, not only a toast. Leaving with unsaved text asks first, or the text is
   there on return (`interaction/unsaved-changes`). A long form filled over days saves a draft and
   says so ("Save and come back later").

## Check it

Run `measure` with `only` set to the ids above, then force the states by hand: submit it empty,
type a bad format and tab away, fix it and watch the error clear, press submit twice on a slow
network, fill half and follow a link away, complete it with the keyboard alone. Fix every error;
say which warnings remain.

## Before you finish

Ask the person one question: "Did this form settle something the next one should follow, like the
error wording or when it validates?" If yes, add it to the product's design learnings, or to
DESIGN.md under Decided if it's already a rule, with where it's applied.

## Sources

Rules taken from these, rewritten, and checked against each other on 28 November 2026. Where they disagree, the step says what each rests on: a study, testing, or experience.

- GOV.UK Design System: [question pages](https://design-system.service.gov.uk/patterns/question-pages/),
  [validation](https://design-system.service.gov.uk/patterns/validation/),
  [error message](https://design-system.service.gov.uk/components/error-message/),
  [error summary](https://design-system.service.gov.uk/components/error-summary/),
  [text input](https://design-system.service.gov.uk/components/text-input/),
  [date input](https://design-system.service.gov.uk/components/date-input/),
  [button](https://design-system.service.gov.uk/components/button/). Open Government Licence v3.0.
- GOV.UK Service Manual: [structuring forms](https://www.gov.uk/service-manual/design/form-structure).
  Open Government Licence v3.0.
- W3C WAI: [forms tutorial](https://www.w3.org/WAI/tutorials/forms/) (labels, grouping,
  instructions, validation, notifications).
- Vercel: [Web Interface Guidelines](https://vercel.com/design/guidelines), the forms section.
- Nielsen Norman Group: [error messages in forms](https://www.nngroup.com/articles/errors-forms-design-guidelines/).
- Luke Wroblewski: [inline validation in web forms](https://alistapart.com/article/inline-validation-in-web-forms/),
  A List Apart, 2009 (a study by Etre with 22 people).
- Baymard Institute: [usability testing of inline form validation](https://baymard.com/research-articles/inline-form-validation), 2024.
- Adam Silver: [the problem with live validation](https://adamsilver.io/blog/the-problem-with-live-validation-and-what-to-do-instead/), 2017.
