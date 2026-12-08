# Typography

Choosing and pairing type, and reviewing it on the rendered page.

Skills:

- `lazuli-typography-choose-and-pair`: Use when type must be chosen or paired before a page exists ("which fonts should this site use", "pick a heading and body font", "type scale for a new brand", "give this product a typographic voice").
- `lazuli-typography-screen-review`: Use when a page, mock or component already exists and its type needs judging or fixing ("the text is hard to read", "check the line length and line height", "is my font actually loading", "headline wraps badly", "check the Portuguese version", "the accents look wrong").

## How it runs

`rules/typography/` holds rules to choose and pair type (`TC`), review it on the rendered page (`TR`) and adapt it to a language (`TA`). `check-design` measures the fonts Chrome really rendered (fallbacks), line length, line height, body size, the size scale, heading hierarchy and one-word last lines in headings. Every numeric limit is a hypothesis with an id in `rules/typography/HYPOTHESES.md`, so typography findings are hints, never failures. Two skills carry the content: `lazuli-typography-choose-and-pair` and `lazuli-typography-screen-review`.

## Rules

### Create

#### TC1 Choose the type for the voice and the goals

Choose type from the declared voice and the goals of the piece, never from a favorite list. Write the voice in three adjectives first, name two or three real alternatives with the voice each one carries, then pick one and say what it gives up.

- Why: Letterforms speak before the words do. The same sentence reads as ceremony in a high contrast serif, as candor in a plain grotesque and as play in a rounded sans, so the type is a decision about the effect, not a finish applied at the end.
- Origin: Hypothesis
- Source: Our claim, not verified yet. It follows the kit thesis that every design piece is a hypothesis about an effect on people.
- When to break: When the brand already owns a typeface and a redesign of the type is not on the table. Then the work moves to scale, weight and spacing around it.
- Effect of the break: The viewer reads the brand's established voice and trusts its continuity, so the page feels familiar and dependable rather than newly invented.
- Test: The choice is written down with the voice words, at least two alternatives and the trade-off. Fail if the font is justified only by taste ("it looks modern") or by being the default of the tool.
- Example: A notary office: voice "exact, calm, old-fashioned on purpose". Alternatives: a sturdy text serif, a neutral grotesque, a slab. Pick the serif and give up the contemporary feel.
- Counterexample: The default system sans kept on every project because nobody decided anything.
- Checked by: your agent or a reviewer

#### TC2 Few families, each with a job

Use few font families on one page, each with a different job (titles, text, code or numbers). Add weights and sizes of a family before adding another family.

- Why: Each family is a new voice in the room. When voices multiply without a reason, the page reads as assembled rather than composed.
- Origin: Hypothesis H4
- Source: Our claim, not verified yet. The limit of 3 is a candidate in rules/typography/HYPOTHESES.md.
- When to break: An editorial or poster-like piece where each section is its own voice, a specimen page, or a collage meant to feel collected.
- Effect of the break: The viewer feels variety, play and a curator's hand, so the page reads as a gallery of voices instead of one calm voice.
- Test: The measurer lists the families that rendered text and their glyph counts. Fail if more than the candidate limit, unless each extra family has a stated job.
- Example: A serif for titles, a grotesque for text, a mono for prices and codes.
- Counterexample: Five families picked one at a time for five components.
- Checked by: check-design, `type.families`, cutoff `maxFamilies 3`

#### TC3 A scale with steps you can see

Build the sizes as a scale where every neighboring step is clearly different, and give each step one role. Two sizes that are almost the same look like a mistake, not a hierarchy.

- Why: People read the importance of text from its size before they read a word. Steps too close to tell apart make the levels blur, and the eye has no order to follow.
- Origin: Hypothesis H5
- Source: Our claim, not verified yet. The ratio is a candidate in rules/typography/HYPOTHESES.md.
- When to break: A dense data interface where small steps keep many levels in a tight space, or a deliberate one-size page where weight and color carry the hierarchy.
- Effect of the break: The viewer feels calm uniformity or the precision of a tool, so the page reads as quiet and exact instead of loud and ranked.
- Test: The measurer lists the distinct sizes in use and the step between neighbors. Hint if any step is below the candidate ratio.
- Example: 14, 18, 24, 32, 48 px, each with one role.
- Counterexample: 15, 16, 17 and 18 px used for four different things.
- Checked by: check-design, `type.scale`, cutoff `minStepRatio 1.125`

