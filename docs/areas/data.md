# Data

Charts and dashboards whose message shows at first look: bars from zero, readable labels, series named at the data, few colors, and colors that stay apart for color vision deficiencies.

Skills:

- `lazuli-data-charts-and-dashboards`: Use when designing or reviewing charts and dashboards: choosing the chart form, axes and baselines, readable labels and legends, chart colors and color blindness, key numbers and panel layout, and whether the message shows at first look.

## How it runs

`rules/data/` holds rules to make charts (`DC`: the message as the title, the form for the comparison, bars from zero, series named at the data, color by intent, readable labels) and dashboards (`DD`: named questions, key numbers with their comparison, one look per measure, panel states, the order at the smallest width), and the checks (`DR`). One skill carries the content: `lazuli-data-charts-and-dashboards`. Run it with `check-design --area data`, for example `check-design ./report.html --area data`; a run without `--area` includes it.

What the chart measure reads: on an svg chart, the geometry and computed paint of its marks and texts, so it reads where the bars start against the axis ticks (DR1), the rendered size of each label (DR2), whether each series is named next to its data or only in a legend (DR3), the count of saturated series colors (DR4) and how far apart the series colors stay (DR5). On a canvas chart it reads the pixels only, as color buckets from the part of the chart in the first view: its colors are checked, its baseline, labels and legend are not. It reads the page at rest and never hovers, clicks or scrolls, so tooltips and interactive legends are not read. Gradient paints and clip paths other than one rect are noted as not read.

