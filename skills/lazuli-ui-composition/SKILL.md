---
name: lazuli-ui-composition
description: Use when composing a page or landing as one composition instead of stacked blocks from a template, choosing composition moves and which grid the layout uses (and why), writing a rhythm map for the scroll, or sketching layout options before code.
---

# Composing a page as a whole

A page is one composition from the idea, not a column of blocks that were filled in. This skill is for the moment before code. The moves are UC1 to UC9 (`../lazuli/rules/ui/compose.yaml`), the grid rules are UG1 to UG3 (`../lazuli/rules/ui/grid.yaml`) and the numbers behind the checks are hypotheses (`../lazuli/rules/ui/HYPOTHESES.md`), after install (in a kit checkout: `rules/ui/`). Read the rule text there; this file gives the order of work.

Do not use when:
- a page already renders and needs judging: use `lazuli-ui-layout-review`;
- the question is only about color or type: use the color or typography skills.

## Procedure
1. Say the idea of the piece in one sentence, from the goal in `LAZULI.md` (`set-goals` first if there is none). Every choice below serves that sentence.
2. The grid is chosen in the options step (5), because the options may vary it: modular, asymmetric or broken on purpose (UG1). Do not log it yet. `show-options` logs it once, after the choice, under its own decision text with the UG id it follows, naming the idea and the rejected alternatives. A framework's default container counts only when logged with its reason (UG2).
3. Pick moves from `compose.yaml` by their `works_when` (UC1 to UC9). Read each move's `excess_when` and stop before it. Take the few the idea needs; a page that uses every move tends to be the same page again. Two protagonists on purpose is UC9: log it with `record-decision --rule "UC9 followed"`, and the UR3 hint then reads as `declared` where the two largest blocks lead the rest, and stays a hint where they do not.
4. Write the rhythm map before building: one `Rhythm:` line in the goal, one beat per section from top to bottom (`breathe`, `steady`, `accelerate`, `climax`), exactly one `climax`. A band that sits side by side on a wide screen and stacks on a narrow one gets a `Rhythm up to <width>:` line for the narrow count too. Change it through `set-goals`, never by hand-editing `LAZULI.md`. The check later reads it (UR5, UR6).
5. Explore before code with `show-options` (`../lazuli/procedures/show-options.md`): 6 to 9 compositions from `references/option-template.html`, rendered into one contact sheet with `render-options <folder> --width 1440` (the template canvas is one first view, 1440 px wide; `--width 390` with a 390 px body when `## Audience` names a phone). Show them; the person or the delegate choice picks.
6. Build the chosen one, from the kit's sections and their layouts where one fits (`lazuli add --list`, `../lazuli/procedures/components.md`), then run `check-design <target> --area ui --width 1440,768,390` and hand over to `lazuli-ui-layout-review`. The ui area also reads UV1 to UV4 (`../lazuli/rules/ui/variety.yaml`), hints against sameness: a page close to your recent projects, a run of layouts repeated inside the project, a stack of cliché markers, a frozen look.

## Breaking on purpose
Choosing a grid or a move follows a rule: log it with `record-decision` as followed. Two cases are breaks and go through `break-a-rule` first:
- a move pushed past its `excess_when` (any of UC1 to UC9);
- an element that leaves the grid on purpose (UG3): name the line or field it breaks and the effect.
Declare the break with its effect, build, run `review-design`, and log the decision with `--rule "<id> broken"` only after the break is kept (`record-break --status kept`). A break logged before the review has no check behind it.

## Reading the contact sheet
Each thumbnail carries two lines under its file name (three on a crop). The first reads like `scale 2.4x text, 5x area; empty 62%, spread 0.4; focal #big 1.8x at (0.12, 0.3)`:
- `scale`: the size contrast of the biggest text against the body text (`x text`), and of the biggest block against the typical block (`x area`);
- `empty`: the share of the first view left empty; `spread`: how unevenly that empty space is spread across it (low means even, so it reads as leftovers);
- `focal`: the strongest block, how many times larger it is than the next, and where its center sits in the first view.
The second line is `no hints`, or names the rules whose check did not pass on that option, like `hints UR2, UR3` (and `fails LR3; hints UR2` when a project rule failed: a failure is never hidden; `declared UR3` when a declared move explains the hint and the measure shows the move). When the option canvas is wider than the width it was rendered at, a third line says the view is a crop and its bleeds are not meaningful. Look an id up with `list-rules --area ui` to read the rule and its hypothesis id (the cutoff behind the hint lives in `HYPOTHESES.md`). In a `check-design` report the same hint reads `(hypothesis H3, ui)`: the ui area, cutoff hypothesis H3, a starting value not yet tested with people. Say it is a hint, never a failure.
The sheet never ranks options and never picks a best one. Tension between options (what pulls against what) is named in words by whoever looks, not computed. The measures describe; the choice is a judgment about the idea.

## Common errors
- Starting from sections and filling them, then adding moves on top.
- Using the moves as a template: the same three moves on every page.
- Logging the grid as followed when it was only the framework default (UG2).
- Logging a pushed move as followed instead of declaring the break.
- Writing the rhythm map after the page, so it describes what happened and not what was chosen.
- Saying a measure shows the page "works": the measures only describe the first view and the sequence.