#### TC4 Pair by contrast of structure

Pair families that differ clearly in structure (serif with sans, narrow with wide, geometric with humanist). Never pair near twins: two grotesques that differ by a hair look like a rendering error.

- Why: A pair works by contrast, with one family leading and the other supporting. Near twins neither agree nor contrast, so the difference reads as an accident.
- Origin: Hypothesis
- Source: Our claim, not verified yet.
- When to break: One superfamily with serif and sans cuts designed together, or a single family used alone with weight as the only contrast.
- Effect of the break: The viewer reads one coherent voice with variation inside it, so the page feels unified and quiet rather than a conversation between two voices.
- Test: Name the structural difference between each pair of families on the page. Fail if you cannot name one, or if the two are the same classification with similar proportions.
- Example: A transitional serif for titles with a humanist sans for text.
- Counterexample: Helvetica for titles and Arial for text.
- Checked by: your agent or a reviewer

#### TC5 Body size for the reading distance

Set the body size for the real reading distance and device, not for the design tool. Phones are held close and desktops are read at arm's length, so a body size that works on one can be too small or too large on the other.

- Why: Size decides whether text is read or only looked at. Too small tires the eye and excludes people with weaker sight, and too large breaks lines early and spreads the text.
- Origin: Hypothesis H2
- Source: Candidate range from Butterick, Practical Typography, "Point size" (opened 2026-11-25: 15 to 25 pixels for body text on the web). Treated as a hypothesis until the A/B.
- When to break: Captions, legal text and data labels sit below the range on purpose. A hero lead paragraph may sit above it.
- Effect of the break: The viewer reads small text as secondary or fine print, and large text as an announcement, so the size itself sets the weight of the message.
- Test: The measurer reports the size of the body text. Hint if outside the candidate range, at each tested width.
- Example: A 17 px body on desktop and 16 px on a 390 px phone.
- Counterexample: A 12 px body copied from a mock that was viewed zoomed.
- Checked by: check-design, `type.body-size`, cutoff `minPx 15, maxPx 25`

### Review

#### TR1 Line length for comfortable reading

Keep the lines of running text inside a comfortable length, measured on the render at each width. Cap the width of text columns with a measure in characters (the ch unit) instead of letting text span the screen.

- Why: Lines that are too long make the eye lose its place on the return, and lines that are too short chop the sentence into fragments.
- Origin: Hypothesis H1
- Source: Candidate range from Butterick, Practical Typography, "Line length" (opened 2026-11-25: "Aim for an average line length of 45-90 characters, including spaces"). The limit applies per block (the average line of a block of at least 3 lines), not per line; the 3-line minimum is our claim. Treated as a hypothesis until the A/B.
- When to break: A narrow caption or sidebar, a poem or quote set in short lines, or a wide intro line that is only one or two lines long.
- Effect of the break: The viewer reads short lines as verse or ceremony and very long lines as a wall, so the line length itself sets the pace.
- Test: The measurer reports characters per line for every block of at least 3 lines. A block with fewer characters in all than minLines times minChars is a caption, not running text, and is not judged. Hint for each other block outside the candidate range. A block with short lines is judged only when the page's reading column could hold minChars at the block's own character width. The reading column is the widest width the page gives any of its running-text blocks: the viewport less the side padding and borders of the block and of every box that holds it, never wider than the viewport. A width or max-width set on a wrapper is the text's own measure, not a gutter, so a narrow text column is still judged (our claim: the source gives one range and says nothing of widths, so the floor is read where the page could hold it). The average is read over the block's full lines: its last line and each line that ends at a forced break end a paragraph and do not measure the column, so they are left out; a one-line block is read as it is, and a block with no full line (a verse or an address set line by line) is not judged (our claim). Known limit, also our claim: a page whose own padding gutters make that column too narrow is excused by this rule too, and gutters set by margins or by a width are not taken off.
- Example: An article column capped at 65ch.
- Counterexample: A paragraph that fills a 1440 px viewport at 150 characters per line.
- Checked by: check-design, `type.line-length`, cutoff `minChars 45, maxChars 90, minLines 3`

#### TR2 Line height that lets the lines breathe

Check the line height of every multi-line block against its size. Text needs more room as lines get longer; large headings need less.

