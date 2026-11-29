---
name: lazuli-graphic-identity
description: Use when creating or reviewing a logo, symbol or brand mark ("design a symbol for this brand", "our logo turns into a blob at 16 px", "is this mark too close to our sector?"), its simplified small version, favicon readiness, light and dark versions, and the Brand tokens of the identity.
---

# Graphic identity

A symbol that has an idea only this brand could have, and still reads from a billboard down to a 16 px tab. The CLI renders and measures; whether the mark carries the idea is judged by a reviewer and by a blind look. The rules are in `../lazuli/rules/graphic/identity.yaml` (the symbol rules in `symbol.yaml`, the checks in `review.yaml`; in a kit checkout: `rules/graphic/`). Palette and type are chosen with `lazuli-color-palette-by-intent` and `lazuli-typography-choose-and-pair`, not here (GI5).

Do not use when:
- the work is a social post, an Open Graph image, a favicon set or a cover: use `lazuli-graphic-derived-pieces`;
- the work is a page or a screen: use the ui, color or typography skills.

## Create
1. Read `## Idea` in `LAZULI.md`. Write one sentence: what only this brand has, and the visual device that carries it (GI1). No idea written, no drawing.
2. Check the sector's marks (GI3): three competitors and the signs the sector repeats. Do not build on those devices.
3. Draw several directions and look at each at 16 px next to its large size, from the first sketch (GS1, GI2). Few parts, open counters, one flat color that still holds the silhouette (GS4), no live text (GS6).
4. Choose by what reads at both sizes and carries the idea. Log it, naming the directions that were left out:
   `lazuli record-decision --decision "Symbol direction: <chosen, and the ones dropped>" --piece "<symbol goal>" --goal "<the goal it serves>" --rule "GI2 followed" --measure "<what you saw at 16 px and large>"`
5. Declare the Brand tokens in `## Brand` (GI4): `- Color:`, `- Font:` and `- Symbol:` lines. When detail cannot survive small, draw a simplified version and declare it with its range, for example `- Symbol: brand/symbol-small.svg (up to 32 px)` (GS2). There is no dark-symbol slot: a symbol that fails on one background gets a second file or a theme-switching SVG (GS5). Log it under its own text:
   `lazuli record-decision --decision "Small version: <what was dropped and the range>" --piece "<symbol goal>" --goal "<the goal it serves>" --rule "GS2 followed" --measure "<widths from check-design --asset>"`
6. Place the mark where it will live: a tab, an avatar circle, large, and a dark tab (GI6).
Each rule id gets its own decision text, because the same text replaces the earlier entry.

## Review
1. Run `lazuli check-design --asset <symbol file> --area graphic`. Quote GR1 to GR4 with their limits: the symbol is rendered at scale 1, a size is the longer side, strokes are read from SVG only (a PNG or ICO has none, say so). Also quote `Files written:`.
2. Look at `symbol-sheet.png` yourself. The measures are hints with hypothesis ids, not a verdict.
3. The blind look (GR5): start a plain fresh agent that did not draw the symbol (not `lazuli-first-look`, whose prompt is for pages) and give it only the path printed as `Blind look sheet:`. That is `sheet.png`, a copy of the sheet in a `lz-<token>` folder outside the project, each tile labeled with its size only. Give it nothing else: not the Brand or the goals, not the name, not the symbol's file name or its `.lazuli/assets/` path. The host may give every subagent the project's instructions (such as CLAUDE.md), its memory and recent commit messages, which Lazuli does not control; keep the brand, the idea and the goals out of those, or the look is not blind. Ask what it sees at 16 and 32 px and whether those are the same mark as the large one. With no subagent, ask the person, or a session that has not seen the work. Report the answer in the agent's words, never as a measure. It is not recorded as data and the effect gate does not count it.
4. A hint judged false is noted with evidence, never silenced. To keep a failing rule on purpose, declare it with `break-a-rule` and keep it only after `review-design`. WCAG A and AA norms are fixed, never broken.
5. On a page run, GR10 reads the first view against the Brand Color lines: a hint names the nearest color of the view for each Brand color. Bring a Brand color into the first view, or declare the move away from the brand with `break-a-rule`. With no Brand Color line it says nothing, and the report notes it.
6. A symbol goal is delivered like a page: `capture` it and run `review-design` (its step runs `check-design --asset` for you); `--asset` measures but is not that review.

## Rule index
| Ids | Theme |
|---|---|
| GI1, GI3 | the idea first, leave the sector's sign |
| GI2, GI6 | directions at 16 px and large, test where it lives |
| GI4, GI5 | Brand tokens, palette and type from their own skills |
| GS1 to GS6 | smallest size first, small version, strokes, flat color, light and dark, no live text |
| GR1 to GR4 | measured: silhouette, parts, strokes, edge on light and dark |
| GR5 | the blind look at small sizes |
| GR10 | measured on a page: the first view shows a Brand color |

## What never to say
Never say the symbol is recognizable, memorable or distinctive, or that an effect was achieved. The CLI measures pixels and geometry; the blind answer is one agent's reading.
