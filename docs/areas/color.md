# Color

Palette by intent, review on the rendered screen, culture and sector, states and signals.

Skills:

- `lazuli-color-palette-by-intent`: Use when choosing or proposing colors from scratch for a brand, landing page, product or interface from an intent, emotion or positioning ("make it feel trustworthy", "it must look premium", "something fun for kids"), or when a brief asks for a palette and only brings adjectives; it builds the palette from the effect it should have on people.
- `lazuli-color-screen-review`: Use when an interface, page, screenshot, mock or component already exists and its use of color needs judging or fixing ("review the colors", "why does this feel cheap, dull or noisy", "is the text readable", before shipping a generated screen).
- `lazuli-color-context-and-culture`: Use when a chosen palette must work for a specific audience, country, sector, age group, religion or moment ("does this work in Brazil?", "audience 50+", "health, food, bank or government brand", "pink and blue for girl and boy?"), or when someone claims a color "means" something.
- `lazuli-color-states-and-signals`: Use when defining or reviewing colors for error, warning, success, info, status, badge, notification, traffic light or any color that carries functional meaning in the interface, and whenever color blindness or color accessibility of those signals is in question.

## How it runs

`rules/color/` holds rules to build a palette by intent (`PA`), review it on the rendered screen (`RV`), adapt it to a culture, sector or audience (`CX`) and color states and signals (`ES`). Four skills carry the content: `lazuli-color-palette-by-intent`, `lazuli-color-screen-review`, `lazuli-color-context-and-culture` and `lazuli-color-states-and-signals`. `check-design` runs color with every other area unless `--area` narrows the run, for example `check-design ./index.html --area color`.

What is measured, on the render: the contrast of text against its real background (RV2, WCAG 2.2: 4.5:1 for normal text, 3:1 for large text), the same contrast for yellow or amber text (ES5), the area a saturated color covers (PA4), the share of text set in a chromatic color (RV3) and what stands out in a blurred first view (PA11 and RV9). RV2 and ES5 are norms: a fail sets exit code 1 and a declared break never waives it. The other cutoffs, the yellow text band of ES5 and the blur of the salience test included, are hypotheses with an id in `rules/color/HYPOTHESES.md`, so those findings are hints, never failures.

What your agent or a person judges: the intent behind the palette, its undertone and its companion colors, whether a color fits the sector, the culture and the audience, whether states stay apart in grayscale and with a color vision deficiency, whether a warning sits on a light background, and text on an image: check-design estimates the background there from the most common pixel under the text, and the check against the lightest pixel under it is yours. Most color associations the kit uses come from a survey of people in Germany (CX1). Those with a physical basis or an international convention travel without a test; outside Germany, the others are a hypothesis to test with the real audience.

## Rules

### Create

#### PA1 Choose the companion colors first

Never approve a main color alone. Define the colors that sit beside it first, because the chord decides the message.

- Why: A color is read through its company. Red with orange and violet reads as passion, with pink as tenderness, with black as aggression. The same hue changes meaning when its neighbors change.
- Origin: Published source
- Source: Heller, Psychology of Color, introduction (color chords); ch. Red s.2; ch. Green s.1
- When to break: A monochrome brand (one color plus neutrals). Even then, check that the neutrals do not form a negative chord with the color (see PA2).
- Effect of the break: The viewer reads a single, undiluted idea with no companion shaping it, so the color feels calm and unmistakable rather than layered.
- Test: In the render, list the chromatic colors that take the most area after the background. Pass if they belong to the chord of the chosen intent. Fail if any appears in the "avoid together" column or in the list of accidental combinations.
- Example: A wellness app with leaf green, light blue and white.
- Counterexample: The same green with black and violet, which reads as toxic or sinister.
- Checked by: your agent or a reviewer

#### PA2 No pure black on a warm or playful brand

On a cheerful, warm or childlike brand, keep pure black out of the visible companions of the main color. Use a graphite that carries the palette undertone, or a dark shade of the main color itself.

- Why: Adding black to a chromatic color pulls its meaning toward the negative side. Red with black reads as hatred or danger, yellow with black as a warning, green with black as sinister, orange with black as an alarm.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Red s.2; ch. Black s.5 to s.7; ch. Orange s.7
- When to break: When the intent is power, danger, mystery or nocturnal elegance. Confirm the product can carry that reading.
- Effect of the break: The viewer feels weight, tension or ceremony instead of warmth, so the brand reads as serious, dark or exclusive.
- Test: In the render, is there a black or near-black block touching the brand color that is larger than a typographic detail? If yes and the intent is not power, danger, mystery or night elegance, fail.
- Example: A delivery brand with orange, cream and toasted brown.
- Counterexample: A children's school in yellow and black, which reads as a construction stripe.
- Checked by: your agent or a reviewer

#### PA3 Opposite colors only by choice

Cross every pair of palette colors against the list of psychological opposites, and let an opposite pair appear only by choice. Opposites are red and blue, white and brown, black and pink, yellow or orange and gray, green and violet, gold and gray or brown, silver and yellow, blue and brown. Light, broken tones such as sand, beige and cream do not count as brown.

- Why: These pairs have contrary psychological effects (passion and reason, clean and dirty, hard and delicate, radiant and dull, natural and artificial, expensive and cheap, cold and bold, ideal and earthly). Placed together by accident they send a contradiction.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Blue s.14; ch. White s.5; ch. Gray s.2; ch. Pink s.4 and s.10
- When to break: When the pair is already accepted for that intent (red with blue for courage and dynamism, body and spirit), or when the contrast is the concept (pink with black, or with gray or silver, as a refinement path for pink). In both cases one of the two colors must clearly dominate by area.
- Effect of the break: The viewer feels deliberate tension between two ideas, a designed contrast, rather than a palette that contradicts itself.
- Test: List the opposite pairs present. Pass if there is none, or each pair is accepted for the intent or justified in writing and one color visibly dominates. Fail for an unjustified pair, or for two colors in similar areas.
- Example: A fintech with blue, white and gray.
- Counterexample: A "natural" brand with green and violet in equal areas.
- Checked by: your agent or a reviewer

