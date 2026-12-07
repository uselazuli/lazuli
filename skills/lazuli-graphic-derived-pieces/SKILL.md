---
name: lazuli-graphic-derived-pieces
description: Use when making social posts for Instagram or LinkedIn, Open Graph share images, a favicon set or a presentation cover from the Brand tokens, and when checking that a piece uses only the brand colors, fonts and symbol.
---

# Derived pieces

A piece is made from the identity, never from a stock layout: every color, font and symbol comes from the `## Brand` lines of `LAZULI.md` (GD1). The rules are in `../lazuli/rules/graphic/pieces.yaml` (the checks in `review.yaml`; in a kit checkout: `rules/graphic/`). The CLI renders, measures and writes the images; whether the piece carries its idea is judged by a reviewer.

Do not use when:
- there is no symbol or Brand yet: use `lazuli-graphic-identity` first;
- the work is a page of the product: use the ui skills.

## Procedure
1. Make each piece a goal under `## Goals` with `Target:` (its HTML file) and `Size:` (the canvas, GD2). Take the size from the platform's current page when the piece is made, never from memory, and ask when no page gives it (GD4 to GD6). Social and Open Graph canvases are not invented.
2. Start from `references/piece-template.html` (next to this skill), saved as the piece's own file. It has the Brand variables and one `img` for the symbol and gives no layout on purpose. Copy the colors and fonts from `## Brand` and point the `img` at a `- Symbol:` file, the small version where its range covers the size (GD1).
3. Compose for the piece's one idea (GD3) with the composition moves of `lazuli-ui-composition`. Keep text and symbol inside the platform's safe area (GD4). A presentation cover is a composition of its own (GD7).
4. Run `lazuli check-design --asset <piece.html> --area graphic`. Quote GR6 to GR9 with their findings and the `Files written:` (the PNG at the declared size). GR7 and GR8 name colors and fonts not in Brand: fix the piece, or declare the color or font in Brand if it is a real choice. GR9 asks for a file, not a pasted copy of the symbol.
5. For text contrast and type in a piece with text and a canvas width of 200 px or more, run `lazuli check-design <piece.html> --width <its width> --area color,typography`. That is a page run: its viewport is 900 px tall, not the canvas height, and the hook runs one after each edit of the HTML. A piece narrower than 200 px (a favicon) cannot take it: run it at 200 px or more on the same HTML, knowing the layout may reflow, or rely on `--asset`, which checks its colors and fonts against the Brand but not text contrast.
6. View the PNG at the size a feed or a link preview shows it, and judge the text and the symbol there (GD5). Give an Open Graph image its `og:image:alt` text.
7. A piece is delivered like a page: `lazuli capture <piece.html>`, then `review-design`, whose step runs `check-design --asset` and puts its report in the review. `--asset` measures but is not that review. Run it explicitly after each edit: the hook does not run `--asset`. For a piece with text, run the page check of step 5 first and quote its findings (text contrast, RV2, is a WCAG norm: a fail blocks delivery like any page norm), then `--asset` last, so the reviewer packet holds both reports.
8. Log each decision under its own text, one call per rule id (the same text replaces the earlier entry):
   `lazuli record-decision --decision "Open Graph idea: <what the piece gets across>" --piece "<piece goal>" --goal "<the goal it serves>" --rule "GD3 followed" --measure "<what check-design --asset reported>"`
   `lazuli record-decision --decision "Open Graph safe area: <the platform page and the margins used>" --piece "<piece goal>" --goal "<the goal it serves>" --rule "GD4 followed" --measure "<not measured, judged in the preview>"`
9. A rule broken on purpose goes through `break-a-rule` and is kept only after `review-design`. WCAG A and AA norms are fixed, never broken.

## Favicon set
One goal with `Size: 16, 32, 180, 512`, drawn from the small symbol where its range covers the size and from the main symbol above it (GD6). The run writes the PNGs and `favicon.ico`, listed under `Files written:`. Check the small symbol itself with `lazuli-graphic-identity`.

## Rule index
| Ids | Theme |
|---|---|
| GD1, GD2 | Brand tokens, one HTML file at its exact canvas with `Size:` |
| GD3, GD7 | one idea composed on purpose, the cover |
| GD4, GD5 | safe area, judged at feed size |
| GD6 | the favicon set from the Brand symbols |
| GR6 to GR9 | measured: fits the canvas, Brand colors, Brand fonts, the Brand symbol file |

## What never to say
Never say a piece works on the platform, converts or is on brand as a verdict: the report lists what was measured, and the reviewer judges the rest. Never say an effect was achieved.
