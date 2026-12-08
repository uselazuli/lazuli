---
name: lazuli-ui-states-and-system
description: Use when designing or reviewing component states (hover, focus, pressed, disabled, loading, empty, error, success) and checking that components look the same across the screens of one product.
---

# Component states and the system

Every component is designed in each state it can be in, and the same component looks the same on every screen. The rules are US1 to US11 (`../lazuli/rules/ui/states.yaml`) and UR9 to UR15 (`review.yaml` in the same folder), after install (in a kit checkout: `rules/ui/`). Their hypotheses are in `HYPOTHESES.md`: H9 to H14 are measured; H15 is staged and reviewed. The report gives hints, never verdicts.

Do not use when:
- the question is the composition of the page: use `lazuli-ui-composition` or `lazuli-ui-layout-review`;
- the question is contrast or the focus norm alone: use the matching area skill.

## Create
1. Start from the kit's elements where one fits (`lazuli add --list`, `../lazuli/procedures/components.md`): each covers the states that apply to it and has a reduced-motion version, and its look comes from `## Look`. Design the default state first, from tokens (US1). Per kind, list the states it needs (US2 to US9): hover, focus, pressed, disabled, loading, empty, error, success.
2. Focus is a norm measured by AO1 (a11y.focus-visible); US3 adds the design part: from the brand, and different from hover. A failed AO1 is fixed, never broken.
3. Mark repeated components with `data-component` when their text does not name them (two links with the same text in header and footer), so US10 can match them. The name is used only to match it across screens: it stays a button, link or field for the state checks and the count of looks.
4. Choose a small set of variants per kind (US11) and log each kind under its own decision text. The same text on the same piece replaces the earlier entry, so each kind needs its own:
   `lazuli record-decision --decision "Buttons: <the variants and their jobs>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "US11 followed" --measure "<what check-design counted>"`
   `lazuli record-decision --decision "Fields: <the variants and their jobs>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "US11 followed" --measure "<what check-design counted>"`

## Review
1. Measure: `check-design <page> --area ui --width 1440,390`. Read `states` (UR9 to UR12): hover and pressed that leave a control unchanged, a disabled or invalid look equal to its enabled or valid peer. `--json` has `present`: `present` counts state markers in the render (disabled, aria-invalid, aria-busy, role=alert, role=status, progressbar); a count says a marker exists, not that the state is designed.
2. Say what forced states cannot see: a hover made by a script, or styled on a parent, a pressed look written for `:hover:active`, and a hover or press shown only by an animation (looks are read at rest, running animations finished or stopped). Point at each listed control yourself.
3. A hint judged false (a disabled look carried by a faded parent, UR11): note it in the review with the evidence. Do not change the page to silence a hint. Hints never block.
4. Loading, empty, error and success (US6 to US9, UR15) usually need app data: the CLI cannot produce them. `check-design` and `capture` open a URL or file and never click, so each staged state needs its own URL or file (a query string, a fixture, a story, a dev flag). Run `check-design` and `capture` on each staged render and have the reviewer judge the captures. A state the app cannot produce, or one that needs a click, is reported as not checked, with the reason. A stand-in page you built is called a stand-in, never the product's state.
5. Coherence (UR13, UR14): `check-design <page> --site` (the `Target` lines of `LAZULI.md`) or list the screens: `check-design <home> <about> <pricing> --area ui --width 1440`. Quote each divergent component by its signature, with the property and its value on each screen. A wrong match (two components read as one, or one split in two) is fixed with `data-component`, then measured again.
6. A difference kept on purpose (a campaign screen) is declared with `break-a-rule` and kept only after `review-design`; the `broken` decision is logged after that. More looks than UR14 allows is a question: was each chosen and logged?

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| states.hover | UR9 | a control looks the same under forced `:hover` |
| states.active | UR10 | a control looks the same under forced `:active` |
| states.disabled | UR11 | a disabled control looks like an enabled peer |
| states.invalid | UR12 | an invalid field looks like a valid one |
| coherence.same-component | UR13 | a component differs between screens |
| coherence.variants | UR14 | a kind has more looks than the cutoff |
A hint id like `hypothesis H13, ui` names the cutoff's hypothesis. Say it is a hint.

## Closing checklist
- Each kind has its states designed, and focus passes AO1.
- Variants logged per kind, each under its own decision text.
- Forced-state hints answered, with what they cannot see said.
- Loading, empty, error and success staged and captured, or reported as not checked.
- Coherence run on every screen of the product, or on the screens named.
- Nothing claimed about effect: the measures describe looks only.

## Common errors
- Calling a forced-state hint a failure, or changing the page to silence a false one.
- Approving from the default render with no word on the four staged states.
- Presenting a stand-in page as the product's state.
- Logging two kinds under one decision text, so the second replaces the first.
- Breaking AO1 instead of fixing the focus look.
