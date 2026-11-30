# show-options

Explore 6 to 9 different compositions of the piece as thumbnails, measure each, and choose one before any final code. The options are sketches. They are never delivered.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run captures and checks one at a time, never in parallel.

## Needs
- An idea. `## Idea` in `LAZULI.md` must hold one sentence. If it is empty, do step 2 of `procedures/create.md` first: every option serves that sentence, so there is nothing to compare without it.
- A goal for the piece with its `Target:` and, for a page that scrolls, its `Rhythm:` line (`set-goals`).
- For a break on the options, one goal for the folder, `Target: ./.lazuli/options/<piece>/*.html`, not one goal per option file. It is never gated and never a screen. A break that applies to one option names it: `lazuli record-break --piece "<options goal>" --target <option file> ...`. `render-options` applies the breaks to each option through the goals that cover it, and the sheet lists them as breaks.

## Mode
Read `## Mode` in `LAZULI.md`.
- `director`: show the sheet with each option's measures and wait for the person's choice.
- `delegate`: choose, say why in plain language with no design terms, and go on.

## Steps
1. **Read the moves and the grid.** `lazuli list-rules --moment create --area ui`. The moves are UC ids, the grid rules are UG ids. Read each move's `works_when` and `excess_when`.
2. **Write 6 to 9 option files** in `.lazuli/options/<piece>/` (or another folder you name), one HTML file each, starting from `../../lazuli-ui-composition/references/option-template.html` (that path is from this file's folder). Each option is a different composition: different moves or a different grid, not a different palette or font on the same layout. In an HTML comment at the top of each file, name the moves it uses by UC id and the grid it follows by UG id. Fewer than 6 or more than 9 files is refused.
3. **Render and measure.** `lazuli render-options .lazuli/options/<piece> --width 1440`. The option canvas is one first view, 900 px tall and 1440 px wide by default, so render it at its own width only: a narrower width shows a crop of it, and the sheet says so. When `## Audience` in `LAZULI.md` names a phone as the main device, set `body` to `390px` wide in each option and render with `--width 390 --height 844` instead (a 390 by 844 phone, the kit's phone width); add `--screens 3` when the brief asks to see proof or offer, so each thumbnail shows the first three screens (the measures still read the first view). A later run at another width keeps the earlier measures in `options.json` while the option file names and the height stay the same; if you rename, add or remove a file, or render at another height, the earlier widths are dropped and the output says so. It writes one contact sheet, with the measures under each thumbnail. With `--baseline <page>` (a page made without the kit for the same brief) each label also gives the option's structure distance from it, a measurement under hypothesis H1 and not a verdict; it reads layout structure only, not color, typefaces, images or texture, so it does not say which option looks most different. `lazuli compare-designs --options <folder> --baseline <page>` lists the options by structure distance, low to high; give it the same `--width` and `--height` as `render-options`, so each option is read at its own canvas (1440 wide by default). Open the sheet and look at it.
4. **Read the measures and name the tension.** The sheet prints scale contrast, empty space and focal point for each option. Tension (what pulls against what) is not computed: judge it from the sheet, where the focal offset and the empty cells help, and say it in words for each option. The sheet never ranks options and never picks a best one, and neither do you: the choice is a judgment about the idea. A hint id on a thumbnail is a hint from a hypothesis, not a failure.
5. **Choose.** Director mode: show the sheet with the measures and your words on each, then wait. Delegate mode: choose one, and justify it from the idea and the measures in plain language.
6. **Log the choice.**
   `lazuli record-decision --decision "Grid: <the grid chosen, the idea it serves, the alternative rejected>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "<UG id> followed" --measure "<what the sheet measured>"`
   `lazuli record-decision --decision "Move: <the move> on <the block it shapes>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "<UC id> followed" --measure "<what the sheet measured>"`
   Run it once per rule id the chosen option follows: one call for the grid (a UG id) and one for each move (a UC id), each with its own decision text; `--rule` takes a single id, and an unknown id is refused. The same decision text on the same piece replaces the earlier entry, so reusing one text for two ids keeps only the last. This is where the grid decision is logged, once, after the choice: do not log the grid before the options exist, because the options may vary it. Choosing follows a rule. Two cases are breaks, not choices: a move pushed past its `excess_when`, and a grid broken on purpose (UG3). Declare each with `break-a-rule` first (effect and check, then `lazuli record-break --status trying`). In director mode, ask the person before applying a break and wait for the answer. Log its decision marked `broken` only after the break is kept, which needs a recorded review (`procedures/review-design.md`). Never log a break as followed.
7. **Say the rest in words** next to the chosen composition: the palette intent and the type pairing, each with the goal it serves.

## A piece that is not a page
A logo or a post has no scroll. Make each option an HTML page that holds the piece at its real size, and read the layout measures on the sheet as data only. Symbol scale checks come in a later version, so do not claim them.

## What never to say
Never say an option is the best, or that a measure shows it will work. The sheet describes the first view and the sequence. Never say an effect was achieved: that is judged by a reviewer after the piece is built.