DR5 simulates protanopia, deuteranopia and tritanopia with the model of Machado, Oliveira and Fernandes (2009), "A Physiologically-based Model for Simulation of Color Vision Deficiency", IEEE TVCG 15(6) (matrices at severity 1.0 from the authors' page, https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html), plus grayscale, and measures the distance between two colors as CIE 1976 Delta E with the conversions of CSS Color 4. Milder deficiencies are not simulated. Each number of DR2 to DR5 is a hypothesis with an id in `rules/data/HYPOTHESES.md`, so those findings are hints, never failures; what has been observed so far comes from local fixtures only. DC6 (WCAG 2.2 1.4.1, never color alone) and DC7 (1.1.1, a text alternative with the message) are norms: a reviewer judges them, and a declared break never waives them.

The run writes the chart sheet `.lazuli/charts/<target key>/charts-<width>.png`: each chart as captured and in the four simulated views, printed as `Charts for review: <path>`. When the data area ran, attach that file to the `review-design` review, where the reviewer says in words what each view still shows; the capture does not carry it, and the first look never gets it. The post-edit hook writes no chart sheet. Whether the chart's message shows at first look (DR6) is never measured: the first look answers what the chart says, and the reviewer compares that with the goal's `Understand:` line. The report never says a chart is clear or accessible.

## Rules

### Create

#### DC1 One message per chart, written as its title

Before drawing, write the one thing the chart has to show as a sentence, and make that sentence the chart's title: the finding, not the topic. A second statistical line under it may say what the data is, where and when. When the data holds two messages, make two charts.

- Why: A title that states the finding tells the reader what to look for, so the chart confirms a message instead of asking the reader to find one; a topic title leaves every reader to draw their own, often different, conclusion.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (sections "What is the message?" and "Titles", opened 2026-11-26): asks whether a chart tries to communicate too many messages, and says the headline title should communicate the headline message of the chart, with a statistical subtitle saying what the data is, the geography and the time period. That the title is the place where the message is written for every chart, dashboards included, is our claim.
- When to break: A chart meant for exploration (a tool where the reader picks the series and the period) has no single finding; it may carry a topic title, declared with break-a-rule first, and says in its first line what the reader can explore.
- Effect of the break: The reader gets freedom to look for their own finding, at the cost of a chart that shows nothing at first look.
- Test: The reviewer reads every chart title and asks whether it states a finding a reader could check against the chart; the first look on the rendered page says what the chart shows, and the reviewer compares it with the title (DR6).
- Example: A line chart titled "Online sales passed store sales in March", with the subtitle "Monthly sales by channel, Brazil, 2025 to 2026".
- Counterexample: A chart titled "Sales by channel" with four lines and no hint of which change matters.
- Checked by: your agent or a reviewer

#### DC2 The form follows the comparison

Name the comparison the message makes, then pick the form for it: amounts and rankings in bars, change over time in lines (more than one time series always in lines, never in clustered bars), relation between two measures in dots, parts of a whole in bars, and in a pie or donut only when there are few parts that differ clearly. When no form fits, a table or one sentence with the number may be the answer.

- Why: Each form makes one comparison easy and the others hard: lengths from a common base are read well, angles and areas poorly, so the wrong form hides the message even when the data is right.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (sections "Statistical relationships", "Using bar charts" and "Using pie charts", opened 2026-11-26): a table matches statistical relationships (distribution, time series, ranking, deviation, correlation, magnitude, part-to-whole) to recommended chart types; it says to use a line chart instead of a bar chart when there is more than one time series, that small differences are hard to see on a pie chart, and that pie charts should be limited to a few categories. That lengths are read better than angles and areas is our claim here: no page on perception was opened in this task.
- When to break: An audience that knows one form by convention (a population pyramid, a candlestick chart for traders) may keep it for a comparison another form would show better, declared with break-a-rule first.
- Effect of the break: The familiar form is read without learning, at the cost of the comparison it does not make easy.
- Test: The reviewer names the comparison each chart makes from its title and checks the form against it; a pie with many similar parts, or two time series in clustered bars, is a finding.
- Example: Sales by region compared as horizontal bars sorted from largest to smallest.
- Counterexample: A pie of nine regions whose slices differ by a sliver, read only through a legend.
- Checked by: your agent or a reviewer

#### DC3 Bars start at zero, and a cut line axis says so

The value axis of a bar chart starts at zero, so the length of each bar is proportional to its value. A line chart may start its axis elsewhere only when the range is the message (values that never come near zero, a small change that matters), and then the axis shows the cut with a break mark, the cut starts at a round number, and the text alternative mentions it.

- Why: Bars are read by their length: a bar axis that does not start at zero makes a small difference look large. Lines are read by their slope and position, so a cut axis distorts them less, but only when the reader can see that it is cut.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (sections "Formatting bar charts", "Do not break the numerical axis on bar charts", and "Considerations for line charts", "Breaking the y-axis", opened 2026-11-26): breaking the numerical axis on a bar chart distorts the relative proportions of the bars; it is acceptable to break a numerical y-axis on a line chart when necessary, with a clear broken axis symbol, a break from a rounded number, and a mention of the break in the text description.
- When to break: None for bars: when zero hides the story, change the form (a dot plot, or the difference from an average) instead of cutting the bars. A line chart may cut its axis only as the rule says.
- Effect of the break: Not applicable to bars; a cut line axis shows the range at the cost of some mental effort from the reader.
- Test: The reviewer reads the lowest value of every bar chart's axis in the code or on the rendered page and checks that it is zero; for a line axis that does not start at zero, the reviewer looks for the break mark and the mention in the text alternative. check-design reads the base of svg bar charts (DR1).
- Example: A line chart of an immunisation rate whose axis runs over the upper part of the scale, with a broken axis symbol and the sentence "the axis starts above zero to show the fall" under it.
- Counterexample: A bar chart of inflation whose axis starts high, so a small fall looks like a collapse.
- Checked by: your agent or a reviewer

#### DC4 Name the series at the data, not in a legend

Write the name of each series next to its data: at the end of each line, on or beside each bar or slice, on the first cluster of a grouped bar chart. Use a legend only when direct labels cannot fit, and then keep the legend in the same order and orientation as the data and say so above the chart. Labels are dark text, not the series color, unless lines are so close that only color shows which label is whose.

- Why: A legend makes the reader match each name to its data by color, back and forth, which is slow for everyone and impossible for some people with color vision deficiencies; a name next to its data needs no matching.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (sections "Formatting line charts", "Labelling lines", and "Formatting stacked bar charts", "Legends", opened 2026-11-26): avoid legends unless necessary because they use colour to match labels to data; label lines directly, at the end of the line if needed; label stacks directly where possible; when a legend is needed, match the order and orientation of the data and state it above the chart; use black or dark grey text for labels.
- When to break: A chart whose series overlap so densely that no label fits next to its data (many lines in a small space) may use a legend, declared with break-a-rule first, ordered as the data; consider small multiples or a focus chart before.
- Effect of the break: The chart keeps every series, at the cost of a color matching step for the reader.
- Test: The reviewer lists each chart's series and checks that each name sits next to its data; a legend is a finding unless the chart cannot fit direct labels, and then its order is checked against the data. check-design hints with series named only in a legend or not at all (DR3).
- Example: A line chart with four lines, each named in dark text at its right end.
- Counterexample: A line chart with six colored lines and a legend in a box below it, in a different order than the lines.
- Checked by: your agent or a reviewer

#### DC5 Color by intent, one highlight and the rest neutral

Give color to the series that carries the message and keep the others neutral (a light grey), so the highlight is the first thing seen. Use few categorical colors, and when categories outgrow them, group the small ones or use small multiples. Show ordered data (low to high) in one hue from light to dark, and data that goes both ways from a middle value in two hues with a neutral middle. Status colors in a chart (an alert, a target missed) follow `lazuli-color-states-and-signals`, never a series color.

- Why: Color draws the eye before anything else in a chart, so it should point at the message; many strong colors compete with each other, and a rainbow scale on ordered data reads as categories instead of an order.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Considerations for line charts", "Alternative example: focus chart", opened 2026-11-26): give a colour to the line showing the series of interest and a light grey to all other lines; it says presenting many lines often makes the chart cluttered. The clauses on ordered data in one hue, on data both ways from a middle in two hues and on grouping categories are our claim: no page saying them was opened in this task.
- When to break: A chart whose categories are all equal in weight and must each be found (a map legend of parties) may color every category, declared with break-a-rule first, keeping the colors apart for color vision deficiencies (DC6).
- Effect of the break: Every category can be found by color, at the cost of a chart with no single point of attention.
- Test: The reviewer counts the strong colors of each chart and names the series each points at; the first look on the rendered page says what it saw first, and the reviewer compares it with the title. check-design counts the saturated series colors (DR4) and the pairs that come close in simulated color vision deficiencies (DR5).
- Example: A line chart where the company's own line is dark blue and the competitors' lines are light grey.
- Counterexample: A bar chart of eight months with a different bright color for every bar.
- Checked by: your agent or a reviewer

#### DC6 Never tell series apart by color alone

WCAG 2.2 1.4.1 Use of Color (level A): Color is not used as the only visual means of conveying information, indicating an action, prompting a response, or distinguishing a visual element. In a chart, every series and every meaning that has a color also has a second cue: a direct label, a position, a line style, a marker shape, a pattern, or a difference in lightness with a contrast ratio of at least 3:1 between the colors. A smaller difference in lightness is color alone (our claim).

- Why: People with color vision deficiencies, and anyone reading a grey print or a screen in sunlight, cannot match series by hue; a chart that conveys its series only through color, with a legend that only repeats the colors, fails them.
- Origin: Norm
- Source: W3C, Web Content Accessibility Guidelines (WCAG) 2.2, Understanding Success Criterion 1.4.1: Use of Color, https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html (sections "Success Criterion", "Intent" and "Failures", opened 2026-11-26): the criterion text quoted in the rule, level A; a note in "Intent" counts colors that also differ significantly in lightness as an additional visual distinction as long as the difference in relative luminance between the colors leads to a contrast ratio of 3:1 or greater; the failure F13 names a chart that conveys information by color with a text alternative that does not include the information conveyed by color. Related reading: Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (section "Graphical Objects", opened 2026-11-26), says each line in a graph is a graphical object whose contrast matters when it is required to understand the content.
- When to break: No break waives 1.4.1. A chart may lean on color for decoration that carries no information; the information itself always has a second cue.
- Effect of the break: Not applicable: the criterion is a norm of level A.
- Test: The reviewer covers the hue of each chart (in a grey or color vision deficiency view of the rendered page) and checks that every series can still be named; a series found only by its color is a finding. check-design hints with series named only in a legend or not at all (DR3) and with close color pairs, and writes the simulated views on the chart sheet (DR5).
- Example: Two lines, one solid and one dashed, each named at its end, that can still be told apart in grey.
- Counterexample: A red and a green line of the same lightness, named only in a legend of colored squares.
- Checked by: your agent or a reviewer

#### DC7 Every chart has a text alternative with its message

WCAG 2.2 1.1.1 Non-text Content (level A): all non-text content that is presented to the user has a text alternative that serves the equivalent purpose. For a chart, the text alternative states the message (the title's finding), the type of chart and the trend that supports it, including anything the chart shows only through color or annotation; a chart drawn as an svg or canvas has it through a name or a description in the page (our claim). Giving the data itself as a table next to the chart, or behind a link, is part of this rule (our claim).

- Why: A person who cannot see the chart gets the same message only from text; a text alternative that only repeats the title, or lists every point, does not serve the equivalent purpose.
- Origin: Norm
- Source: W3C, Web Content Accessibility Guidelines (WCAG) 2.2, Understanding Success Criterion 1.1.1: Non-text Content, https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html (sections "Success Criterion" and "Examples", "A data chart", opened 2026-11-26): the criterion text quoted in the rule, level A; the chart example gives a short label and a longer description that identifies the type of chart and summarizes the data, trends and implications, and provides the actual data in a table where possible and practical. Related: Government Analysis Function (UK), Data visualisation: charts, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Alternative text", opened 2026-11-26): the text description says what users should understand from the chart, not a literal description of every point.
- When to break: No break waives 1.1.1. A chart that is pure decoration (a sparkline whose trend is written in the text next to it) may be hidden from assistive technology, because the text next to it carries the information.
- Effect of the break: Not applicable: the criterion is a norm of level A.
- Test: The reviewer finds the text alternative of every chart in the code (its name, its description, the text under it) and checks that it states the finding of the title; a chart with no text alternative is a finding.
- Example: A bar chart followed by the sentence "Bar chart: the north region sold the most in 2026, ahead of the south and the centre" and a link to the data as a table.
- Counterexample: A canvas chart with no name at all, or an image whose alternative text is "chart".
- Checked by: your agent or a reviewer

#### DC8 Labels people read, with units and their number format

Set every chart label (axis ticks, series names, values, annotations) at a size people read at every width the page runs at, written horizontally, never scaled down with the chart. Every number carries its unit, and numbers use the audience's format: the thousands and decimal marks of their language, their currency sign. The size the kit uses is the hypothesis H1 in `HYPOTHESES.md` of this area.

- Why: A chart scaled to fit a phone shrinks its text with it, and a label nobody can read hides the message; a number without a unit or in a foreign format is misread even when it is legible. (our claim)
- Origin: Hypothesis H1
- Source: Our claim: the size is the round starting value of H1, set before any chart was measured. Related reading, not the source of the size and never a reason to move it: Government Analysis Function (UK), Data visualisation: charts, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Chart labels", opened 2026-11-26) asks for a large enough font for all labels, says it is not possible to suggest a specific minimum font size because images are resized when published, asks for horizontal text on axes, and for separators of thousands.
- When to break: A dense chart for a large screen only (a control room wall) may set smaller labels, declared with break-a-rule first, when the page never runs at a small width.
- Effect of the break: More labels fit, at the cost of the readers who view the chart closer or smaller than planned.
- Test: The reviewer reads the font size of chart labels in the code at the smallest width against H1 and checks that every number has a unit and the audience's format; the first look on the rendered page at the smallest width says whether the labels can be read. check-design reads the rendered size of svg chart labels (DR2).
- Example: An axis that reads "R$ 1.200 mil" for a Brazilian audience, with tick labels that stay the same size when the chart narrows.
- Counterexample: An svg chart scaled with its viewBox, whose tick labels shrink to a blur on a phone and read "1200000" with no unit.
- Checked by: your agent or a reviewer

#### DD1 Named questions for a named person, the most important first

Before laying out panels, write who reads the dashboard and the questions they come to answer, in order of importance. Each panel answers one of those questions, and the panel of the most important question comes first in reading order (top left in a left to right language). A panel that answers no named question is left out.

- Why: A dashboard built from the data that happens to exist shows everything with equal weight, and the person has to search it for the answer they came for; one built from their questions puts the answer where the eye starts. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this for dashboards. It extends to a screen of charts what the chart guidance says of one chart: Government Analysis Function (UK), Data visualisation: charts, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "What is the message?", opened 2026-11-26) asks to decide the message before choosing the chart.
- When to break: A monitoring wall whose every panel matters equally (a status board of servers) may give every panel the same weight, declared with break-a-rule first, and still names the person and the questions.
- Effect of the break: Nothing is ranked above anything else, at the cost of no starting point for the eye.
- Test: The reviewer asks for the named person and questions, matches each panel to a question and checks the reading order; the first look on the rendered page says what it saw first, and the reviewer compares it with the most important question.
- Example: A sales manager's dashboard whose first panel answers "are we on target this month?" and whose last answers "which product is slipping?".
- Counterexample: A grid of every chart the database can produce, in the order the tables were created.
- Checked by: your agent or a reviewer

#### DD2 A key number comes with its comparison

Every key number on a dashboard is shown next to what it is compared with: its target, the previous period, the same period last year, or a benchmark, with the difference written out and its direction named in words or a sign as well as color. A number shown alone is not a key number.

- Why: A number alone cannot be judged: the reader cannot tell whether it is good, bad or normal without its comparison, so the dashboard gives data without an answer. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this for key numbers. Related reading: Government Analysis Function (UK), Data visualisation: charts, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Considerations for line charts", "Breaking the y-axis", opened 2026-11-26) shows a chart improved by adding a target line as context.
- When to break: A number that has no meaningful comparison yet (the first month of a new product) may stand alone, declared with break-a-rule first, saying when its comparison arrives.
- Effect of the break: The number is shown as soon as it exists, at the cost of a reading the person cannot judge.
- Test: The reviewer lists every key number of the dashboard and checks that each has a comparison and a written difference; a lone number is a finding.
- Example: "Revenue this month: R$ 412 mil, target R$ 450 mil, below by R$ 38 mil".
- Counterexample: A large "R$ 412 mil" in a tile with a green arrow and nothing to compare it with.
- Checked by: your agent or a reviewer

#### DD3 The same measure looks the same in every panel

A measure keeps one color, one scale and one number format in every panel where it appears, and a category keeps its color across panels. Small multiples share their axes, so their marks can be compared directly; when a panel needs another scale, its axis says so.

- Why: Readers carry what they learned in one panel to the next: a color that changes meaning, or two panels with different scales side by side, make them compare things that are not comparable.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Considerations for line charts", "Alternative example: small multiples", opened 2026-11-26): in small multiple charts it is essential for all the y-axes to have the same scale to avoid misunderstandings. That the same holds for color, scale and number format across the panels of a dashboard is our claim.
- When to break: Small multiples whose values differ so much that a shared axis flattens all but one may use free axes, declared with break-a-rule first, with each axis labelled and the difference stated above them.
- Effect of the break: The shape of every series shows, at the cost of comparisons across panels that the reader must not make.
- Test: The reviewer lists the measures and categories that appear in more than one panel and compares their color, scale and format in the code; the reviewer also checks that small multiples share their axes.
- Example: Six regional line charts with the same value axis, each region in the same color it has on the map panel.
- Counterexample: A dashboard where revenue is blue in one panel and orange in the next, in thousands in one and in millions in the other.
- Checked by: your agent or a reviewer

#### DD4 Nothing decorates the data

Draw only what carries a value: no 3D shapes, no shadows, no textures, no ornamental gauges or dials, no shaded backgrounds or boxes around panels and legends that separate nothing, no thick or dark gridlines. Brand and personality go in the frame of the dashboard (type, the color of the highlight), never into the marks.

- Why: Decoration competes with the data for the eye and, in 3D or in gauges, distorts the lengths and angles the reader compares.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Formatting charts", "Keep it simple", opened 2026-11-26): avoid shaded backgrounds, unnecessary borders, boxes around legends and other content, patterns, textures and shadows, 3D shapes, unnecessary data markers on line charts, thick or dark gridlines. That ornamental gauges and dials belong to the same list is our claim.
- When to break: A single gauge for a value with a fixed, known range (a fuel level on a vehicle screen) may stay, declared with break-a-rule first, when its range and current value are written as text too.
- Effect of the break: A familiar picture of the range, at the cost of space and a slower reading than a bar.
- Test: The reviewer lists the visual effects in each panel's code (3D, shadows, gradients on marks, gauges, boxes, dark gridlines) and names the value each carries; an effect that carries none is a finding.
- Example: Flat bars on a white panel with light grey gridlines, the brand showing only in the title type and the highlight color.
- Counterexample: A 3D pie with a drop shadow next to three chrome speedometer gauges.
- Checked by: your agent or a reviewer

#### DD5 Every panel has its empty, loading and error states

Design each panel's states as well as its full one, with `lazuli-ui-states-and-system`: loading (the panel's frame stays in place), empty (says why there is no data and what makes it appear), error (says what failed and what the person can do), and partial or stale data (says the time of the last update). A panel never shows a blank chart or an axis with nothing on it as if it were data.