#### PA4 One pure color per screen

Let only one color appear pure and bring the others broken, mixed with white, black or gray, in larger areas. The pure color is the chromatic color with the smallest area, usually the action or brand color.

- Why: A combination feels harmonious when a hierarchy of purity exists: one pure color supported by broken ones that take more space.
- Origin: Hypothesis H1, H2
- Source: Heller, Psychology of Color, ch. Gray s.17 (harmony by hierarchy, attributed to Goethe and read there as a taste of its era)
- When to break: Short, high-impact pieces (poster, banner, opening screen), where the pure color may dominate as long as the text passes WCAG.
- Effect of the break: The viewer is hit by the color at once and feels energy and impact, at the cost of calm and of room for the interface to breathe.
- Test: Measure the chromatic colors in the render. Pass if the most saturated one is also the one with the smallest area. Fail if the most saturated color is the background or the largest area on a screen meant for use.
- Example: Light sand background, dark brown text, a pure terracotta button.
- Counterexample: A pure blue background, pure green cards and a pure red button.
- Checked by: check-design, `color.area`, cutoff `minSaturation 60, minLightness 25, maxLightness 75, maxPct 25`

#### PA5 One undertone, warm or cool

Choose warm or cool before choosing hex values, and keep one undertone across the palette. Warm neutrals (cream, beige, reddish gray) go with warm accents; cool neutrals (bluish gray) with cool accents. Brown and gray have a temperature too and are not universal neutrals.

- Why: Colors that share a temperature combine with each other. A warm brown beside a pure cool blue, or a cool brown beside orange, clashes.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Pink s.12 (undertone typology of skin; extending it to palettes is our own step); ch. Brown s.6; ch. Gray s.0
- When to break: A single accent of the opposite temperature to draw the eye (an orange button in a cool interface). One element, not a system.
- Effect of the break: The viewer's eye is pulled straight to the one warm point, which feels like a signal instead of a mismatch.
- Test: Compare the background and surface neutrals side by side: do all lean yellowish or reddish, or all lean bluish? Pass if so. Fail if two neighboring surfaces lean opposite ways. Text may lean toward the brand hue without counting.
- Example: Bluish grays with a grayish brand blue.
- Counterexample: A beige card sitting against a blue-gray panel.
- Checked by: your agent or a reviewer

#### PA6 Keep the brand color clean

Keep the brand or action color clean. Avoid pale greenish yellow (read as envy, sickness, sulfur), brownish yellow (aged) and dull dark green on a brand that wants to feel noble. Muted tones belong only as supporting broken colors (see PA4).

- Why: Clean, luminous colors long signaled value and novelty, while turbid ones signaled poverty, age or illness.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Red s.9 and s.10; ch. Yellow s.6, s.12 and s.15; ch. Green s.1 and s.15
- When to break: A brand that wants to feel handmade, old or earthy, where the turbid tone is the message. Confirm with the audience that it reads as artisanal and not as dirty.
- Effect of the break: The viewer feels age, craft and earthiness, a worn authenticity, rather than polish and newness.
- Test: For brand and action colors only: beside a pure version of the same hue, does the color look dirty, grayish or greenish (for yellow)? If yes and no artisanal intent is declared, fail.
- Example: A clean golden yellow with dark text.
- Counterexample: A greenish straw yellow as the main color of a food brand.
- Checked by: your agent or a reviewer

#### PA7 Gold as a detail only

Treat gold as a detail: a seal, hairline, icon or border. On screen, fake the shine with a gradient whose base leans slightly red, or accept that it becomes yellow. Do not mix gold and silver in one emblem, and do not put gold beside flat yellow.

- Why: Gold convinces in small amounts. Spread over many points or large areas it becomes ostentation, and next to flat yellow it looks like fake gold. Silver is the discreet, modern version; gold is the version of pomp.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Gold s.1, s.10, s.12 to s.15 (when coloring squares of several sizes, gold is kept for the smallest); ch. Silver s.11 and s.12
- When to break: Ceremony, awards or commemorative editions, where power and solemnity are the message.
- Effect of the break: The viewer feels grandeur and ceremony, so the piece reads as an occasion rather than as understated quality.
- Test: Does gold appear only on small elements? Is flat yellow on the same screen? Fail if gold fills a background or a large block without a pomp intent, or if it sits with flat yellow.
- Example: A dark premium card with the logotype in a thin gold line.
- Counterexample: A gold background, gold headings, gold icons and a yellow button.
- Checked by: your agent or a reviewer

#### PA8 Test a color that goes against the subject

If the brand must be remembered, test a variant whose color goes against the subject. Never apply this to food or drink that is shown.

- Why: The obvious color of a subject adds nothing, while an unexpected color on a familiar shape draws attention. On food, an unexpected color causes disgust.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Pink s.10; ch. Orange s.5; ch. Blue (caption on oddly colored food); ch. Yellow s.17; ch. Green s.6
- When to break: When instant recognition matters more than memorability (signage, health, public utility): use the expected color.
- Effect of the break: The viewer recognizes the subject at once and feels safe and informed, with no surprise to remember.
- Test: Show the render for a few seconds to people from the audience and ask "what is this for?" (obvious variant), then a day later "which brand do you remember?" (unexpected variant). On food, fail if anyone says "spoiled" or "artificial" and that was not the goal.
- Example: A construction brand in strong pink and gray.
- Counterexample: A photo of pasta dyed blue to look innovative.
- Checked by: your agent or a reviewer

#### PA9 Premium means less color

For premium, renounce color. Traditional premium uses black, silver (or gold as a detail) and white. Unconventional premium uses violet, silver and gold as a detail. Keep saturated orange and pink from dominating luxury, bank or legal brands.

