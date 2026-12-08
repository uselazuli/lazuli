<p align="center"><img src="https://raw.githubusercontent.com/uselazuli/lazuli/main/docs/assets/readme/banner.jpg" alt="Lazuli, open design skills for AI agents. The design skills toolkit for AI agents: turn design knowledge into rules agents can follow, check and, when it makes sense, break on purpose. A lapis lazuli stone with a gold facet, among sketches of interface screens, a node graph and a chart." width="100%"></p>

<p align="center"><a href="https://www.npmjs.com/package/@uselazuli/cli"><img src="https://img.shields.io/npm/v/@uselazuli/cli?style=flat&color=23399A&label=npm" alt="npm version"></a> <a href="https://github.com/uselazuli/lazuli/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/uselazuli/lazuli/test.yml?branch=main&style=flat&label=test" alt="test workflow status"></a> <a href="https://github.com/uselazuli/lazuli/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-23399A?style=flat" alt="license MIT"></a> <a href="https://www.npmjs.com/package/@uselazuli/cli"><img src="https://img.shields.io/node/v/@uselazuli/cli?style=flat&color=23399A&label=node" alt="node version"></a> <img src="https://img.shields.io/badge/runs_locally-no_account-8A6516?style=flat" alt="runs locally, no account"></p>
<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/uselazuli/lazuli/main/docs/assets/readme/pieces-dark.png"><img src="https://raw.githubusercontent.com/uselazuli/lazuli/main/docs/assets/readme/pieces-light.png" alt="A contact sheet of the six composition pieces, hero, proof, offer, cta, testimonial and gallery, each cropped from a test page at 1440 px wide, the proof cells on the band that holds the pictures, with its variants that break one rule on purpose: hero-bleed breaks UC1, hero-standoff breaks UR3, proof-duotone breaks CR14, offer-equals breaks RV9, cta-quiet breaks RV9, testimonial-punch breaks TR5 and gallery-wall breaks UR2." width="100%"></picture></p>

# Lazuli

A design kit for AI agents. Lazuli turns design knowledge into rules an agent can follow, check and, when it makes sense, break on purpose.

**Thesis: from defect to effect.** Most design checkers list defects. Lazuli treats every design choice as a hypothesis about the effect it causes on people, then measures what it can on the rendered screen and leaves the effect itself to a separate reviewer or a test with people.

**The golden facet: break a rule on purpose.** Knowing a rule is the easy part; knowing when to break it is the craft. Lazuli logs each break with the rule, the piece, the intended effect, declared before, and the check planned for it when the break is logged (a measurement, a separate reviewer or a test with people). A rule broken this way is a design decision. A rule broken by accident is a defect.

<p align="center"><img src="https://raw.githubusercontent.com/uselazuli/lazuli/main/docs/assets/readme/check-design.svg" alt="Terminal output of lazuli check-design on a test page: 5 fail, 9 hint, 22 pass. Each line names its rule, such as AO3 Targets are at least 24 px, and the hints carry their hypothesis label." width="530"><br><sub><code>check-design</code> on a test page from this repository: each finding names its rule, and a hint labeled as a hypothesis never counts as a failure.</sub></p>

Install it and run a first check. If something fails, run `lazuli doctor`: it checks Node, Chrome or Edge and the install, and says how to fix what is missing.

```
npm i -g @uselazuli/cli
lazuli install
lazuli check-design ./index.html
```

## Status

Version 1.2.0. Nine areas are available: color, typography, accessibility, UI, UX, graphic design, motion, content and data.

The kit holds its own components: 107 elements (buttons, fields, dialogs, menus, tabs, tables, loaders and more, in twelve families) and 39 sections with 195 layouts, all plain HTML, CSS and JavaScript that read every color, font, radius, shadow and duration from tokens, with every state and a reduced-motion version. Their look comes from `## Look` in `LAZULI.md`: seven axes (shape, depth, type, density, motion, texture and ground) or one of twelve presets, chosen per project, and `suggest-look` proposes looks far from your other projects. A project made with 1.1 keeps its look as `Classic` until it chooses another. Twelve recipes list the sections each kind of site usually needs. See [components](components/README.md).