- Why: Real data is late, missing or wrong often; a panel with no designed state shows a blank or a zero line that the person reads as a real value, and a layout that jumps while panels load loses their place. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this for dashboard panels. The states themselves are the component states of the ui area, designed with the skill named in the rule.
- When to break: A panel fed by a value that is always present (a clock) may skip the empty state, declared with break-a-rule first; the error state stays.
- Effect of the break: Less to design, at the cost of an undefined screen if the value ever goes missing.
- Test: The reviewer finds the loading, empty, error and stale states of each panel in the code and checks what each says; a panel with only its full state is a finding.
- Example: A revenue panel that, with no sales yet, says "No sales yet this month. Sales appear here within an hour of the first order."
- Counterexample: A chart that renders an empty axis with a flat line on the zero mark when the request fails.
- Checked by: your agent or a reviewer

#### DD6 At the smallest width the panels stack in their order

At the smallest width the dashboard runs at, the panels stack in one column in the order of DD1, the most important first, and each chart keeps its labels readable (DC8) instead of shrinking to fit; a chart too wide to read becomes a simpler form, a table, or scrolls inside its own box with its labels in view.

- Why: A grid shrunk to a phone keeps every panel and loses every label; stacking keeps the order of the questions, so the first screen still answers the most important one. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this for dashboards. It applies to a dashboard the order of DD1 and the label rule of DC8.
- When to break: A dashboard that never runs below a desktop width (an internal wall screen) may skip the stacked layout, declared with break-a-rule first, saying the widths it supports.
- Effect of the break: One layout to design, at the cost of anyone who opens it on a phone.
- Test: The reviewer renders the dashboard at the smallest width and checks the order of the panels against DD1; the first look at that width says what it saw first and whether the labels can be read.
- Example: On a phone, the "are we on target?" panel fills the first screen, and the regional charts follow one per row with the same label size.
- Counterexample: A four column grid scaled down whole to a phone, with every chart the size of a stamp.
- Checked by: your agent or a reviewer

