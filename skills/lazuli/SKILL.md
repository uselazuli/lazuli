---
name: lazuli
description: Use when working on the design of a screen, page, brand or interface with Lazuli, or when the user types /lazuli or one of its commands (start-project, set-goals, show-options, create, improve, components, check-design, check-licenses, break-a-rule, review-design, remember-this, explain-decisions), or asks to make, improve, review, check or consciously break a design rule.
---

# Lazuli

Lazuli is a design kit for AI agents. Its thesis is "from defect to effect": every design piece is a hypothesis about the effect it causes on people. Instead of only listing defects, the kit measures what it can on the rendered screen and leaves the effect itself to a separate reviewer or a test with people. Its golden facet: a correct rule can be broken on purpose, with the intended effect declared before and the check for it planned when the break is logged.

## Two modes
Set in `## Mode` of `LAZULI.md`.
- `director`: the person decides. Ask before applying any change that breaks a rule.
- `delegate`: the kit decides and explains. Apply a break only if its check passes, and list every break at the end of the answer.

## Commands
| Command | What it does | Who runs it |
|---|---|---|
| `start-project` | Creates `LAZULI.md` in the current folder. Never overwrites. `--mode director` or `--mode delegate` sets the mode. | CLI (see "Running the CLI") |
| `set-goals` | Procedure: ask what each screen or piece must make people understand, feel and do, then write it under `## Goals`. | You, the agent: `/lazuli set-goals` |
| `show-options` | Procedure: explore 6 to 9 measured compositions as thumbnails and choose one before code. | You, the agent: `/lazuli show-options` |
| `create` | Procedure: make the piece asked for, in any area, with each decision logged. | You, the agent: `/lazuli create` |
| `improve` | Procedure: make something that exists better while keeping its identity. | You, the agent: `/lazuli improve` |
| `components` | Procedure: start an element (107, such as fields, dialogs, menus, tabs and tables) or a page section (39, from the opening to the footer) from one of Lazuli's pieces with `add`, fill it with real copy, and carry it through the checks. | You, the agent: `/lazuli components` |
| `check-design <target>` | Renders a URL or HTML file, measures it against the rules of every area that has a measurer and prints the report. On a local file or the Target of a goal it also records the page's fingerprint (UV1 to UV4); any other URL is noted as not recorded. Exit 1 when any rule fails. | CLI |
| `add <element\|section>` | Puts one of Lazuli's elements or sections into the project: writes `lazuli/tokens.css` (the Brand colors in light, and in dark when `## Brand` has dark colors, the fonts and the look of `## Look`) and `lazuli/<id>.css`, plus `lazuli/<id>.js` and `lazuli/lazuli-motion.js` for an element that moves, `lazuli/<id>.js` for a section with a script of its own (`booking`), and the CSS and script of the elements it uses (a field's `field-message`, the elements of a section's layout), and prints the markup to paste with the stylesheets to link and the scripts to load, each in order. `--form <name>` picks an element's form, `--layout <name>` a section's layout; `--variant <id>` adds a break variant and prints its `record-break` command; `--look <preset\|axis=value,...>` sets the look: it writes `## Look` when that is empty, and over a `## Look` already written it changes only what it names, in place, keeps every other line and says what changed; `--inline` prints one self-contained block (an element with its script and the motion runtime); `--list` shows the elements by family, the sections with their layouts (each with the variants it takes) and the recipes. With no `## Look`, a project made with 1.1 gets Classic, delegate mode gets the first look `suggest-look` proposes and director mode (or a missing `## Mode`) exits 2 with its three looks to ask the person about. Exit 2 for an unknown element, section, form, layout or variant, a missing Brand color or font, an incomplete dark set, a `--map` that names an unknown role or color, no `LAZULI.md`, `--inline` with `--into` or `--force`, or a file at its path that it did not write or that was edited since (`--force` replaces it). | CLI |
| `show-catalog` | Writes `.lazuli/catalog/index.html` (`--out <dir>` for another folder): one local page with every element and section in the project's look, filled with sample copy, each form or layout with the `add` command that places it. Use it to let the person choose. With `--recipe <id>` it writes `.lazuli/catalog/recipe-<id>/index.html` instead: the recipe as one page, each section in its default layout, the optional ones marked. With no `## Look` it shows the look `add` would choose and writes nothing into `LAZULI.md`. Exit 2 with no `LAZULI.md` or a missing Brand color or font. | CLI |
| `check-licenses` | Reads `package.json` (dependencies and devDependencies), the `license` field of each installed package under `node_modules` and the `## Libraries` log, and prints one line per package: allowed, warned with the warning, blocked or unknown, by the license policy it names. A declared package missing from `node_modules`, or a library logged as approved or unblocked that `package.json` does not declare, is judged by its `License:` line. A license in `LAZULI.md` that disagrees with the installed package is reported. Exit 1 while a package is blocked or unknown without an `unblocked` entry and a reason, 2 on bad usage. `--json` for a machine reading. | CLI |
| `break-a-rule` | Procedure: record and check a deliberate exception under `## Breaks`. | You, the agent: `/lazuli break-a-rule` |
| `review-design` | Procedure: a separate first look and a separate reviewer give a verdict: redo, fix or approve. | You, the agent: `/lazuli review-design` |
| `remember-this` | Procedure: turn a correction into a project rule with a condition and a test. | You, the agent: `/lazuli remember-this` |
| `explain-decisions` | Procedure: write the memo that explains each decision to the client. | You, the agent: `/lazuli explain-decisions` |