Every rule that uses a number says where the number comes from: it is a norm (a standard such as WCAG) or a hypothesis, labeled with its id in that area's `HYPOTHESES.md`. A hypothesis is a claim to test with people, and the report shows it as a hint, never as a failure.

Nothing here claims that the kit improves your design: that is what the blind test is for, and its results will be published, losses included. Its protocol, fixed briefs and criteria template are in [docs/blind-test](docs/blind-test/README.md).

Everything in this repository runs on your machine, with no account and no usage limit. The skills run inside your own agent, and `check-design` drives the Chrome or Edge you already have. `ask-the-jury` (Jury) and Studio are planned paid features and are not part of v1.0.

## If you are a designer

Use **director** mode (the default in a new `LAZULI.md`): you decide, and the agent proposes and asks before applying anything that breaks a rule.

1. `/lazuli set-goals`: for each screen or piece, what people must understand, feel and do. Every effect is judged against a goal.
2. `/lazuli show-options`: 6 to 9 different compositions as measured thumbnails (scale, empty space, focal point), unranked. You choose before any final code.
3. `/lazuli create` for something new, or `/lazuli improve` for something that exists, keeping its identity elements as written decisions.
4. `/lazuli break-a-rule` when the design calls for it: the rule, the effect you intend, declared before, and the check planned for it when the break is logged. A break stays `trying` until a separate reviewer has seen it.
5. `/lazuli review-design`: a blind first look and a reviewer who did not take part in the work give a verdict (redo, fix or approve). `check-design` measures the page at the widths you name.
6. `/lazuli explain-decisions`: the memo for your client, one decision at a time, with the breaks and what the review found.

The rules speak design: hierarchy, grid, contrast, type pairing, rhythm, palette by intent. Each area page in [docs/areas](docs/areas/README.md) lists its rules, when to break each one and the effect the viewer gets.

## If you build software and are not a designer

Write `delegate` under `## Mode` in `LAZULI.md`. The agent then makes the design calls itself and explains each one in plain words. It applies a rule break only when the check for it passes, and lists every break at the end of its answer.

What you get on your side:

- `check-design <file-or-url>` opens the page in a real browser and reports what it found, rule by rule. Exit code 0 means no failures, 1 means at least one failure (or a required check that could not run), 2 means bad usage, a missing file or no browser. `--json` gives machine output for scripts and CI; `--out <file>` also writes the report to a file you name (the text report for a `.txt` name, JSON otherwise).
- The post-edit hook (`install-hooks`, opt-in) runs `check-design` after the agent edits an HTML or CSS file and hands it a short list of failures to fix, so problems are caught while the agent works.
- `check-goals` is the gate before delivery. It exits 0 only when every goal tied to a page was judged met and approved by a separate reviewer and no rule break on it is still being tried. In delegate mode the end-of-turn hook asks the agent, once, to close that gate before it finishes.

You do not need to know the design vocabulary. Write down what the page is for under `## Goals` (`/lazuli set-goals` asks the questions), and read the report as a list of things to fix, each with the reason.

## Install

```
npm i -g @uselazuli/cli
lazuli install
```

`install` copies the skills to `~/.claude/skills` (use `--target <dir>` for another folder). The rules go to `<target>/lazuli/rules`, the `LAZULI.md` template to `<target>/lazuli/templates`, and the absolute path of the kit to `<target>/lazuli/KIT_PATH`. `KIT_PATH` is the folder of the installed package, and your agent reads it to run `node "<KIT_PATH>/bin/lazuli.mjs" <command>`. After `npm update -g @uselazuli/cli`, run `lazuli install` again so the copied skills match. The three subagents (`agents/lazuli-first-look.md`, `agents/lazuli-design-reviewer.md` and `agents/lazuli-task-tester.md`, all read-only: their only tool is `Read`) go to the `agents` folder beside the skills folder (`~/.claude/agents` for the default target). With any other `--target` they stay in `<target>/lazuli/agents` and `install` prints where to move them, or pass `--agents-target <dir>` to put them elsewhere. `install` replaces only the `lazuli-*.md` files there and leaves your other agents alone. `install` refuses a target that is a symlink or junction, or that sits inside the kit. For a one-off check without installing, run `npx @uselazuli/cli check-design ./index.html`. `install` needs the global package: run from the npx cache, it stops and says so, because npm can clear that cache at any time.