### Review

#### DR1 Bars start at zero, read from the chart

In every bar chart on the page, the value the bars grow from is zero on the value axis (DC3). check-design reads it from the rendered chart: the base the bars share and the value of that base on the axis ticks.

- Why: Bars are read by their length, so a base above zero makes a small difference look large; reading the rendered chart catches an axis a library cut on its own, which the code may not show.
- Origin: Published source
- Source: Government Analysis Function (UK), Data visualisation: charts, publication date 19 May 2022, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (sections "Formatting bar charts" and "Do not break the numerical axis on bar charts", opened 2026-11-26): breaking the numerical axis on a bar chart distorts the relative proportions of the bars. Reading the base value from the rendered svg, through the ticks fitted to a linear scale, is our claim.
- When to break: None for bars: when zero hides the story, change the form (DC2) instead of cutting the bars. A range drawn as floating bars is not read as bars from one base.
- Effect of the break: Not applicable to bars.
- Test: check-design reads each svg bar chart: the bars that share one base, and the value of that base on the axis when the tick numbers lie on a linear scale. Hint naming the base value and the tick range. Not read: the baseline of a canvas chart (read from its pixels only), stacked or floating bars, an axis whose ticks are not plain numbers on a linear scale (a log axis, dates), gradient paints and clip paths other than one rect; each is noted. The reviewer checks a cut line axis by DC3.
- Example: Bars of sales by region growing from the 0 tick of the axis.
- Counterexample: Bars whose axis starts at 50, so a region with 60 looks twice the size of one with 55.
- Checked by: check-design, `chart.baseline`