## Agent helpers
The procedures below call these through the CLI (see "Running the CLI"). They are not slash commands.
| Helper | What it does |
|---|---|
| `list-rules` | Lists the rules (kit and learned) for a moment or an area, as text or JSON. |
| `record-break` | Writes or updates one entry of the Breaks log in LAZULI.md. |
| `record-decision` | Writes or updates one entry of the Decisions log in LAZULI.md. |
| `record-library` | Writes or updates one entry of the Libraries log in LAZULI.md, reading its license with the license policy. |
| `capture` | Screenshots a page and writes a blind first-look prompt and a reviewer packet under .lazuli/captures. |
| `record-first-look` | Stores the blind first-look answers for a capture after checking every width is answered. |
| `record-review` | Stores a reviewer verdict for a capture after checking it judges every goal of the page. |
| `check-goals` | Reports each goal's recorded check (met, partly, missed, stale or not checked) and whether the gate passes. |
| `draft-memo` | Gathers decisions, breaks, first looks and verdicts per goal into a draft for explain-decisions, and lists the gaps. |
| `render-options` | Renders 6 to 9 option HTML files, measures each and writes one contact sheet per width, with no ranking. `--height <px>` sets the viewport height and `--screens <n>` shows the first n screens in each thumbnail, and `--baseline <page>` adds each option's distance from that page to its label. It also writes `index.html` in the folder, a page with every option, its thumbnails and measures, that opens from disk; `--embed` puts the pictures inside it so the one file can be sent. `--wait` renders every option at 1440, 768 and 390 px in light and dark, opens the options app on the person's computer (pick, set aside, star, comment, pin, compare, ask a variation, combine sections, send) and waits: stdout is the decision as JSON, also saved as `decision-<time>.json` and under `## Decisions`; `--no-open` prints the address, `--timeout <minutes>` ends the wait (exit 3); with no display it falls back to the static page and prints `{"mode":"static"}`. |
| `compare-designs` | Reports the structure distance of a page from a baseline made without the kit, per width, with no verdict (hypothesis H1); it reads layout structure only, not color, typefaces, images or texture. `--options <folder>` lists each option file of a folder by structure distance, low to high, against the baseline. |
| `map-page` | Maps one step of a simulated task, read only: screenshots and a numbered list of what can be used, stopping at forms and checkout off local targets. |
| `record-task` | Stores the tester's answer for the last mapped step of a simulated task and prints the next step, or closes the task with counts. |
| `measure-reference` | Reads a visual reference once (a page, or an image of the moodboard folder) and keeps its link and measurements, never an image, with one entry under ## References. |
| `suggest-look` | Proposes three looks for the project, each far from your most recent other projects, with the seed that repeats them. `lazuli suggest-look` reads `## Brand` (only the type values its fonts carry) and the history of fingerprints on this computer, prints `Seed: <n>`, then each look as the `--look` value `add` takes with its seven axis values and, when the history holds another project, its distance from the closest recent one. `--seed <n>` repeats a set; `--recipe <id>` also gives one layout for each section of that recipe (`lazuli add --list` shows the recipes), far from the project's earlier pages (optional sections count in the sequence the distance is measured on, so a page that leaves one out sits a little nearer); `--json` gives the same as JSON. `show-options` runs it when `## Look` is empty. Exit 2 with no `LAZULI.md`, a missing Brand color or font, or a `--recipe` that is no recipe. |
| `set-history` | Turns on or off the history of page fingerprints that check-design keeps on this computer to tell your projects apart. `lazuli set-history off` stops adding projects to it; a project's own `.lazuli/fingerprints.jsonl` is still written, and `- history: off` under `## Look` turns it off for one project. Run it only when the person asks. |
| `forget-history` | Empties the history of page fingerprints kept on this computer. Run it only when the person asks. |

