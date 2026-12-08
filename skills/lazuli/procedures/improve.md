# improve

Make something that already exists better while keeping what makes it recognizable.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run captures and checks one at a time, never in parallel.

## Mode
Same as `create`. Director: ask before changing anything the person might call identity, and wait at each fork. Delegate: decide, explain in plain language with no design terms, and keep the decisions written.

## Steps
1. **Read `LAZULI.md`.** If it does not exist, run `lazuli start-project`. If `## Goals` is empty, run `set-goals` first, with a `Target:` for the page you will change. If `## Idea` is empty, write one sentence for it as in `create` (offer two or three and ask in director mode, pick one and say why in delegate mode), starting from what the existing piece already carries.
2. **Take the baseline before touching anything.** Run these on the existing piece, one at a time:
   - `lazuli check-design <target> --width 1440,768,390`
   - `lazuli capture <target> --width 1440,768,390`. It prints the capture folder, then the order to follow: the first look prompt path (step 1) and the reviewer packet path (step 3).
   - A fresh `lazuli-first-look` agent (pick it by that name whatever prefix your host shows), given only the first look prompt path from step 1 of that order. Save its JSON unchanged to a file and run `lazuli record-first-look --file <that file>`. This deletes the blind folder, so a baseline first look cannot be redone without a new capture. When no fresh agent and no person can run it, say so and do not answer it yourself; the review of the finished piece is then recorded as pending (see `procedures/review-design.md`).
   Keep the baseline answers (about, main action, feeling at each width) in your notes: the review compares against them.
3. **List what must stay.** Write the identity elements to keep (a logo shape, a color the brand is known by, a type voice, a layout habit, a phrase), each as a decision marked `followed`, before changing anything:
   `lazuli record-decision --decision "Keep <element>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "<id> followed" --measure "<how you will confirm it is unchanged>"`
   Cite a rule only if it covers the kept element: look in `lazuli list-rules --moment review --area <areas in play>`. When no existing rule covers the element, first write a project rule for it through `procedures/remember-this.md`: the condition is the element (a CSS selector when it is visual), and `source` is `Identity element kept from the existing piece on <date>`. Validate it as that procedure says, then record the keep decision citing that `LR` id. Never cite a rule that does not cover the element.
4. **Read only the rules of the moment.** `lazuli list-rules --moment create --area <areas in play>`, then `lazuli list-rules --area project`.
5. **Propose directions with show-options** (`procedures/show-options.md`). Rebuild the existing composition as one of the 6 to 9 options so the sheet shows it next to the alternatives, and say in words what each option changes and what stays. Every option keeps the identity elements listed in step 3. When a section you rebuild is a page opening, proof, offer, call to action, testimonial or gallery, start it from a Lazuli piece with `procedures/components.md` before building it from scratch. For what the kit does not hold (a data grid, a rich text editor, a map), choose an outside library with `procedures/libraries.md`. Director mode waits for the choice. Delegate mode chooses and explains.
6. **Change the piece.** Log each new decision with `record-decision`, and each break through break-a-rule (`record-break --status trying`). Keep a break only after review-design (step 7) has a recorded review of the piece; then log its decision marked `broken`.
7. **Check again.** `lazuli check-design <target> --width 1440,768,390`, then review with `procedures/review-design.md`. The reviewer does not see the baseline answers, so the comparison is yours: quote the baseline answers from step 2 and the new first look side by side and say what changed in how a fresh reader describes the page. The kept elements must still be there.
8. **Run `lazuli check-goals`, then deliver with explain-decisions** (`procedures/explain-decisions.md`). A `redo` verdict returns to step 5.

## Optional
`lazuli install-hooks` adds opt-in Claude Code hooks. It is the person's choice; offer it once, never run it unasked.

## What never to say
Never say an effect was achieved, and never say the piece "improved" from a clean report alone. Say what was measured and what the baseline and the new first look each said.