#### DR2 Chart labels are large enough

Every label of a chart (axis ticks, series names, values, annotations and the legend texts) renders at the size of H1 or larger at every width the page runs at (DC8).

- Why: A chart scaled down with its container shrinks its text with it; the rendered size, not the size in the code, is what the reader gets. (our claim)
- Origin: Hypothesis H1
- Source: Our claim, not verified yet. The H1 row says how the size was picked, before any chart was measured, and that published guidance gives no minimum size.
- When to break: A dense chart for a large screen only (a control room wall) may keep smaller labels, declared with break-a-rule first, as DC8 says.
- Effect of the break: More labels fit, at the cost of the readers who view the chart closer or smaller than planned.
- Test: check-design reads the rendered size of each text of an svg chart (its computed font size times the scale of its screen transform) at each width and hints with the labels under the cutoff of H1. Not read: the labels of a canvas chart (read from its pixels only), text drawn as paths, the chart's HTML title and caption, gradient paints and clip paths other than one rect. The first look at the smallest width says whether the labels can be read.
- Example: An svg bar chart whose tick labels keep their size when the chart narrows to a phone.
- Counterexample: An svg chart scaled with its viewBox whose tick labels render at a third of their size on a phone.
- Checked by: check-design, `chart.label-size`, cutoff `minLabelPx 12`

