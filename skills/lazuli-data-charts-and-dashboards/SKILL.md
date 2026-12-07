---
name: lazuli-data-charts-and-dashboards
description: "Use when designing or reviewing charts and dashboards: choosing the chart form, axes and baselines, readable labels and legends, chart colors and color blindness, key numbers and panel layout, and whether the message shows at first look."
---

# Charts and dashboards

A chart carries one message, in the form that fits its comparison, read at first look. The rules are DC1 to DC8 (`../lazuli/rules/data/charts.yaml`), DD1 to DD6 (`dashboards.yaml`) and the checks DR1 to DR6 (`review.yaml`) in the same folder, after install (in a kit checkout: `rules/data/`). The numbers of DR2 to DR5 are hypotheses with ids H1 to H4 in `HYPOTHESES.md`, so those findings are hints. DC6 and DC7 are WCAG 2.2 norms (1.4.1 and 1.1.1, level A).

Do not use when:
- the color is a state or signal of the interface (an error badge, a status): use `lazuli-color-states-and-signals`;
- the question is the palette of the brand: use `lazuli-color-palette-by-intent`.

## Create
1. Write the chart's message as one sentence before drawing and make it the title: the finding, not the topic (DC1). Put the same sentence in the goal's `Understand:` line, so the first look can be compared with it. Log it:
   `lazuli record-decision --decision "Chart message: <the sentence of the title>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DC1 followed" --measure "<judged at first look, DR6>"`
2. Name the comparison and choose the form for it (DC2): bars for amounts, lines for change over time. Log it:
   `lazuli record-decision --decision "Chart form: <the comparison and the form chosen>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DC2 followed" --measure "<not measured, judged by the reviewer>"`
3. Bars grow from zero (DC3). A line axis cut on purpose shows the cut and the text alternative says so.
4. Name each series at its data, in dark text; a legend only when labels cannot fit (DC4). Log it:
   `lazuli record-decision --decision "Series names: <where each series is named>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DC4 followed" --measure "<check-design chart.direct-labels>"`
5. Color by intent: one highlight for the series that carries the message, the rest neutral, with the palette of `lazuli-color-palette-by-intent` and status colors from `lazuli-color-states-and-signals` (DC5). Log it:
   `lazuli record-decision --decision "Chart colors: <the highlight, the neutrals and why>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DC5 followed" --measure "<check-design chart.categories and chart.cvd>"`
6. Never tell series apart by color alone (DC6), and give every chart a text alternative that states its message (DC7). Both are norms that a reviewer judges from the chart and its code, never measured: `lazuli-accessibility-check` does not check them, so a clean run there says nothing about DC6 or DC7. A fail blocks delivery and a break never waives them. Log the alternative:
   `lazuli record-decision --decision "Chart text alternative: <where it is and what it says>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DC7 followed" --measure "<not measured, judged by the reviewer>"`
7. Size labels for the smallest width the page runs at, with units and the audience's number format (DC8).

The same decision text on the same piece replaces the earlier entry, so each line above has its own text.

## Dashboards
1. Write who reads it and the questions they come with, most important first; each panel answers one (DD1). Log it:
   `lazuli record-decision --decision "Dashboard questions: <the reader and the questions in order>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DD1 followed" --measure "<not measured, judged by the reviewer>"`
2. Show each key number with its comparison and the difference in words or a sign (DD2).
3. Keep one color, scale and number format per measure across panels (DD3). Log it:
   `lazuli record-decision --decision "Dashboard measures: <each measure and its color>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "DD3 followed" --measure "<not measured, judged by the reviewer>"`
4. Nothing decorates the data (DD4). Design every panel's loading, empty and error states with `lazuli-ui-states-and-system` (DD5). At the smallest width the panels stack in the order of the questions (DD6).

Then run `check-design <target> --area data` and the first look (`lazuli capture`, then `record-first-look`) through `review-design`.

## Review
1. Measure: `check-design <target> --area data` at each width. Quote DR1 to DR5 with their hypothesis ids where they have one, and these limits: an svg chart is read from its geometry and computed paint; a canvas chart from its pixels only, so its baseline, labels and legend are not read and its colors come from the part in the first view; a legend is found by the word legend in its class, id or label; gradient paints and clip paths other than one rect are not read. The measure never hovers, clicks or scrolls, so tooltips and interactive legends are not read. The post-edit hook reads charts but writes no chart sheet.
2. DR5 simulates the series colors with the model of Machado, Oliveira and Fernandes (2009) at severity 1 (protanopia, deuteranopia, tritanopia) and in grayscale; milder deficiencies are not read. DR4 counts saturated colors (on a canvas, saturated color buckets).
3. Open the sheet the report prints as `Charts for review: <path>` (`.lazuli/charts/<target key>/charts-<width>.png`): each chart as captured and in the four simulated views. Say in words what each view still shows: which series stay apart, whether the highlight still leads. The sheet is for the reviewer only.
4. DR6 comes from the first look, never from a measure: compare its answer with the `Understand:` line and quote both.
5. DC6 and DC7 are norms: judge DC6 on the sheet and in the code (DR3 is only a hint toward it, under 1.4.1), and check the text alternative. A fail blocks delivery; a break never waives them.
6. A hint judged false is noted with its evidence, not silenced by changing the page.
7. A kept break goes through `break-a-rule` and is kept only after `review-design`, with the chart sheet attached to that review (the capture does not carry it).

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| chart.baseline | DR1 | the bars of an svg chart grow from a value other than zero |
| chart.label-size | DR2 | svg chart labels render under the size of H1 |
| chart.direct-labels | DR3 | series named only in a legend, or not named |
| chart.categories | DR4 | more saturated colors than the count of H3 |
| chart.cvd | DR5 | a pair of series colors closer than H4 in some view, named |

## What never to say
Never say a chart is clear, readable, accessible or safe for color blind readers, and never that an effect was achieved. The report lists what was measured; the first look and the reviewer judge the rest.
