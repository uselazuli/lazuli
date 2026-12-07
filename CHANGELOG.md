# Changelog

## 1.2.0

### Added

- 105 elements in plain HTML, CSS and JavaScript, in twelve families: actions, inputs, selection, display, feedback, overlays, navigation, data, media, kinetic text, surfaces, and the parts of an interface that talks with a model. Each one uses native elements first, covers the states that apply to it (hover, focus, pressed, disabled, loading, invalid, open and the rest), reads only the `--lz-*` tokens, has a reduced-motion version when it moves and passes `check-design` at 1440, 768 and 390 px, with every hint it shows listed with its reason. `lazuli add <element>` puts one into the project and `--form <name>` picks its form.
- 33 new section types, for 39 in all: header, footer, announcement, not-found, legal, auth, features, bento, how-it-works, comparison, integrations, install, changelog, ai-demo, stats, faq, case-study, team, about, story, articles, article, portfolio-index, episodes, contact, locations, booking, services, catalog, product-detail, newsletter, event and app-download. Each names the effect it aims for as a hypothesis, CH7 to CH39 in `components/HYPOTHESES.md`.
- Layouts: another anatomy of the same section, chosen with `add --layout <name>`, passing the same rules as the default. 195 in all: 50 for the six sections of 1.1 and 145 for the new ones. A layout names the elements it is made of, and `add` writes their stylesheets and scripts with the section, in order.
- `## Look` in `LAZULI.md`: seven axes (shape, depth, type, density, motion, texture and ground) and twelve presets (Atelier, Ledger, Circuit, Tactile, Brut, Swiss, Press, Lumen, Studio, Signal, Kinetic and Garden), plus Classic. A preset line may be followed by an axis line that changes one axis. The values live as data in `components/look/axes.yaml` and `components/look/presets.yaml`, each number a rule measures with its source. The `type` axis never picks a font: fonts stay in `## Brand`.
- The motion runtime, `components/runtime/lazuli-motion.js`, with no dependencies, as an ES module that also sets `window.lazuliMotion` and as a classic script. Its timing comes from the duration, easing and stagger tokens of the look. Under reduced motion, or with the `still` motion value, nothing moves beyond a short fade. `add` writes it next to an element that moves, and `--inline` embeds the classic script.
- A section may ship a small script of its own: `script: true` in `piece.yaml` and `<section>.js` beside it, which works with no motion. A layout may leave it out with `script: false`. `booking` uses one to keep its summary true to the form, and `event` to keep its line of time left true on the visitor's clock; with no script, each still says what its markup holds, which stays true. `add` writes the section script after the motion runtime and the element scripts.
- Twelve recipes in `components/recipes`, one for each kind of site: clinic, course, developer tool, editorial, event, local service, nonprofit, portfolio, restaurant, software as a service, single product and studio. A recipe lists the sections a page of that kind usually needs, in order, and which are optional; it never fixes a layout or a look. `lazuli add --list` shows them.
- `show-catalog`: Writes a local page with every element and section in the project's look, to choose from.
- `suggest-look`: Proposes three looks for the project, each far from your 5 most recent other projects and in a type the Brand fonts carry, with the seed that repeats them. `--recipe <id>` also gives one layout for each section of that recipe, far from the project's earlier pages. `add` with no `## Look` takes the first look in delegate mode and lists the three in director mode, naming the seed in both.
- `set-history`: Turns the history of page fingerprints on or off.
- `forget-history`: Empties the history of page fingerprints.
- Rules UV1 to UV4 in the UI area, hints against sameness: a page close to one of your 5 most recent projects, two pages of a project with the same sequence of section layouts or one layout twice in a row, a stack of three or more cliché markers, and a frozen look (one radius, hairline borders with no shadow, one font and only neutral grays). Hypotheses H16 to H20.
- The history behind those hints. Each `check-design` run in which the ui area runs, on a local file or the Target of a goal, keeps a short fingerprint of the page (any other URL is noted as not recorded): the seven look values, the order of the section layouts, the elements and forms in use, the display and text fonts the browser drew, the hue band of the Brand action color and the opening section's layout, never the page's text, images or screenshots. The project keeps the newest of each page in `.lazuli/fingerprints.jsonl`; you keep the newest of each of your last 50 projects in `~/.lazuli/history.jsonl`, with the project folder stored only as a one-way hash, never its path or name. Nothing leaves your computer. To turn it off, write `- history: off` under `## Look` for one project, or run `lazuli set-history off` for every project; `lazuli forget-history` empties the history.
- `render-options` also writes `index.html` in the options folder: one card per option with its thumbnails, file name and measures, a link to the option, a dark thumbnail of the same file rendered in the dark scheme (or "same in dark" when it does not change), and the check-design summary and date of `reports/<name>.json` when that report is on the option file. An option file named `index.html` is refused, by `render-options` and by `compare-designs --options`. Links are relative, so the page opens from disk and after the folder is moved. `--embed` puts the pictures inside the page so the one file can be sent. Its look lives in one file, `src/report/sheet-theme.css`, with light and dark.
- A `- Font:` line in `## Brand` may end in (code): the font of code, read as the `--lz-font-code` token. Without one, code shows in the system's monospace face (`ui-monospace`), else the browser's.
- An expected hint of an element, section or layout may carry `widths`, so it covers its rule only at the widths where its reason is true.