- Why: The elegant effect comes from giving up color (black, silver, white, finished gray), while flat orange and pink sound cheap or unserious.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Black s.16 and s.24; ch. Silver s.12; ch. Orange s.6; ch. Pink s.9; ch. Violet s.7
- When to break: A luxury brand that wants irony or youth: small orange or pink touches over a very sober base.
- Effect of the break: The viewer feels a wink of playfulness inside an otherwise serious brand, so it reads as confident and young rather than stiff.
- Test: On a premium brand screen, does saturated orange or pink cover more than a detail? If yes, fail.
- Example: A jeweler with a near-black background, white type and a silver hairline.
- Counterexample: A law firm with a vivid orange header.
- Checked by: your agent or a reviewer

#### PA10 Keep violet and orange out of a lasting brand color

For a long-lived brand, keep violet and orange out of the main brand color. Use them as swappable accents in a separate token.

- Why: Violet and orange go in and out of fashion and date a piece, while black, white and blue are more stable.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Violet s.12; ch. Orange s.6; ch. Black s.17; ch. White s.14
- When to break: Campaigns, seasonal products, brands that want to look avant-garde right now.
- Effect of the break: The viewer feels the moment and the trend, so the brand reads as current and short-lived instead of timeless.
- Test: Are violet or orange in the main brand token? If yes, fail for a long-term brand with no recorded decision.
- Example: An institutional blue brand with violet campaigns.
- Counterexample: A whole bank identity in 1970s orange and brown.
- Checked by: your agent or a reviewer

#### PA11 Cool and quiet behind, warm and strong in front

Put distant layers and backgrounds in cool or desaturated tones, and bring forward what should come first (action, highlight) in a warm or more saturated tone. Do not use red as the background of large areas, because it does not recede. Light colors work on top and heavy ones below.

- Why: Warm, saturated colors seem nearer and cool, muted ones seem farther away, so color can build depth and weight.
- Origin: Hypothesis H9
- Source: Heller, Psychology of Color, ch. Blue s.3; ch. Red s.8; ch. White s.15 (the blur test is a common design technique)
- When to break: A dark header is an accepted product pattern. The real problem is a whole screen that feels heavy on top and empty below.
- Effect of the break: The viewer feels a grounded, anchored page, with weight placed deliberately at the top rather than a loss of balance.
- Test: Blur the render until the text cannot be read and see what stands out. Pass if it is the main action. Fail if it is the background or a decorative element.
- Example: A light grayish-blue background with a coral button.
- Counterexample: A red background with a light-blue button.
- Checked by: check-design, `weight.order`

### Review

#### RV1 Judge the rendered screen with measurements

Judge the rendered screen, with measurements. Every opinion about color cites a measurement from the render: area, WCAG contrast ratio, hue, saturation and lightness, taken on desktop and on mobile. If the screen cannot be rendered, mark the review "unverified" and state no contrast ratios.

- Why: The effect of a color exists only on the assembled screen, with its neighbors, its area and its light. The code does not show that.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Green s.1 (green changes with light, so test under the light of use); ch. Gray s.1 (gray changes with its surroundings). The demand to measure is our own method built on this.
- When to break: Never for approval. A first opinion without an environment may exist, labeled as a guess.
- Effect of the break: The viewer of the review receives an early hunch rather than a verdict, which feels quick and provisional, never settled.
- Test: Each problem in the report has a measurement taken from the render. Fail if any comes with only an adjective ("feels heavy") or with a contrast ratio calculated in the head.
- Example: On the mobile viewport the blue background takes the largest area after white and is the most saturated color on screen (PA4).
- Counterexample: The colors are a bit strong.
- Checked by: your agent or a reviewer

#### RV2 Text contrast on its real background

Measure text contrast against the real background where the text appears (card, image, band), never against the page body. Test gray text, borders and placeholders on every surface they sit on. WCAG minimums are 4.5:1 for normal text and 3:1 for large text (24 px, or 18.66 px bold) and for interface components.

- Why: The same color looks lighter or darker depending on its surroundings, and grays are the most affected.
- Origin: Norm
- Source: WCAG 2.2, success criteria 1.4.3 and 1.4.11; Heller, Psychology of Color, ch. Gray s.1 and s.11 (gray adapts to its surroundings)
- When to break: Decorative or disabled text is outside the minimum under the norm. Even so, keep it recognizable.
- Effect of the break: The viewer reads the element as inactive or secondary, which is the intent, as long as it is still recognizable.
- Test: The list of elements below the contrast minimum is empty in the measurer. For text on an image, sample the lightest pixel under the text in the render and compute the ratio with it.
- Example: Gray #6B7280 passes on white (4.83:1) and fails on a #F3F4F6 card (4.39:1), so swap to #4B5563 (6.87:1).
- Counterexample: A #9CA3AF placeholder approved because it looked legible in the design tool (2.54:1 on white).
- Checked by: check-design, `color.contrast`, cutoff `normal 4.5, large 3`

#### RV3 Dark text for reading, color for small accents

Set running text in a dark neutral (graphite carrying the palette undertone). Chromatic color belongs only to a link (on the clickable span), a short label, a highlighted number or an icon. Never an entire paragraph in red, orange or yellow.

- Why: At close range and in long text, any chromatic color gets in the way of reading. Dark text on light is the most credible, and text in a vivid color looks like an ad and gets ignored.
- Origin: Hypothesis H10
- Source: Heller, Psychology of Color, ch. Yellow s.8 (far and near call for different colors; up close color tires); ch. Red s.19 (red text draws attention but looks like advertising and goes unread); ch. Black s.24 (black on white looks more truthful)
- When to break: A short brand title may use the brand color if it passes WCAG.
- Effect of the break: The viewer treats the colored line as a brand voice or a call to attention, so it feels loud and promotional rather than informative.
- Test: Is any paragraph or block of running text in a chromatic color? Fail if yes. The measured share of chromatic text helps find it, but the criterion is the block, not the percentage.
- Example: An article in #1F2937 with underlined blue links.
- Counterexample: A whole legal notice in red "to draw attention".
- Checked by: check-design, `color.text-chroma`, cutoff `maxChromaticPct 10`