- Why: Tight lines make the eye land on the wrong line, and loose lines fall apart into separate sentences.
- Origin: Hypothesis H3
- Source: Candidate range from Butterick, Practical Typography, "Line spacing" (opened 2026-11-25: 120% to 145% of the point size). The upper end is raised to 1.5 so the hint never argues against WCAG 2.2 Success Criterion 1.4.8 Visual Presentation (Level AAA, https://www.w3.org/TR/WCAG22/#visual-presentation, opened 2026-11-25), which asks that line spacing can be at least space-and-a-half within paragraphs. The same page says nothing about headings or display type, so the lower bound being skipped for display type (24 px and up, or 18.66 px and up at weight 700 or more, the WCAG 2.2 large scale that RV2 reads) is our claim, not the source's. Treated as a hypothesis until the A/B.
- When to break: A deliberately huge, tight headline (line height near 1) for impact, or a generous airy quote for calm.
- Effect of the break: A tight huge headline reads as one block with force, like a poster. An airy quote reads as slow and contemplative.
- Test: The measurer reports the line height ratio of each multi-line block. Hint for blocks outside the candidate range; a block at WCAG large scale is display type and is hinted only above the upper bound.
- Example: Body at 1.4, a display headline at 1.05 on purpose.
- Counterexample: A long paragraph at line-height 1.1 inherited from a heading style.
- Checked by: check-design, `type.line-height`, cutoff `minRatio 1.2, maxRatio 1.5`

#### TR3 The chosen font is the one rendered

Confirm on the render that the first declared font family is the one that painted the text. A webfont that failed to load, a missing weight or a wrong file name falls back silently to a system font.

- Why: The whole type decision exists only if the chosen font reaches the screen. A fallback keeps the layout and loses the voice, and nobody sees the error in the code.
- Origin: Hypothesis
- Source: Our claim, not verified yet. The check reads the fonts the browser actually used.
- When to break: A system font stack chosen on purpose, where the first name is a system font that may legitimately be absent on some devices.
- Effect of the break: The viewer sees the native look of their own device, so the page feels fast, familiar and unbranded.
- Test: The measurer lists text styles whose rendered family differs from the declared first family. Hint for each, with selector and rendered fonts.
- Example: A declared "Satoshi" that renders as Satoshi Medium in every heading.
- Counterexample: A declared brand serif that renders as Times New Roman because the font file path is wrong.
- Checked by: check-design, `type.fallback`

#### TR4 Heading levels look like their order

A higher heading level must not render smaller than a lower one. Check sizes against the levels, then check that weight and spacing agree with the order too.

- Why: Size is the first signal of rank. When an h2 is smaller than an h3 the page contradicts its own outline.
- Origin: Hypothesis
- Source: Our claim, not verified yet.
- When to break: A small, wide-tracked uppercase heading that outranks a larger one by position and contrast, such as a kicker above a title.
- Effect of the break: The viewer reads the small line as a label or a whisper that frames the large one, so the rank comes from position and contrast instead of size.
- Test: The measurer lists heading pairs where a higher level is smaller than a lower level. Hint for each pair.
- Example: h1 48 px, h2 32 px, h3 22 px.
- Counterexample: An h2 at 18 px under an h3 at 24 px because of a component style.
- Checked by: check-design, `type.hierarchy`

#### TR5 No one-word last line in a headline

Look at where each headline breaks at every width. A last line with a single word reads as an accident. Balance the lines (text-wrap: balance) or edit the words.

- Why: A lone word at the end of a headline shows that nobody looked at the break, and it weakens the first thing the page says.
- Origin: Hypothesis H6
- Source: Our claim, not verified yet.
- When to break: A last word left alone on purpose as a punchline or a pause.
- Effect of the break: The viewer pauses on the single word, which lands with emphasis, as the end of a sentence read aloud.
- Test: The measurer lists headings with two or more lines whose last line has one word. Hint for each.
- Example: A three-line headline balanced as 2, 2, 3 words.
- Counterexample: A headline whose last line is the single word "today".
- Checked by: check-design, `type.heading-rag`

### Adapt

#### TA1 Room for the longer language

When the page is translated, test the longest strings in the target language, not the source copy. Portuguese runs longer than English in labels, buttons and menus, so leave room instead of fitting the English length exactly.

- Why: A fixed-width button or a one-line menu that fits English can clip, wrap badly or overflow in the longer language, and the layout then looks broken in the market it was adapted for.
- Origin: Hypothesis
- Source: Our claim, not verified yet. It comes from the common experience that Portuguese copy is longer than English, not from a measurement we made.
- When to break: A compact, fixed-width interface (a toolbar, a data table header) where the grid must stay exact, so long strings are abbreviated by design instead of given more room.
- Effect of the break: The viewer gets a grid that stays exact and dense in both languages, and accepts that some labels are shorter and a little less clear. Check that every abbreviation is still understood without a tooltip.
- Test: Render the translated page at 390 px and 1440 px. Fail if any label is clipped, overflows its box or breaks a word in the middle.
- Example: A button that grows with its text and wraps to two lines on the phone.
- Counterexample: A 120 px wide button clipping "Solicitar orçamento".
- Checked by: your agent or a reviewer

#### TA2 The font covers the language

Check that the chosen font has every accent and symbol the language needs (for Portuguese: acute, grave, circumflex, tilde, cedilla, and the currency sign). Render real words with the accents, not only the alphabet.

- Why: A font without a glyph borrows it from another font, and a borrowed accent has a different weight and height. The text looks wrong exactly where the language is most itself.
- Origin: Hypothesis
- Source: Our claim, not verified yet.
- When to break: The display face lacks a glyph the language needs (for example ç or ã) and a designed companion font supplies it on purpose.
- Effect of the break: The viewer sees an honest, intentional substitution: the display voice carries the title and the companion glyph reads as a chosen detail, not as an error. Check the title at 1440 and 390 px and confirm the substituted glyph matches in weight and height.
- Test: Render a line such as "Ação, não, coração, à, é, ê, ç, R$ 1.299,90" in every family on the page. Fail if any glyph shows in another face.
- Example: A family that ships a Latin Extended subset loaded for the Portuguese page.
- Counterexample: A font subset limited to basic Latin, where "ç" and "ã" render in a fallback.
- Checked by: your agent or a reviewer

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | TR1 (line length) | Between 45 and 90 characters per line, judged per block (a block of 3 lines or more), not per line. Range from Butterick, Practical Typography, "Line length" (opened: "Aim for an average line length of 45-90 characters, including spaces"). The 3-line minimum is our claim. A block with fewer characters in all than minLines times minChars (135) is a caption, not running text, and is not judged. Short lines are judged only when the page's reading column (the widest width any running-text block is given: the viewport less the side padding and borders of the block and the boxes that hold it, never over the viewport) could hold 45 characters at the block's character width; a wrapper's width or max-width is the text's measure, not a gutter; our claim, the source says nothing of widths; a page whose own padding gutters narrow that column is excused too. The average is read over a block's full lines, its last line and lines that end at a forced break left out since they end a paragraph and do not measure the column, and a block with no full line is not judged; our claim. Observed so far, not evidence: at 390 px several kit sections read 44.0 to 44.8 on a column that holds 47 to 49 characters (features, services, app-download, catalog, faq, articles, case-study, stats, portfolio-index), within one character of the floor, and a change of composition did not move them; they are kept as readings, not tuned. | Reading time and comprehension of the same text at 40, 65 and 100 characters |
| H2 | TC5 (body size) | Body text between 15 and 25 px on the web. Range from Butterick, Practical Typography, "Point size" (opened: 15 to 25 pixels for body text on the web) | Reported comfort at the real viewing distance on desktop and phone |
| H3 | TR2 (line height) | Between 1.2 and 1.5 times the font size in multi-line blocks. Range from Butterick, Practical Typography, "Line spacing" (opened: 120% to 145% of the point size), upper end raised to 1.5 to agree with WCAG 2.2 SC 1.4.8 (AAA: line spacing at least space-and-a-half). Display type (WCAG 2.2 large scale: 24 px and up, or 18.66 px and up at weight 700 or more) is judged for the upper bound only; the page says nothing about headings, so that is our claim | Reading speed and "does the text feel airy or cramped?" at 1.1, 1.3 and 1.6 |
| H4 | TC2 (few families) | At most 3 font families rendered on a page. Our claim | Compare pages with 2, 3 and 5 families on "does it look designed or assembled?" |
| H5 | TC3 (visible scale) | Neighboring sizes in the used scale differ by at least 1.125 times. Our claim | Show scales with steps of 1.05, 1.125 and 1.25 and ask which levels people can tell apart at a glance |
| H6 | TR5 (heading rag) | A heading that wraps to a last line of one word is flagged. Our claim, a hint only | Ask "does the headline look finished?" for headlines with and without a one-word last line |

Generated from rules/typography/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/typography.md, then run node scripts/gen-area-docs.mjs.
