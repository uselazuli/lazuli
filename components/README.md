# Components

Lazuli's components come in two sizes. An **element** is a small component: a button, a field, a dialog, a tab list, a loader. A **section** is a band of a page that holds a design decision a landing page cannot avoid: what leads the first view, what proves a claim, what is offered, what is asked. Both are plain HTML and CSS, with vanilla JavaScript only where an element needs behavior, and both read every color, font, radius, shadow and duration from the `--lz-*` tokens, so they work in any site, a single-file HTML page included.

Elements are where states, motion and look decisions live, and they are measured like sections. Each one covers the states that apply to it (hover, focus, pressed, disabled, loading, invalid, open and the rest), moves only through the motion runtime and has a reduced-motion version, and passes `check-design` like a section does.

`lazuli add <element|section>` puts one into the project with the tokens resolved, `lazuli add --list` lists them, and `lazuli show-catalog` writes a local page with every element and section in the project's look, to choose from.

## Three kinds of difference

| Kind | What changes | Who picks | Recorded as |
|---|---|---|---|
| **Look** (axes and presets) | appearance: corners, depth, type voice, density, motion personality, texture, ground | the project, once | `## Look` in `LAZULI.md` |
| **Form** (elements) and **layout** (sections) | anatomy: what is where | per use | `data-form` / `data-layout` on the markup |
| **Break variant** | one rule broken on purpose | per use, with an effect and a check | `## Breaks` in `LAZULI.md` |

A form or a layout passes every rule of its element or section, like the default. Only a break variant breaks a rule.

## What the folder holds

```
components/
  tokens.css                    the token names every element and section reads, with no values
  HYPOTHESES.md                 the effect of each section, one row per effect
  look/axes.yaml                the seven look axes and the token values of each value
  look/presets.yaml             the named presets, each a value on every axis
  runtime/lazuli-motion.js      the motion runtime, an ES module
  runtime/lazuli-motion.classic.js  the same runtime as a classic script (window.lazuliMotion)
  recipes/<id>.yaml             the sections one kind of site usually needs, in order
  elements/<id>/
    element.yaml                the manifest
    <id>.html                   the default markup: one root carrying data-element="<id>"
    <id>.css                    the style of every form, size and state, reading only the --lz-* tokens
    <id>.js                     the behavior, when the element needs it
    forms/<form>.html           the markup of a form, only when the form changes it
    catalog.yaml                synthetic copy for every slot, shown by show-catalog
    variants/<variant>.css      what a break variant adds
  <section>/
    piece.yaml                  the manifest
    <section>.html              the default markup: one <section data-piece="<section>">
    <section>.css               the default style, reading only the --lz-* tokens
    catalog.yaml                synthetic copy for every slot, shown by show-catalog
    catalog/<image>             the drawings an image slot of catalog.yaml names
    layouts/<layout>.html       the markup of a layout other than the default
    layouts/<layout>.css        what a layout adds on top of the default style
    layouts/<layout>/<variant>.html  a layout's markup for a variant with markup of its own
    variants/<variant>.css      what a break variant adds on top of the default
    variants/<variant>.html     the variant markup, only when the markup changes
    <section>.js                the behavior, when the section needs one (script: true); it works with no motion
```

## The look

The look of a project is seven axes, written under `## Look` in `LAZULI.md`, one line each. The allowed values are data in `look/axes.yaml`:

| Axis | Values |
|---|---|
| shape | `straight`, `crisp`, `soft`, `round`, `pill`, `squircle`, `cut` |
| depth | `flat`, `hairline`, `ruled`, `layered`, `pressed`, `offset`, `glass` |
| type | `grotesk`, `humanist`, `serif`, `mono`, `contrast`, `condensed` |
| density | `compact`, `regular`, `airy` |
| motion | `still`, `calm`, `springy`, `mechanical`, `cinematic` |
| texture | `plain`, `grain`, `halftone`, `grid`, `mesh`, `dither` |
| ground | `light`, `dark`, `tinted`, `contrast` |

The `type` axis does not pick fonts: fonts stay in `## Brand`. It sets how type is used: the scale ratio, the weight contrast, the tracking, the case of labels and the numerals. Each number a rule measures (a scale ratio, a line length, a control height, a duration) carries its source in `axes.yaml`.

