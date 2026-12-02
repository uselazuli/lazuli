# Pieces

A piece is a section of a page that holds a design decision a landing page cannot avoid: what leads the first view, what proves a claim, what is offered, what is asked. It is plain HTML and CSS, it reads its colors and fonts from the Brand lines of `LAZULI.md`, and it works in any site, a single-file HTML page included.

Lazuli does not try to be a general component library. Form fields, dialogs, menus and tabs come from external libraries. A piece exists here only where a design decision lives.

## What a piece holds

```
components/
  tokens.css                the token names every piece reads, with no values
  HYPOTHESES.md             the effect of each piece, one row per effect
  <piece>/
    piece.yaml              the manifest
    <piece>.html            the default markup: one <section data-piece="<piece>">
    <piece>.css             the default style, reading only the --lz-* tokens
    variants/<variant>.css  what a break variant adds on top of the default
    variants/<variant>.html the variant markup, only when the markup changes
```

## The effect is a hypothesis

Every piece names the effect it aims for, such as "one element leads the first view and the visitor knows in one look what the page is about". That effect is a hypothesis with an id (`CH1`, `CH2` and so on) and a row in `HYPOTHESES.md`. The kit measures what it can on the rendered screen; whether people feel the effect is left to a separate reviewer, the blind test and tests with people. No piece claims its effect.

## The rules it names

`rules` lists the kit rules the piece is measured against. The default markup and style must pass them: `check-design` at 1440, 768 and 390 px reports no fail, and every hint it reports is listed under `expected.hint` with its reason. A hint that is not listed is a defect of the piece.

A test page holds one band alone, so a rule that reads the first view (UR2, UR3) judges a mid-page band as if it opened the page. When such a rule is not in `rules`, the piece is not shaped to pass it: it is listed with the reason `<id> is not a <piece> rule; it reads the first view of a fixture page that holds only this band`. That hint may show with one length of copy and not with another.

A piece holds no cutoff. Thresholds live in the rule data only. When a piece sets a number that a rule of the piece measures (a type scale ratio, a line length in `ch`, a line height), `defaults` lists it with its source: the rule and the threshold it sits within, or "(our claim)". Spacing and radii are design choices in the CSS and are not listed. If a piece cannot pass a rule, the piece changes, never the rule.

## Break variants

A variant breaks one rule on purpose, the way `break-a-rule` does by hand. It names:

- `breaks`: the rule it breaks. A rule with `origin: norm` is never broken.
- `effect`: the declared effect. Left as the placeholder, it is the broken rule's `break_effect`.
- `check`: the check planned for the break, a measured check, a reviewer, a test with people, or more than one.
- `measured_by`: the rules whose finding the break turns into level `break`. Each one has a measurer and is either the broken rule itself or a rule that lists the broken rule in `declared_by`. An empty list means the check is a reviewer or a test with people only.

A variant is a break like any other: it is recorded in `## Breaks` of `LAZULI.md` with its effect and its check, and it stays `trying` until a review keeps it.

## Tokens

Pieces read CSS custom properties only, the names in `tokens.css`. A piece's CSS holds no color literal and no font name: no hex, no `rgb()`, `hsl()`, `oklch()`, `lab()`, `lch()` or `color()`, no named color, and `font-family` only as `var(--lz-font-display)` or `var(--lz-font-text)`. `transparent`, `currentColor` and `color-mix()` over the tokens are allowed. The values come from `## Brand`; a missing value stops `lazuli add`, which names the line to write, so there is no neutral fallback.

## Slots

The markup marks every piece of copy and every link with a slot, `{{headline}}`, `{{action-href}}`. Slots are filled with real copy written for the page, never placeholder text.

## Adding a piece

1. Write the row of its effect in `HYPOTHESES.md`, with the next free `CH` id.
2. Create `<piece>/piece.yaml`:

```yaml
id: <piece>                    # the folder name
name: <Name>
effect: <the effect, one sentence>
hypothesis: CH7
rules: [UR1, UR3]              # kit rule ids
tokens: [ink, paper, action, action-ink, font-display, font-text]
slots: [headline, action-label, action-href]
defaults:                      # each value with its source
  scale-ratio: { value: 1.333, source: "(our claim)" }
expected:                      # what check-design reports at 1440, 768 and 390
  fail: []                     # always empty
  hint: []                     # each entry { rule: <id>, reason: <text> }
variants:
  - id: <piece>-<name>
    breaks: UR3
    effect: from the rule's break_effect, unless written here
    check: "check-design on the page (UR3 at level break), plus a separate reviewer"
    measured_by: [UR3]
```

3. Write `<piece>.html` as one `<section data-piece="<piece>">` and `<piece>.css` reading only the `--lz-*` tokens, then each variant's CSS (and markup when it changes).
4. Run the tests. The loader leaves out a piece and names the problem when a rule id is unknown, a variant breaks a norm, a default has no source, `expected.fail` is not empty, a file is missing, the markup is not one section of the piece, or a `measured_by` rule does not measure the broken rule.