From a checkout (for contributors):

```
git clone https://github.com/uselazuli/lazuli lazuli
cd lazuli
npm ci
node bin/lazuli.mjs install
```

Then `KIT_PATH` is your checkout, so keep it where it is (or run `install` again after moving it). You can also load this repository as a Claude Code plugin (`.claude-plugin/plugin.json`). Do not do both: installing the plugin and the copy loads every skill twice. The plugin loads `agents/` by itself, so the host may show the agents under the plugin's name; procedures ask for the `lazuli-first-look`, `lazuli-design-reviewer` and `lazuli-task-tester` agents whatever prefix it shows. `check-design` needs Google Chrome or Microsoft Edge installed. Node 22.1 or newer. `lazuli doctor` checks both, and the install, and prints a one-line fix for each thing missing (exit code 0 when everything is in place, 1 otherwise).

## Areas

<!-- areas:start -->
- **Color** (`color`): Palette by intent, review on the rendered screen, culture and sector, states and signals. [Rules and how it runs](docs/areas/color.md)
- **Typography** (`typography`): Choosing and pairing type, and reviewing it on the rendered page. [Rules and how it runs](docs/areas/typography.md)
- **Accessibility** (`accessibility`): WCAG 2.2 checks that run with every other area. [Rules and how it runs](docs/areas/accessibility.md)
- **UI** (`ui`): Pages composed as a whole (moves, grid, scroll as a sequence) and components with every state, looking the same on every screen. [Rules and how it runs](docs/areas/ui.md)
- **UX** (`ux`): Flows that cut the steps nobody needs and keep one moment worth remembering, forms that ask little and recover from errors, checked by a simulated task with the audience profile. [Rules and how it runs](docs/areas/ux.md)
- **Graphic design** (`graphic`): A symbol with an idea only this brand could have, read from large down to 16 px on light and dark, and derived pieces that take every color, font and symbol from the Brand tokens. [Rules and how it runs](docs/areas/graphic.md)
- **Motion** (`motion`): Microinteractions and transitions recorded frame by frame: durations, curves, jumps, long frames, bands, flashes, time to settle and reduced motion, measured, never described. [Rules and how it runs](docs/areas/motion.md)
- **Content** (`content`): Interface text and voice: generic or long labels, error message parts, one term per thing across screens, and what breaks with longer, Portuguese, empty, single and hundreds of items. [Rules and how it runs](docs/areas/content.md)
- **Data** (`data`): Charts and dashboards whose message shows at first look: bars from zero, readable labels, series named at the data, few colors, and colors that stay apart for color vision deficiencies. [Rules and how it runs](docs/areas/data.md)

All areas: [docs/areas](docs/areas/README.md).
<!-- areas:end -->

## Commands