#### RV4 Light background to use, dark to display

Use a light background for use and a dark one for display. Reading screens and long work sit on a light background. Dark backgrounds suit a product hero, portfolio, gallery, player, or an optional dark mode (very dark gray instead of pure black, with less saturated accents).

- Why: For reading, light background with dark text is easier, and the reverse tires. Colors glow more on black, so a dark background works to show, but it smothers color on large surfaces meant for use.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Yellow s.8 (light background, dark letters); ch. White s.14 (colors on white glow less than on black, but black does not suit large surfaces). The dark-mode rules are our own hypothesis.
- When to break: An audience that spends hours in dark environments (video editing, an IDE). There dark is the default, and RV2 applies even more strictly.
- Effect of the break: The viewer feels immersion and focus in a dim, cinematic space, with colors that seem to glow.
- Test: Is the screen for reading or a long form, with a dark dominant background and no audience justification? Fail if yes.
- Example: Documentation on white, with a dark hero on the product landing page.
- Counterexample: A long form on black with electric blue fields.
- Checked by: your agent or a reviewer

#### RV5 Neighbor colors need a lightness gap

Between two neighboring chromatic colors, create a clear difference in lightness (one much darker) or separate them with white, black or a neutral. Classic cases are saturated blue with red, red with green, and light blue with light green.

- Why: Two saturated chromatic colors of similar lightness side by side fight each other and shimmer, worst among light colors.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Blue s.12 (luminous blue and luminous red together flicker); ch. Yellow s.8 (chromatic colors should come with white or black; equal intensity makes it worse)
- When to break: A pop or festival look in a short piece, accepting the discomfort.
- Effect of the break: The viewer feels buzz and visual excitement, which suits a party and tires anyone who has to read.
- Test: In a grayscale render, do two touching chromatic colors turn into nearly the same gray? If yes and there is no neutral between them, fail.
- Example: A red seal with a white border on a blue band.
- Counterexample: Text #E11D48 on a #2563EB background (1.10:1).
- Checked by: your agent or a reviewer

#### RV6 Color must fit what the person is doing

Ask whether the color fits what the person will do here. Never put a filter or overlay that changes the color of the food on food photos. Keep waiting, health and public service environments free of a dominant red.

- Why: A color irritates when it does not match the function of the place, and food is the context where color perception is most critical.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Red s.20 to s.22 (a red canteen alters the food; an all-red public office shocks); ch. Blue s.1
- When to break: A brand that builds identity on strangeness, outside food and health.
- Effect of the break: The viewer feels a deliberate, slightly unsettling strangeness, which can be memorable where the setting is not about eating or care.
- Test: Is there a colored overlay or filter on a food photo? Is red the dominant color on a health or public service screen? Any yes fails.
- Example: A menu with a warm neutral background and unfiltered photos.
- Counterexample: A menu with a red overlay on every photo.
- Checked by: your agent or a reviewer

#### RV7 Finish makes gray and brown feel premium

On screen, "material" means texture, image, shadow, type and spacing. A premium gray needs finish, because flat generic gray reads as cheap. Brown enters as a photo or texture of a natural material, not as a solid hex on a button or large background.

- Why: The same color looks costly or cheap depending on the material. Gray and green are the most sensitive, and brown is accepted as a material (wood, leather) but rejected as a flat color.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Gray s.12 to s.14; ch. Green s.17; ch. Brown s.1 and s.7; ch. Yellow s.12. The translation to screens is our own.
- When to break: A utilitarian interface, where flat gray is expected and no premium is promised.
- Effect of the break: The viewer feels plain function with no pretense, so the interface reads as honest and practical rather than luxurious.
- Test: Does a brand that calls itself premium put most of the screen in one flat gray with no image or texture? Is a solid dark brown the background of a large block? Any yes fails.
- Example: A furniture store with wood photos and a cream background.
- Counterexample: A cafe with a flat brown background across the whole page.
- Checked by: your agent or a reviewer

#### RV8 Warm the white for long use and care

In a product for long use, emotional health, education or citizen service, warm the white: a slightly warm background, illustrations, photos of people, a warm accent. Pure white is right for hygiene products and laboratories.

- Why: Absolute white says cleanliness, but in excess it turns cold and recalls a hospital. Very white spaces welcome people only with some touch of warmth.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. White s.7 (negative association with hospital white; hospitals soften with light yellow and pink; an all-white room welcomes only with small colored objects)
- When to break: When the message is asepsis or precision.
- Effect of the break: The viewer feels clinical cleanliness and exactness, so the screen reads as precise and trustworthy in a technical way.
- Test: Does the intent include welcome while the screen is almost all pure white, with no image or warm accent? Fail if yes.
- Example: A therapy app with a cream background and peach illustrations.
- Counterexample: A psychological care portal all in white, gray and cold blue.
- Checked by: your agent or a reviewer

#### RV9 One protagonist per screen

Give one protagonist per screen. Whatever must be noticed gets the strongest treatment and the rest do not compete with it. One primary action carries the pure action color. Secondary actions use an outline, a neutral or a broken version of the same color. Nothing decorative has the same saturation as the primary button.

- Why: Attention goes to the one element treated most strongly, and any rival with equal strength splits it.
- Origin: Hypothesis H9
- Source: Heller, Psychology of Color, ch. White s.19 and s.20 (etiquette: only the bride wears white, guests do not compete). Translating this to interfaces is our own hypothesis.
- When to break: Screens that choose among equivalent options (plans side by side).
- Effect of the break: The viewer feels a fair choice between equals, with nothing pushing them toward one option.
- Test: In the blurred render, is the primary action what stands out most? Is there more than one solid button in the action color in the same viewport without justification? Fail if it does not stand out or if there is a contest.
- Example: A checkout with a solid "Pay" and "Back" as plain text.
- Counterexample: Four colored buttons of equal intensity at the top.
- Checked by: check-design, `weight.order`