#### DR3 Series are named at the data, not only in a legend

In a chart with several series, each series is named next to its data (DC4); a series named only in a legend, or not named at all, is matched by color alone, which DC6 forbids for the information.

- Why: A legend makes the reader match names to data by color, back and forth, which some people with color vision deficiencies cannot do; a name next to the data needs no matching.
- Origin: Hypothesis H2
- Source: Our claim, a heuristic reading. It borrows WCAG 2.2 1.4.1 Use of Color (Understanding SC 1.4.1, https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html, opened 2026-11-26 for DC6) for a reading of the markup that can be wrong both ways, so it is a hypothesis hint and never a norm fail; the norm is DC6, judged by the reviewer. The definitions the reading rests on are in H2.
- When to break: A chart whose series overlap so densely that no label fits next to its data may use a legend, declared with break-a-rule first, as DC4 says; the series still need a second cue for DC6.
- Effect of the break: The chart keeps every series, at the cost of a color matching step for the reader.
- Test: check-design reads, in each svg chart with two or more series, the texts within reach of each series' marks or in the series' color, and the legend (an element whose class, id or label has the word legend). Hint naming the series found only in the legend and the count of series named neither at the data nor in the legend. Not read: the legend and labels of a canvas chart (read from its pixels only), a legend whose markup lacks the word (its swatches read as marks), gradient paints and clip paths other than one rect. The reviewer checks DC6 on the chart sheet.
- Example: Three lines each named in dark text at their right end, with no legend.
- Counterexample: Three lines named only in a box of colored squares under the chart.
- Checked by: check-design, `chart.direct-labels`

#### DR4 Few saturated colors per chart

A chart uses no more saturated colors for its series than the count of H3 (DC5); the other series are neutral, grouped, or split into small multiples.

- Why: Many strong colors compete for the eye and are hard to tell apart and to remember; a chart with one highlight and neutral series points at its message. (our claim)
- Origin: Hypothesis H3
- Source: Our claim, carried over from the color area of this kit: the count is that of color H19 (the hypothesis of ES8, few colors in a chart) and the definition of a saturated color is that of color H2 (the hypothesis of PA4), both unchanged. They are kit rules, not opened pages, so this rule is a hypothesis.
- When to break: A chart whose categories are all equal in weight and must each be found (a map legend of parties) may color every category, declared with break-a-rule first, as DC5 says.
- Effect of the break: Every category can be found by color, at the cost of a chart with no single point of attention.
- Test: check-design counts the saturated colors of each chart: the series colors of an svg chart, and the color buckets of a canvas chart from its pixels. Hint naming the chart and its saturated colors. Not read: an svg series in gray, gradient paints, clip paths other than one rect, and the pixels of a canvas outside the first view. The reviewer names the series each strong color points at.
- Example: A line chart with one blue highlight and four gray lines.
- Counterexample: A bar chart of nine months with a different bright color for every bar.
- Checked by: check-design, `chart.categories`, cutoff `maxCategories 6, minSaturation 60, minLightness 25, maxLightness 75`

#### DR5 Series colors stay apart for color vision deficiencies