A preset is a starting point: a value on each of the seven axes, and any axis can be changed after it with its own line. The presets are Atelier, Ledger, Circuit, Tactile, Brut, Swiss, Press, Lumen, Studio, Signal, Kinetic and Garden, plus Classic, which keeps the look of the Lazuli 1.1 sections for projects made with 1.1. No preset is a default for everyone: a project with no `## Look` gets a look chosen for it and is told which one.

```
## Look

- preset: Studio
- ground: light
```

## Elements

An element has one root carrying `data-element="<id>"`. It uses native elements first (`<button>`, `<dialog>`, the `popover` attribute, `<details>`, `<input>` types) and follows the WAI-ARIA Authoring Practices pattern for its role where one exists. It exposes its states as `data-state` and `aria-*`, so a project can style them, and has sizes `s`, `m` and `l` where size means something, each meeting the target-size rule.

Every element belongs to one family, the field `family` of its manifest:

| Family | What it holds |
|---|---|
| `actions` | buttons and what acts like one |
| `inputs` | fields people type into or pick a value with |
| `selection` | checkboxes, radios, switches, chips and ratings |
| `display` | badges, cards, numbers, quotes and other content |
| `feedback` | messages, progress and loading |
| `overlays` | dialogs, drawers, popovers and menus |
| `navigation` | bars, tabs, breadcrumbs, pagination and links |
| `data` | tables, lists, trees and small charts |
| `media` | frames for images and video, sliders and loops |
| `kinetic-text` | text that moves, complete in its first frame |
| `surfaces` | backgrounds drawn in CSS |
| `ai` | the parts of an interface that talks with a model |

The manifest:

```yaml
kind: element
id: <id>                       # the folder name
name: <Name>
family: actions
rules: [AO3, RV2]              # kit rule ids
tokens: [ink, action, action-ink, font-text, radius-m, control-h, dur-1, ease-out]
slots: [label]
forms: [solid, quiet]          # the first is the default
sizes: [s, m, l]
states: [default, hover, focus-visible, pressed, disabled]
script: false                  # true when <id>.js exists
no-script-forms: [plain]      # optional, with script: true: forms written without the script and the runtime
motion: true                   # true when the CSS or the script moves
expected:
  fail: []
  hint: []                     # as for sections
variants: []                   # break variants, as for sections
```

A form is `data-form="<form>"` on the root plus the CSS for it in `<id>.css`, or its own markup in `forms/<form>.html` when the anatomy changes. An element that moves reads `window.lazuliMotion`, the motion runtime; `add` copies the runtime next to the element's script.

## Sections

A section has one `<section data-piece="<section>">` root and names the effect it aims for, such as "one element leads the first view and the visitor knows in one look what the page is about". That effect is a hypothesis with an id (`CH1`, `CH2` and so on) and a row in `HYPOTHESES.md`. The kit measures what it can on the rendered screen; whether people feel the effect is left to a separate reviewer, the blind test and tests with people. No section claims its effect.

A layout is another anatomy of the same section, chosen with `--layout`; it passes the same rules as the default. When its own anatomy shows a hint the default does not, such as an element whose parts share one box in the first view, the layout lists that hint under its own `expected.hint`, and `visual-check` allows it on that layout only. A layout's `expected` has the same limits as a section's: `fail` stays empty, hints only, a reason in each entry, never CR7 or CR8 (a layout holds longer text too) and never a norm (a norm is never broken); the default keeps the section's `expected` and lists none of its own.

The first layout of `layouts` is the default, made of the section's own markup and CSS; every other layout has its own markup and adds its CSS after the default CSS. A layout names the elements it is made of and the break variants that apply to it. A variant applies to a layout that carries the rule it breaks: a rule of the section or of one of those elements, and on the default layout also every rule a variant of the section breaks, since the variants are drawn on it. So the default takes every variant, and the check bites on the other layouts, where the loader refuses a listed variant whose rule the layout does not carry. A layout lists a variant with markup of its own (`variants/<variant>.html`) only when it ships that markup as `layouts/<layout>/<variant>.html`; the loader refuses the list otherwise and names the file it expects.

