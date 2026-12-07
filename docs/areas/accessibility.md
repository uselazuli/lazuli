# Accessibility

WCAG 2.2 checks that run with every other area.

Skills:

- `lazuli-accessibility-check`: Use when a page, mock or component exists and needs checking against WCAG 2.2 ("is this accessible", "can keyboard users reach everything", "check this page against WCAG", "buttons without names", "focus indicator", "tap targets too small", "screen reader"), alongside the work of any other area.

## How it runs

`rules/accessibility/` holds WCAG 2.2 rules as norms, split by principle: `AP` (perceivable), `AO` (operable), `AU` (understandable) and `AR` (robust). Each norm cites its success criterion and level, and `check-design` runs them with every other area unless `--area` narrows the run. It checks accessible names, image alternatives, page language and title, focus visibility, focus not entirely covered (2.4.11), target size (2.5.8), reflow at 320 px (1.4.10) and text spacing (1.4.12). A norm fail sets exit code 1 and a declared break never waives it. The heading outline and the generic link phrase list are hints. The report names the criteria it checked and never says a page is accessible: screen reader flow, keyboard use beyond the first Tab stops, captions and cognitive load stay with your agent or a person. The skill is `lazuli-accessibility-check`; contrast stays in the color rules (RV2).

## Rules

### Checks

#### AO1 Keyboard focus is visible

Give every element that can take keyboard focus a visible focus indicator. Do not remove the outline without putting a clearly visible one in its place.

- Why: A keyboard user finds their place by the focus indicator. When it disappears, the person cannot tell what Enter or Space will act on.
- Origin: Norm
- Source: WCAG 2.2, success criterion 2.4.7 Focus Visible (level AA). Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm has no exemption for a missing indicator, and a declared break never waives it. What a designer can vary is how the indicator looks: an outline, a ring, an underline, a color or background change, as long as the change is visible when the element is focused with the keyboard.
- Effect of the break: No effect is bought by hiding focus. Varying the style changes the brand voice of the page: a thick offset ring reads as bold and technical, a quiet underline as editorial.
- Test: The measurer presses Tab through the page, for the first stops only (the report says how many were reached), and compares a picture of each focused element with one taken without focus. Fail for each element where nothing changed. Keyboard operability beyond those first stops is not measured.
- Example: A 2 px outline offset by 2 px on links and buttons.
- Counterexample: A reset style with outline: none on every link and no replacement.
- Checked by: check-design, `a11y.focus-visible`

#### AO2 Focus is not hidden by other content

Make sure a focused element is not entirely covered by content the page itself placed on top, such as a sticky header, a cookie banner or a chat widget. Leave scroll padding so focused elements land clear of fixed bars.

- Why: If the focused element sits under a fixed bar, the keyboard user is working blind: the indicator is there, but nobody can see it.
- Origin: Norm
- Source: WCAG 2.2, success criterion 2.4.11 Focus Not Obscured (Minimum) (level AA): the focused component is not entirely hidden by author-created content. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The minimum level only fails when the element is entirely hidden, so partly covered is allowed by the norm itself. A declared break never waives it. What a designer can vary is how it is met: scroll-padding-top equal to the sticky bar height, a bar that hides on scroll down, or a non-modal banner the user can dismiss.
- Effect of the break: No effect is bought by letting a bar cover focus. Varying the bar changes how much screen the page keeps: a bar that retracts frees space at the cost of motion.
- Test: For each element reached with Tab, the measurer asks which element is on top at the points of the focused element's box. Fail if all of them are covered by another element that is not part of it. Partly covered passes. Only the first stops are measured.
- Example: A sticky header with scroll-padding-top set to its height.
- Counterexample: A fixed cookie bar that sits over the last form field when it takes focus.
- Checked by: check-design, `a11y.focus-obscured`

#### AO3 Targets are at least 24 px

Make clickable and tappable targets at least 24 by 24 CSS px, or, for a smaller target, leave enough space that a 24 px circle centered on it does not intersect another target or the 24 px circle of another undersized target.