| Command | What it does |
| --- | --- |
| `/lazuli start-project` | Creates `LAZULI.md` in the project folder (never overwrites). Your agent reads it before design work. `--mode director` or `--mode delegate` sets the mode. |
| `/lazuli set-goals` | Your agent asks what each screen must make people understand, feel and do, and, for a page that scrolls, its rhythm map (with a second map for narrow screens when a band stacks there), and writes it under `## Goals`. |
| `check-design` | Measures a page in a real browser and reports findings by area and rule. It also shows each goal of that page with the check recorded for it (see below). |
| `add` | Puts one of Lazuli's elements or sections into the project with the Brand and Look tokens resolved: `lazuli add <element\|section>` writes `lazuli/tokens.css` (light, and dark when `## Brand` has dark colors, and the look of `## Look`) and `lazuli/<id>.css`, plus `lazuli/<id>.js` and `lazuli/lazuli-motion.js` for an element that moves, `lazuli/<id>.js` for a section with a script of its own (`booking`, `event`), and the CSS and script of the elements it uses (a field's `field-message`, the elements of a section's layout), and prints the markup to paste with the stylesheets to link and the scripts to load, each in order. `--form <name>` picks an element's form and `--layout <name>` a section's layout, `--variant <id>` adds a break variant and prints the `record-break` command for it, `--look Studio` or `--look shape=pill,ground=dark` sets the look and writes it under `## Look`, `--ground dark` (or light, tinted, contrast) puts this one section on its own ground, such as a dark band on a light page, marking it `data-lz-ground` and adding that ground to `tokens.css`, `--inline` prints one self-contained block (an element with its script and the motion runtime, so it works opened from disk), `--map action=lapis` names the Brand color for a role, and `--list` shows the elements by family, the sections with their layouts and the variants each layout takes, and the recipes (`--list --json` gives each layout as `{ id, variants }`). With no `## Look`, a project made with Lazuli 1.1 keeps the Classic look; any other project gets the first look `suggest-look` proposes in delegate mode, and in director mode add prints its three looks to choose from and writes nothing. A file edited by hand is never replaced without `--force`. There are 107 elements in twelve families and 39 sections, from the opening (`hero`) and the call to action (`cta`) to `faq`, `booking` and `footer`; each section names the effect it aims for as a hypothesis ([components](components/README.md)). `/lazuli components` tells your agent when to use one, to fill every slot with real copy and to carry the section through the same checks; a piece variant is a break like any other, applied alone in delegate mode only when its measured check passes. |
| `show-catalog` | Writes `.lazuli/catalog/index.html` (`--out <dir>` for another folder): one local page with every element and section in the project's look, from `## Brand` and `## Look`, each filled with sample copy and shown in every form or layout with the `add` command under it. With no `## Look` it shows the look `add` would choose and leaves `LAZULI.md` unchanged. The page opens from disk and loads nothing from the network. With `--recipe <id>` it writes `.lazuli/catalog/recipe-<id>/index.html` instead: the recipe as one page, its sections in the recipe's order, each in its default layout (the first layout the section lists, the one `add` places with no `--layout`), the optional ones marked, with the `add` command of each section. The page tells of one invented business of the recipe's kind, in words and drawings of its own. |
| `suggest-look` | Proposes three looks for the project, each far from your 5 most recent other projects in the history below and in a type the Brand fonts carry, and prints the seed (`--seed <n>` gives the same three again). `--recipe <id>` also gives one layout for each section of that recipe, far from the project's earlier pages. It writes no file: `add --look` sets the look you choose. |
| `set-history`, `forget-history` | `set-history off` stops the history of pages below for every project and `set-history on` starts it again; `forget-history` empties it. |
| `check-licenses` | Reads the license of each package in `package.json` from its folder under `node_modules`, and of each library logged in `## Libraries`, and prints one line per package: allowed, warned with the warning, blocked or unknown, by the license policy (`policy/licenses.yaml`, or `.lazuli/policy/licenses.yaml` in the project), which it names. It reports a license in `LAZULI.md` that disagrees with the installed package. It exits 1 while a package is blocked or unknown, unless the person unblocked it with `record-library --status unblocked` and a reason. `--json` for a machine reading. It reads files only. Your agent chooses those libraries with its libraries procedure: two or three proposed, each license read at its repository, and in delegate mode never a blocked or unknown one. |
| References (`procedures/references.md`) | Your agent gathers the sites and images the project leans on. `measure-reference` keeps a link and numbers, never an image, under `## References`; an image in the folder named under `## Moodboard` gives its palette and aspect. An option that leans on a reference says so in a `Leans on:` line, and `policy/galleries.yaml` says how far an agent may read each design gallery. |
| Libraries (`procedures/libraries.md`) | For what the kit does not hold (a data grid, a rich text editor, a map), your agent proposes an outside library, reads its license and logs the choice with `record-library` under `## Libraries`. `check-licenses` reads each license with the license policy (`policy/licenses.yaml`, or your own in `.lazuli/policy/licenses.yaml`). |
| `/lazuli break-a-rule` | Your agent records a conscious exception under `## Breaks`: the rule, the intended effect and the check planned for it when the break is logged. |
| `/lazuli show-options` | Your agent writes 6 to 9 different compositions, renders them as thumbnails with their measures (scale, empty space, focal point) and a choice is made before any final code: you choose in director mode, your agent chooses and explains in delegate mode. In director mode the options open in a page on your own computer, in Lazuli's own look: Send, and every option as a small frame at 1440, 768 or 390 px, light or dark. Pick one, star it or compare two side by side, or open an option in full to set it aside, comment, pin a comment to a spot on the frame (click it, or move the mark with the arrow keys and press Enter), ask for a variation or choose sections to combine. Your agent waits for what you send, reads it as JSON and records it under `## Decisions` in `LAZULI.md`; nothing the page shows is written into your project, and where no page can be opened you get the static sheet. Nothing is ranked, and the options are never delivered. |
| `/lazuli create` | Your agent makes the piece: idea, 6 to 9 measured compositions to choose from, the rules of the moment, decisions logged, `check-design` at three widths, a review. |
| `/lazuli improve` | Same, for something that exists: a baseline first, the identity elements to keep written as decisions, and a review against the baseline. |
| `/lazuli review-design` | A blind first look and a separate reviewer (two read-only subagents) give a verdict: redo, fix or approve. Stored with `record-first-look` and `record-review`. |
| `/lazuli remember-this` | Turns a correction into a rule in `.lazuli/rules/learned.yaml`, with a condition and a test. |
| `/lazuli explain-decisions` | Runs `draft-memo`, then writes `DECISIONS.md` for the client and updates `DESIGN.md`. |