The elements a layout names come with it, as an element's `uses` do: `add --layout` writes their stylesheets before the section's (tokens, the elements with what they use, then the section) and their scripts after the motion runtime, and prints both orders; `--inline` puts their CSS before the section CSS and their scripts after the section. A layout made of no element brings only the tokens and the section, and a variant whose own markup drops one of the layout's elements (a quiet action with no button) leaves that element out. `add --layout <layout> --variant <variant>` then gives that markup, with the default CSS, the layout CSS and the variant CSS in that order. On the default layout the variant keeps `variants/<variant>.html`.

The manifest:

```yaml
id: <section>                  # the folder name
name: <Name>
effect: <the effect, one sentence>
hypothesis: CH7
rules: [UR1, UR3]              # kit rule ids
tokens: [ink, paper, action, action-ink, font-display, font-text]
slots: [headline, action-label, action-href]   # the slots of the default markup; a layout's markup may hold more
defaults:                      # each value with its source
  scale-ratio: { value: 1.333, source: "(our claim)" }
expected:                      # what check-design reports at 1440, 768 and 390
  fail: []                     # always empty
  hint: []                     # each entry { rule: <id>, reason: <text> }, widths: [390] optional
script: false                  # true when <section>.js exists; may be left out when there is none
variants:
  - id: <section>-<name>
    breaks: UR3
    effect: from the rule's break_effect, unless written here
    check: "check-design on the page (UR3 at level break), plus a separate reviewer"
    measured_by: [UR3]
layouts:                       # the first is the default; with no list, one default takes every variant
  - id: default
    name: Default
    elements: []               # element ids the layout is made of
    variants: [<section>-<name>]
  - id: <layout>
    name: <Layout>
    elements: [<element>]
    variants: []
    script: false              # optional, only in a section with a script: this layout leaves it out
    expected:                  # optional, never on the default: hints this anatomy shows, each with its reason
      fail: []
      hint: []
```

A section may ship a small script of its own, `<section>.js`, with `script: true` in its manifest; the loader refuses a manifest whose `script` and the file disagree. The script never makes the section depend on it: with no script, its markup still says something true. A layout that does not need it says `script: false` and is written without it. `add` writes the section script after the motion runtime and the element scripts, and `--inline` puts it last. `booking` keeps its summary true to the form with one. An element may carry a script too: the `countdown` layout of `event` keeps its time left true on the visitor's clock through the `countdown` element's script, so `event` itself has none.

Limits of a layout that the manifest has no field for are written here. The gallery's filter grid filters up to eight kinds of work: each piece names its kind by the place of its chip (`data-kind="1"` to `"8"`), and `layouts/filter-grid.css` holds one line per kind, so a ninth chip needs one more line there.

## The rules it names

`rules` lists the kit rules the element or section is measured against. The default markup and style must pass them: `check-design` at 1440, 768 and 390 px reports no fail, and every hint it reports is listed under `expected.hint` with its reason. A hint that is not listed is a defect.

Scope a hint to the widths where its reason is true. An entry with `widths` (any of 1440, 768 and 390) covers its rule only at those widths, so the same rule still counts as a defect at the others: a column that holds too few characters per line only on a phone lists TR1 with `widths: [390]`, and a short column at 1440 is still caught. With no `widths` the entry covers every width. The loader refuses an empty list and a width the kit does not check, and a listed hint that never shows at one of its widths is stale. Elements, sections and layouts write it the same way.

A test page holds one element or one band alone, so a rule that reads the first view (UR1, UR2, UR3) judges it as if it opened the page. When such a rule is not in `rules`, it is listed with the reason `<id> is not a <name> rule; it reads the first view of a fixture page that holds only this band`, with "an" before a name that starts with a vowel sound (`PA11 is not an about rule`). That hint may show with one length of copy and not with another.

Nothing here holds a cutoff. Thresholds live in the rule data only. When a section sets a number that one of its rules measures (a type scale ratio, a line length in `ch`, a line height), `defaults` lists it with its source: the rule and the threshold it sits within, or "(our claim)". If an element or a section cannot pass a rule, it changes, never the rule.

## Break variants