### Changed

- A project made with Lazuli 1.1 keeps its look. With no `## Look`, `add` reads a project that holds a 1.1 section (on a goal's Target page, in an HTML page at the project root or in the `--into` folder, or in the `lazuli/` folder it wrote) as made with 1.1, writes `- preset: Classic` under `## Look` and keeps that look until the project chooses another. With Classic, the six sections of 1.1 look as they did in 1.1.
- `add` puts elements as well as sections into the project, and writes the look tokens of `## Look` into `lazuli/tokens.css` beside the Brand tokens. `--look Studio` or `--look shape=pill,ground=dark` sets the look: it writes `## Look` when that is empty, and over a `## Look` already written it changes only what it names, keeps every other line and says what changed. `add --list` shows the elements by family, the sections with their layouts and the variants each layout takes, and the recipes; `--list --json` gives each layout as `{ id, variants }`.
- How `check-design` reads the rhythm of a page (UR4 to UR6): side-by-side columns that share rows are one beat, not one beat each. UR6 now places the climax at the largest type itself, the middle of its first block, not at the section that holds it; when the page has as many sections as the map has beats, each section is a beat, and the hint comes when the largest type is not in the climax beat.
- UG2 reads the sections of a page as the rhythm rules do: side-by-side columns that share rows are one section, a child set to `display: contents` is read through to its own children, a fixed child is no section, and an absolute child is no section unless every child is, a sticky child beside no sibling in the flow is no section, and a main is read through the div wrappers around and inside it, for UG2, UR4 and UR5 alike.
- Form fields, dialogs, menus, tabs and tables now come from the kit's own elements first. The libraries procedure is for what the kit does not hold, such as a data grid, a rich text editor or a map.

### Fixed

- The overlap reading of the extreme content checks (CR7 to CR11) no longer counts text that a hidden, clipping or scrolling box does not paint.
- A sticky box that sits alone in a wrapper beside the content, such as an aside holding a sticky nav, is read as part of its section, as a sticky column is, not as a bar pinned over the page.
- MR5 reads an entrance on split words that a script unwraps after they rise on their nearest ancestor still in the page, so the entrance is counted.
- AP6 reads a photo with an empty alt inside a wrapper that has `role="img"` and a name as the named image, not as a decorative one; an image inside `aria-hidden` stays decorative.
- TR1 counts a smaller glyph set lower in its line, such as a citation numeral, as part of that line, so it no longer reads as a line of its own.
- CR3 reads an input button's value as its shown text, and leaves out a control that shows no text of its own (named only by `aria-label`, an image's alt text or a title).
- XR2 accepts `autocomplete="username"` on an email field, the token an email address takes when it is the account login.
- RV2 reads text that runs past a scrolling or clipping box on that box's ground, not on the page beside it.
- A link whose underline is drawn as a background image is read as a link, not as a button.
- A `- Color:` line in `## Brand` with a note after the hex, such as `- Color: action #23399A (buttons)`, reads the hex and leaves the note out.

## 1.1.1

### Fixed

- Before measuring, the page must stay still at the top for half a second, not 80 ms, and is checked again at the end of the open. A page that moves once more a while after the scroll that loads lazy content (seen on macOS) is brought back to the top before it is read, or the reading says it was not.
- Opening a page that scrolls, and each motion recording that takes a snapshot or reads gradients, now waits at least half a second at the top. This costs time only; readings do not change.

## 1.1.0

### Added

