# review-design

A reviewer who did not take part in the work gives a verdict: `redo`, `fix` or `approve`. The builder never fills in a first look or a review.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run every command below one at a time, never in parallel.

## Steps
1. **Measure.** Run `lazuli check-design <target> --width 1440,768,390` right before the capture, so the report the capture copies is current and covers all three widths (1440, 768 and 390). A report from an earlier run, or from the hook (one width), is not enough.
   When a goal's `Target` is a symbol (an SVG, PNG or ICO) or the goal has a `Size`, it is not a screen: run `lazuli check-design --asset <Target>` in place of the three-width check and put its report, with the `Files written:`, in the review. `--asset` measures but is not the review. For a piece with text and a canvas width of 200 px or more, run the page check `lazuli check-design <Target> --width <canvas width> --area color,typography` first and quote its findings in the review: text contrast (RV2) is a WCAG norm, and a norm fail there blocks delivery like any page norm. Run `--asset` last: it keeps that page report beside its own, and the capture puts both in the reviewer packet. For a symbol, also have the blind look at small sizes done by a plain fresh agent given only the path printed as `Blind look sheet:` (see `lazuli-graphic-identity`), and report its answer in words.
   When the motion area ran (`check-design <target> --area motion`), open the filmstrip path that the motion report prints (`Frames for review: <path>`) and attach that file to the review (the capture does not carry it), so the reviewer judges MR11 from `filmstrip.png` in words.
   When the content area ran (`check-design <target> --area content`), run the swap test of CR12 as a reviewer: a fresh agent that did not write the copy replaces the product name with a competitor's in the main heading, the first paragraph and the main button, and says in words which lines still hold (see `lazuli-content-voice`); quote its answer in the review. Have the reviewer also judge CW6 in words, heading by heading and label by label: it is the WCAG 2.2 2.4.6 norm (headings and labels describe topic or purpose), no measure reads it, and a declared break never waives it.
   When the data area ran and the page has charts, open each chart sheet path that the report prints (`Charts for review: <path>`, a `charts-<width>.png` per width) and attach that file to the review (the capture does not carry it), so the reviewer says in words what each simulated view still shows; it goes to the reviewer only, never to the first look.
2. **Task test.** When a goal of the page has a `Do` and a `Target`, and `LAZULI.md` has an `## Audience`, run the `lazuli-ux-task-test` skill before the capture, so the reviewer packet lists the recorded task. Take the audience's device width for `--width` from the Audience. With no Audience, ask for it in director mode, or write a one-line assumption in delegate mode (see the skill). If neither is possible, say the task test was not run, and why. A recorded task never satisfies the effect gate by itself: the reviewer's verdict does that.
3. **Capture.** Run `lazuli capture <target> --width 1440,768,390`. It prints three lines:
   - `Capture folder: <path>`
   - `First look prompt: <path>` (in the system temp folder or `~/.lazuli-tmp`, never in the capture folder)
   - `Reviewer packet: <path>`
   Use these printed paths. Never point an agent at the capture folder for the first look: the first-look images live in the blind folder on purpose.
4. **First look.** Start a fresh `lazuli-first-look` agent (pick the `lazuli-first-look` agent whatever prefix your host shows). Give it only the `First look prompt` path: no goals, no idea, no conversation. The host may give every subagent the project's instructions (such as CLAUDE.md), its memory and recent commit messages, which Lazuli does not control; the first-look prompt itself carries no brief, so keep the goals, the idea and the decisions out of those, or the first look is not blind. Save the JSON it returns, unchanged, to a file in the project (for example `.lazuli/first-look-answer.json`) and run `lazuli record-first-look --file <that file>`. It checks every width is answered, stores the first look and deletes the blind folder. Redoing a first look needs a new capture (back to step 3).
5. **Review.** Start a fresh `lazuli-design-reviewer` agent (the `lazuli-design-reviewer` agent whatever prefix your host shows). Give it only the `Reviewer packet` path. Save the JSON it returns, unchanged, to a file (for example `.lazuli/review-answer.json`) and run `lazuli record-review --file <that file>`. If the record is refused, read the message and ask the reviewer again with the same packet (for example when a goal was not judged). Never edit the returned JSON yourself.
6. **Quote the verdict.** Say the verdict, who reviewed, whether the idea is `shown`, `missing` or `none`, each goal's understand, feel and do with the reviewer's evidence, and the fixes. Then run `lazuli check-goals` for the recorded state.
7. **Act on it.**
   - `approve`: continue to delivery.
   - `fix`: make the fixes, then start again from step 1 with a new capture. A review is stale once the page changes.
   - `redo`: go back to the directions step of `procedures/create.md` (step 3).

## Without subagents
Another host may not run subagents. Then ask the person, or a separate session of the agent that has not seen this work, to read the first look prompt and then the reviewer packet, and return their JSON. Store it with `record-first-look` and `record-review`. Never answer the first look or the review yourself, not even as an exercise. If neither is possible, say the piece is not reviewed, and say what is open.

## What never to say
Never say an effect was achieved. A review records what a reviewer judged from screenshots and measurements; it is not a test with people.