- Why: Small targets packed together cause mistaken taps for people with tremor, large fingers or a mouse they cannot steady.
- Origin: Norm
- Source: WCAG 2.2, success criterion 2.5.8 Target Size (Minimum) (level AA): 24 by 24 CSS pixels, with exceptions Spacing, Equivalent, Inline, User agent control and Essential. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm itself exempts a target with enough spacing around it, a target whose function exists in another conforming control on the page, a link inside a sentence or limited by the line height of its text, a control whose size the browser sets and the page does not change, and a presentation that is essential or legally required. A declared break never waives it. What a designer can vary is how it is met: a larger hit area through padding, more space between small icons, or an equivalent larger control.
- Effect of the break: No effect is bought by shrinking a target under the norm. Varying the spacing changes density: small icons with generous gaps look light and airy, bigger targets look sturdy.
- Test: The measurer lists visible interactive elements smaller than the minimum whose 24 px circle meets another target's box, leaving out links in a sentence, targets that have the spacing around them and controls whose size the browser sets and the author did not change. Fail if any. The Equivalent and Essential exemptions need a person's judgment and are not measured.
- Example: Two 16 px icon buttons set 12 px apart, whose 24 px circles do not touch.
- Counterexample: Two adjacent 16 px close and open icons with no gap.
- Checked by: check-design, `a11y.target-size`, cutoff `minPx 24`

#### AO4 The page has a title

Give every page a title element that names the page and tells it apart from the other pages of the site.

- Why: The title is the first thing a screen reader announces and the label of the browser tab and of the history. An empty title leaves the person unsure where they landed.
- Origin: Norm
- Source: WCAG 2.2, success criterion 2.4.2 Page Titled (level A). Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm has no exemption for a missing title, and a declared break never waives it. What a designer can vary is the wording: the order of page name and site name, its length and its tone.
- Effect of the break: No effect is bought by an empty title. Putting the page name first helps people who scan many tabs, putting the brand first favors recognition.
- Test: The measurer reads document.title. Fail if it is empty. It checks that a title exists, not that it describes the page: a person or the agent judges the wording.
- Example: "Pricing | Acme".
- Counterexample: A page with an empty title element, shown in the tab as its URL.
- Checked by: check-design, `a11y.title`

#### AP1 Images have a text alternative

Give every content image a text alternative that says what the image is for. Mark purely decorative images as decorative (an empty alt attribute) so assistive technology skips them.

- Why: A person who cannot see the image gets nothing from it unless the page says what it carries. An image with no alternative is announced as a file name or skipped without a word.
- Origin: Norm
- Source: WCAG 2.2, success criterion 1.1.1 Non-text Content (level A). Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm itself exempts decorative content, and the way to use that exemption is to mark the image decorative, not to leave it unmarked. A declared break never waives this norm. What a designer can vary is how the requirement is met: a short alternative, a longer description nearby, or the text of the surrounding link or caption when it already says everything.
- Effect of the break: No effect is bought by skipping the alternative. Varying the wording changes only how much a screen reader user hears: a short alternative keeps the flow, a long one gives the full picture.
- Test: The measurer lists the images in the accessibility tree that have no text alternative and are not marked decorative. Fail if any. It checks that an alternative exists, not that the words are right: a person or the agent reads the alternatives and judges them.
- Example: A product photo with alt "Blue ceramic mug, 300 ml, on a wooden table", and a flourish divider with alt="".
- Counterexample: A hero photo with no alt attribute, announced as its file name.
- Checked by: check-design, `a11y.alt`

#### AP2 Content reflows at 320 px

Make the content usable in one column at a viewport 320 CSS px wide, without scrolling sideways to read text. Parts that need a two-dimensional layout (maps, diagrams, video, games, data tables) may scroll in both directions.

- Why: People who zoom in or use a narrow window need to read line by line. A page that forces sideways scrolling at that width makes every line a trip back and forth.
- Origin: Norm
- Source: WCAG 2.2, success criterion 1.4.10 Reflow (level AA): content presented without loss of information or functionality and without two-dimensional scrolling at a width equivalent to 320 CSS pixels for vertical scrolling. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm itself exempts content that needs two-dimensional layout, so a wide data table or a map may scroll. A declared break never waives this norm. What a designer can vary is how it is met: stack columns, wrap or truncate with a way to see the rest, or put only the table in a scrolling container while the text around it reflows.
- Effect of the break: No effect is bought by letting the page scroll sideways. Varying the layout changes the reading rhythm: a single column reads as a list, a collapsed table trades density for a tap to expand.
- Test: The measurer opens the page at a 320 px wide viewport and reports whether the page scrolls sideways and which elements reach past the edge, leaving out tables, images, code, canvas, video and frames. Fail if content other than those exceptions overflows. The 256 px height rule for horizontal scrolling is not measured.
- Example: A card grid that becomes a single column at 320 px, with a wide price table inside its own scrolling box.
- Counterexample: A fixed 960 px wrapper that makes the whole page scroll sideways on a phone.
- Checked by: check-design, `a11y.reflow`, cutoff `width 320`