- `add`: Puts one of six composition pieces into the project: hero, proof, offer, cta, testimonial or gallery, each with break variants and shown in the README. Its colors and fonts are read from `## Brand`, in light, and in dark too when `## Brand` has dark colors. Run `lazuli add` with `--list` to see them.
- Font roles in `## Brand`: a `- Font:` line may end in (display) or (text) to say which role the typeface plays.
- `## Libraries` in `LAZULI.md` logs the libraries a project chose, and a license policy says which licenses are allowed, warned or blocked.
- `## References` and `## Moodboard` in `LAZULI.md` hold the visual references a project leans on, with a gallery policy that says how far an agent may read each design gallery.
- Options can lean on a reference, and the options sheet shows each option's structure distance from it.
- `components`: Starts a page section from one of Lazuli's pieces and carries it through the same checks, with a break variant applied only when its measured check passes.
- `check-licenses`: Reads the license of each package the project declares in `package.json`, from `node_modules`, and of each library logged in `## Libraries`, and prints it as allowed, warned, blocked or unknown by the license policy. Exit 1 while a package is blocked or unknown without an `unblocked` entry and a reason. The libraries procedure tells your agent how to propose a library for a form, dialog or menu and log it.
- `record-library`: Writes or updates one entry of the `## Libraries` log in `LAZULI.md`. It reads the license with the license policy (`policy/licenses.yaml`, or `.lazuli/policy/licenses.yaml` in the project), refuses `approved` for a blocked license, prints the warning for a warned one, and prints the `record-decision` command that logs the choice.
- `measure-reference`: Reads a visual reference once and keeps a link and numbers, never an image. A page (a URL or an HTML file) is opened read-only under the same navigation guard as `map-page`, and its palette, type families and sizes, scale contrast, focal point, empty space, section pace and weight order are written to `.lazuli/references/<name>.json`. An image of the folder named under `## Moodboard` gives its palette and aspect only and is never copied; a moodboard inside the project gets a `.gitignore` holding `*`, once. It writes or updates one entry under `## References`; `--kind site|gallery` says what is measured, and `gallery` marks a site found through a design gallery, whose own pages are never measured. `policy/galleries.yaml` says how far an agent may read each design gallery, with the page and date each fact was read on.
- Three new procedures: components, libraries and references.

### Changed

- A `- Font:` line that ends in a parenthesis other than (display) or (text) is now named as a problem and read without the role.

### Fixed

- `lazuli doctor` finds an install made with `--target` or as a plugin, and runs when playwright-core is missing.
- A test no longer hangs on macOS when the second local address cannot be bound.
- A CI test job stops at its time limit (40 minutes, 80 on macOS).
- A page reached through a linked path and through its real path is one page (on macOS, `/var` and `/private/var`; a symlink or a Windows junction elsewhere), so a review recorded from one is found from the other. Records kept under the key of the path as written, as earlier versions kept them, are still read when the project is opened through the same path as when they were made.
- Before measuring, the page is scrolled no further than its end and is read only once it rests at the top, so an elastic bounce (macOS) or a page that scrolls itself smoothly no longer leaves it a few pixels down.
- The motion recorder's scroll no longer pushes past the end of the page, where macOS answers with a bounce the page never made.
- Chrome or Edge now starts without the GPU, so every machine draws pages through one path, in software. On a macOS runner, two runs on one page read a gradient's steps and a symbol's edge contrast differently, and those readings matched the values a GPU-drawn page gives. On a machine that drew with its GPU, readings can change, gradient steps and symbol edge contrast among them, and a finding near a cutoff can change level. A page that draws with WebGL or WebGPU now renders in software.

## 1.0.5

### Added

- `doctor`: Check that the kit can run here (Node, playwright-core, Chrome or Edge, the Claude Code install) and say how to fix what is missing. Option: --json.
- `doctor` prints one line per check, ok or missing, with a one-line fix for each missing item, and exits 0 when everything the kit needs is in place and 1 otherwise. It also says whether the current folder has a `LAZULI.md`, for information only. It writes no file and makes no network call.
- The README opens with a banner, badges, a `check-design` capture sized to read on a phone and a quick start.

### Fixed

- Two tests failed on a slow or busy machine while passing alone: the canvas round test now reads the order of its captures instead of the clock, and the piece tests allow a longer safety limit while the limit itself is still tested. No change to the kit, its rules or its cutoffs.
- CI runs on macOS as well as Windows and Linux, with the current major versions of the checkout and setup-node actions.

## 1.0.4

### Fixed

- The test suite passes on Linux as well as Windows. Five tests depended on system font metrics, text antialiasing or a Windows-style file URL; their fixtures now pin the sizes they measure. No change to the kit, its rules or its cutoffs.

## 1.0.3

### Added

- Break status `superseded`: `record-break --status superseded` marks a break whose piece or break no longer exists as written; nothing is claimed about its effect. `draft-memo` and the review packet leave superseded breaks out, and `LAZULI.md` reports a live break whose piece matches no goal.
- GR10: when the first view holds no Brand color, the hint names colors of a Brand color's hue at another lightness or chroma. The cutoffs are `maxHueDeg` 30 and `minChroma` 10, both hypotheses.