## Areas
Each area is a folder of rules plus skills that carry the content. Use the area skills for the content: they point to rule ids instead of repeating them.
- **Color** (`color`): Palette by intent, review on the rendered screen, culture and sector, states and signals. Skills: `lazuli-color-palette-by-intent` (choose a palette from an intent), `lazuli-color-screen-review` (review a finished screen), `lazuli-color-context-and-culture` (audience, country, sector, age), `lazuli-color-states-and-signals` (error, success, alert, status, color blindness of signals).
- **Typography** (`typography`): Choosing and pairing type, and reviewing it on the rendered page. Skills: `lazuli-typography-choose-and-pair` (choose and pair fonts, build the scale, before a page exists), `lazuli-typography-screen-review` (judge type on a rendered page: fallbacks, line length, headings, translated text).
- **UI** (`ui`): Pages composed as a whole (moves, grid, scroll as a sequence) and components with every state, looking the same on every screen. Skills: `lazuli-ui-composition` (compose a page as one composition, choose moves and the grid, write the rhythm map, sketch options before code), `lazuli-ui-layout-review` (judge the composition of a rendered page: scroll rhythm, climax, crossings, distance from the default), `lazuli-ui-states-and-system` (design and check every component state, and the same component looking the same across screens).
- **Accessibility** (`accessibility`): WCAG 2.2 checks that run with every other area. Skills: `lazuli-accessibility-check` (check a finished page for names, focus, target size, reflow, text spacing, titles and language). Run it next to every other area, and never say a page "is accessible", only which criteria were checked.
- **UX** (`ux`): Flows that cut the steps nobody needs and keep one moment worth remembering, forms that ask little and recover from errors, checked by a simulated task with the audience profile. Skills: `lazuli-ux-flows-and-forms` (design or review a flow or form: steps, fields, labels, input types, autocomplete, required marks, error recovery), `lazuli-ux-task-test` (run a simulated task with the audience profile, step by step, and record where it hesitates or gets stuck).
- **Graphic design** (`graphic`): A symbol with an idea only this brand could have, read from large down to 16 px on light and dark, and derived pieces that take every color, font and symbol from the Brand tokens. Skills: `lazuli-graphic-identity` (create or review a logo, symbol or brand mark, its small version, light and dark versions and the Brand tokens), `lazuli-graphic-derived-pieces` (make social posts, Open Graph images, a favicon set or a presentation cover from the Brand tokens and check them against it).
- **Motion** (`motion`): Microinteractions and transitions recorded frame by frame: durations, curves, jumps, long frames, bands, flashes, time to settle and reduced motion, measured, never described. Skills: `lazuli-motion-micro-and-transitions` (design or review hover, press and focus feedback, entrances, page and scroll transitions, durations and curves, jumps, flashing or endless motion, and reduced motion).
- **Content** (`content`): Interface text and voice: generic or long labels, error message parts, one term per thing across screens, and what breaks with longer, Portuguese, empty, single and hundreds of items. Skills: `lazuli-content-interface-writing` (write or review button and link labels, headings, form labels, error and empty-state messages, one term per thing, and layouts under longer, Portuguese, empty, single and hundreds of items), `lazuli-content-voice` (define or review how the product speaks: voice, words to use and avoid, tone by moment, plain language, copy only this product could have).
- **Data** (`data`): Charts and dashboards whose message shows at first look: bars from zero, readable labels, series named at the data, few colors, and colors that stay apart for color vision deficiencies. Skills: `lazuli-data-charts-and-dashboards` (design or review charts and dashboards: chart form, axes and baselines, labels and legends, chart colors and color blindness, key numbers and panel layout).