#### AP3 Text survives the spacing override

Make sure no text is cut off or overlapped when a reader sets line height to at least 1.5 times the font size, paragraph spacing to 2 times, letter spacing to 0.12 times and word spacing to 0.16 times. Do not size boxes so tightly that more space breaks them.

- Why: Readers with dyslexia or low vision often set their own spacing. Fixed-height boxes and clipped containers then hide words or stack them on top of each other.
- Origin: Norm
- Source: WCAG 2.2, success criterion 1.4.12 Text Spacing (level AA): line height 1.5, paragraph spacing 2, letter spacing 0.12 and word spacing 0.16, all times the font size. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm itself lets a language or script that does not use one of these properties conform using only the ones it does use. A declared break never waives this norm. What a designer can vary is the design around it: let boxes grow with their text (min-height instead of height), use a layout that wraps, and keep clipping for purely decorative overflow.
- Effect of the break: No effect is bought by clipping text under the override. Varying how boxes grow changes the page's rhythm: containers that grow keep the content whole at the cost of a less rigid grid.
- Test: The measurer applies the four values with an injected style on a copy of the page and lists text that is cut off by its box or overlaps another text block. Fail if any.
- Example: A card whose height follows its text, which just gets taller when spacing grows.
- Counterexample: A banner with a fixed height of 80 px and overflow hidden, where the second line disappears.
- Checked by: check-design, `a11y.text-spacing`, cutoff `lineHeight 1.5, paragraphSpacing 2, letterSpacing 0.12, wordSpacing 0.16`

#### AP4 Headings outline the page

Use heading elements to give the page an outline: one h1 for the page, and sections under it at the next level down without skipping levels.