Every pair of series colors in a chart stays at least the distance of H4 apart in normal vision and in the simulated protanopia, deuteranopia, tritanopia and grayscale views, unless both series are named at their data (DC4, DC5, DC6).

- Why: Two colors that look different in normal vision may be one color for a person with a color vision deficiency or on a grey print; a pair that stays apart in every view can be told apart by more readers.
- Origin: Hypothesis H4
- Source: The simulation is the model of Machado, Oliveira and Fernandes (2009), "A Physiologically-based Model for Simulation of Color Vision Deficiency", IEEE TVCG 15(6), from the authors' page https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html (Table 1, opened 2026-11-26): matrices for protanomaly, deuteranomaly and tritanomaly by severity, severity 1.0 being the highest severity or a case of dichromacy; the kit uses the columns at 1.0 and names them protanopia, deuteranopia and tritanopia. The page names no color space; the matrices are applied in linear sRGB (our claim). The distance is CIE 1976 Delta E in CIELAB, with the conversions of CSS Color 4, section 19 "Sample code for Color Conversions", https://www.w3.org/TR/css-color-4/#color-conversion-code (opened 2026-11-26). The cutoff is our claim (H4).
- When to break: Two series that never need to be told apart (both neutral context lines) may share close colors, declared with break-a-rule first.
- Effect of the break: One color fewer to choose, at the cost of two series a reader cannot tell apart.
- Test: check-design simulates each pair of series colors (svg series colors; the saturated buckets of a canvas chart) in the four views and hints with the pairs under the cutoff of H4, naming the views; a pair whose two series are both labeled at the data is not counted. It writes the chart sheet `.lazuli/charts/<target key>/charts-<width>.png`: each chart as captured and in the four simulated views, for the reviewer only (the post-edit check writes no sheet). Not read: gradient paints, clip paths other than one rect, the pixels of a canvas outside the first view, and severities below 1. The reviewer says in words what each view of the sheet still shows.
- Example: A blue and an orange line that stay apart in every simulated view.
- Counterexample: A red and a green line of the same lightness that become one brown line with deuteranopia.
- Checked by: check-design, `chart.cvd`, cutoff `minDeltaE 10, minSaturation 60, minLightness 25, maxLightness 75`

#### DR6 The chart's message shows at first look

A reader who sees the page once says the chart's message (DC1): the finding of its title, the comparison its form makes and the series that carries it.