Rules are in `rules/<area>/*.yaml` in a kit checkout. After install they sit in the `rules` folder of this skill (`<skills-folder>/lazuli/rules/<area>/*.yaml`), and the area skills reach them as `../lazuli/rules/<area>/<file>.yaml`. Each area folder also holds `_area.yaml` (title, summary, prefixes, skills) and `HYPOTHESES.md` (the numbers that are not from a source or a norm yet).

## Running the CLI
1. Read the file `KIT_PATH` in this skill's folder (`<skills-folder>/lazuli/KIT_PATH`). It holds the absolute path of the kit folder that ran `install` (the global npm package or a checkout).
2. Run `node "<KIT_PATH>/bin/lazuli.mjs" <command>`, for example `node "<KIT_PATH>/bin/lazuli.mjs" check-design ./index.html`.
3. No `KIT_PATH` (the kit is loaded as a plugin): the kit root is two folders up from this skill's folder, so run `node "<this skill folder>/../../bin/lazuli.mjs" <command>`.
4. Only if neither exists, use `npx @uselazuli/cli <command>` (not for `install`).

If no CLI can run, do `start-project` by hand: copy `templates/LAZULI.md` from this skill's folder to `LAZULI.md` in the project folder, only when that file does not exist yet.

Setup, once: `npm i -g @uselazuli/cli`, then `lazuli install` copies these skills into `~/.claude/skills` and writes `KIT_PATH`. When the CLI fails to run (no browser, an old Node, a missing install), run `lazuli doctor` (or `node "<KIT_PATH>/bin/lazuli.mjs" doctor`) and pass on the fix it prints.

## LAZULI.md
`## Product`, `## Audience`, `## Brand`, `## Look`, `## Platform and constraints`, `## Language`, `## Voice`, `## Mode`, `## Goals`, `## Breaks`, `## Libraries`, `## References`, `## Moodboard`, `## Learned rules`. Read it before any design work. If it does not exist, offer to run `start-project`. If `## Goals` is empty, run `set-goals` before proposing visuals, because every effect is judged against a goal. The simulated task reads `## Audience` and the goal's `Do`.

A goal is one entry per piece. The optional `Target:` line names the page it applies to; `check-design` shows the goals whose `Target:` is the page it checked, however the path or URL is written (relative path, absolute path, `file://` URL, trailing slash):

```
- Piece: checkout page
  - Target: ./checkout.html
  - Understand: what I pay and when
  - Feel: safe
  - Do: finish the payment
```

A derived piece (a social post, an Open Graph image, a favicon set, a presentation cover) is a goal with a `Size:` line: the canvas in pixels, `1200x630`, or square sizes `16, 32, 180, 512`. A goal with a `Size:` or a symbol or image `Target:` is not a screen, so `--site` and the post-edit hook leave it out.