- Why: Screen reader users jump from heading to heading to find their way. Gaps in the outline make the structure harder to read, and a page with no h1 does not say what it is about.
- Origin: Published source
- Source: W3C WCAG 2 Techniques, G141 Organizing a page using headings (opened 2026-11-25: https://www.w3.org/WAI/WCAG22/Techniques/general/G141): headings should be properly nested, for example h1 followed by h2, h2 followed by h2 or h3. The page lists it as related to 1.3.1 (advisory) and 2.4.10 Section Headings (sufficient, AAA). It is not a requirement of its own, and it does not forbid skipped levels or several h1 elements, so findings are hints.
- When to break: Several h1 elements or a skipped level can be a legitimate choice, for example a visual size that does not match the document level. Level jumps are only a hint here: the technique is advisory for 1.3.1 and sufficient for 2.4.10 (AAA), and neither makes a skipped level a failure. What a designer can vary is the visual size: style an h2 to look like an h1 instead of choosing the element by size.
- Effect of the break: Choosing the element by its look gives the page the exact size it wants and gives up a clean outline for people who navigate by headings. Keep size and level separate to have both.
- Test: The measurer lists the headings in document order. Hint if there is no h1 or a level is skipped going down. It does not judge whether the heading text describes its section (that belongs to 2.4.6 and needs a reader).
- Example: h1 for the page title, h2 for sections, h3 inside a section.
- Counterexample: An h1 followed directly by an h4 chosen because it looks the right size.
- Checked by: check-design, `a11y.headings`

#### AP5 The page does not scroll sideways at any checked width

Make the page fit the viewport at every width you check, not only at 320 px: no content past the right edge that makes the whole page scroll sideways.

- Why: When lines run past the edge of the viewport, people scroll back and forth to read each line, lose their place and spend more effort. A phone at 390 px meets this as surely as a zoomed window at 320 px.
- Origin: Published source
- Source: W3C, Understanding SC 1.4.10 Reflow (WCAG 2.2), https://www.w3.org/WAI/WCAG22/Understanding/reflow.html, section "Intent", opened 2026-11-27: the criterion lets users enlarge content without scrolling in two dimensions, and when lines of text extend beyond the edge of a viewport, users are forced to scroll back and forth to read line by line. The section "Why specifically 320px and 256px?" says 320 CSS px was chosen as a reasonable minimum size. Applying the same reading at widths other than 320 px is our claim, so findings are hints; AP2 stays the norm at 320 px.
- When to break: Content that needs two-dimensional layout (a map, a wide data table, a diagram) may scroll inside its own box. The break that is not worth taking is the whole page scrolling sideways because one block is a few pixels too wide. Log a break when a width is consciously left out of the audience's devices.
- Effect of the break: Letting the page scroll sideways at a width keeps a decorative block wider than the screen there, and readers at that width scroll back and forth along text lines that run past the edge.
- Test: At each checked width the layout measurer compares the document's scroll width with the viewport width, within the composition tolerance (2 px), and leaves out pages whose html or body hides horizontal overflow. Hint if the page scrolls sideways, with the content width. It does not say which block causes it; AP2 lists offenders at 320 px.
- Example: A 398 px wide promo strip that becomes 100% wide under the phone breakpoint.
- Counterexample: A strip set to 398 px below a 768 px breakpoint, so a 390 px phone scrolls sideways by 8 px.
- Checked by: check-design, `layout.sideways`

#### AP6 Large images are not all marked decorative

When a page has large images, check that the ones carrying content (a product, a person, a proof) have a text alternative. Marking every image decorative passes AP1 and still tells a screen reader user nothing about them.

- Why: An empty alt attribute tells assistive technology to skip the image. On a page where the product shot and the customer photos all carry alt="", a person who cannot see them hears none of what they show.
- Origin: Hypothesis H2
- Source: Related to WCAG 2.2, success criterion 1.1.1 Non-text Content (level A), which exempts only images that are pure decoration (see AP1). Whether a given image is decorative needs a reader; the size cutoff that picks the images worth asking about is our claim (H2), so findings are hints.
- When to break: A page whose large images really are decoration (a texture, a mood photo that the text beside it already describes) can leave them all decorative. Record it with break-a-rule (`record-break --rule AP6`) so the report shows a kept break, or log `--rule "AP6 accepted"` so the memo says it was left open on purpose; the hint still shows.
- Effect of the break: Keeping every image decorative gives a shorter screen reader flow; it costs the content of any image that carried more than mood.
- Test: The measurer lists the visible img elements whose rendered width and height are both at least minSidePx, and whether each is marked decorative (alt="", role presentation or none, or inside aria-hidden). An image marked so inside a wrapper with role img and a name (aria-label, or aria-labelledby pointing at text) is the named image, not decorative: the name sits on the wrapper so it is read once. An image inside aria-hidden stays decorative, with or without a named wrapper. Hint if every one of them is decorative. With no large image there is no finding. It does not judge whether an image carries content; a person or the agent looks at them.
- Example: A product photo with alt "Blue ceramic mug, 300 ml", beside decorative leaf ornaments with alt="".
- Counterexample: A sales page whose product shot and four customer portraits all have alt="".
- Checked by: check-design, `a11y.decorative-images`, cutoff `minSidePx 120`

#### AR1 Controls have a name

Give every button, link and form field an accessible name: visible text, a label, aria-label, aria-labelledby or visually hidden text. Icon-only controls need one too.

- Why: Assistive technology announces a control by its name and role. A control with no name is announced as "button" or "edit text", and the person cannot tell what it does.
- Origin: Norm
- Source: WCAG 2.2, success criterion 4.1.2 Name, Role, Value (level A): for user interface components, the name and role can be programmatically determined. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm has no exemption for an unnamed control, and a declared break never waives it. What a designer can vary is where the name comes from and whether it is shown: a visible label, a visually hidden label, or an aria-label on an icon, and how long the name is.
- Effect of the break: No effect is bought by leaving a control unnamed. A visible label helps everyone and costs space, an icon with a hidden name keeps the layout light and helps only assistive technology.
- Test: The measurer reads names from the browser's accessibility tree and lists buttons, links, text fields, checkboxes, radios, tabs, switches, sliders and similar controls with an empty name. Fail if any. Roles and values of custom widgets, and whether the name is a good one, are not checked.
- Example: A search icon button with aria-label="Search".
- Counterexample: A button that holds only an SVG, announced as "button".
- Checked by: check-design, `a11y.names`

#### AU1 The page declares its language

Set the lang attribute on the html element to the main language of the page, for example pt-BR or en.

- Why: Screen readers pick the voice and pronunciation from the declared language. A Portuguese page read with an English voice is close to unintelligible.
- Origin: Norm
- Source: WCAG 2.2, success criterion 3.1.1 Language of Page (level A): the default human language of each page can be programmatically determined. Opened 2026-11-25: https://www.w3.org/TR/WCAG22/
- When to break: The norm has no exemption for a missing language, and a declared break never waives it. What a designer can vary is which language tag is used (pt-BR or pt, en-US or en), and parts in another language can carry their own lang without changing the page default.
- Effect of the break: No effect is bought by leaving the language out. A regional tag lets the voice use local pronunciation, a plain tag leaves that to the reader's settings.
- Test: The measurer reads the lang attribute of the html element. Fail if it is empty. It does not check that the tag matches the language of the text.
- Example: html lang="pt-BR" on a Brazilian Portuguese page.
- Counterexample: An html element with no lang on a page written in Portuguese.
- Checked by: check-design, `a11y.lang`

#### AU2 Link text says where it goes

Name links by their purpose. Avoid links whose whole name is a generic phrase such as "click here" or "read more", or make sure the surrounding text gives them a clear purpose.

- Why: Screen reader users often list all the links of a page out of context. A list of ten "read more" tells them nothing.
- Origin: Hypothesis H1
- Source: Related to WCAG 2.2, success criterion 2.4.4 Link Purpose (In Context) (level A), which requires the purpose of a link to be determined from its text or its programmatic context. Opened 2026-11-25: https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html. The criterion does not forbid generic text when context supplies the purpose, and it lists no phrases. The phrase list in the threshold is our claim, so findings are hints.
- When to break: A generic link inside a card whose title sits in the same link or in its programmatic context (the criterion accepts purpose from context). What a designer can vary is how the purpose is given: the card title as the link name, visually hidden text after the phrase, or aria-labelledby pointing to the title.
- Effect of the break: A short "Read more" keeps the layout clean and repeatable, and costs nothing when the context carries the purpose. Without it, people who list links hear a wall of the same words.
- Test: The measurer lists links whose accessible name, after lowercasing and trimming punctuation, is exactly one of the phrases in the threshold. Hint for each. It cannot tell whether context supplies the purpose, so a person or the agent decides.
- Example: A link named "Read the 2026 annual report".
- Counterexample: Ten cards that each end in a link named "Read more".
- Checked by: check-design, `a11y.generic-links`, list `phrases`: click here, here, this link, read more, learn more, more, more info, more information, details, clique aqui, aqui, este link, leia mais, saiba mais, ver mais, mais, mais informações, mais informacoes, detalhes

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | AU2 (link text) | A link whose whole accessible name is one of these phrases, in English and Portuguese, is flagged: click here, here, this link, read more, learn more, more, more info, more information, details, clique aqui, aqui, este link, leia mais, saiba mais, ver mais, mais, mais informações, mais informacoes, detalhes. The list is our claim, WCAG 2.4.4 names no phrases and accepts generic text when its context gives the purpose | Open the screen reader's list of links on pages with and without these phrases and ask people who use one whether they can tell where each link goes. Review the shortest entries ("more", "mais") first, since they are the likeliest to match a legitimate link name. Drop phrases nobody finds confusing and add the ones they do |
| H2 | AP6 (large images are not all marked decorative) | Cutoff: minSidePx 120. How it was picked: carried over, not picked from a site: it is the kit's existing definition of icon-sized, the chart measurer's MIN_CHART_SIDE_PX (an svg or canvas smaller than 120 px on either side is an icon or a sparkline, not a chart), set before any page was measured. What is counted: visible img elements whose rendered width and height are both at least 120 px, and whether each is marked decorative (alt="", role presentation or none, or inside aria-hidden). Limits: a large image can be decoration and a small one can carry content; background images, svg and canvas are not read; the hint says only that every large image is decorative, not which one carries content. Observed so far, not evidence: decorative-photos.html at 1000 px, 5 large images all decorative (hint), icons of 24 px and a 100 px thumbnail not counted. | Needs pages whose large images were sorted by people into content and decoration, checked against the cutoff before it is applied; then compare neighboring cutoffs on how many content images each catches and how many decorative ones it asks about |

Generated from rules/accessibility/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/accessibility.md, then run node scripts/gen-area-docs.mjs.