- Why: A chart can pass every measure and still show nothing at first look; only a reader who did not make it can say what it shows. (our claim)
- Origin: Hypothesis H5
- Source: Our claim, not verified yet. The H5 row says how the first look is to be validated; no number is used.
- When to break: A chart meant for exploration has no single message (DC1); it may skip this check, declared with break-a-rule first, and the first look then says what the reader can explore.
- Effect of the break: The reader gets freedom to look for their own finding, at the cost of a chart that shows nothing at first look.
- Test: Judged at first look, never measured: the goal's `Understand:` line states the chart's message; the first look (`lazuli capture`, then `record-first-look`) is asked, from the captures only, what the chart says, and the reviewer compares that answer with the Understand line. The first look never sees the review sheet. Reported in words; the CLI never says a chart is clear.
- Example: The goal says "online sales passed store sales in March" and the first look answers "online overtook the stores in March".
- Counterexample: The maker approves a chart of four equal lines because they know which one matters.
- Checked by: your agent or a reviewer

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | DC8 (chart labels are set at a size people read at every width) | Cutoff: minLabelPx 12. How it was picked: a round starting value, our claim, set before any chart was measured. Published guidance opened on 2026-11-26 is related reading and never moves it: Government Analysis Function (UK), Data visualisation: charts, https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/ (section "Chart labels") asks for a large enough font for all labels and says it is not possible to suggest a specific minimum font size. What is measured: the rendered size of each chart text (axis ticks, series names, values, annotations, and the legend texts), the computed font size times the scale of its screen transform, at each width; the chart's HTML title and caption are not chart labels. Limits: canvas text is not read (a canvas chart is read from its pixels only); a label can be large and still unreadable on its background or in a thin weight; text drawn as paths is not text. Observed so far, not evidence (local fixtures only): rainbow.html, 9 labels at 9 px at 1440 and 390 px (hint); bars-zero.html, bars-truncated.html, log-axis.html, lines-legend.html and lines-direct.html, every label at 12 px or more at both widths (pass); the labels of canvas-bars.html are not read. | Needs pairs of the same chart with labels under and over the cutoff, shown at the smallest width to readers of the audience, checked for how many read the values correctly |
| H2 | DR3 (series are named at the data, not only in a legend, chart.direct-labels) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; the reading rests on definitions fixed before any chart was measured: `LEGEND_WORD` (a legend is an element whose class, id or label has the word legend), `SWATCH_PX` (a legend swatch is at most 24 px on both sides), `LABEL_GAP_PX` (a text within 8 px of a series' marks labels it, each text labeling at most the one series whose marks are nearest), a text in the series' own color labels it, and axis texts (tick numbers, texts under an axis, grid or tick class) never name a series. It borrows WCAG 2.2 1.4.1 for a heuristic reading, so it is never a norm fail; the norm is DC6, judged by the reviewer. Limits: a legend whose markup lacks the word is read as marks (its swatches become series); a series told apart by dash or marker shape is still counted, since only names are read; value labels do not name series; a canvas chart's labels and legend are not read (pixels only); a series drawn through `use` with paint set on the referenced shapes is read with the `use`'s paint; gradient paints and clip paths other than one rect are not read. Observed so far, not evidence (local fixtures only): lines-legend.html names Online, Retail stores and Partners only in the legend at 1440 and 390 px (hint); rainbow.html names its nine series only in the legend (hint); lines-direct.html and lines-direct-close.html label every series at the data (pass); canvas-bars.html is not read for labels. | Needs pairs of the same chart with direct labels and with a legend only, shown to readers of the audience, checked for how many match every series to its data, and how fast |
| H3 | DR4 (few saturated colors per chart, chart.categories) | Cutoff: maxCategories 6, minSaturation 60, minLightness 25, maxLightness 75. How it was picked: carried over unchanged from the color area, the count of color H19 (ES8, at most 6 saturated colors in a categorical chart) and the definition of a saturated color of color H2 (PA4: HSL saturation above 60 percent, lightness from 25 to 75 percent), set before any chart was measured; never tuned here. What is measured: the series colors of an svg chart, and for a canvas chart the color buckets of its pixels (4 bits per channel, mean real color per bucket) covering at least `MIN_SERIES_SHARE` of the capture; the saturated ones are counted with the color measurer's rounded HSL. Limits: an svg series in gray is never counted; canvas antialiasing may add a bucket over `MIN_SERIES_SHARE`; a canvas outside the first view, or still changing, is not read; gradient paints and clip paths other than one rect are not read. Observed so far, not evidence (local fixtures only): rainbow.html uses 9 saturated colors (hint) at 1440 and 390 px; lines-legend.html, lines-direct.html, bars-zero.html and canvas-bars.html stay at or under the count (pass); the busy canvases of canvas-busy.html were not read. | Needs charts with 3, 6 and 9 saturated series colors shown to readers of the audience, checked for accuracy and reading time of the chart, as color H19 asks |
| H4 | DR5 (series colors stay apart for color vision deficiencies, chart.cvd) | Cutoff: minDeltaE 10, minSaturation 60, minLightness 25, maxLightness 75. How it was picked: minDeltaE is a round starting value, our claim, set before any chart was measured; the saturation keys are those of color H2 and only say which canvas buckets are read as series. The model: Machado, Oliveira and Fernandes (2009), matrices of Table 1 of the authors' page at severity 1.0 (the page's "highest severity or a case of dichromacy"), applied in linear sRGB (our claim, the page names no space), the result clamped and encoded with the CSS Color 4 conversions; grayscale is the sRGB gray of the WCAG 2 relative luminance; the distance is Delta E 1976 in CIELAB (CSS Color 4 conversions, D65 to D50 by Bradford). A pair is close when any of normal vision, protanopia, deuteranopia, tritanopia or grayscale is under the cutoff, unless both series are labeled at the data. Limits: the simulation is of dichromats; severities below 1 (the anomalous trichromacies most people with a deficiency have) are not read; a mark's size and its neighbors change how far apart colors must be, and the distance ignores both; canvas series are only the saturated buckets, so a gray canvas series is never compared; gradient paints and clip paths other than one rect are not read. Observed so far, not evidence (local fixtures only): lines-legend.html, #5a9824 and #d26c3c at Delta E 0 with grayscale and 3.9 with deuteranopia (hint); canvas-bars.html, the same pair read from pixels (hint); rainbow.html, 12 close pairs; lines-direct.html passes in every view; lines-direct-close.html has one close pair labeled at the data, not counted. | Needs pairs of charts whose series colors are under and over the cutoff, shown to readers with protanopia, deuteranopia and tritanopia (and in grey print), checked for how many match every series |
| H5 | DR6 (the chart's message shows at first look) | Our claim, judged in words; no number is used as a cutoff. How it was picked: the kit leaves to the first look what no measure can say (whether the message shows); the CLI never says a chart is clear. The goal's `Understand:` line states the chart's message; the first look (`lazuli capture`, `record-first-look`) sees only the captures, never the chart sheet, and says what the chart says; the reviewer compares that with the Understand line. Limits, as GR5 and the first look: an agent's reading is not a person's; an agent may know a common chart from training; the answer is reported in words only and is not counted beyond the first look record. Observed so far, not evidence (local fixtures only): no first look of a chart has been recorded yet. | Validated with the same captures shown to people from the audience, comparing the message each states with the first look's answer and the Understand line; the look holds when they name the same finding |

Generated from rules/data/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/data.md, then run node scripts/gen-area-docs.mjs.