### Fixed

- `check-design` reads a file covered by an options goal by its data-block marks, as `render-options` does, and says so in a note. The options sheet names the UR3 pair it compared.
- UR5 gives no finding on a file covered only by an options goal with no Rhythm line, and a note says why.
- A declared UC1 bleed is read on any text past the edge at rest, decorative (`aria-hidden`) text included. A page with no such text, or a page that scrolls sideways at rest, says so.
- CR14 names each recolored image by its alt text or file name, and reads filters at any nesting.
- `check-design --out` writes the text report to a `.txt` name.
- `compare-designs` and `render-options` call the distance a structure distance, list options from low to high, and say it does not read color, typefaces, images or texture.
- An unapplied break on a move is matched by its piece, and says when the move is not on the page.

## 1.0.2

### Added

- An options goal in `LAZULI.md` can take a file glob as its Target, so one goal covers a folder of options. Breaks and decisions can name one file of the folder with a Target. A glob that matches no file is ignored, and a glob is never read as a screen by `--site`, the post-edit hook or the gate.
- Declared moves: a rule lists in `declared_by` the moves that can explain its finding. A move is declared for a piece with `record-decision --rule "<move> followed"` or broken, or with a break on the move, and the hint becomes level `declared` only where the move is measured, with the original message kept as the first evidence line. An option where the move is not measured keeps its hint and says so.
- UC9: two blocks in deliberate tension, read by UR3. It holds when the two largest blocks of the first view lead the third at the UR3 cutoff; with only two blocks it does not hold, and the UR3 hint stays.
- GR10: the first view shows a Brand color.
- CR14: proof images keep the look of the original, and large images that were recolored are named.
- `--height <px>` on `check-design` and `render-options` (100 to 10000, 900 by default; not with `--asset`). Anything else exits 2 with a usage message. Earlier widths in `options.json` are kept only when read at the same height; an `options.json` from 1.0.1 counts as 900, and a dropped width is said.
- `--screens <n>` on `render-options`: the thumbnail on the options sheet shows the first n screens, and says so. Measures read the first view.
- `compare-designs --options <folder>` places a folder of options from near to far, read at 1440 by default and at the `--height` you give.
- `render-options --baseline <url-or-path>` adds each option's distance from a page, read at the same height as the options.

### Fixed

- CR7 and CR8 group longer-text cases by element, and a declared UC1 bleed is named, not counted as an accident. A word past the edge bleeds at rest only where the page does not scroll sideways. On a page that hides its sideways overflow they say how much text runs past the clipped right edge, not that the page scrolls sideways.
- TR2 checks display type (the WCAG large scale) for the upper bound only.
- RV2 says when failing text is hidden from assistive technology.
- MR3 skips scroll-linked animations, and MR1 and MR2 no longer count them as a transition that finishes in time. The motion scroll step is one wheel of the page's viewport height.
- `set-goals` logs a goal change with `record-decision --rule none`.

## 1.0.1

### Fixed

- Long pages are captured, checked for text contrast and read for rhythm to the end, in tiles, instead of stopping at 10000 px. Color area is still read on the first view.
- ES5 judges only text marked or worded as a warning.
- The guessed main action skips sticky bars, states its place in the first view and notes when it changes between widths.
- TR1 skips captions.
- UG2 is judged from tablet width (768 px) up.
- UR5 ignores differences below the measuring grid.
- Data-block marks switch the measurer to option mode only under render-options, and check-design notes leftover marks.
- Options use a phone canvas when the audience is on a phone, and render-options keeps the widths of earlier runs.

### Added

- AP5: sideways scroll at any checked width, as a hint.
- AP6: large images that are all marked decorative, as a hint.
- CR13: every number, scarcity line and claim shows its source.
- `--help` on every command, the agent procedures listed apart from the commands, `start-project --mode` and `check-design --out`. `start-project` now refuses unknown arguments.
- `record-decision` accepts `accepted` and `none`, and `record-break` takes a list of rules and names the rules that share a finding.
- `capture` prints the first look and the review order, and a review recorded as pending keeps the `check-goals` gate closed.

### Install

- The kit installs from npm as `@uselazuli/cli`: `npm i -g @uselazuli/cli`, then `lazuli install`. The package carries only the kit's runtime folders.
- `install` refuses to run from the npx cache, which npm can clear at any time, and says how to install for good.

## 1.0.0

