---
name: lazuli-ux-flows-and-forms
description: "Use when designing or reviewing a flow or a form (signup, checkout, booking or contact form): which steps and fields it asks for, its labels, input types, autocomplete, required marks, and how it behaves on an error (where the message sits, the answers kept)."
---

# Flows and forms

A flow is cut to the steps and fields the task needs, keeps one moment the person remembers, and a form is labelled, typed and recoverable. Flow rules are XF1 to XF7 (`../lazuli/rules/ux/flows.yaml`), form rules XM1 to XM6 (`forms.yaml`) and review hints XR1 to XR7 (`review.yaml`) in the same folder, after install (in a kit checkout: `rules/ux/`). The cutoffs are hypotheses in `HYPOTHESES.md`; the report gives hints, never verdicts.

Do not use when:
- the question is a simulated walk of the task: use `lazuli-ux-task-test`;
- the question is names, focus or contrast alone: use `lazuli-accessibility-check`.

## Create
1. Write the task and its end first (XF1): the goal's `Do` and `Target` in `LAZULI.md`, and one sentence for where it ends.
2. List every step and field with what it is for, and cut the rest (XF2, XM6). Log each cut under its own decision text:
   `lazuli record-decision --decision "Cut: <the step or field and why it goes>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "XF2 followed" --measure "<steps and fields before and after>"`
3. Choose one memorable moment (XF3) and log it under a text of its own. The same text on the same piece replaces the earlier entry, so it must differ from every cut:
   `lazuli record-decision --decision "Memorable moment: <what the person will tell a friend>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "XF3 followed" --measure "<what the task test remembered shows, not measured, or not run>"`
4. Give each field a visible label, the right type and keyboard, an autocomplete token and one way of marking required (XM1 to XM4). A placeholder is not a label.
5. Errors keep what the person typed, sit next to their field and say how to fix it (XF6, XM5). The wording of each error message is checked with `check-design <page> --area content` (see `lazuli-content-interface-writing`).
6. Run `check-design <page> --area ux,accessibility --width 1440,390` before the review. XF5 and XM3 are norms (accessibility), so a fail is fixed, never broken.

## Review
1. Measure: `check-design <page> --area ux,accessibility --width 1440,390`. Quote XR1 to XR6 with their limits: the purpose of a field is guessed from its type and words, XR6 uses a cutoff that is a hypothesis (H6), and only an invalid field already in the render is seen.
2. The error state needs its own URL or file (a query string, a fixture, a dev flag). Stage it through the app's own means, run `check-design` and `capture` on it, and have the reviewer judge it. Never stage it by submitting a form on a host that is not local, a staging host included. A state the app cannot show without a click is reported as not checked, with the reason.
3. A hint judged false is noted with its evidence. Do not change the page to silence a hint. Hints never block.
4. A kept break goes through `break-a-rule` and is kept only after `review-design`. A failed norm is fixed, not broken.
5. When the goal has a `Do` and `Target`, run `lazuli-ux-task-test`, and compare what it remembered with the XF3 decision, when one tester saw every step; otherwise `remembered` is not measured.

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| forms.labels | XR1 | a field has no label a person sees |
| forms.autocomplete | XR2 | data about the person has no autocomplete token |
| forms.input-mode | XR3 | the keyboard does not match the data |
| forms.required | XR4 | required and optional are not marked one way |
| forms.errors | XR5 | an invalid field has no message tied to it |
| forms.field-count | XR6 | the form asks more questions than the cutoff |

## Closing checklist
- Task and end written first; each cut and the memorable moment logged under distinct texts.
- XR1 to XR6 quoted with limits; false hints noted, not silenced.
- Error state staged as its own URL or file, or reported as not checked.
- Nothing claimed about effect: the measures describe the page only.

## Common errors
- Logging two cuts, or a cut and the moment, under one decision text.
- Judging errors from a stand-in presented as the product.
- Submitting a form to see its errors.
- Breaking XF5 or XM3 instead of fixing them.