### Adapt

#### CX1 Know where each color meaning comes from

Classify the origin of every color association before trusting it, on four levels. (1) Physical basis, which travels well: red as fire and blood, blue as sky, distance and cold, green as vegetation, black as night, white as light and visible cleanliness, brown as earth and roast. (2) International convention, which travels well: traffic lights, prohibition signs with a red border, black on yellow for danger, green for emergency exit, the white flag of surrender. (3) European or German, a hypothesis elsewhere: blue as fidelity, yellow as betrayal and envy, green as hope, violet as penance, gray as boredom and cruelty. (4) German idiom, which does not travel: avoid it.

- Why: Associations have different origins, and only those tied to physical experience or to international convention tend to hold in another country.
- Origin: Hypothesis
- Source: Heller, Psychology of Color, introduction (German sample, associations lived and rooted in language); ch. Red s.2; ch. Green s.13; ch. Blue s.25. The four-level classification is our own.
- When to break: If local research on the audience exists (yours or someone else's), it outweighs this classification.
- Effect of the break: The viewer meets an association grounded in their own local evidence, so it feels natural to them instead of imported.
- Test: The palette document lists each association with its level from 1 to 4. Fail if a level 3 association is presented as fact for a non-European audience, or if any level 4 appears.
- Example: Blue conveys trust (level 3, strong hypothesis; illustrative example of a logged check, not real data: tested with 6 people, 5 said "bank or insurance").
- Counterexample: Yellow conveys betrayal, so avoid it, said about a brand in a non-European market.
- Checked by: your agent or a reviewer

#### CX2 Check mourning, celebration and sacred colors

For a specific audience or market, check death, celebration and sacred colors against this list. White is mourning in part of Asia (tied to rebirth), so a plain matte white can read as a funeral. Red is happiness, marriage and money in China and India. Yellow is majesty and wisdom in China (the imperial color) and divine worth in India. Green is sacred in Islam, so linking it to something bad is unthinkable there. Orange or saffron is enlightenment in Buddhism. Orange and green carry sectarian weight in Ireland. Violet is penance and liturgical mourning in Catholicism. In translation, English "purple" is violet and German "pink" is magenta.

- Why: The colors of death, celebration and religion are among those that change most between cultures.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. White s.9 and s.10; ch. Red s.6; ch. Yellow s.14; ch. Green s.10; ch. Orange s.10 and s.12; ch. Violet s.3 and s.6; ch. Pink s.9
- When to break: A global product with no dominant audience: prefer level 1 and 2 associations (see CX1).
- Effect of the break: The viewer meets a neutral, broadly safe palette that offends no one and also belongs to no one in particular.
- Test: For each target market in the briefing, the palette was checked against this list and the result is written down. Fail if any Asian or Islamic market has no check.
- Example: A Lunar New Year campaign in red and gold.
- Counterexample: Gift packaging in white and matte gray for the Chinese market.
- Checked by: your agent or a reviewer

#### CX3 Climate changes warm and cool

Let climate change the value of warm and cool. In cold countries warm colors sound good. In a hot climate the coolness of blue becomes pleasant freshness and red can sound threatening. Treat blue, aqua green and white as reading as freshness and relief in a hot country, as a favorable hypothesis. Test seasonal palettes (winter, Christmas, summer) against the audience's real climate on that date.

- Why: The felt temperature of a color depends on the weather of the viewer. A European winter and Christmas palette of white, silver, ice blue and snow does not match a December that is summer in the southern hemisphere.
- Origin: Hypothesis
- Source: Heller, Psychology of Color, ch. Red s.4 (red evil in ancient Egypt, beautiful in Russia); ch. Blue s.7 (in hot countries the cold of blue is welcome); ch. White s.13 (the winter chord holds for Germany, the author warns). Applying this to a specific country is our own hypothesis.
- When to break: A brand that sells exactly the European or Nordic imaginary.
- Effect of the break: The viewer feels a deliberate escape to another climate, a fantasy of winter that reads as exotic rather than local.
- Test: If the piece is seasonal, the palette was compared with the audience's real climate on the date. For freshness, ask 5 people "warm, neutral or cool?".
- Example: A summer campaign with pool blue, white and sun yellow in a hot country.
- Counterexample: A Christmas store in a tropical city with ice-blue snow and silver.
- Checked by: your agent or a reviewer

#### CX4 Match the palette to the audience age

Match the palette to the audience age. Up to about 25, black and intense colors work and pink infantilizes. For 50 and older, avoid a palette dominated by black, gray and brown. Light, luminous colors and adult pink are accepted. Do not use lilac as "the color of the mature woman", because it is a stereotype.

- Why: Taste in color shifts with age. Black is strongly preferred by the young and rejected by the old, pink is rejected by the young and accepted by older people, brown and gray are rejected more with age, and luminous colors gain appeal.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Black (age preference data) and s.17 (black flatters a young face and hardens a mature one); ch. Pink (age preference) and s.4; ch. Brown s.1; ch. Gray s.1; ch. Yellow (luminous colors and age); ch. Violet s.18
- When to break: A brand that deliberately breaks the age stereotype (for example, a 60+ product with a young, dark look). Test it with the audience.
- Effect of the break: The viewer feels addressed as someone ageless, with a bolder, more modern identity than their age group is expected to like.
- Test: Cross the briefing audience with the palette. Fail if the audience is 50 and older and black, gray or brown dominate the screen. Fail if the audience is teenage and the main color is light pink with no declared intent.
- Example: A health app for people over 60 with a light background, blue and coral.
- Counterexample: A portal for retirees on a black and gray background.
- Checked by: your agent or a reviewer

#### CX5 Do not code gender by color alone

Do not use color as the only code for gender in a product, form or chart. In data, mark gender with a label and a shape, and avoid pink and blue by default.

- Why: Pink for girls and blue for boys is about a century old, settled internationally only around 1970 and already losing force. Before that, pink was at times a boy's color.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Pink s.5; ch. Blue s.10 and s.11; ch. Red s.5
- When to break: A client explicitly asks for the convention for a traditional children's product. Record that it is a commercial choice.
- Effect of the break: The viewer reads an immediate, traditional shorthand for a gendered product, which feels familiar and conventional rather than neutral.
- Test: In charts and gender selectors, a text label exists, and color alone does not tell the categories apart.
- Example: An audience chart with orange and teal and a written legend.
- Counterexample: A form that switches its theme to pink when "female" is selected.
- Checked by: your agent or a reviewer

#### CX6 Check the palette against the sector

Check the palette against the sector's expected chord and its trap. If the palette leaves what the sector expects, write down the reason (differentiation) and the risk.

- Why: The same chord pleases in one sector and fails in another, because color is judged by the function of the product.
- Origin: Published source
- Source: Heller, Psychology of Color, synthesis of several chapters (cited line by line in the sector reference)
- When to break: When every competitor uses the same chord and differentiating is worth the risk (see PA8).
- Effect of the break: The viewer notices a brand that stands apart from its category, which feels fresh and memorable, with the risk of seeming off for the product.
- Test: The palette was compared with the sector line and each deviation has a written reason. Fail if it lands in a sector "trap" without a reason.
- Example: A fintech in blue and white with a green accent for gains.
- Counterexample: A natural food brand in silver, violet and black.
- Checked by: your agent or a reviewer

#### CX7 Check the political history of the colors

Check the political and persecution history of the palette in the destination country. From the source material, brown is tied to Nazism in Germany, yellow was a mark of exclusion (the yellow star imposed on Jews, which is why liturgies use gold), pink was the triangle of the Nazi camps, and red belongs to left-wing movements. For Brazil the source says nothing, so treat as a hypothesis to check the recent political use of national and party colors and the colors of regional football clubs, by asking the client.

- Why: Colors carry political and persecution uses that weigh heavily in certain countries.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Brown s.11; ch. Yellow s.12 and s.13; ch. Pink s.5; ch. Red s.15. The items on Brazil are our own hypothesis.
- When to break: It is never broken; it is only decided with information.
- Effect of the break: Choosing against a known political reading makes the viewer feel a deliberate and informed stance, which reads as either bold or tone deaf depending on the audience.
- Test: For a public campaign, government or social cause, there is a line stating the political weight of the palette in the country and who it was checked with.
- Example: A city hall that avoids the mayor's party color in its institutional identity.
- Counterexample: A German clothing brand with brown uniforms for its staff.
- Checked by: your agent or a reviewer

#### CX8 Name colors by role in tokens, by value in copy

In copy, product names and public token names, use the name that carries the wanted value. In a technical token, use a role name (action-primary), not a color name, so the color can change without lying.

- Why: The same tone gains or loses value with its name: a handsome yellow becomes "golden" or "honey", and gray becomes "silvery" or "graphite". Advertising knows this.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Yellow s.4; ch. Silver s.13; ch. Gold s.15. The token rule is our own hypothesis.
- When to break: When the valued name promises something the color does not deliver (calling flat yellow "gold" makes it worse, see PA7).
- Effect of the break: The viewer reads the plain color name as honest and literal, which feels modest, with no borrowed prestige.
- Test: Product copy and color variants use value names, and tokens use role names.
- Example: A "graphite" variant of a headset.
- Counterexample: A "gray" variant on a premium product page.
- Checked by: your agent or a reviewer

### Signals

#### ES1 Follow the signal color convention

Follow the signal convention. Error and destructive action are red. Warning is yellow or amber. Success is green. Information is blue or neutral. Prohibition is red with a circular shape, and danger is a yellow triangle with dark. Do not reinvent them (error in purple, success in blue) without a strong reason.

- Why: Red for stop, prohibition and error, yellow with black for caution and danger, orange for a very visible alert, and green for cleared and ok are international conventions precisely because they were standardized.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Red s.12 and s.16; ch. Yellow s.9; ch. Green s.21; ch. Orange s.7
- When to break: The brand is red or green and the state color collides (see ES6), or a financial market where the local up and down convention differs. The source records red for loss and black for profit in German accounting. Investment apps in Brazil tend to use green for up and red for down (a market hypothesis, to check in a competing product).
- Effect of the break: The viewer has to stop and decode an unfamiliar signal, so the state feels slower to read and easier to misjudge.
- Test: A table of states with color, icon and text. Each color matches the convention or has a written, justified deviation.
- Example: A red "Delete account" button, confirmed in a modal.
- Counterexample: "Saved successfully" in red because red is the brand color.
- Checked by: your agent or a reviewer

#### ES2 Never rely on color alone

Never rely on color alone. Every state has at least two channels: color plus icon, color plus text, or color plus position. A field with an error gets a colored border, an icon and a written message. A table status is a badge with a word, not only a colored dot.

- Why: When color is critical the information must also arrive through another channel. The traffic light solves this with a fixed position and a pictogram.
- Origin: Norm
- Source: WCAG 2.2, success criterion 1.4.1; Heller, Psychology of Color, ch. Red s.12 (fixed position in the traffic light, pictograms on the pedestrian signal); ch. Gray s.7 (color blindness)
- When to break: Not broken for critical states. For redundant decoration (a colored bar on a card that already has a title), it can be.
- Effect of the break: The viewer gets a quiet, minimal cue where nothing depends on it, which feels clean as long as no state is hidden by it.
- Test: Take a grayscale render. Every state is still identifiable without color. Fail if two states look the same.
- Example: "Payment declined" with an x icon and a light red background.
- Counterexample: A table row that only turns red when overdue.
- Checked by: your agent or a reviewer

#### ES3 Success and error differ in lightness

Make the success green and the error red clearly different in lightness (for example, error much darker than success), on top of the icon (ES2). In charts with two poles, prefer blue against orange over green against red.

- Why: The common form of color blindness confuses red and green, which can turn into the same brownish tone. People with it rely on prior knowledge and on lightness.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Gray s.7 (the red and green confusion, and the way a color-blind person compensates with prior knowledge and does not recognize an unexpected color). Blue against orange in charts is our own hypothesis.
- When to break: Not broken when the two states appear side by side.
- Effect of the break: The viewer who cannot tell red from green is forced to read the text, so the state loses speed for them and the icon becomes mandatory.
- Test: Simulate deuteranopia and protanopia (browser DevTools, Rendering, Emulate vision deficiencies) and view the render in grayscale. Do success and error stay distinguishable without reading the icon? If not, fail, and the icon stops being optional even after fixing the lightness.
- Example: Success #1A7F3C and error #7F1D1D (error much darker) with distinct icons.
- Counterexample: Success #1E7B3C and error #B42318 with almost equal lightness and no icon; or dots #15803D (ok), #B45309 (pending) and #DC2626 (error) that turn into the same gray; or #22C55E and #EF4444 with no label.
- Checked by: your agent or a reviewer

#### ES4 A signal must stand out from its surroundings

A signal must contrast with its surroundings, not merely be a strong color. If the interface is already very colorful or the brand uses the state color, give the state another reinforcement (shape, border, position, discreet movement). Before choosing the alert tone, look at the palette around it.

- Why: The red of a traffic light was chosen because it is rare in the landscape. Blue is lost in the sky and yellow is confused with street light.
- Origin: Hypothesis H9
- Source: Heller, Psychology of Color, ch. Red s.12 (traffic light colors chosen for contrast with the environment); ch. Yellow s.8 (first rule of signage: contrast with the surroundings)
- When to break: It is not broken; the reinforcement is adjusted.
- Effect of the break: The viewer finds the alert blending into its surroundings, so it feels easy to miss and the state loses its urgency.
- Test: Blur the render until the text cannot be read. The error or alert state is still the most salient point of its area. Fail if a neighboring decorative element has equal or greater salience.
- Example: In an orange brand app, a warning with an icon and a thick border, not only an orange background.
- Counterexample: A red error on a page with a red promotional banner right above it.
- Checked by: your agent or a reviewer

#### ES5 Warnings are a yellow background with dark text

Yellow is the background and dark is the text. A yellow or amber warning is always a light background or an icon, with dark text (very dark brown or near black). Never yellow or light orange text on white. For a high-impact alert (maintenance, physical risk), black on saturated yellow.

- Why: Black on yellow is the most legible combination at a distance. Use a light background with dark text, never the reverse, and combine chromatic color with white or black.
- Origin: Norm, with hypothesis H21
- Source: WCAG 2.2, success criterion 1.4.3; Heller, Psychology of Color, ch. Yellow s.8 (signage rules: maximum contrast, light in the background and dark in the letter, chromatic colors with white or black) and s.9
- When to break: In dark mode, yellow may be the color of short text on a dark background, as long as it passes 4.5:1.
- Effect of the break: The viewer feels a glowing highlight against the dark, which draws the eye to a short piece of text and reads as modern and urgent.
- Test: The contrast measurer shows no WCAG failures in the warning components. Also fail if any yellow or light orange text sits on a white or light background, even when it passes by a small margin. check-design applies this rule only to text whose color is yellow or amber (the yellow text band of hypothesis H21: HSL hue 40 to 70 degrees with saturation above 40%, a candidate value, not a norm) and that is marked or worded as a warning: the text or an ancestor up to its nearest section, article, aside or body has an ARIA role in the roles list, or a class or id containing a word of the marks list (our claim, hypothesis H21), or the text starts with a marks word followed by a colon. Yellow text that is not marked as a warning is judged by RV2 alone. When no such text is listed, ES5 is skipped, not passed. The light-background part is checked by eye.
- Example: A #FFF4CC band with #5C4400 text and a triangle icon.
- Counterexample: "Attention: password expires today" in #FACC15 on white.
- Checked by: check-design, `color.contrast`, cutoff `normal 4.5, large 3`, hypothesis H21 `minHue 40, maxHue 70, minSaturation 40`, list `roles`: alert, status, list `marks`: warn, warning, alert, caution, aviso, atencao, cuidado

#### ES6 State colors are for states only

Reserve the state tones (error, warning and success tokens) for states only. "New", "promo" and marketing badges use the brand color or their own accent, never the error red. If the brand is red, the error uses a visibly different red (darker) and always carries an icon.

- Why: Signal colors lose force when they appear everywhere. Yellow became unpleasant by being the warning color, red is the first color to tire when overused, and the red and orange of excessive advertising came to be ignored.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Yellow s.9; ch. Red s.1 and s.19; ch. Orange s.5
- When to break: Retail sales, where discount red is a price convention. Even so, keep it apart from the checkout error red.
- Effect of the break: The viewer reads red as price and excitement everywhere on the page, so an error loses its distinct, urgent meaning.
- Test: Search the CSS and tokens for the error hex. Fail if it appears in a component that is not a state (badge, highlight, illustration). When the brand has the same hue as the error, put the brand button and the error message side by side in the render, in normal and grayscale. If they look like the same color, darken the error or shift its hue, and keep the icon on the error.
- Example: A "New" badge in brand violet, with error in a reserved red.
- Counterexample: A notification counter, a promotional price and a form error all in the same #EF4444.
- Checked by: your agent or a reviewer

#### ES7 Severity runs yellow, orange, red

For severity (low, medium, high, critical) use the yellow, orange, red progression, with decreasing lightness and growing icons. Do not use this ladder for categories without order (product types), which call for colors with no hierarchy.

- Why: Yellow, orange and red form a ladder of intensity (light activity, agitation, peak), with orange as the road between the two.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Orange s.9 (intensification from yellow to red); ch. Red s.4 (the energy chord). The monotonic test is our own hypothesis.
- When to break: A scale from good to bad with a positive pole: green to neutral to red, taking the care of ES3.
- Effect of the break: The viewer reads a good-to-bad scale instead of an alarm ladder, so the positive end feels reassuring rather than merely mild.
- Test: Put the levels side by side in grayscale: they should form a monotonic sequence from light to dark. Fail if two neighboring levels look like the same gray.
- Example: Risk low #FCD34D, medium #F59E0B, high #EA580C, critical #B91C1C.
- Counterexample: Low risk in light red and critical in vivid orange.
- Checked by: your agent or a reviewer

#### ES8 Few colors in a chart, one highlight

Use few colors in a chart and one highlight. Secondary series go in neutral (gray with the palette undertone) and the series that tells the story in one strong color. For categories, use as few colors as possible with different lightness and a direct label on the line or bar where possible. If there are many categories, group them or highlight only the ones that matter. Sequential data uses one hue varying in lightness. Diverging data uses two opposite hues (blue against orange) with a neutral in the middle.

- Why: Two chromatic colors together get in each other's way, worse at equal intensity, and up close too much color tires.
- Origin: Published source
- Source: Heller, Psychology of Color, ch. Yellow s.8 (fourth signage rule, and the difference between seeing from far and from near). Sequential and diverging schemes are our own hypothesis, aligned with common data visualization practice.
- When to break: Maps and dashboards with many categories of equal importance. There use patterns, labels and interaction (a filter) instead of more colors.
- Effect of the break: The viewer must work to tell many equal categories apart, so the chart feels dense and exploratory rather than told as one story.
- Test: View the chart in grayscale: is every series still distinguishable or directly labeled? Is the main series the one that stands out most? Fail if not.
- Example: This year's revenue in strong blue, earlier years in light gray, a label at the end of each line.
- Counterexample: Nine categories in a saturated rainbow with a legend underneath.
- Checked by: your agent or a reviewer

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | PA4 (one pure color) | A saturated pure color covers between 5% and 15% of the area on a screen meant for use; above 25% fails | Correlate the measured area with the human choice "communicates better" |
| H2 | PA4 | Saturated means HSL saturation above 60% and lightness between 25% and 75% | Check whether the definition separates what raters call a "strong color" |
| H3 | PA2 (black inverts) | A black block above 5% of the area touching the brand color | Compare pages above and below the limit on cheerful brands |
| H4 | PA3 (opposites) | An area ratio of at least 4:1 between the two colors of an opposite pair | Pairs with different ratios, asking "does it look intentional?" |
| H5 | PA5 (undertone) | Warm neutrals with HSL hue from 0 to 60 degrees; cool ones from 180 to 260 degrees | See whether the range matches raters' warm and cool judgment |
| H6 | PA6 (purity) | Brand color with HSL saturation above 45%; greenish yellow fails at hue 50 to 65, saturation below 60% and lightness above 55% | Ask "does it look clean or dirty?" for yellows inside and outside the range |
| H7 | PA7 (metal) | Gold below 5% of the area, at most 2 types of element | Perceived ostentation against gold area |
| H8 | PA9 (elegance) | Saturated orange or magenta above 5% on a premium screen fails | "Does it look expensive?" against measured area |
| H9 | PA11, RV9, ES4 | A 20 px blur as the default for the salience test | Compare 10, 20 and 30 px with the element raters point to as most visible |
| H10 | RV3 (neutral text) | Text in a chromatic color below 10% of the total; a block above 80 characters in color fails. Chromatic means the largest and smallest RGB channels of the rendered text color differ by more than 40 (of 255) | Measure reading and comprehension in versions with and without |
| H11 | RV4 (dark background) | A dominant background with relative luminance below 0.2 on a reading screen fails; accents above 80% saturation on #000 in dark mode fail | Reported reading comfort |
| H12 | RV5 (vibration) | Two neighboring chromatic colors with a contrast ratio below 1.5:1 between them fail | The question "does any part bother the eyes?" |
| H13 | RV6 (function) | An overlay on food that shifts the mean hue by more than 10 degrees; saturated red above 5% on a health screen | Reported appetite and comfort |
| H14 | RV7 (finish) | Premium with more than 50% in a single flat gray; solid dark brown above 15% | "Does it look expensive?" |
| H15 | RV8 (white) | Pure white above 85% with no image or warm accent when the intent is welcome | "Does it feel welcoming or like a hospital?" |
| H16 | ES3 (red against green) | A contrast ratio of at least 1.5:1 between the success green and the error red | Test with deuteranopia simulation and, if possible, with color-blind people |
| H17 | ES6 (brand against error) | Brand and error of the same hue separated by at least 1.5:1 or 15 degrees of hue | Time to identify the error on a screen with the brand |
| H18 | ES7 (severity) | Neighboring levels with a luminance ratio of at least 1.2:1 | Correct ordering of the levels in grayscale |
| H19 | ES8 (chart) | At most 6 saturated colors in a categorical chart | Accuracy and reading time of the chart |
| H20 | CX4 (age) | An audience of 50 and older with more than 40% of the area in black, gray or brown fails | Preference of the 50 and older audience |
| H21 | ES5 (yellow text) | Yellow or amber text means HSL hue from 40 to 70 degrees with saturation above 40%. Text counts as a warning when it or an ancestor up to its nearest section, article, aside or body has a class or id containing one of these words, in English and Portuguese, compared without case or accents: warn, warning, alert, caution, aviso, atencao, cuidado; or when the text starts with one of them followed by a colon. The word list is our claim, WCAG and the source name no words for a warning; the ARIA roles alert and status also mark a warning, and they are a standard, not part of the claim | Check whether the band matches what raters call yellow or amber text on a light background. For the words, list the yellow texts the rule skips and the ones it judges on real pages, and ask raters which ones read as a warning; add the words they point to and drop the ones that catch no warning |

Generated from rules/color/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/color.md, then run node scripts/gen-area-docs.mjs.