A variant breaks one rule on purpose, the way `break-a-rule` does by hand. It names:

- `breaks`: the rule it breaks. A rule with `origin: norm` is never broken.
- `effect`: the declared effect. Left as the placeholder, it is the broken rule's `break_effect`.
- `check`: the check planned for the break, a measured check, a reviewer, a test with people, or more than one.
- `measured_by`: the rules whose finding the break turns into level `break`. Each one has a measurer and is either the broken rule itself or a rule that lists the broken rule in `declared_by`. An empty list means the check is a reviewer or a test with people only.
- `ground` (optional, section variants only): a ground of the look (`light`, `dark`, `tinted` or `contrast`) the section sits on when the variant is added, whatever the project's ground. `add --ground` given with the variant wins over it. The loader refuses a value that is not a ground, and a `ground` on an element variant: an element takes the ground of what it sits in.

A section on its own ground carries `data-lz-ground="<ground>"` on its outer element, and `tokens.css` holds one block under `[data-lz-ground="<ground>"]` for each ground a section of the project sits on: its colors, its surfaces and the look tokens mixed from them. `light` and `dark` keep their Brand pair in every mode; `tinted` and `contrast` mix the pair the page shows, as the `## Look` ground does. `add` reads the text pairs against RV2 on the section's ground. A ground block stays in `tokens.css` after the last section on it is gone, doing nothing; delete `tokens.css` and add a piece again to write it without the block.

A variant is a break like any other: it is recorded in `## Breaks` of `LAZULI.md` with its effect and its check, and it stays `trying` until a review keeps it.

## Tokens

Elements and sections read CSS custom properties only, the names in `tokens.css`. Their CSS holds no color literal and no font name: no hex, no `rgb()`, `hsl()`, `oklch()`, `lab()`, `lch()` or `color()`, no named color, and `font-family` only as `var(--lz-font-display)` or `var(--lz-font-text)`. `transparent`, `currentColor` and `color-mix()` over the tokens are allowed. Element, layout and section CSS also holds no raw radius (only `0`, `50%` for a true circle, or a token), no raw shadow and no raw duration, and sets no `--lz-*` token itself, so the look comes from the axes alone. The colors and fonts come from `## Brand` and the rest from `## Look`; a missing Brand value stops `lazuli add`, which names the line to write, so there is no neutral fallback.

## Slots

The markup marks every piece of copy and every link with a slot, `{{headline}}`, `{{action-href}}`. In a project, slots are filled with real copy written for the page, never placeholder text. `catalog.yaml` holds synthetic copy for every slot, written with the element or section, which `show-catalog` shows; a slot that ends in `-src` names an image beside it.

## Recipes

A recipe lists, for one kind of site, the sections a page usually needs, in order, and which of them are optional. There are twelve: clinic, course, developer tool, editorial, event, local service, nonprofit, portfolio, restaurant, software as a service, single product and studio. A recipe names sections only: it never fixes a layout or a look, which come from the project. `lazuli add --list` shows the recipes, and `lazuli suggest-look --recipe <id>` gives one layout for each section of a recipe, far from the project's earlier pages.

```yaml
id: <id>                       # the file name
name: <Name>
matches: [<word>, <word>]      # words or short phrases that name this kind of site, English and Portuguese
sections:
  - { id: header, optional: false }
  - { id: announcement, optional: true }
```

The loader leaves out a recipe and names the problem when a key is unknown (a `layout` or a `look` included), the id is not the file name, `matches` is empty, or a section does not exist or is named twice.

## Adding an element or a section

1. For a section, write the row of its effect in `HYPOTHESES.md`, with the next free `CH` id.
2. Create the manifest (`elements/<id>/element.yaml` or `<section>/piece.yaml`), the markup, the CSS reading only the `--lz-*` tokens, `catalog.yaml`, and each form, layout or variant.
3. Run the tests. The loader leaves out an element or section and names the problem when a rule id is unknown, a variant breaks a norm, a default has no source, `expected.fail` is not empty, a file is missing, the markup is not one root of the element or one section, a form has neither a CSS hook nor its own markup, a moving element has no reduced-motion block, or a `measured_by` rule does not measure the broken rule.
