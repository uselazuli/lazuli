---
name: lazuli-color-screen-review
description: Use when an interface, page, screenshot, mock or component already exists and its use of color needs judging or fixing ("review the colors", "why does this feel cheap, dull or noisy", "is the text readable", before shipping a generated screen).
---

# Color review on a finished screen

The most common mistake is judging color from the code instead of the result. This skill measures the render: area per color, real contrast of text on its real background, and the role of each color. The palette rules (PA) live in `lazuli-color-palette-by-intent` and run here as checks. The review rules (RV1 to RV9) are this skill's own, in `../lazuli/rules/color/review.yaml` after install (in a kit checkout: `rules/color/review.yaml`).

Do not use when:
- there is no screen yet: use `lazuli-color-palette-by-intent`;
- the question is only about error, alert, success, charts or color blindness: use `lazuli-color-states-and-signals`;
- the question is cultural or about a sector: use `lazuli-color-context-and-culture`.

## Procedure
1. Render. Run `check-design` on the page at the real widths (1440 and 390). Without a render, the review does not start.
2. Read the report: color area, text and background pairs under the minimum contrast, text set in chromatic color. These measurements come from the tool, so quote them instead of estimating.
3. Give each color found a role: background, surface, text, action, brand, state, decoration. A color with no role is a candidate to remove.
4. Run the RV rules from that same `review.yaml`.
5. Run PA1 to PA5 on the render. If states or charts exist, run the checks of `lazuli-color-states-and-signals`.
6. Report in the output format. Each problem carries the rule id, the measured evidence and a proposed fix with a hex.
7. Fix, render again, measure again. The review closes only when the second render passes.

## Rule index
| Ids | Theme |
|---|---|
| RV1, RV2 | judge on the render with numbers, the neighbor changes the color |
| RV3, RV4 | long text in neutral dark, light surfaces for long reading |
| RV5 | two strong chromatic colors of equal luminosity vibrate |
| RV6, RV7, RV8 | function fit (food, health), finish, total white |
| RV9 | the protagonist element gets the strongest color treatment, alone |

## Breaking a rule
A reviewed screen may keep a failing rule on purpose. Follow the break log procedure in the `lazuli` skill: rule id, intended effect, how it will be checked, then log it in `## Breaks`. Never mark a break as kept without running the check.

## Expected output
```
Screen: /checkout (1440 and 390)
Measured: background #FFFFFF 71% | #F2F4F7 18% | blue #2563EB 6% | other 5%
Contrast: 3 pairs under the minimum (selector, colors, ratio)
Problems:
 1. RV3: 2 paragraphs in #2563EB. Fix: #1F2937, link color only on the clickable part.
 2. PA3: red button next to a blue banner of equal luminosity (vibrates, RV5).
After the fix: measured again? yes, 0 pairs under the minimum.
```

## Common errors
- Reading the CSS, deciding "looks fine" and never opening the browser.
- Measuring contrast against the body color when the text sits on a card or an image.
- Fixing one problem and creating another, such as darkening a button until it turns black and inverts the chord (PA2).
- Naming a problem without a fix hex.