For the options stage, one goal can cover the folder of option files: a `*` in its `Target:` (`Target: ./.lazuli/options/home/*.html`) matches any file name in that one folder. It is never a screen and never gated, because an option review never counts for the page: the chosen page gets its own goal.

`## Brand` holds the Brand tokens, one bullet each, anywhere in the section. Every color, font and symbol of a derived piece is read from these lines; prose around them is ignored, and a token line that cannot be read is named as a problem:

```
- Color: ink #1a1a1a
- Font: Inter
- Symbol: brand/symbol.svg
- Symbol: brand/symbol-small.svg (up to 32 px)
```

A color is an optional name and a hex; a note after the hex (`- Color: action #23399A (buttons)`) is left out. A Font line takes an optional role in parentheses, `(display)`, `(text)` or `(code)` (`- Font: Satoshi (display)`, `- Font: Inter (text)`, `- Font: JetBrains Mono (code)`); a single Font line with no role serves display and text. The code font is the `--lz-font-code` token; without one, code shows in the system's monospace face (`ui-monospace`), else the browser's. A generic family in the line (`- Font: Schibsted Grotesk, sans-serif`) says what kind of face it is, which `suggest-look` reads to choose the type values the fonts can carry. One Symbol line is the main symbol; a simplified version for small sizes says `(up to <n> px)`.

`## Look` holds the look every element and section takes: one line per axis (`- shape: soft`) for shape, depth, type, density, motion, texture and ground, or `- preset: <name>` (Atelier, Ledger, Circuit, Tactile, Brut, Swiss, Press, Lumen, Studio, Signal, Kinetic, Garden, or Classic, the look of the 1.1 sections) with axis lines after it that change one axis each. The `type` axis sets how type is used, never which font: fonts stay in `## Brand`. `add --look` writes it, and a line written by hand is read the same way. With no `## Look`, a project that holds 1.1 sections gets Classic; any other gets a look from `suggest-look` (delegate mode takes the first, director mode asks the person). `- history: off` under `## Look` keeps this project out of the person's history: each `check-design` run in which the ui area runs keeps a short fingerprint of the page (look values, section and layout order, elements in use, font families, hue band, never text or images) in `.lazuli/fingerprints.jsonl`, and the newest of each of the person's last 50 projects in `~/.lazuli/history.jsonl` with the folder only as a hash. Nothing leaves the computer. UV1 to UV4 read them as hints against sameness.

`## Libraries` logs the external libraries the project uses or considered, one entry each, written only with `record-library` (`Status` is `proposed`, `approved`, `unblocked` or `removed`). It reads the license with the license policy, refuses `approved` for a blocked license and prints the warning for a warned one; `unblocked` needs `--reason` with the person's words and the date. For an approved or unblocked library it prints the `record-decision --rule none` command that logs the choice; run it with the goal piece. Before using an outside library for what the kit does not hold (a data grid, a rich text editor, a map), choose it with procedures/libraries.md, then run `check-licenses`.

`## References` lists the sites and images the work leans on, one entry each, written only with `measure-reference`: `Source`, `Kind` (`site`, `moodboard` or `gallery`, where a gallery entry is the original site the gallery listed, never the gallery page), `Take` and `Avoid` (comma lists from `palette, type, rhythm, composition, weight`) and `Measured` (the numbers under `.lazuli/references`). `## Moodboard` is one line: the path of the person's moodboard folder, read in place, never copied. Gather and measure references with procedures/references.md. They steer the piece variant (procedures/components.md) and the options (an option names `Leans on: <reference name>` in its first comment), and never replace the Brand colors.

