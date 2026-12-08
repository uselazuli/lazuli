# create

Make the piece the person asked for, in any area, and leave a record of why each choice was made.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run captures and checks one at a time, never in parallel.

## Mode
Read `## Mode` in `LAZULI.md`.
- `director`: offer options and wait for the person's choice at every fork named below.
- `delegate`: choose, say why, and keep going. Talk in plain language with no design terms: say "the heading is easier to read from far away", not "the type scale". The decisions and breaks still get written down, because the memo needs them.

## Steps
1. **Read `LAZULI.md`.** If it does not exist, run `lazuli start-project`. If `## Goals` is empty, run `set-goals` first: every effect is judged against a goal, so nothing is designed before one exists. Each goal that lives on a page needs a `Target:`, or the checks below cannot match it.
2. **Write the idea.** One sentence under `## Idea` that links something only this client has to a visual device every screen will carry. Director mode: offer two or three sentences and ask which one. Delegate mode: pick one and say why in a line.
3. **Propose directions with show-options before any code.** Run `procedures/show-options.md`: 6 to 9 measured compositions as thumbnails, each from the idea of step 2. When `## Product` names a kind of site, the recipe for it (`lazuli add --list`) gives the sections the page usually needs and their order; say which recipe you used, or that no recipe matched or two recipes tied, in which case you use none. Next to the chosen composition, say the palette intent and the type pairing in words, and the goal it serves best. Director mode: stop and wait for the choice. Delegate mode: choose one, explain the choice, and go on.
4. **Read only the rules of the moment.** Run `lazuli list-rules --moment create --area <the areas in play>`, then `lazuli list-rules --area project` for what this project learned. Areas in play are the ones the piece touches (for example `color,typography`; add `accessibility` when the piece has interaction). Do not read rules from other moments yet.
5. **Build.** When the section is a page opening, proof, offer, call to action, testimonial or gallery, start it from a Lazuli piece with `procedures/components.md` before building it from scratch. For what the kit does not hold (a data grid, a rich text editor, a map), choose an outside library with `procedures/libraries.md`. Follow the area skills for the content. Mark the main action of each page with `data-primary`. Write the copy with the voice of `## Voice` before layout is final (`lazuli-content-voice`), so the layout is built around real words.
6. **Log each decision** that follows or breaks a rule, as you make it:
   `lazuli record-decision --decision "<what you decided>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "<id> followed|broken|accepted|none" --measure "<what you measured or will measure>"`
   Use the rule ids from `list-rules`; an unknown id is refused. Log a break through break-a-rule (declared effect and check first, then `lazuli record-break --status trying`). A break becomes `kept` only after review-design (step 8) has a recorded review of the piece; then log its decision marked `broken`, which needs that kept break to exist. A hint you leave open on purpose is logged with `--rule "<id> accepted"`, its reason in `--decision` (a norm cannot be accepted; fix it). A decision tied to no rule, such as a project-level choice, uses `--rule none`. Never edit `## Decisions` or `## Breaks` by hand.
7. **Check at all three widths.** Run `lazuli check-design <target> --width 1440,768,390`. Quote its rule ids and measurements. A failed rule is fixed or declared as a break with its effect and check; it is never hidden.
8. **Review the piece.** Run the review-design procedure (`procedures/review-design.md`), then `lazuli check-goals`. A `redo` verdict returns to step 3. A `fix` verdict means acting on the fixes and reviewing again. When no fresh agent and no person can run the first look or the review, record the review as pending with the reason and say so in the hand-off; never answer as the reviewer. The gate stays closed on a pending review.
9. **Deliver with explain-decisions** (`procedures/explain-decisions.md`). In delegate mode, deliver only when `check-goals` passes, and list every break kept at the end of the answer.

## Optional
`lazuli install-hooks` adds opt-in Claude Code hooks (a check after each HTML or CSS edit, and an effect gate when a turn ends). It is the person's choice; offer it once, never run it unasked.

## What never to say
Never say an effect was achieved. A clean `check-design` report measures; a recorded review says what a reviewer judged from a capture. Say which of those you have.