Agent helpers, which the procedures above call through the CLI (they are not slash commands): `list-rules`, `record-break`, `record-decision`, `record-library`, `capture` (`--wait` opens the same page for one captured page, where you star it, comment, pin and ask for a change before you send), `record-first-look`, `record-review`, `check-goals`, `draft-memo`, `render-options` (`--height` sets the viewport height, `--screens` shows the first screens of each option on the sheet, `--baseline` adds each option's structure distance from a page; `--wait` serves the options page on 127.0.0.1 and prints your decision, `--no-open` prints its address instead of opening it, `--timeout <minutes>` ends the wait, 30 by default), `compare-designs` (`--options <folder>` lists a folder of options by structure distance, low to high; it reads layout structure only, not color, typefaces, images or texture), `map-page`, `record-task` and `measure-reference`. Run `lazuli --help` for what each one does, or `lazuli <command> --help` for one command's options (from a checkout, `node bin/lazuli.mjs <command> --help`).

Examples:
```
/lazuli start-project
/lazuli set-goals checkout page
node bin/lazuli.mjs check-design ./index.html
/lazuli break-a-rule hero
```

`check-design` accepts a file path or a URL (a bare `example.com` opens as https, `localhost:3000` as http), `--width 1440,390` to test several viewports, `--height 844` to read a phone's first view at that height (100 to 10000 px, 900 by default; not with `--asset`), `--area color` to run only some areas (a comma list; an unknown name exits 2 and lists the known areas), and `--json` for machine output. More screens of the same product can follow the first target (`check-design ./index.html ./about.html ./pricing.html`), and `--site` adds the `Target` line of every page goal in `LAZULI.md` (a goal with a `Size:` line or a symbol or image Target is a piece, not a screen). Page findings stay for the first target; findings that compare the screens are marked "across N screens" in the same area block. `--site` with fewer than two distinct screens exits 2. Mark your main action with `data-primary`; without it the report names its guess as a guess. Exit code 0 means no failures, 1 means at least one failure or a norm that could not be checked because its measurer failed (the report names those norms), 2 means bad usage, a missing file or no browser. `start-project` also runs from a terminal (`node bin/lazuli.mjs start-project`). `set-goals`, `show-options`, `break-a-rule`, `create`, `improve`, `review-design`, `remember-this` and `explain-decisions` run inside your agent; from a terminal they print a pointer.

Your history of pages: each `check-design` run from the command line (or from the after-edit hook) in which the ui area runs (every run without `--area`, or one that names `ui`) on a local file or the Target of a goal in `LAZULI.md` keeps a short fingerprint of the page (any other URL is noted as not recorded) for rules UV1 to UV4, hints against sameness: the seven values under `## Look`, the order of the section layouts, the elements and forms in use, the display and text fonts the browser drew, the hue of the Brand action color and the opening section's layout, never the page's text, images or screenshots. The project keeps the newest line of each page, with the page's name, in `.lazuli/fingerprints.jsonl` (UV2 reads it to find two pages with the same sections in the same order). You keep the newest fingerprint of each of your last 50 projects in `history.jsonl` under `~/.lazuli` (or the folder named by `LAZULI_HOME`), each project stored as a one-way hash of its folder mixed with a random salt kept in `settings.json` on this computer (written the first time the history is recorded), never its path or name, with the date (UV1 compares each page with your 5 most recent other projects). Nothing leaves your computer, and both files are plain text you can read or delete. The history is on by default: `- history: off` under `## Look` turns it off for one project and `lazuli set-history off` for every project (`set-history on` starts it again; the setting is kept in `settings.json` next to the history); the project file is still written either way. `lazuli forget-history` empties your history and removes the salt; deleting `settings.json` alone leaves the older entries in the history as other projects. A repeat you want is recorded as a break like any other rule.

`check-design --asset <file-or-url>` checks one asset instead of a page. An SVG is a symbol; a PNG or ICO is a symbol, or a piece when it has sizes; an HTML file is a piece; a JPG or WebP is a rendered piece. A piece takes its canvas sizes from the `Size:` line of the goal whose `Target` is the asset, or from `--size 1200x630` (a comma list such as `16,32,180`); `--size` wins over `Size:`, and on a symbol it is ignored with a note. A URL whose path has no known extension is read by its content type. Only the asset measurers of that kind run, and the report shows only the areas with a rule they read unless `--area` names others; a page run never runs them and leaves out an area whose measured rules all read assets. A remote asset is fetched as bytes and never opened as a page, so nothing in it runs: redirects are followed for at most 5 hops and never to another scheme, from a public host to a private address (judged by the host name as written) or to a checkout page, and a file over 10 MB is refused. Each request asks for the first 10 MB only (a Range header), but a server may ignore that, so a large file may be downloaded before it is refused. An HTML piece is the one kind of asset opened as a page. Images the measurers render go to `.lazuli/assets/<key>/` and the report lists them under `Files written:`. An asset report reads `Asset:` and `Sizes:` where a page report reads `Target:` and `Widths:`, and a finding's `width`, in the text and in `--json`, is a size label such as `"1200x630"` or `"512 to 16"`, not a number. A piece with no size, another file type, a missing file or an asset that cannot be loaded exits 2 with a message; a page target, `--site` and `--width` do not combine with `--asset`.

## What the report shows

- **Counts are rules.** The top line counts rules, each at its worst level across widths (a rule that fails at 390 px and passes at 1440 px counts as one fail). It adds how many measurers failed, and says "Nothing was measured." when no rule was. Only the measurers that the selected rules use run.
- **By area.** One block per area, with how many of its rules `check-design` measures (the line reads "N of M rules measured here"). The others are checked by your agent or by people. An area with no measured rule says so instead of looking like a clean pass.
- **Your goals.** `LAZULI.md` can give a goal a `Target:` line with the page it applies to (a relative or absolute path, a `file://` URL, or a URL, with or without a trailing slash). The report lists the goals whose target is the page it checked. Next to each goal it prints the check recorded for it: `met`, `partly` or `missed` as a reviewer judged it, `stale` when the page changed after that review, `not-checked` when no review is recorded, and the review verdict. Lazuli does not judge an effect itself, so `met` means the named reviewer judged it met at the time of the capture, not that the effect is proven. `lazuli check-goals [<target>]` prints the same status for every goal with the open points and exits 0 only when every goal with a Target is met and approved and no break on it is still `trying`; in delegate mode that is the gate before delivery, in director mode it only informs you. A goal without a Target is listed as a note and never blocks. Freshness is tracked like this: for a file target, the page file and the local stylesheets, scripts and images it references directly (a `href` or `src` in the HTML, resolved next to the page; remote and root-relative ones are skipped, and `@import`, `srcset` and files that those load are not followed), plus the edits the agent hook recorded in `.lazuli/edits.json`; for a URL target, only those recorded edits. An unreadable `.lazuli/edits.json` makes every review stale. `check-goals` exits 1 when no goal has a Target, or when the target you name matches no goal.

  ```
  - Piece: checkout page
    - Target: ./checkout.html
    - Understand: what I pay and when
    - Feel: safe
    - Do: finish the payment
  ```
- **Your breaks.** A break is logged under `## Breaks` with `Rule`, `Piece`, `Effect`, `Check` and `Status` (`trying`, `kept`, `reverted` or `superseded`). When its `Piece` is a goal of the checked page, a fail or hint of that rule is reported as a `break` with the declared effect. A `reverted` or `superseded` break changes nothing; `superseded` retires a break whose piece or break no longer exists as written. `record-break` sets a break to `kept` only when a review of its piece is recorded on a capture taken after the break was last set, so the separate reviewer, not the builder, has seen the declared effect.
- **Norms are never waived.** A rule with `origin: norm` (a standard such as WCAG) keeps its fail even when a break is declared on it, and the report says the break was not applied.
- **Hypotheses are hints.** A finding from a hypothesis rule is at most a hint and carries a label such as `(hypothesis H1, color)`, the id in that area's `HYPOTHESES.md` and the area.

## How rules work

Rules live in `rules/<area>/*.yaml` (`.yml` also works), one folder per area. Rules are grouped by the moment they apply, and every area, with its rule counts, is listed in [docs/areas](docs/areas/README.md). An area folder holds:

- `_area.yaml`: the manifest. `area` (the folder name), `title`, `summary`, `order` (position in the report), `prefixes` (the rule id prefixes the area owns, for example `PA`, `RV`) and `skills` (the skill folders that carry its content). Loading fails with one clear message when a folder has no `_area.yaml`, a rule uses a prefix the area does not list, or two areas claim the same prefix.
- the rule files.
- `HYPOTHESES.md`: the hypotheses of that area (`color` has H1 onward), one row each with the candidate number and how to validate it.

Each rule has:

- `name`: a short human name for the rule. The report prints it next to the rule id.
- `moment`: when the rule applies. `create` while making the piece, `review` when judging it, `adapt` when fitting it to a culture, sector or audience, `signal` for states and signals such as error or success, `check` for norm checks that run with every area (such as accessibility).
- `rule` and `why`: what to do and the reason.
- `origin`: where it comes from. `source` is a cited source, `norm` is a standard such as WCAG, `hypothesis` is our own claim that is not verified yet.
- `source`: the citation.
- `when_to_break` and `break_effect`: when breaking it is reasonable, and the effect the viewer gets when you do.
- `test`: a pass or fail check.
- `example` and `counterexample`.
- `threshold` (only for measured rules): the cutoff the measurer compares against. Cutoffs live in rule data, never in code, and a hypothesis rule points to its ids in `HYPOTHESES.md`.
- `hypothesis_keys` (optional): on a rule that is not itself a hypothesis but carries hypothesis ids, the threshold keys that belong to the hypothesis. The area pages in `docs/areas` label those keys with the hypothesis ids and never show them as the norm's cutoff.

Rules marked `hypothesis` show up in reports as hints, never as failures, and are tracked in the area's `HYPOTHESES.md` (`rules/color/HYPOTHESES.md`).

No invented numbers. A threshold comes from a norm, or it is a hypothesis labeled with its id in the area's `HYPOTHESES.md`, so the number is visible as a claim to test with your real audience, never presented as fact.

Rules can also come from the project itself. `origin: project` is a rule the person stated in a correction, with the date and their words in `source`. These rules live in `.lazuli/rules/*.yaml` inside the project (flat folder, ids `LR1`, `LR2`, ...), load as the `project` area ("Learned rules") after the kit areas, and may fail like a norm. A broken file there is reported and skipped, never fatal.

`LAZULI_RULES_DIR` points the CLI at another rules folder. It is a debugging switch for people working on rules, not a setting for normal use.

## Hooks

Two Claude Code hooks are available. They are opt-in: nothing is added to any settings file until you run `install-hooks`, and the plugin ships no hooks of its own.

```
node bin/lazuli.mjs install-hooks            # this project
node bin/lazuli.mjs install-hooks --project <dir>
node bin/lazuli.mjs install-hooks --remove   # take them out again
```

- **After an edit** (`lazuli hook post-edit`, on `Edit` and `Write`): in a project with `LAZULI.md`, an edited `.html`, `.htm` or `.css` file runs `check-design` at 1440 px and gives the agent a short summary of the fails and the path of the full report. It checks every area except motion and content, your learned rules included: a motion recording takes from about 13 to more than 40 seconds a page, and the extreme content cases add a source open and six case pages per width, too long for the hook, so run `check-design <target> --area motion` yourself after motion work and `check-design <target> --area content` after writing copy. It reads charts with the data area but writes no chart sheet into the project; chart sheets come only from a `check-design` run that includes the data area. An HTML edit checks that page; a CSS edit checks the goal targets that are local files or `localhost` URLs (at most three). When a goal has a URL Target, `.jsx`, `.tsx`, `.vue`, `.svelte`, `.astro`, `.scss`, `.sass` and `.less` edits are checked the same way as CSS. Other files are ignored. The check stops after 150 seconds for all targets of one edit; if it cannot run (no browser, a page that hangs, a missing file) you see a message and the edit is not blocked. Each check also keeps a copy of its report in `.lazuli/reports/hook-<n>.json` (n is the target's place in that edit; the next edit replaces them), and the summary names that copy. Every watched edit is noted in `.lazuli/edits.json`, which tells the effect gate a review is older than the last edit.
- **At the end of a turn** (`lazuli hook stop`): when this session edited a design file, it reads the effect gate (the same recorded checks `check-goals` reads; it never measures or judges). In director mode an open gate is a message to you, and you decide whether to deliver. In delegate mode it asks the agent once to record the checks, and to review the breaks with review-design or revert them, before finishing; it never asks twice in a row, and a session that edited no design file is never stopped.

`install-hooks` writes `.claude/settings.local.json` in the project and keeps every other setting and hook in it. The entries hold absolute paths for this machine: the Node program that ran `install-hooks`, this checkout's `bin/lazuli.mjs` and the project folder (so the hooks find `LAZULI.md` when the agent works from a subfolder). Run `install-hooks` again after moving the checkout or the project, or switching Node versions (with a version manager the Node path changes). An invalid settings file is left untouched and the command exits 2.

## Blind first look and the reviewer

`review-design` asks a fresh subagent to describe the screenshots without knowing the brief. To keep that blind, `capture` writes the first-look screenshots and their prompt to the system temp folder (a folder named `lz-<token>`; when the system temp folder sits inside the project it is `~/.lazuli-tmp/lz-<token>` instead), not into the project, and prints the prompt's path in its order of next steps. `record-first-look` removes that folder once the answers are stored, so a first look cannot be redone without a new `capture`. The reviewer gets only the packet named in step 3 of that order (`review.md` in the capture folder), which lists the full-page captures kept under `.lazuli/captures/`, and its only tool is `Read`. Both agents are read-only by construction: they have no tool to edit anything. The host may give every subagent the project's instructions (such as CLAUDE.md), its memory and recent commit messages, which Lazuli does not control; the first-look prompt itself carries no brief, so keep the goals, the idea and the decisions out of those, or the first look is not blind.

## Tests

```
npm ci
npm test
npm run smoke
```

`npm run smoke` loads real public sites in a browser (read-only) and checks the shape of the report. It needs a network connection and Chrome or Edge, and is not part of `npm test`. The sites are not in the repository: copy `scripts/smoke.example.json` to `.local/smoke.json` (ignored by git) and list sites you may load read-only. Without that file the smoke exits 2 and says so. Its log names each site by its label (`test site A`, `test site B`), never by its host.

The browser tests skip with a clear message when no Chrome or Edge is found. `tests/routing.test.mjs` is an offline check, with its cases in `tests/routing/<area>.json` and `tests/routing/none.json` (prompts no skill should match), that each skill description matches the prompts it should handle and ignores unrelated ones; it does not predict what a model will do. `evals/behavior/` is a manual harness that compares agent answers with and without the skills. It calls the model, so it is not part of `npm test`. See `evals/behavior/README.md`.

## Changelog

See [`CHANGELOG.md`](CHANGELOG.md).

## License

MIT. See `LICENSE`.