## set-goals
1. Read `LAZULI.md`. List the screens or pieces in play.
2. For each one, get three short statements: what people must understand, feel and do (write `Do` as a task a person can try on that page, for example `book a first visit`), and the page it lives on if there is one (`Target:`). For a page that scrolls, ask for the rhythm map too: one `Rhythm:` line under the piece, one beat per section from top to bottom, each `breathe`, `steady`, `accelerate` or `climax`, separated by commas, with exactly one `climax` (for example `- Rhythm: breathe, steady, accelerate, climax, breathe`). When a band of the page sits side by side on a wide screen and stacks on a narrow one, so the page has another count of sections there, ask for the narrow map too: a `- Rhythm up to <width>: <beats>` line, read at that width in px and below, at the width where the page's CSS stacks the band (1024 for a `max-width: 64rem` query); the plain line stays the map above it. On a page whose sections keep their count at every width, do not ask for it. Ask all questions at once.
3. Write them under `## Goals`, one entry per piece, in the format above. In delegate mode, propose them from the brief, state the assumptions, and write them.
4. When a goal line changes later (`Understand`, `Feel`, `Do`, `Target`, `Rhythm`), log it with `lazuli record-decision --rule none --decision "<Field> changed: was <old>; now <new>. <reason>"`, so `explain-decisions` can say why the goal moved.

