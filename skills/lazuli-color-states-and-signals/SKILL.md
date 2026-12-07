---
name: lazuli-color-states-and-signals
description: Use when defining or reviewing colors for error, warning, success, info, status, badge, notification, traffic light or any color that carries functional meaning in the interface, and whenever color blindness or color accessibility of those signals is in question.
---

# Color in states, signals and data

Here color informs instead of decorating. Signal conventions (red to stop, black on yellow for danger, green for go) are the most international in the research, because they were standardized. The risk is not picking the wrong color. It is relying on color alone, overusing it until the signal wears out, or mixing state colors with brand colors.

The rules live in `../lazuli/rules/color/signal.yaml` after install (in a kit checkout: `rules/color/signal.yaml`) (ids ES1 to ES8). Read the rule text there.

Do not use when:
- the color is brand or decoration: use `lazuli-color-palette-by-intent`;
- the whole screen is under review: use `lazuli-color-screen-review`, which calls this skill for the states part;
- the question is the cultural meaning of a brand color: use `lazuli-color-context-and-culture`.

## Procedure
1. List the real states of the product (error, warning, success, info, neutral, disabled) and the data scales (categorical, sequential, diverging).
2. Assign color by convention (ES1) and write the redundancy pair for each state: icon plus text (ES2).
3. Keep state tokens apart from brand tokens. If the brand color matches a state color, pick a distinguishable shade for the state or reinforce it with an icon (ES6).
4. Check luminosity between neighboring states and under color blindness simulation (ES3).
5. For charts, apply ES7 and ES8; the chart itself (form, labels, series colors and color blindness) goes to `lazuli-data-charts-and-dashboards`.
6. Test on a render: normal, grayscale and deuteranopia (browser DevTools, Rendering, emulate vision deficiencies). Every state must stay identifiable in all three. Run `check-design` for contrast numbers and quote them. Colors of different hue often share a luminosity and collapse into the same gray, so compare state luminosities with each other.

Final or inactive states (canceled, archived, disabled) stay neutral with an icon, so they do not compete with states that ask for action.

## Rule index
| Ids | Theme |
|---|---|
| ES1, ES5 | follow convention; yellow signals with dark text on top |
| ES2 | never color alone |
| ES3, ES4 | red and green confusion, contrast against the surroundings |
| ES6 | state color used as decoration loses its force |
| ES7, ES8 | severity runs yellow, orange, red; few chromatic colors in a chart |

## Breaking a rule
A brand may deviate from a convention with a written reason (see each rule's `when_to_break`). Follow the break log procedure in the `lazuli` skill and check the deviation in all three renders from step 6.

## Expected output
```
State   | background | text/icon | icon       | contrast | deuteranopia
error   | #FDECEC    | #7F1D1D   | circle x   | <ratio>:1   | much darker than success, plus icon
warning | #FFF4CC    | #5C4400   | triangle ! | <ratio>:1   | ok
success | #E7F6EC    | #1A7F3C   | check      | <ratio>:1   | ok
(illustrative table; fill the ratios from the tool, not by hand)
```

## Common errors
- A field with an error shown only by a red border and no message.
- Red and green of equal luminosity in an order status.
- A "new" badge in error red.
- Warning text in yellow on white.
- A chart with nine saturated colors and a distant legend.
