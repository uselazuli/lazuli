---
name: lazuli-typography-screen-review
description: Use when a page, mock or component already exists and its type needs judging or fixing ("the text is hard to read", "check the line length and line height", "is my font actually loading", "headline wraps badly", "check the Portuguese version", "the accents look wrong").
---

# Typography review on a finished screen

The most common mistake is judging type from the CSS instead of the result. A font that fails to load keeps the layout and loses the voice, and the code looks right. This skill measures the render. The rules are TR1 to TR5 (`../lazuli/rules/typography/review.yaml`), TC2, TC3 and TC5 (`../lazuli/rules/typography/create.yaml`) and TA1, TA2 (`../lazuli/rules/typography/adapt.yaml`) after install (in a kit checkout: `rules/typography/`). Numeric limits are hypotheses (`HYPOTHESES.md` in the same folder): the report shows hints, never verdicts.

Do not use when:
- no page exists yet and fonts must be chosen: use `lazuli-typography-choose-and-pair`;
- the question is about color or contrast: use `lazuli-color-screen-review`.

## Procedure
1. Render and measure: `check-design <target> --area typography --width 1440,390`. Without a render, the review does not start.
2. Read the fallbacks first (TR3). If the declared font is not the one rendered, fix that before judging anything else, because every other opinion is about the wrong font.
3. Read the blocks: line length (TR1), line height (TR2), body size (TC5), the scale (TC3), the families (TC2), the headings (TR4, TR5). Quote the measured numbers; do not estimate.
4. Look at the render itself. A number inside the range can still read wrong, and a number outside can be a deliberate move. Decide which it is.
5. For a translated page, run TA1 and TA2 on the target language with real words and accents.
6. Report each problem with the rule id, the measured evidence and a fix with a value.
7. Fix, render again, measure again. The review closes only on the second render.

## One award-level move
Do not stop at a clean report. Ask what the page would say if one rule were broken on purpose, and offer it as a choice: a huge, tight headline (TR2 break), a very short measure for a poem-like intro (TR1 break), a kicker smaller than the title that still ranks above it (TR4 break), or a last word left alone as a punchline (TR5 break). Each is a break with a declared effect, logged with `break-a-rule`, and checked on the render.

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| type.fallback | TR3 | the first declared family did not paint |
| type.line-length | TR1 | a block of 3 lines or more outside the candidate range (a block of fewer than 135 characters in all is a caption and is not judged) |
| type.line-height | TR2 | a multi-line block outside the candidate range |
| type.body-size | TC5 | body text outside the candidate range |
| type.scale, type.families | TC3, TC2 | two sizes too close, or many families |
| type.hierarchy | TR4 | a higher heading level renders smaller than a lower one |
| type.heading-rag | TR5 | a headline ends on one word |
Findings from hypothesis rules are hints: say so.

## Expected output
```
Page: /pricing (1440 and 390)
TR3: h1 asks for "Satoshi", rendered Arial. Fix: font file path and font-display.
TR1: 2 paragraphs at 128 characters per line at 1440. Fix: max-width 66ch.
TR5: h1 wraps to a last line with one word at 390. Fix: text-wrap: balance.
After the fix: measured again? yes, 0 hints.
```

## Common errors
- Judging the type before checking that the right font rendered (TR3).
- Treating a hypothesis hint as a failure.
- Fixing line length on desktop and not on the 390 px width.
- Testing a translation with the source copy (TA1).