## check-design
Run `node "<KIT_PATH>/bin/lazuli.mjs" check-design <url-or-html-path>` (see "Running the CLI"). Options: `--width 1440,390`, `--height <px>` (the viewport height, 100 to 10000, 900 by default; `--height 844` reads a phone's first view; not with `--asset`), `--area color` (a comma list; an unknown name exits 2 and lists the known areas), `--json`, `--out <file>` (also writes the report there, as text for a `.txt` name and JSON otherwise; `.lazuli/report.json` is still written). More screens of the same product follow the first target (`check-design ./index.html ./about.html`); `--site` adds the `Target` line of every page goal in `LAZULI.md` (not the pieces and symbols), since those are the screens of one product. Page findings stay for the first target; findings that compare screens are marked "across N screens". With `--site` and fewer than two distinct screens it exits 2. `LAZULI_RULES_DIR` points the CLI at another rules folder; it is a debugging switch, so leave it unset in normal work.

`check-design --asset <file-or-url>` checks one symbol or derived piece instead of a page: an SVG, PNG or ICO is a symbol; an HTML file, or a PNG, JPG or WebP with a size, is a piece. A piece takes its sizes from the `Size:` line of its goal or from `--size 1200x630`. Only the areas with a rule the asset measurers read are reported (unless `--area` names others); the report reads `Asset:` and `Sizes:` and lists the `Files written:`, and a finding's width is a size label such as `1200x630`. It takes no page target, `--site` or `--width`; a piece with no size exits 2 naming the line to write. A piece or a symbol is delivered like a page: `capture` it and have it reviewed (review-design) before check-goals counts its goal; `--asset` measures it but is not that review.

`--area motion` records the page's motion (animations, frames, a run with reduced motion asked for) at the first width of the run, never in the post-edit hook, and writes `filmstrip.png` under `.lazuli/motion`. Run it yourself after motion work and quote its findings with the limits the `lazuli-motion-micro-and-transitions` skill lists.

`--area content` reads the words of the page (button names, error messages, capitalization) and, on a script-free copy of the page (nothing runs, and nothing but styles, fonts and images is requested, on any host), what breaks when text grows, is long Portuguese, or lists hold none, one or hundreds of items; it reports only the breaks that the case adds. Navigation names and term spellings (CR5, CR6) compare screens and run only with two or more screens (`--site` or several targets). The area runs in `check-design` but not in the post-edit hook, so run it yourself after writing copy and quote its findings with the limits the `lazuli-content-interface-writing` skill lists.

The data area reads the charts of the page (svg geometry and paint, canvas pixels) without hovering, clicking or scrolling, and writes the chart sheet `.lazuli/charts/<target key>/charts-<width>.png` (each chart as captured and in simulated protanopia, deuteranopia, tritanopia and grayscale), printed as `Charts for review: <path>`. The post-edit hook writes no chart sheet: the sheet comes only from a `check-design` run that includes the data area. The sheet is reviewer material, never for the first look; quote the findings with the limits the `lazuli-data-charts-and-dashboards` skill lists.

What the report shows:
- One block per area, with how many of its rules `check-design` measures (the others are checked by you or by people). An area with no measured rule says so instead of looking like a pass.
- The goals declared for the page checked (`Target:`). They are shown, not measured.
- `break` findings: a declared break whose `Status` is `trying` or `kept` and whose `Piece` is a goal of the page turns a fail or hint of that rule into a `break` that shows the declared effect. A `reverted` or `superseded` break changes nothing. Norms are never waived: a break on a norm rule leaves the fail as it is and the report says the break was not applied.
- Notes, for example a measurer that failed while the others still ran.

Quote the report's measurements, rule ids and notes. A finding names the rule, the widths where it appears and the measured evidence. A main action found without `data-primary` is a guess, so say so. A finding marked as a hypothesis is a hint from a claim that is not verified yet, never a verdict. Never say an effect was achieved because the report is clean: it measures, it does not ask people.

## create
1. Read `LAZULI.md`; if `## Goals` is empty, run set-goals first. Write one sentence under `## Idea`.
2. Propose directions with show-options before any code. Director mode waits for the choice; delegate mode chooses and explains.
3. Read only the rules of the moment: `list-rules --moment create --area <areas in play>`, plus `--area project`.
4. Build. Log each decision with `record-decision` and each break through break-a-rule. Start a page section or an element from the kit (procedures/components.md) and what the kit does not hold (a data grid, a rich text editor, a map) from a library (procedures/libraries.md).
5. `check-design` at 1440, 768 and 390, then review-design and `check-goals`, then deliver with explain-decisions.
Full procedure: procedures/create.md

## show-options
1. Needs an idea in `LAZULI.md`; without one, write it first (create step 2).
2. Write 6 to 9 option files from the template of `lazuli-ui-composition`, each a different composition (moves or grid, not colors), naming its moves by UC id.
3. `render-options <folder> --width 1440`, then open the sheet (the option canvas is one first view, 1440 px wide; 390 px with `--width 390 --height 844` when `## Audience` names a phone). It measures scale, empty space and focal point and never ranks; name the tension in words.
4. Director runs `render-options <folder> --wait` in the background and reads the person's decision from its stdout (or the `decision-<time>.json` it saves); exit 3 or `{"mode":"static"}` means ask in words. Delegate chooses and says why. Log it with `record-decision`, one call per rule id, each with its own decision text (the same text replaces the earlier entry); a pushed move or a broken grid goes through `break-a-rule` first.
Full procedure: procedures/show-options.md

## components
1. Read `LAZULI.md`: `## Brand` needs ink, paper and action colors and a font, and the section needs a goal with a `Target:`. Settle `## Look` first (see LAZULI.md above).
2. Elements first for form fields, dialogs, menus, tabs and tables; a library only for what the kit does not hold. `add --list` (elements, sections with their layouts, recipes), propose the piece for the goal with its form or layout (a choice, not a break), then `add <piece>` (`--inline` for a single-file page) and fill every slot with real copy under `lazuli-content-voice`; mark the main action `data-primary`.
3. Then work as in create: decisions logged, `check-design` at 1440, 768 and 390, review, deliver.
4. A variant is a break: director waits for the person; delegate applies it only with a measured check, as `procedures/components.md` says.
Full procedure: procedures/components.md

## improve
1. Before changing anything: `check-design`, `capture` and a first look of the existing piece are the baseline.
2. Write the identity elements to keep as `record-decision` entries marked `followed`; an element no rule covers first becomes a project rule through remember-this, and that `LR` id is cited.
3. Then work as in create. The review compares the new first look with the baseline answers.
Full procedure: procedures/improve.md

## review-design
1. `check-design` at 1440, 768 and 390, then `capture`. Take the paths from the order it prints (first look prompt in step 1, reviewer packet in step 3).
2. A fresh `lazuli-first-look` agent gets only the first look prompt path; store its JSON with `record-first-look`.
3. A fresh `lazuli-design-reviewer` agent gets only the reviewer packet path; store its JSON unchanged with `record-review`; quote the verdict.
4. `fix`: make the fixes and review again. `redo`: back to the directions step of create. No subagents: ask the person or a separate session; never answer yourself. If neither can, record the review as pending with its reason (procedures/review-design.md); the gate stays closed.
Full procedure: procedures/review-design.md

## remember-this
1. Turn the correction into a condition (a CSS selector when visual), a rule and a test.
2. Write it to `.lazuli/rules/learned.yaml` with the next free `LR` id, `origin: project`, and `measure: style.value` when it can be measured.
3. Check it with `list-rules --area project` and `check-design`, then add one line under `## Learned rules`.
Full procedure: procedures/remember-this.md

## explain-decisions
1. Run `draft-memo`; it gathers decisions, breaks, first looks and verdicts, and lists the gaps.
2. Write `DECISIONS.md` for the client in plain language, one paragraph per decision, and state every gap.
3. Update `DESIGN.md` with the visual system actually shipped.
Full procedure: procedures/explain-decisions.md

## break-a-rule
Each rule has `when_to_break` and `break_effect`. To break one:
1. Name the rule id (for example PA2) and the piece it applies to. The piece must be a goal under `## Goals`, with a `Target:`, or `check-design` cannot match the break to the page.
2. State the intended effect: what people should feel or understand because of the break. Take it from the rule's `break_effect` and from `## Goals`.
3. State how it will be checked: a measurement from `check-design`, or a short test with people from the audience.
4. Director mode: ask the person before applying. Delegate mode: apply the break only if the check passes. A piece variant (`add <piece> --variant <id>`) is a break of this kind: `add` prints its `record-break` command, director waits for the person, and delegate applies it only when the variant's measured check passes (`procedures/components.md`).
5. Record it with `record-break`, then run the check after applying:
   `node "<KIT_PATH>/bin/lazuli.mjs" record-break --rule PA2 --piece "checkout page" --effect "the black block makes the payment button feel heavy and final" --check "check-design on ./checkout.html, plus a short test with people from the audience" --status trying`
6. Entries under `## Breaks` are written and changed only with `record-break`, never by hand. `--rule` takes one id or a comma list (`--rule PA11,RV9`), one entry per id; when a rule shares its measure with others, the command names them, because the same finding is reported under each id. `--status` is `trying`, `kept`, `reverted` or `superseded`; call it again for the same rule and piece to change the status. Use `superseded` when the piece or the break no longer exists as written: it only retires an existing entry (it works even when the piece has no goal any more), claims nothing about the effect, and needs no review. `--target <file>` limits the entry to one file the piece covers (one option of a folder goal), written relative to the project folder; a file outside the piece or a glob is refused; `record-decision` takes it too. The entry it writes looks like this:
   ```
   - Rule: PA2
     - Piece: checkout page
     - Effect: the black block makes the payment button feel heavy and final
     - Check: check-design on ./checkout.html, plus a short test with people from the audience
     - Status: trying
   ```
7. Keep a break only after review-design (`procedures/review-design.md`): the separate reviewer judges the declared effect from a new capture, and `record-review` stores its verdict. Only then run `record-break --rule PA2 --piece "checkout page" --status kept`. It refuses `kept` until a review of the piece is recorded on a capture taken after the break was last set; never mark a break kept on your own reading. A check that is a test with people not yet run keeps the break `trying` (the gate stays open and says so). If the intended effect is not confirmed, revert the change and run `record-break` with `--status reverted`. Once the break is kept, log the broken decision with `record-decision ... --rule "PA2 broken"`. In delegate mode, list every kept break at the end of the answer.
8. A norm (a standard such as WCAG) cannot be waived by a break. Fix it, or tell the person it stays a fail. `check-design` lists breaks that were not applied, with the reason.

## Learned rules
A correction from the person becomes a rule of this project through remember-this (`procedures/remember-this.md`), which writes `.lazuli/rules/learned.yaml` and adds one line here. When a project shows an effect the rules did not predict, add it here with the evidence; it stays a hypothesis until it has been checked.