Lazuli 1.0.0 is a design kit for AI agents across nine areas. Every rule that uses a number says whether it is a norm or a hypothesis, and the blind test protocol is published with fixed briefs and a criteria template.

### Areas

- **Color**: Palette by intent, review on the rendered screen, culture and sector, states and signals.
- **Typography**: Choosing and pairing type, and reviewing it on the rendered page.
- **Accessibility**: WCAG 2.2 checks that run with every other area.
- **UI**: Pages composed as a whole (moves, grid, scroll as a sequence) and components with every state, looking the same on every screen.
- **UX**: Flows that cut the steps nobody needs and keep one moment worth remembering, forms that ask little and recover from errors, checked by a simulated task with the audience profile.
- **Graphic design**: A symbol with an idea only this brand could have, read from large down to 16 px on light and dark, and derived pieces that take every color, font and symbol from the Brand tokens.
- **Motion**: Microinteractions and transitions recorded frame by frame: durations, curves, jumps, long frames, bands, flashes, time to settle and reduced motion, measured, never described.
- **Content**: Interface text and voice: generic or long labels, error message parts, one term per thing across screens, and what breaks with longer, Portuguese, empty, single and hundreds of items.
- **Data**: Charts and dashboards whose message shows at first look: bars from zero, readable labels, series named at the data, few colors, and colors that stay apart for color vision deficiencies.

### Commands

- `start-project`: Creates LAZULI.md for the project, where goals, mode and breaks are recorded.
- `set-goals`: Writes what each piece must make people understand, feel and do.
- `show-options`: Shows 6 to 9 measured alternatives as thumbnails to choose from.
- `create`: Makes the piece you ask for, in any area.
- `improve`: Makes something that already exists better while keeping its identity.
- `check-design`: Measures a page against the kit's measurable rules (URL or HTML file) and reports findings by rule.
- `break-a-rule`: Records a deliberate rule break with the effect you expect and the check planned for it.
- `review-design`: A reviewer who did not take part in the work gives a verdict: redo, fix or approve.
- `remember-this`: Turns a correction into a rule with a condition and a test.
- `explain-decisions`: Writes the memo that explains each decision to the client.

### Agent helpers

- `list-rules`: Lists the rules (kit and learned) for a moment or an area, as text or JSON.
- `record-break`: Writes or updates one entry of the Breaks log in LAZULI.md.
- `record-decision`: Writes or updates one entry of the Decisions log in LAZULI.md.
- `capture`: Screenshots a page and writes a blind first-look prompt and a reviewer packet under .lazuli/captures.
- `record-first-look`: Stores the blind first-look answers for a capture after checking every width is answered.
- `record-review`: Stores a reviewer verdict for a capture after checking it judges every goal of the page.
- `check-goals`: Reports each goal's recorded check (met, partly, missed, stale or not checked) and whether the gate passes.
- `draft-memo`: Gathers decisions, breaks, first looks and verdicts per goal into a draft for explain-decisions, and lists the gaps.
- `render-options`: Renders 6 to 9 option HTML files, measures each and writes one contact sheet per width, with no ranking.
- `compare-designs`: Reports the structural distance of a page from a baseline made without the kit, per width, with no verdict (hypothesis H1).
- `map-page`: Maps one step of a simulated task, read only: screenshots and a numbered list of what can be used, stopping at forms and checkout off local targets.
- `record-task`: Stores the tester's answer for the last mapped step of a simulated task and prints the next step, or closes the task with counts.

### Setup

- `install`: Copy the Lazuli skills into your agent (default ~/.claude/skills). Options: --target <dir>, --agents-target <dir>.
- `install-hooks`: Add the opt-in Claude Code hooks to .claude/settings.local.json. Options: --project <dir>, --remove.

### Not in this version

- `ask-the-jury` (Jury) and Studio: planned paid features.
- Production data: nothing here reports results from real products. The results of the blind test will be published separately, losses included.

### Known limits

- Motion is recorded at the first width of the run only.
- The post-edit hook leaves motion and content out, because a motion recording and the extreme content cases take too long for a hook. Run `check-design <target> --area motion` after motion work and `check-design <target> --area content` after writing copy.
- A simulated task is read only on any target that is not local: the CLI loads, scrolls and moves the pointer, and never types, selects or submits.
- Effects on people are judged by reviewers or tests with people, never by the CLI. A measurement is a hint, and a hypothesis is shown as a hint, never as a failure.

## 0.1.0 (not published)

The color pilot.

- Color rules and the color and visual weight measurers.
- `check-design`, which measures a page against the measurable rules.
- `start-project`, which creates `LAZULI.md` for the project.
- `install`, which puts the skills where your agent reads them.
