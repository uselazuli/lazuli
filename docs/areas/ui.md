# UI

Pages composed as a whole (moves, grid, scroll as a sequence) and components with every state, looking the same on every screen.

Skills:

- `lazuli-ui-composition`: Use when composing a page or landing as one composition instead of stacked blocks from a template, choosing composition moves and which grid the layout uses (and why), writing a rhythm map for the scroll, or sketching layout options before code.
- `lazuli-ui-layout-review`: Use when a rendered page needs its layout judged as a composition ("does the scroll have rhythm and a climax", "is this layout just the default", "how far is it from a generic template"), checking crossings, empty space and focal point.
- `lazuli-ui-states-and-system`: Use when designing or reviewing component states (hover, focus, pressed, disabled, loading, empty, error, success) and checking that components look the same across the screens of one product.

## How it runs

`rules/ui/` holds rules to compose a page as a whole: composition moves (`UC`, each with when it works and when it becomes excess), the grid as a logged decision (`UG`) and review of the render (`UR`). `check-design --area ui` measures the first view (scale contrast, how empty space is spread, the focal block, whether every section sits between the same centered edges) and the scroll (sections, steps in height and density, where the largest type falls, and the sequence against the `Rhythm:` line of the goal, or its `Rhythm up to <width>:` line at that width and below). Every cutoff is a hypothesis with an id in `rules/ui/HYPOTHESES.md`, so ui findings are hints, never failures. Two helpers support it: `render-options <folder>` renders 6 to 9 option files (start from `skills/lazuli-ui-composition/references/option-template.html`) into one contact sheet per width, with no ranking, and `compare-designs <target> --baseline <file>` reports the structural distance of a page from a baseline made without the kit (hypothesis H1, a measurement and not a verdict). A baseline built by a subagent on a host where the kit is installed is approximate; without one, the distance is reported as not measured. States and coherence are measured too, as hints. `check-design --area ui` forces `:hover` and `:active` on each distinct button and link look and lists those that do not change, compares disabled and invalid controls with their enabled and valid peers, and, given several screens (`check-design <home> <about> <pricing>`, or `--site` for the `Target` lines in `LAZULI.md`), lists components whose look differs between screens and counts the looks per kind (hypotheses H9 to H14). Components are matched by kind and text, and `data-component` names two that the text cannot tell apart. What the CLI cannot produce: loading, empty, error and success need app data, so the agent stages them through the app's own means, runs `check-design` and `capture` on each, and a state it cannot stage is reported as not checked; a hover made by a script or styled on a parent is not seen by forced states. Three skills carry the content: `lazuli-ui-composition`, `lazuli-ui-layout-review` and `lazuli-ui-states-and-system`.

## Rules

### Create

#### UC1 A huge number that leaves the edge of the screen

Set one number or short word so large that part of it runs past the edge of the viewport, and let the cut be visible. The figure is the subject of the view, not a label on it.

- Why: Scale beyond the frame makes the element feel bigger than the screen can hold, so it becomes the focal point at once and the page reads as confident and physical rather than polite.
- Origin: Hypothesis
- Source: Example move listed in the kit author's internal product plan (not public), award level section; the effect is our claim. Context only: the data.europa.eu guide page https://data.europa.eu/apps/data-visualisation-guide/breaking-the-grid (section "Breaking the grid", opened 2026-11-25) describes chart peaks that run off the image edge to stand out.
- When to break: Push it further (a figure that fills the view and is cropped hard) only for a single statement moment such as an opening or a launch, declared with break-a-rule first.
- Effect of the break: The viewer feels the page shout one fact, so the number becomes the memory of the page and everything else reads as its footnote.
- Test: The longer-text cases (CR7, CR8) read the move: a text element whose box crosses the viewport edge at rest, decorative ones included. The reviewer checks that the bleeding text is the subject of the view and still readable at every width. Choosing the move is logged with record-decision as followed; pushing it past its excess is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: An architecture studio opens with the year it was founded set so large that the last digit is sliced by the right edge, with one line of text below.
- Counterexample: A statistic set at the same size as the headline beside it, centered in a box with padding on all sides.
- Works when: The number or word carries the message on its own (a year, a price, a count, a name), and enough of it stays inside the frame to be read without effort.
- Excess when: The cut removes the part that makes it legible, more than one element in the same view bleeds this way, or the figure only decorates and says nothing the visitor needs.
- Checked by: your agent or a reviewer

#### UC2 The text column on the side opposite the image

Move the text column away from the center to the side opposite the main image, so the two weigh against each other across the page instead of stacking on one axis.

- Why: The eye travels between the two masses, which gives the view tension and direction; a centered stack gives the eye nothing to cross.
- Origin: Hypothesis
- Source: Example move listed in the kit author's internal product plan (not public), award level section; the effect is our claim.
- When to break: Put the text over the image itself, on its quiet area, when the image and the words must be read as one statement; declare it with break-a-rule first.
- Effect of the break: Text and image fuse into a single poster-like unit, so the view feels bolder and more editorial, at the cost of some reading comfort.
- Test: The layout report shows the text block and the main media block on opposite sides of the center of the view, with no overlap. The reviewer checks the text is still the reading path. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A portrait over most of the left of the view, looking right, and a narrow text column on the far right where the gaze lands.
- Counterexample: The image centered on top and the text centered under it, on every section of the page.
- Works when: The image has its own weight and a direction (a gaze, a line, an open area) that points toward the text, and the column keeps a comfortable line length.
- Excess when: The column is pushed so far that it reads as a margin note, the gap between text and image is so wide that they look unrelated, or every section repeats the same swap until it becomes a pattern.
- Checked by: your agent or a reviewer

#### UC3 An image that invades the next section

Let one image cross the boundary between two sections, so part of it sits in the section below and the edge between them is no longer a straight line.

- Why: A crossing ties the two sections into one surface and tells the visitor that the page continues, so the end of a section stops looking like the end of the page.
- Origin: Hypothesis
- Source: Example move listed in the kit author's internal product plan (not public), award level section. The effect in why follows Nielsen Norman Group, "The Illusion of Completeness", https://www.nngroup.com/articles/illusion-of-completeness/ (section "Ensure Your Pages Communicate Continuation Versus Completeness", opened 2026-11-25), which advises letting content peek past the fold or bleed off screen so people see there is more; applying it to a section boundary is our claim.
- When to break: Let the image take over most of the next section for a turning point in the story, declared with break-a-rule first.
- Effect of the break: The visitor feels carried across the boundary, so the next section reads as a consequence of the image instead of a new topic.
- Test: The layout report counts a crossing: a media block whose box spans two sections. The reviewer checks it covers no text. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A product photo that starts in the opening section and ends halfway into the section on how it is made.
- Counterexample: Each section a closed band with its own background and a straight edge, so the page looks like stacked strips.
- Works when: The two sections belong to the same thought, and the crossing image is the one element that connects them.
- Excess when: Several images cross at once, the crossing covers text, or it happens at every boundary so the page has no edges left to cross.
- Checked by: your agent or a reviewer

#### UC4 The rhythm changes in the middle of the scroll

Change the tempo of the page once, on purpose, somewhere in the middle of the scroll: from dense to open, from short sections to one long one, from many small elements to one large one.

- Why: A change of pace marks a turn in the story and keeps attention from settling into a pattern, so the visitor feels a sequence with a shape instead of a list.
- Origin: Hypothesis
- Source: Example move listed in the kit author's internal product plan (not public), award level section; a single change placed where the content turns is our claim. Support for varying the pace comes from Designer Daily, "The Architecture of Reading: Designing Magazine Layouts for Different Paces", https://www.designer-daily.com/the-architecture-of-reading-designing-magazine-layouts-for-different-paces-211795 (section "The Feature Well: Designing for the Sink-In", part "Pacing Through the Spread", opened 2026-11-25; the page shows no publication date): within a feature the pace should vary from spread to spread, a text-heavy spread followed by a quiet image or a burst of pictures.
- When to break: Make the change abrupt (a sudden full-view silence after a dense run) when the story has a real rupture, declared with break-a-rule first.
- Effect of the break: The visitor feels a jolt, so the moment after the change is remembered as the point of the page.
- Test: The rhythm report shows section heights or densities that change once in the middle of the scroll, and the change matches the declared rhythm map. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A service page that moves quickly through short dense sections, then slows to one long open section with a single image and one paragraph where the method is told.
- Counterexample: Every section the same height, the same density and the same title size from top to bottom.
- Works when: The change sits where the content itself turns (from the problem to the answer, from the offer to the proof), and it is written in the rhythm map before the page is built.
- Excess when: The tempo changes at every section, so there is no rhythm left to break, or the change has no reason in the content.
- Checked by: your agent or a reviewer

#### UC5 Empty space as the main element

Make the empty area the largest thing in a view and place the content against it, so the space is composed rather than left over.

- Why: Generous empty space can make a layout read as classic, elegant or rich, while a crowded view reads as cluttered; an element isolated in the space becomes the one thing to look at.
- Origin: Hypothesis
- Source: Example move listed in the kit author's internal product plan (not public), award level section; the weight of an isolated element is our claim. The elegance effect follows Wikipedia, "White space (visual arts)", https://en.wikipedia.org/wiki/White_space_(visual_arts) (introductory section, opened 2026-11-25): extensive white space can give a classic, elegant or rich appearance, and little of it can look cluttered. The false floor in excess_when follows Nielsen Norman Group, "The Illusion of Completeness", https://www.nngroup.com/articles/illusion-of-completeness/ (section "Illusion of Completeness on the Vertical Dimension", opened 2026-11-25), which lists wide white space between elements as a cause. Space at the top hiding the offer and related items looking unrelated follow Portent, "Less Is Not Always More: How Too Much White Space Can Harm User Experience", https://portent.com/blog/content/less-is-not-always-more-how-too-much-white-space-can-harm-user-experience.htm (opened 2026-11-25).
- When to break: Leave a whole view almost empty for a pause or a single line of text, declared with break-a-rule first.
- Effect of the break: The visitor slows down and reads the one line as a statement, so the page feels confident enough to say nothing for a moment.
- Test: The layout report shows which cells of the first view are empty and where the focal point sits; the reviewer checks the view still signals that the page continues. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A jeweler's page where a small photo of one ring sits low on the right of a wide empty view, with the next section's edge visible at the bottom.
- Counterexample: Space spread evenly as padding around every element, so no area is empty enough to be seen.
- Works when: The view has one message, the content placed against the space is the one thing to see, and something still signals that the page continues.
- Excess when: The space sits at the top of the page and hides what the page offers, it separates items that belong together so they look unrelated, or it makes the view look finished so people stop scrolling (a false floor).
- Checked by: your agent or a reviewer

#### UC6 One element crosses the gutter and ties two halves

In a view split into two halves or columns, let one element (usually the title) run across the gutter between them, off the alignment the rest keeps.

- Why: An element that leaves the alignment of the grid creates tension and dynamism, and a title that crosses a split joins the two halves into one statement.
- Origin: Published source
- Source: data.europa.eu data visualisation guide, "Breaking the grid", https://data.europa.eu/apps/data-visualisation-guide/breaking-the-grid (section "Breaking the grid", opened 2026-11-25): an element not aligned to the grid of a publication creates tension and dynamism, with an example of a title crossing a split layout.
- When to break: Let the crossing element dominate both halves (a title larger than either column) when the two halves are a comparison, declared with break-a-rule first.
- Effect of the break: The view reads as a confrontation framed by one word, so the comparison feels charged instead of neutral.
- Test: The layout report shows a text block whose box spans both columns of a split section while the other blocks stay inside their column. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A before and after of a renovation, a photo in each half, and the project name set across the seam between them.
- Counterexample: Two halves with their own centered titles, so the view reads as two unrelated panels side by side.
- Works when: The rest of the view keeps the grid, so the one crossing is visible, and the two halves really belong to the same idea.
- Excess when: Several elements cross, so the split no longer reads, or the crossing title lands on an image where it cannot be read.
- Checked by: your agent or a reviewer

#### UC7 An opening that sets the tone with one full-bleed image

Open the page (or a long story inside it) with one dominant image that runs to the edges of the view, and keep the words to the minimum that names what follows.

- Why: A bold full-bleed opening works like a curtain raiser: it sets the emotional tone before the visitor reads anything, so the rest of the page is read in that mood.
- Origin: Published source
- Source: Designer Daily, "The Architecture of Reading: Designing Magazine Layouts for Different Paces", https://www.designer-daily.com/the-architecture-of-reading-designing-magazine-layouts-for-different-paces-211795 (section "The Feature Well: Designing for the Sink-In", part "Pacing Through the Spread", opened 2026-11-25; the page shows no publication date): the opening spread of a feature should be bold and atmospheric and set the tone, often with a dominant full-bleed image; applying it from a magazine spread to a web page is our claim. Excess from Nielsen Norman Group, "The Illusion of Completeness", https://www.nngroup.com/articles/illusion-of-completeness/ (section "Illusion of Completeness on the Vertical Dimension", opened 2026-11-25), which names large hero images as a cause of the false floor.
- When to break: Let the image take the whole first view with no text when the brand is known and the mood is the message, declared with break-a-rule first.
- Effect of the break: The visitor enters a place before reading a pitch, so the page feels like an experience rather than an offer.
- Test: The layout report shows one media block covering most of the first view and touching its side edges, and the reviewer checks there is a sign that the page continues. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A mountain hotel opening with a wide photo of the valley at dawn, its name small in a corner, and the top of the next section visible at the bottom.
- Counterexample: A stock photo of people shaking hands behind a centered headline and two buttons.
- Works when: The image carries the mood the goals ask for, and the opening still shows what the page offers and that it continues.
- Excess when: The image fills the whole first view with no sign of more below, so people take it for the whole page, or it is a generic photo that sets no tone at all.
- Checked by: your agent or a reviewer

#### UC8 A breather after a dense stretch

After a run of dense sections, place one open section with little content and wide margins before the next dense part.

- Why: Open areas give the eye somewhere to rest and let what was just read settle, so the dense parts feel lighter and the page has a pulse.
- Origin: Published source
- Source: Designer Daily, "The Architecture of Reading: Designing Magazine Layouts for Different Paces", https://www.designer-daily.com/the-architecture-of-reading-designing-magazine-layouts-for-different-paces-211795 (section "The Feature Well: Designing for the Sink-In", part "The Breather", opened 2026-11-25; the page shows no publication date): generous margins and deliberately empty areas give the eye a place to rest so complex ideas settle; applying it from a magazine feature to the scroll of a web page, and that the dense parts feel lighter and the page has a pulse, are our claim.
- When to break: Make the breather a full view with nothing but color or texture, declared with break-a-rule first.
- Effect of the break: The visitor feels a deliberate silence, so the section after it lands with more force.
- Test: The rhythm report shows a low-density section between denser ones. Choosing the move is logged with record-decision as followed; pushing it is a break, declared with break-a-rule, and its broken decision is logged only after the break is kept after review.
- Example: A long technical page that, after the specifications, gives one open view to a single sentence from a customer.
- Counterexample: Specifications, pricing, questions and contact packed one after another with the same tight spacing.
- Works when: The dense part before it asked for real effort, and the breather holds one small thing worth a pause (a quote, a figure, an image).
- Excess when: Breathers come after every section, so the page feels empty, or the open section is so tall that it looks like the end of the page.
- Checked by: your agent or a reviewer

#### UC9 Two blocks in deliberate tension

Give the first view two protagonists of near-equal weight, set so they press on each other (they touch, overlap or face each other across a narrow gap), with everything else clearly smaller.

- Why: Two masses that neither wins keep the eye moving between them, so the view reads as a contest or a dialogue instead of a single statement.
- Origin: Hypothesis
- Source: Our claim, grown from the when_to_break of UR3 (a deliberate standoff between two equal halves); the effect is our claim.
- When to break: Let the two blocks collide so hard that one partly hides the other, for a single statement moment such as an opening, declared with break-a-rule first.
- Effect of the break: The viewer feels a clash rather than a dialogue, so the view reads as loud and physical, at the cost of reading one of the two in full.
- Test: UR3 reads the pair: the layout report names the two largest blocks of the first view, gives the second as a multiple of the third (the pair leads when it reaches the UR3 cutoff) and says whether their boxes overlap or how far apart they are. The move is declared with record-decision --rule "UC9 followed"; then a UR3 hint where the pair leads reads as the declared move, and one where it does not stays a hint that says the move reads as its excess.
- Example: A giant headline and a giant product photo that overlap at the center of the view, with one small line of text in a corner.
- Counterexample: Four cards of the same size across the first view, with the headline as large as each of them.
- Works when: The two blocks carry two halves of one message (a claim and its proof, a product and its price, a before and an after), and together they clearly outweigh the rest of the view.
- Excess when: A third block of similar weight joins them, so the view has no pair and no lead, or the two blocks say the same thing, so the tension has no meaning.
- Checked by: your agent or a reviewer

#### UG1 Choose the grid for the idea and log it

Choose the grid from the idea of the piece before placing anything: modular (equal fields that hold many items with the same weight), asymmetric (unequal columns that give one side the lead) or broken on purpose (a grid kept so that chosen elements can leave it). Log the choice with record-decision, naming the idea it serves and the alternative it rejects.

- Why: A grid is a tool for an idea, not a mandatory starting point; used by habit it gives every page the same corporate look, and chosen for the idea it gives the page its structure and its character.
- Origin: Published source
- Source: Wikipedia, "Grid (graphic design)", https://en.wikipedia.org/wiki/Grid_(graphic_design) (section "Reaction and reassessment", opened 2026-11-25): designers reacted against rigid, dogmatic use of the grid, which had become a corporate look, and it is now taught as a useful tool rather than a required starting point. The three kinds named in the rule, the logging, and that a grid chosen for the idea gives the page its structure and its character are our claim.
- When to break: Work without a declared grid for a piece that must look made by hand (a collage, a poster, a zine page); that choice is still logged with record-decision, and leaving a grid already chosen is a break declared with break-a-rule.
- Effect of the break: The viewer feels spontaneity and a personal hand, so the piece reads as made rather than assembled from a system.
- Test: The Decisions log in LAZULI.md has an entry, marked followed and citing UG1, that names the grid, the idea it serves and the rejected alternative. Fail if the grid is justified only as what the tool or framework gave.
- Example: A catalog of tools, all of equal weight: a modular grid, chosen over an asymmetric one because no item should lead.
- Counterexample: A page built in whatever columns the starter template had, with no entry that says why.
- Checked by: your agent or a reviewer

#### UG2 A default container is a choice only when logged

A framework's default container and columns count as a design choice only when they are logged as one with record-decision, with the reason they fit this idea. Unlogged, they are an inherited default and the grid decision is still open.

- Why: The default container gives every site built on the same framework the same width, margins and columns, so pages that never chose their grid look alike before any content is placed.
- Origin: Hypothesis H8
- Source: Our claim, not verified yet. Context only: the CSS Design Awards page https://www.cssdesignawards.com/about (opened 2026-11-25) says templates may be entered but winning depends on the originality of the design and the code; it says nothing about containers.
- When to break: Ship the inherited default with no design reason only when the piece is a throwaway or an internal tool where the grid carries no idea. That is a break: declare it with break-a-rule first, and log its broken decision only after the break is kept after review. Keeping the default for a stated reason (for example continuity with a product around it) follows this rule and is logged with record-decision as followed.
- Effect of the break: The page looks like every other page built on the same framework, so it reads as neutral and disposable, which is acceptable only where no one needs to remember it.
- Test: If the rendered page uses the framework's default container width and columns, the Decisions log has an entry citing UG2 that says why. The reviewer asks for the entry when it is missing. The layout measurer helps: it gives a hint when every section of the render sits between the same edges, centered in the viewport (the hint is a hypothesis, not a verdict). Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. The hint is read only at viewports of minViewport px and wider: at a phone width almost every page is one column between two margins, so a phone width is never judged.
- Example: A marketing page inside a dashboard product keeps the product's container, logged as "kept for continuity with the app".
- Counterexample: A brand launch page that uses the default centered container because it was there.
- Checked by: check-design, `layout.grid`, cutoff `minViewport 768`

#### UG3 A grid broken on purpose names what it breaks

When an element leaves the chosen grid on purpose, name the grid line or field it breaks and the effect the break is meant to cause. Declare it with break-a-rule first; log its broken decision only after the break is kept after review. A grid chosen normally is logged with record-decision as followed.

- Why: An element not aligned to the grid creates tension and dynamism and draws attention to itself, which only works when the rest keeps the grid and the break is chosen; unnamed breaks read as mistakes.
- Origin: Published source
- Source: data.europa.eu data visualisation guide, "Breaking the grid", https://data.europa.eu/apps/data-visualisation-guide/breaking-the-grid (section "Breaking the grid", opened 2026-11-25): an element not aligned to the grid creates tension and dynamism, and breaking the grid can draw attention to outliers in the data. Applying it from data points to any element of a page, that it only works when the rest keeps the grid, that unnamed breaks read as mistakes, declaring the break and logging it after review are our claim and follow the kit's break-a-rule procedure.
- When to break: Leave breaks unnamed only in an exploratory sketch that will not ship; before the piece ships, each break is named and declared with break-a-rule.
- Effect of the break: The sketch stays fast and loose, so ideas come quickly; the cost is that nobody can tell yet which breaks were chosen and which were accidents.
- Test: For each element that leaves the grid, the Breaks log has an entry with the line or field broken and the effect, and its broken decision exists only after the break is marked kept. Fail if elements leave the grid with no entry.
- Example: A headline that runs out of the text column into the margin, logged as breaking the right edge of column two so the claim feels too big for the page.
- Counterexample: Elements off the columns by a few pixels here and there, with no entry, because the spacing was eyeballed.
- Checked by: your agent or a reviewer

#### US1 The default state is the base look, built from tokens

Design the default (enabled, at rest) look of each component first, from the project's tokens for color, type, radius and spacing. Every other state starts from it and changes only a few properties (a background, a border, a text color), so the component stays recognizable in all of them.

- Why: When states are swaps of a few tokens on one base, the person reads them as the same control changing, not as a different control; states drawn one by one drift apart and the component loses its identity.
- Origin: Published source
- Source: Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color" per variant, opened 2026-11-25): the base tokens give the enabled look, and hover, focus, active and disabled each swap a few tokens of it (a background token, a focus border, the label and icon tokens). That this keeps the control recognizable and that states drawn one by one drift apart is our claim.
- When to break: A component whose state is its whole message (a toggle that flips from off to on, a selected tab) may change more than a few properties, declared with break-a-rule first.
- Effect of the break: The change itself becomes the signal, so the person notices the switch at once, at the cost of the two looks reading less clearly as one component.
- Test: The reviewer checks that the default look uses the project's tokens and that each other state differs from it in a few properties only. check-design reports the forced hover and pressed looks against the default on the rendered page.
- Example: A button whose default uses the brand color token and the medium radius token; hover darkens only the background token, and every other property stays.
- Counterexample: A hover look with a new radius, a new font weight, a shadow and a different color, so the button seems to turn into another control under the pointer.
- Checked by: your agent or a reviewer

#### US2 Hover answers the pointer without losing contrast

Give every control a hover look that changes something visible on the control itself, and keep the hovered look within the contrast minimums of RV2. Do not carry meaning only in hover: anything the person needs must also be there without a pointer.

- Why: Hover tells a pointer user that the thing under the cursor responds before they commit; touch and keyboard users never see it, so it can confirm but never inform.
- Origin: Published source
- Source: W3C, Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (section on hover, opened 2026-11-25): author hover styles are supplemental and need no 3:1 ratio, but a hover effect must not make the component lose contrast against adjacent colors. Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color", opened 2026-11-25): every button variant has a hover token. That every control needs a visible hover, that touch and keyboard users never see it, and that meaning must not live only in hover are our claim.
- When to break: A dense list where every row is a control (a table, a file list) may hover the row instead of each control in it, declared with break-a-rule first.
- Effect of the break: The screen stays calm under a moving pointer, and the row becomes the unit the person acts on.
- Test: check-design forces :hover on the rendered controls and lists those whose look did not change (UR9 reads the result). The reviewer checks that a hover made by a script or styled on a parent works by pointing at it.
- Example: A link that gains an underline and a button whose background darkens one step under the pointer.
- Counterexample: A button that looks exactly the same under the pointer, or one whose label fades to the background color on hover.
- Checked by: your agent or a reviewer

#### US3 Focus looks like the brand and differs from hover

The norm that keyboard focus is visible is AO1 (a11y.focus-visible), checked by the accessibility area; this rule adds the design part. Draw the focus indicator from the brand (its color token, its line weight, its radius), keep it within the contrast minimum RV2 gives interface components, and make it differ from the hover look, so a person moving with the keyboard and a pointer at once can tell which control is focused.

- Why: A focus ring that looks like the brand reads as designed rather than as a browser default left behind, and one that differs from hover keeps two different facts (where the keyboard is, where the pointer is) from merging into one signal.
- Origin: Published source
- Source: Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color", opened 2026-11-25): focus adds a focus border token with an inset on most variants, while hover swaps the background token, so the two states use different properties. W3C, Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (section on focus visible, opened 2026-11-25): a focus indicator needs contrast against the adjacent background. That the indicator should come from the brand and that a focus look shared with hover merges two signals are our claim.
- When to break: A product may use the browser's own focus ring on purpose (an internal tool, a plain document), declared with break-a-rule first; AO1 still applies and is never broken.
- Effect of the break: The page feels native to the platform instead of branded, which suits tools where the person expects the system look.
- Test: check-design runs AO1 (a11y.focus-visible) for the norm. The reviewer compares the focused look with the hover look of the same control in a capture and checks they differ and that the focus look uses brand tokens.
- Example: A 2 px ring in the brand accent, offset from the button, while hover only darkens the fill.
- Counterexample: The same darker fill for hover and for focus, so a keyboard user cannot tell focus from a resting pointer.
- Checked by: your agent or a reviewer

#### US4 The active (pressed) state shows the press landed

Give every button and pressable control an active (pressed) look, distinct from hover, that appears while it is pressed: a deeper fill, an inset, a small shift. It confirms the press at the moment it happens, before any result arrives.

- Why: The press is the moment the person commits; a visible answer at that instant tells them the control took it, which matters most when the result takes time.
- Origin: Published source
- Source: Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color", opened 2026-11-25): primary, secondary and danger buttons swap to an active background token, distinct from the hover token. Nielsen Norman Group, "Progress Indicators Make a Slow System Less Insufferable", https://www.nngroup.com/articles/progress-indicators/ (opening section, published 2014-10-26, opened 2026-11-25): show a visual response as soon as the person acts. That this applies to every pressable control is our claim.
- When to break: A control whose result appears instantly and in place (a checkbox ticking, a switch flipping) may let the result itself be the answer, declared with break-a-rule first.
- Effect of the break: The interface feels lighter, with one change per action instead of two.
- Test: check-design forces :active on the rendered controls and lists those whose look did not change (UR10 reads the result). The reviewer checks the pressed look differs from the hover look.
- Example: A button whose fill goes one step darker than its hover fill while pressed.
- Counterexample: A button with a hover color and no pressed look, so a slow click gives no sign it was taken.
- Checked by: your agent or a reviewer

#### US5 Disabled looks unavailable, stays readable, says why

Prefer keeping a control enabled and explaining what is missing when it is used. When a control must be disabled, make it look unavailable, keep its label readable (the norm behind RV2, WCAG 1.4.3, exempts text in disabled controls from the contrast minimum; keeping it readable is our claim), and say on the page why it is disabled and what makes it available.

- Why: A disabled control tells the person they cannot act but not why; a faded label that cannot be read hides even what the control was, so they are left guessing what to change.
- Origin: Published source
- Source: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "Disabled buttons", opened 2026-11-25): disabled buttons have poor contrast and can confuse some users, so avoid them unless research shows they help. W3C, Understanding SC 1.4.3 Contrast (Minimum), https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html (section "Inactive User Interface Components", opened 2026-11-25): text in inactive components is exempt from the contrast requirement. WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (section "aria-disabled state", opened 2026-11-25): a disabled element is "perceivable but disabled, so it is not editable or otherwise operable". That the label should stay readable although the norm exempts it, and that the page should say why, are our claim.
- When to break: A control that is unavailable for a reason the whole screen already states (a form step not reached yet, shown by the progress of the form) may stay disabled without its own explanation, declared with break-a-rule first.
- Effect of the break: The screen stays quieter, and the person reads the sequence of the form instead of one note per control.
- Test: check-design compares disabled controls on the rendered page with an enabled control of the same kind and lists those that look the same as the enabled one (UR11 reads the result). The reviewer checks the label stays readable and that the page says why the control is disabled.
- Example: A Pay button shown in a muted fill with a readable label and, beside it, the line "Accept the terms to continue".
- Counterexample: A gray button with a label at the same gray, and nothing on the page that says what is missing.
- Checked by: your agent or a reviewer

#### US6 Loading shows that work is under way

Design the loading state of every component that waits for data or for an action: show at once that the request was taken, say in words what is loading, and keep the control that started it from being sent twice. Mark the region that is updating as busy for assistive technology.

- Why: A wait with no sign looks like a broken page, and a person who sees nothing happen tends to press again; words and a busy region tell both the eye and the screen reader that the page is working.
- Origin: Published source
- Source: Nielsen Norman Group, "Progress Indicators Make a Slow System Less Insufferable", https://www.nngroup.com/articles/progress-indicators/ (sections on thresholds and looped animation, published 2014-10-26, opened 2026-11-25): give immediate feedback, use a progress indicator for actions longer than about 1 second, a looped one for about 2 to 10 seconds with text explaining what is loading, and a percent-done one beyond that. Carbon Design System, Button usage, https://carbondesignsystem.com/components/button/usage/ (section on loading, opened 2026-11-25): a button can show inline loading and is disabled while it runs. W3C, Understanding SC 4.1.3 Status Messages, https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html (examples, opened 2026-11-25): a busy indicator is a status message. WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (section "aria-busy state", opened 2026-11-25): while an element is busy, assistive technologies may ignore changes to its content. That every waiting component needs a designed loading state is our claim.
- When to break: A result that always arrives faster than the eye notices may skip the loading look, declared with break-a-rule first.
- Effect of the break: The interface feels instant, with no flash of a spinner before the content.
- Test: Staged: the CLI cannot produce this state. The agent stages it through the app's own means (a query string, mocked data, a story, a dev flag) and checks each staged render with check-design and capture, or reports it as not checked. The reviewer judges the staged captures.
- Example: An order list that shows "Loading your orders" with a looped indicator, and a Pay button that shows a spinner and cannot be pressed again while the payment runs.
- Counterexample: A blank area that stays white until the data arrives, and a button that can be pressed again during the wait.
- Checked by: your agent or a reviewer

#### US7 Empty says why and offers the next step

Design the empty state of every list, table, search and dashboard: say what would normally be here and why it is empty now (first use, no results, removed, no access), and offer one next step (add the first item, change the search). Show it only after loading has finished, never while data may still arrive.

- Why: An empty area with no words looks like an error or a slow load; an empty state that explains and offers one action turns a dead end into the start of the task.
- Origin: Published source
- Source: Nielsen Norman Group, empty states article by Kate Kaplan, https://www.nngroup.com/articles/empty-state-interface-design/ (sections "Use Empty States to Communicate System Status", "Provide Learning Cues", "Provide Direct Pathways for Key Tasks", published 2021-09-19, opened 2026-11-25): tell an empty result from an error or a slow load, do not show "no records" while loading, explain how to fill the space and give a direct way to act. Carbon Design System, Empty states pattern, https://carbondesignsystem.com/patterns/empty-states-pattern/ (sections on types and anatomy, opened 2026-11-25): first-use, user-action and error kinds; a title, a body with the next step, an optional primary action; avoid dead ends. That every list, table, search and dashboard needs one is our claim.
- When to break: A space that is empty by design and says so by its context (an inbox the person just cleared, with the count at zero) may stay quiet, declared with break-a-rule first.
- Effect of the break: The calm of the empty space becomes the reward for finishing, instead of a prompt to do more.
- Test: Staged: the CLI cannot produce this state. The agent stages it through the app's own means (a query string, mocked data, a story, a dev flag) and checks each staged render with check-design and capture, or reports it as not checked. The reviewer judges the staged captures.
- Example: An order list with no orders that says "No orders yet. Your orders will show here after your first purchase." and a Browse products button.
- Counterexample: A table header with no rows under it and no words at all.
- Checked by: your agent or a reviewer

#### US8 An error names the field, what went wrong and the fix

Design the error state of every field, form and data view: mark the field in error and place a message next to it that says what went wrong and how to fix it, in the words of its label, not with color alone (ES2). Mark the invalid field with aria-invalid only after the person has entered or submitted, and keep what they typed.

- Why: The person fixes an error faster when the message sits next to the field and tells them what to do; a generic message or a red border alone makes them search and guess.
- Origin: Published source
- Source: GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (sections "How it works", "Be clear and concise", "Be specific", opened 2026-11-25): show the message after the question, say what went wrong and how to fix it, reuse the label wording, avoid generic messages. Nielsen Norman Group, "10 Design Guidelines for Reporting Errors in Forms", https://www.nngroup.com/articles/errors-forms-design-guidelines/ (sections on placement, inline validation and color plus icon, published 2019-02-03, opened 2026-11-25): place errors next to the field, validate when the person finishes a field, add an icon to the red. W3C, Understanding SC 3.3.1 Error Identification, https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html (section "Success Criterion", opened 2026-11-25): a detected error is identified and described in text. WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (section "aria-invalid state", opened 2026-11-25): set when a value fails the expected format, and do not flag an empty required field before a submit attempt. That the person's input should be kept is our claim.
- When to break: A form of one or two fields may show one message for the form instead of one per field, declared with break-a-rule first.
- Effect of the break: The screen stays compact, at the cost of the person having to work out which field the message means.
- Test: Staged: the CLI cannot produce this state. The agent stages it through the app's own means (a query string, mocked data, a story, a dev flag) and checks each staged render with check-design and capture, or reports it as not checked. On a rendered page that already holds an invalid field, check-design compares the aria-invalid field with a valid one (UR12). The reviewer judges the message text and its place.
- Example: An email field with a red border, an icon and the line "Enter an email address in the correct format, like name@example.com" right under it, the typed text kept.
- Counterexample: A banner at the top that says "An error occurred" and a form emptied of what the person typed.
- Checked by: your agent or a reviewer

#### US9 Success confirms what happened

Design the success state of every action the person waits on: say in words what was done (not only "Success"), place it where the person is looking, and expose it as a status message so assistive technology announces it without moving focus. Remove it when the person moves on.

- Why: A confirmation that names the outcome ends the doubt the action created; a color flash or a vague word leaves the person checking whether it really worked.
- Origin: Published source
- Source: GOV.UK Design System, Notification banner, https://design-system.service.gov.uk/components/notification-banner/ (sections on the success version, opened 2026-11-25): use it to confirm that something the person expected has happened, start with a plain status heading so color is not the only cue, state what was completed, remove it when the person moves to a new page. W3C, Understanding SC 4.1.3 Status Messages, https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html (section "Success Criterion", opened 2026-11-25): a message reporting the success of an action is a status message, presented without receiving focus. That every awaited action needs one and that it sits where the person is looking are our claim.
- When to break: An action whose result is plain on the screen (an item that appears in the list) may let the result be the confirmation, declared with break-a-rule first.
- Effect of the break: The interface feels direct, with the change itself as the answer.
- Test: Staged: the CLI cannot produce this state. The agent stages it through the app's own means (a query string, mocked data, a story, a dev flag) and checks each staged render with check-design and capture, or reports it as not checked. The reviewer judges the message text and where it appears.
- Example: After saving an address, a banner headed "Saved" with the line "Your delivery address was updated", which disappears on the next page.
- Counterexample: The button turns green for a moment and nothing says what happened.
- Checked by: your agent or a reviewer

#### US10 One component, one look on every screen

A component with the same identity (the same kind and the same text, such as the "Get started" button) looks the same on every screen of one product: same color, type, radius and spacing. Two different components that share a kind and a text are told apart with a data-component attribute, because the kit cannot match them by their text.

- Why: The person learns a component once and recognizes it everywhere; the same button with a different radius on the next screen reads as a different action or as a careless product.
- Origin: Published source
- Source: Nielsen Norman Group, consistency and standards article, https://www.nngroup.com/articles/consistency-and-standards/ (section "Internal Consistency", published 2021-01-10, opened 2026-11-25): a product uses the same patterns throughout, for example one primary color for links and primary buttons, and a design system gives one source of truth for components. Identity by kind and text, and data-component as the name for two components the kit cannot match, are our claim.
- When to break: A campaign or launch screen may restyle a component on purpose for one moment, declared with break-a-rule first.
- Effect of the break: The screen stands out from the rest of the product as an event, so the person notices it is special.
- Test: check-design run on several screens of the product compares the look of each component found on more than one of them (UR13). The reviewer checks that components the kit cannot match by text carry a data-component name.
- Example: The "Get started" button with the same fill, radius and type on the home page and the pricing page, though the two pages write it with different class lists.
- Counterexample: The "Get started" button rounded 8 px on the home page and 4 px on the pricing page.
- Checked by: your agent or a reviewer

#### US11 A small set of variants per kind, each logged

Choose a small set of variants for each kind of component (for buttons, for example, primary, secondary and a quiet one), give each a job, and log each set as a decision with record-decision, one decision text per kind. A new look that fits none of the variants is either added to the set on purpose or replaced by one of them.

- Why: A few variants with a clear job keep the hierarchy readable: the person sees which action leads. A new look for every screen dilutes that hierarchy until no action leads.
- Origin: Published source
- Source: Carbon Design System, Button usage, https://carbondesignsystem.com/components/button/usage/ (sections on variants and emphasis, opened 2026-11-25): five button variants, primary buttons once per screen with stated exceptions, one high-emphasis button per layout, a clear hierarchy among buttons. That the set should be small, chosen per product and logged per kind is our claim.
- When to break: A product with many kinds of action (an editor, a dashboard) may need more variants, each still logged; going past the logged set is declared with break-a-rule first.
- Effect of the break: The interface can say more kinds of action, at the cost of the person learning more looks.
- Test: check-design run on several screens counts the looks of buttons and fields (UR14). The reviewer checks the Decisions log in LAZULI.md has one entry per kind naming the variants and their jobs.
- Example: Buttons logged as primary (filled, one per screen), secondary (outlined) and quiet (text only); fields logged as one look.
- Counterexample: Seven button looks across five screens, none logged, each picked when the screen was built.
- Checked by: your agent or a reviewer

### Review

#### UR1 The first view has scale contrast

Check that the first view holds one element set far above the rest: the largest text well above the body size, or the largest block well above the typical block.

- Why: When every element in the first view has nearly the same size, nothing says where to start, so the view reads as a list and the page gives the eye no entrance.
- Origin: Hypothesis H2
- Source: Our claim, not verified yet. The cutoffs are starting values set before any real page was measured; the H2 row says how and lists what was observed afterwards, which is not evidence.
- When to break: An even first view on purpose, such as a grid of equal items where no element may lead, declared with break-a-rule first.
- Effect of the break: The viewer feels equality and calm, so the page reads as an index to browse and not as a statement to receive.
- Test: The layout report gives the largest text as a multiple of the body size and the largest block as a multiple of the median block. Hint when both stay below the cutoffs.
- Example: A first view with a headline at several times the body size next to a large photo.
- Counterexample: A first view of four paragraphs and two small images at nearly the same size.
- Checked by: check-design, `layout.scale-contrast`, cutoff `minTextRatio 2, minAreaRatio 2`

#### UR2 Empty space has a shape, not leftovers

Check that the empty area of the first view gathers in part of the view (a margin, a side, a clearing around one element) instead of being spread evenly between and around every element.

- Why: Empty space that gathers has an outline the eye can read as a decision, while space spread as even padding is the leftover of elements that were simply placed one after another.
- Origin: Hypothesis H3
- Source: Our claim, not verified yet. The cutoff is a starting value set before any real page was measured (a midpoint between two fixtures); the H3 row says how and lists what was observed afterwards, which is not evidence. The measurer reads nothing when the first view has no measured block.
- When to break: A dense view that is meant to fill the screen, such as a dashboard or a catalog, where there is no empty space to shape, declared with break-a-rule first.
- Effect of the break: The viewer feels richness and abundance, so the view reads as full of things to find, at the cost of a place to rest.
- Test: The layout report gives the share of empty area in each of 9 areas of the first view and the difference between the emptiest and the fullest. Hint when the difference is below the cutoff. The reviewer then looks at the view.
- Example: A first view with one small element low on the right and the rest of the view clear.
- Counterexample: A first view where a thin band of space sits evenly around six equal elements.
- Checked by: check-design, `layout.empty-space`, cutoff `minSpread 0.5`

#### UR3 One focal point leads the first view

Check that one block in the first view clearly outweighs the next one, so the eye has a place to land first.

- Why: Two or three blocks of almost the same weight compete for the first look, so the visitor hesitates before reading anything.
- Origin: Hypothesis H4
- Source: Our claim, not verified yet. Weight here is the visible area of a block; the cutoff is a starting value set before any real page was measured; the H4 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A deliberate standoff between two equal halves (a split view, a before and after), declared with break-a-rule first.
- Effect of the break: The viewer feels tension between two claims and has to choose, so the view reads as a comparison.
- Test: The layout report names the largest block of the first view and gives its area as a multiple of the next largest. Hint when the multiple is below the cutoff. When the hint comes from two blocks in deliberate tension, declared as move UC9 (record-decision --rule "UC9 followed" or a live break on UC9), the hint becomes declared only where the pair leads the rest at the same cutoff; elsewhere it stays a hint and says the move reads as its excess.
- Example: A full-height photo that is twice the area of any other block in the view.
- Counterexample: Three blocks of the same size across the first view, with nothing above them.
- Checked by: check-design, `layout.focal-point`, cutoff `minDominance 2`

#### UR4 The page changes pace

Check that the sections of the page differ from one another in height or in density, so the scroll has a beat and does not repeat one block.

- Why: A page of sections with the same height and the same amount of content tells one thing at one speed, and attention settles into the pattern.
- Origin: Hypothesis H5
- Source: Our claim, not verified yet. Support for varying the pace within one piece comes from Designer Daily, "The Architecture of Reading", section "The Feature Well", part "Pacing Through the Spread" (https://www.designer-daily.com/the-architecture-of-reading-designing-magazine-layouts-for-different-paces-211795, opened 2026-11-25); the cutoffs and the way of measuring are our claim, round starting values set before any real page was measured; the H5 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A page that repeats one unit on purpose, such as a long list of equal entries or an archive, declared with break-a-rule first.
- Effect of the break: The viewer feels a steady, almost mechanical tempo, so the page reads as a catalog or an inventory and not as a story.
- Test: The rhythm report gives the height and density of each section. Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. Hint when both the height ratio and the density ratio between the extreme sections stay below the cutoffs. Silent below the minimum section count.
- Example: A page that alternates a tall open section with a short dense one.
- Counterexample: Six sections of the same height with the same title size and the same three paragraphs.
- Checked by: check-design, `rhythm.pace`, cutoff `minSections 3, minHeightRatio 1.5, minDensityRatio 1.5`

#### UR5 The sequence follows the declared map

Check the sections of the render against the rhythm map of the goal in LAZULI.md for the width measured (its Rhythm line, or a Rhythm up to &lt;width&gt; line for that width and below): the beats the map declares (breathe, accelerate, climax) must match the sections the page has.

- Why: A rhythm written before the build is a promise; without a check it drifts as sections are added or merged, and nobody notices that the page no longer has the shape that was chosen.
- Origin: Hypothesis H7
- Source: Our claim, not verified yet. The map is the one set with set-goals; the comparison is by density against the median and by beat count, and no number is used as a cutoff.
- When to break: Leave a page without a map when it does not scroll or is a single piece (a logo, a post). A map that no longer fits the page is changed in LAZULI.md, not ignored.
- Effect of the break: The page keeps its freedom to find its own sequence while it is built, at the cost of a check that the sequence was meant.
- Test: The rhythm report compares each section with its beat. The map read is the one for the width measured: the Rhythm up to &lt;width&gt; line with the smallest width at or above the width measured, else the plain Rhythm line; a finding read from a Rhythm up to line names it. Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. Hint when the counts differ, when a section marked breathe is denser than the median, or when one marked accelerate is sparser. A goal with no map gets a hint asking for one. On a file covered only by an options goal with no Rhythm line there is no finding, and a note says so.
- Example: A map of five beats that the page follows with five sections, the third the densest.
- Counterexample: A map of four beats on a page that grew to seven sections.
- Checked by: check-design, `rhythm.map`

#### UR6 The climax is where it was declared

Check that the moment of the page set in the largest type sits in the beat the map names as the climax, or near its position as a share of the page height when the sections do not line up with the beats.

- Why: A climax that lands far from where it was planned usually means the story was reordered by the build, so the page peaks at the wrong moment.
- Origin: Hypothesis H6
- Source: Our claim, not verified yet. The largest type stands in for the climax, which is a simplification; the cutoff is a round starting value set before any real page was measured; the H6 row says how.
- When to break: A climax carried by an image, a color or a silence and not by type, declared with break-a-rule first.
- Effect of the break: The peak is felt in something the measurer cannot see, so the reviewer judges it by eye.
- Test: The rhythm report gives the position of the largest type itself (the middle of its first block, not of the section that holds it) and the map gives the position of the climax beat. The map read is the one for the width measured: the Rhythm up to &lt;width&gt; line with the smallest width at or above the width measured, else the plain Rhythm line; a finding read from a Rhythm up to line names it. When the page has as many sections as the map has beats, each section is a beat, counted by its place down the page: hint when the largest type is not in the climax beat. Otherwise hint when the two positions differ by more than the cutoff. Silent without a declared climax or on a page that does not scroll.
- Example: A map that puts the climax at the middle beat and a page whose largest headline sits halfway down.
- Counterexample: A map that puts the climax last and a page whose largest headline is in the opening section.
- Checked by: check-design, `rhythm.climax`, cutoff `maxShift 0.2`

#### UR7 Distance from the default is checked against a baseline

Compare the page with a baseline built for the same brief without the kit, using compare-designs, and read the distance together with the reviewer's own look: the page should not sit where the default sits.

- Why: A page can pass every check and still look like what any tool would produce for the same brief; the structure distance from that default shows how far the layout structure moved. Color, type, images and texture are not in that distance; the reviewer judges them.
- Origin: Hypothesis H1
- Source: Our claim, not verified yet. The distance is the structural signature distance defined in the H1 row; whether it ranks pairs the way people see them is what the A/B will test.
- When to break: A page that must match an existing product or a fixed template, where being close to the default is the brief, declared with break-a-rule first.
- Effect of the break: The page reads as familiar and safe, which is what the brief asked for.
- Test: Run compare-designs on the page and a no-kit baseline for the same brief and report the distance as a hint with its parts. A small distance asks the reviewer to say what is the decision here.
- Example: A distance of the same order as between two unrelated sites, with the reviewer able to name what the page chose.
- Counterexample: A page whose structure matches the baseline almost point for point.
- Checked by: your agent or a reviewer

#### UR8 The award criteria are the reviewer's checklist

Before judging a piece meant for an award, read the criteria the jury of that award publishes, and use them as the reviewer's checklist next to the measured hints. Quote none of them; paraphrase each in the review.

- Why: Juries judge by their own published criteria, and a review that uses other ones answers a question the jury is not asking.
- Origin: Hypothesis
- Source: Our claim, not verified yet. Context only: the CSS Design Awards page https://www.cssdesignawards.com/about (opened 2026-11-25) says winning depends on the originality of the design and the code. The Awwwards evaluation page https://www.awwwards.com/about-evaluation/ (opened 2026-11-25) names four criteria with weights (design, usability, creativity, content) and does not describe them, and https://thefwa.com/about, which gives no criteria. None of the opened pages gives composition criteria, so none is stated here.
- When to break: A piece with no award in view is reviewed on the measured hints and the reviewer's own judgment, with no jury checklist.
- Effect of the break: The review stays about the brief and the audience, not about a jury, so it fits the work and loses nothing it did not need.
- Test: The review names the jury and lists each criterion that jury publishes with the reviewer's reading of the piece against it. The reviewer asks for the list when the piece targets an award and the review has none.
- Example: A review for a site entered in an awards program, with one line per published criterion.
- Counterexample: A review that says the piece "looks award worthy" and names no criteria.
- Checked by: your agent or a reviewer

#### UR9 Hover changes the look of every control

Check that each distinct look of a button or link changes when :hover is forced on it. Only what the measurer sees is checked: the computed color, background, border, radius, outline, shadow, text decoration, weight, letter spacing, opacity, transform, filter, fill and stroke of the element, its ::before, ::after and its children. A hover made by a script (a class added on mouseenter) or styled on a parent (a card that changes when the pointer is anywhere on it) is not seen, so the reviewer checks those by pointing at them. Looks are read at rest (running animations finished or stopped), so a hover or press shown only by an animation is not seen, and motion driven by requestAnimationFrame (GSAP and similar) cannot be stopped and may be read mid-frame.

- Why: A control that does not answer the pointer leaves the person unsure whether it can be pressed before they commit (US2).
- Origin: Hypothesis H9
- Source: Our claim, not verified yet. Context from opened pages: W3C, Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (section on hover, opened 2026-11-25), treats hover styles as supplemental; Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color", opened 2026-11-25), gives every button variant a hover token. Forcing :hover and comparing computed looks is our claim; no number is used as a cutoff (H9).
- When to break: A dense list that hovers the row and not each control in it, declared with break-a-rule first (US2).
- Effect of the break: The screen stays calm under a moving pointer and the row is the unit the person acts on.
- Test: check-design forces :hover on one control per distinct look and lists the looks whose computed look did not change. Hint when any is listed; the message says only what was checked. The reviewer points at every listed control, since a script or a parent may give it a hover the measurer does not see.
- Example: A button whose background darkens one step under the pointer and a link that gains an underline.
- Counterexample: A button that looks exactly the same with the pointer on it.
- Checked by: check-design, `states.hover`

#### UR10 Pressed changes the look of every control

Check that each distinct look of a button or link changes when :active is forced on it, on the same properties UR9 reads. :active is forced alone, without :hover, so a pressed look written only for hover and active together (:hover:active) is not seen; the reviewer presses those controls by hand. Looks are read at rest (running animations finished or stopped), so a hover or press shown only by an animation is not seen, and motion driven by requestAnimationFrame (GSAP and similar) cannot be stopped and may be read mid-frame.

- Why: The press is the moment the person commits; a look that answers at that instant tells them the control took it (US4).
- Origin: Hypothesis H10
- Source: Our claim, not verified yet. Context from opened pages: Carbon Design System, Button style, https://carbondesignsystem.com/components/button/style/ (sections "interactive state color", opened 2026-11-25), gives primary, secondary and danger buttons an active token distinct from hover; Nielsen Norman Group, "Progress Indicators Make a Slow System Less Insufferable", https://www.nngroup.com/articles/progress-indicators/ (opening section, opened 2026-11-25), asks for a visual response as soon as the person acts. Forcing :active and comparing computed looks is our claim; no number is used as a cutoff (H10).
- When to break: A control whose result appears at once in place (a checkbox ticking, a switch flipping), declared with break-a-rule first (US4).
- Effect of the break: The interface feels lighter, with one change per action instead of two.
- Test: check-design forces :active alone on one control per distinct look and lists the looks whose computed look did not change. Hint when any is listed. The report notes that :active is forced alone, and the reviewer presses the listed controls.
- Example: A button whose fill goes one step darker than its hover fill while pressed.
- Counterexample: A button with a hover color and nothing that changes while it is pressed.
- Checked by: check-design, `states.active`

#### UR11 Disabled does not look enabled

Check that every disabled button or field (the disabled attribute or aria-disabled) looks different from an enabled control of the same kind on the same page. The reviewer then checks the label stays readable and that the page says why it is disabled (US5).

- Why: A disabled control that looks enabled invites a press that does nothing, and the person blames the page or themselves.
- Origin: Hypothesis H11
- Source: Our claim, not verified yet. Context from opened pages: GOV.UK Design System, Button, https://design-system.service.gov.uk/components/button/ (section "Disabled buttons", opened 2026-11-25), on the confusion disabled buttons cause; WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (section "aria-disabled state", opened 2026-11-25), a disabled element is perceivable but not operable. Comparing the computed look with an enabled peer of the same kind is our claim; no number is used as a cutoff (H11).
- When to break: None for the look: a control that cannot be used should never pass for one that can. Keeping the control enabled and explaining what is missing is the better path (US5).
- Effect of the break: Not applicable; the rule is kept.
- Test: check-design compares each disabled control with an enabled control of the same kind and lists those whose computed look is identical. Hint when any is listed. Silent when the page has no disabled control or no enabled peer; the report notes what was missing.
- Example: A disabled Pay button in a muted fill next to an enabled Back button in the full brand fill.
- Counterexample: A disabled button with the same fill, border and text color as the enabled one.
- Checked by: check-design, `states.disabled`

#### UR12 An invalid field does not look valid

Check that every field marked aria-invalid looks different from a valid field on the same page. A different look alone is not enough: the error also needs words and a second channel next to the field, never color alone (ES2), which the reviewer checks (US8).

- Why: A field in error that looks like the others hides where the problem is, so the person reads the whole form to find it.
- Origin: Hypothesis H12
- Source: Our claim, not verified yet. Context from opened pages: WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/ (section "aria-invalid state", opened 2026-11-25), on when a value is marked invalid; GOV.UK Design System, Error message, https://design-system.service.gov.uk/components/error-message/ (section "How it works", opened 2026-11-25), on showing the message with the field. Comparing the computed look with a valid field is our claim; no number is used as a cutoff (H12).
- When to break: A form of one or two fields that shows one message for the form, declared with break-a-rule first (US8); the field still differs from a valid one.
- Effect of the break: The screen stays compact, at the cost of the person working out which field the message means.
- Test: check-design compares each aria-invalid field with valid, enabled fields and lists those whose computed look is identical. Hint when any is listed. Silent when the rendered page holds no invalid field; the error state is staged as US8 says. The reviewer checks the message and its second channel (ES2).
- Example: An email field in error with a red border and an icon, next to valid fields with a gray border.
- Counterexample: An aria-invalid field with the same border as every other field and a message at the top of the form.
- Checked by: check-design, `states.invalid`

#### UR13 The same component looks the same on every screen

Run check-design on several screens of one product and check that each component found on two or more of them has the same color, type, radius, border, padding and shadow on each. Identity is the kind plus the text: the "Get started" button is one component whatever its class names. Components the kit cannot match by text are named with data-component. Limits: buttons and links with no text or label (icon buttons) are not matched; headings are matched by level (every h1 with every h1), whatever their text, so a hero h1 set apart on purpose on the home page reads as a difference, a hint to keep through break-a-rule and not a defect; two different components with the same kind and text (the same link text in the header and the footer) are one until marked with data-component; fields with no name, id or placeholder are matched with every other such field of the same type; a current-page marker made with a class alone, without aria-current, reads as a difference.

- Why: The person learns a component once and recognizes it everywhere; the same button with another radius on the next screen reads as another action or as a careless product (US10).
- Origin: Hypothesis H13
- Source: Our claim, not verified yet. Context from an opened page: Nielsen Norman Group, consistency and standards article, https://www.nngroup.com/articles/consistency-and-standards/ (section "Internal Consistency", opened 2026-11-25), asks a product to use the same patterns throughout. Identity by kind and text, headings by level, and the comparison of computed looks are our claim; no number is used as a cutoff (H13).
- When to break: A campaign screen that restyles a component on purpose, or a home page hero heading set apart from the inner pages, declared with break-a-rule first (US10).
- Effect of the break: The screen stands out from the rest of the product as an event, so the person notices it is special.
- Test: check-design with two or more screens (more targets, or --site for the Target lines in LAZULI.md) lists each component whose look differs between screens, with the property and its value on each screen. Hint when any differs. Silent with one screen; the report says when the screens given were the same page.
- Example: The "Get started" button with the same fill, radius and type on the home page and the pricing page, written with different class lists.
- Counterexample: The "Get started" button rounded 8 px on the home page and 4 px on the pricing page.
- Checked by: check-design, `coherence.same-component`

#### UR14 Few looks per kind across the screens

Run check-design on several screens and check that buttons and fields keep to a small set of looks across them. Every visible, enabled button and field counts, named or not; disabled, invalid and current ones are states, not looks. More looks than the cutoff asks whether each was chosen and logged (US11).

- Why: A few variants with a clear job keep the hierarchy readable; a new look for every screen dilutes it until no action leads.
- Origin: Hypothesis H14
- Source: Our claim, not verified yet. Context from an opened page: Carbon Design System, Button usage, https://carbondesignsystem.com/components/button/usage/ (sections on variants and emphasis, opened 2026-11-25), on a clear hierarchy among button variants. The cutoff is a round starting value set before any page was measured; the H14 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A product with many kinds of action (an editor, a dashboard) that logged more variants, each with its job, declared with break-a-rule first (US11).
- Effect of the break: The interface can say more kinds of action, at the cost of the person learning more looks.
- Test: check-design with two or more screens counts the distinct computed looks of buttons and of fields across them. Hint when a kind has more looks than the cutoff, listing each look by the text of its first named element, its count and the properties that differ. The reviewer compares the looks with the variants logged in LAZULI.md.
- Example: Buttons in three looks (filled, outlined, text only) across five screens, each logged with its job.
- Counterexample: Seven button looks across five screens, none logged.
- Checked by: check-design, `coherence.variants`, cutoff `maxLooks 3`

#### UR15 Loading, empty, error and success are staged and reviewed

Review the loading, empty, error and success states of every component that has them (US6 to US9) on staged renders: the agent stages each through the app's own means (a query string, mocked data, a story, a dev flag), runs check-design and capture on each staged render, and the reviewer judges the captures. A state that could not be staged is reported as not checked, never as passed.

- Why: These states appear only with app data, so a review of the default render alone never sees them, and they are where a person is most often lost.
- Origin: Hypothesis H15
- Source: Our claim, not verified yet. That staging each state through the app's own means and reviewing the captures catches what the default render hides is our claim; no number is used as a cutoff (H15).
- When to break: A static page with no data (a portfolio, a landing page) has no such states to stage.
- Effect of the break: Not applicable; the review covers what the page has.
- Test: Staged: the CLI cannot produce this state. The review lists each of the four states for each component that has them, with the capture of its staged render or the words "not checked" and the reason. The reviewer judges each capture against US6 to US9.
- Example: A review of an order list with captures of its loading, empty, error and success renders, each staged with a query string.
- Counterexample: A review that approves the order list from its default render, with no word on the other states.
- Checked by: your agent or a reviewer

#### UV1 The page is far from your recent projects

Check that the page's fingerprint (the look axes, the sequence of section layouts, the elements and forms in use, the display and text fonts rendered, the Brand hue band and the hero layout) is at a distance of at least the cutoff from each of your most recent other projects. The project's own entry is left out.

- Why: A person who builds many projects drifts toward the same page without noticing, and clients of one designer end up with sites that look alike, so each project loses what made it its own.
- Origin: Hypothesis H16, H17
- Source: Our claim, not verified yet. The weights of the distance (H16) and the number of projects and the cutoff (H17) were set before any real page was measured; the rows say how they will be tested.
- When to break: A family of sites meant to look related, such as the pages of one brand built as separate projects, declared with break-a-rule first.
- Effect of the break: The viewer recognizes the family at once, so the new site borrows the trust of the earlier ones, at the cost of a face of its own.
- Test: check-design builds the fingerprint of the page and compares it with the newest fingerprint of each of the other projects in the history on this computer. Hint when one of the most recent is closer than the cutoff, naming that project by the date it was checked and its distance. Nothing is compared when the history holds no other project.
- Example: A bakery site with a split hero, a serif display face and a warm hue, made just after a law firm site with a centered hero, a grotesk face and a blue hue.
- Counterexample: Three projects in a row with the same preset, the same hero layout, the same sections in the same order and the same fonts.
- Checked by: check-design, `variety.fingerprint`, cutoff `recentProjects 5, minDistance 0.35`

#### UV2 No repeated run of layouts inside a project

Check that two pages of the same project do not share the same sequence of section layouts, and that the same layout does not appear twice in a row on one page.

- Why: When every page runs the same sections in the same order, the visitor stops reading the pages as different places, and two equal sections in a row read as one section that forgot to end.
- Origin: Hypothesis H18
- Source: Our claim, not verified yet. It uses no number; the H18 row says how it will be tested.
- When to break: A set of pages that must work as one template, such as product pages or articles, where the same order helps the visitor compare them, declared with break-a-rule first.
- Effect of the break: The visitor learns the order once and finds each part in the same place on every page, at the cost of each page having a character of its own.
- Test: check-design reads the section layouts of the page top to bottom and the newest line of every other page in the project's .lazuli/fingerprints.jsonl. Hint when a layout appears twice in a row, naming it, or when another page has the same sequence, naming that page.
- Example: A home page that opens with a split hero, then proof and a call to action, and an about page that opens with a full image, then a story and a team.
- Counterexample: A home, an about and a services page that all run hero, three features, testimonial and call to action in the same layouts.
- Checked by: check-design, `variety.fingerprint`

#### UV3 No cluster of cliché markers

Check that the page does not stack several of the cliché markers read from the render: a violet-to-blue glow behind the first heading on a dark ground, a masked dot or grid background, a pill badge above a centered heading with two buttons, a product image under a 3D transform, a logo marquee with faded edges, three equal pricing cards with the middle one highlighted, the same entrance on every section, shimmer or gradient text on the first heading, a border beam on more than one card, and a bento grid with a different looping animation in most cards.

- Why: Each marker alone can be a choice, but several together are the signature of a generated page, and visitors who have seen it many times read the page as a template and stop trusting what it says.
- Origin: Hypothesis H19
- Source: Our claim, not verified yet. The number of markers and every number of the markers themselves (rules/ui/variety-markers.yaml) were set before any real page was measured; the H19 row says how they will be tested and what the reader cannot see.
- When to break: A page that quotes the style on purpose, such as a parody or a showcase of the trend, declared with break-a-rule first.
- Effect of the break: The viewer recognizes the trend at once and reads the page as part of it, at the cost of being taken for one more of its copies.
- Test: The variety report lists the markers found on the page with where each one was read. Hint when the page holds at least the cutoff, naming each one.
- Example: A launch page with a dark ground and a glow behind the heading, and nothing else from the list.
- Counterexample: A page with a glow behind a centered heading under a pill badge, two buttons, a faded logo marquee and three pricing cards with the middle one raised.
- Checked by: check-design, `variety.markers`, cutoff `minMarkers 3`

#### UV4 The look is not frozen

Check that the page does not hold all four traits of a frozen look at once: every surface shares one radius, every surface has a hairline border and none has a shadow, one font is the only font rendered, and every color of the first view is a neutral gray with no hue. Each trait alone is fine.

- Why: Together the four traits are the look of a component library left at its defaults: nothing in it comes from the brand, so the page could belong to anyone.
- Origin: Hypothesis H20
- Source: Our claim, not verified yet. It uses no number of its own; the surface numbers are in rules/ui/variety-markers.yaml, the neutral line is GR10's chroma floor, and the H20 row says how it will be tested.
- When to break: A tool meant to disappear behind the content, such as an editor or a dashboard where the user's data must carry all the color, declared with break-a-rule first.
- Effect of the break: The viewer sees only the content and none of the frame, at the cost of a frame anyone would remember.
- Test: The variety report gives the radii, borders and shadows of the surfaces, the type report the fonts actually rendered, and the color report the colors of the first view. Hint only when all four traits hold, naming each one.
- Example: Cards with a hairline border and one radius, set in one font, on a page whose action color carries the Brand hue.
- Counterexample: Gray cards with the same radius and a hairline border, one font everywhere, and not one color with a hue in the first view.
- Checked by: check-design, `variety.frozen`

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | Structure distance from default (compare-designs) | The structure distance between a page and a no-kit baseline for the same brief, components weighted equally (our claim). It reads sections (height, density, scale), section count, centering, uniform grid, text and area scale, empty space and the focal point. It does not read color, typefaces, images or texture, so it does not rank how different the options look | Ask reviewers which of several pairs "looks different" and check the structure distance ranks the pairs the same way |
| H2 | UR1 (scale contrast of the first view, layout.scale-contrast) | Cutoff: minTextRatio 2, minAreaRatio 2. The first view has contrast when the largest text is at least 2 times the body size or the largest block is at least 2 times the median block; the hint fires only when both fall below. How it was picked: a round starting value, our claim, set before any real page was measured (the stub used the same). Observed so far, not evidence: layout-flat 1 and 1, layout-tension 12.5 and 16.32; test site A 2.81 and 9.59 at 1440 px, 1.94 and 7.33 at 390 px; test site B 2.56 and 5.31 at 1440 px, 1.92 and 14.77 at 390 px. The text cutoff sits within 0.08 of two site readings at 390 px (1.94 and 1.92) | Needs pages outside the test sites: a set of award-listed pages against default-template pages for the same brief, judged by reviewers ("has a clear top?") before the cutoff is applied; then compare text ratios of 1, 2 and 4 |
| H3 | UR2 (empty space has a shape, layout.empty-space) | Cutoff: minSpread 0.5. The first view is read as a shape when the emptiest and the fullest of its 9 areas differ by at least 0.5 (50 percentage points of empty share); below that the space is spread evenly. How it was picked: a midpoint between the two fixtures (layout-flat 0.11, layout-tension 1), our claim, set before any real page was measured. It was briefly lowered to 0.3 and restored, because a cutoff tuned to the sites it runs on cannot be tested by them. Observed so far, not evidence: test site A 0.54 at 1440 px and 0.25 at 390 px; test site B 0.42 at 1440 px and 0.75 at 390 px. The cutoff sits within 0.04 of test site A at 1440 px. Kit sections that read on the edge and that a change of composition did not move, kept as readings, not tuned: offer default 0.49 at 1440 px in Kinetic (0.51 to 0.57 in the other looks); portfolio-index filter 0.49 at 390 px in Atelier (0.77 in Brut); portfolio-index outcomes 0.49 at 768 px in Brut (0.58 in Atelier); bento quote-led 0.49 at 1440 px in Atelier (0.27 in Brut). Each is near the cutoff, so a small change to the page or the look can turn the hint on or off | Needs pages outside the test sites: award-listed pages against default templates, judged by reviewers ("looks placed or looks left over?") before the cutoff is applied; then compare spreads of 0.1, 0.3, 0.5 and 0.7 |
| H4 | UR3 (one focal point, layout.focal-point) | Cutoff: minDominance 2. One block leads the first view when its area is at least 2 times the next largest block. The pair of the two largest blocks (UC9) leads when the second is at least 2 times the third, the same cutoff applied to the pair. How it was picked: a round starting value, our claim, set before any real page was measured (the stub used the same). It was briefly lowered to 1.5 after the site readings were known and restored, because a cutoff tuned to the sites it runs on cannot be tested by them. Observed so far, not evidence: layout-flat 1, layout-tension 16.32; test site A 1.52 at 1440 px and 2.48 at 390 px; test site B 1.06 at 1440 px and 3.76 at 390 px. At this cutoff both sites get the hint at 1440 px (test site A sits at 1.52) and neither does at 390 px | Needs pages outside the test sites: a five second test ("where did you look first?") on award-listed pages and default-template pages before the cutoff is applied; then compare dominance 1, 1.5, 2 and 3 on how often reviewers agree on one element |
| H5 | UR4 (the page changes pace, rhythm.pace) | Cutoff: minSections 3, minHeightRatio 1.5, minDensityRatio 1.5. A page of at least 3 sections changes pace when its tallest section is at least 1.5 times its shortest, or its densest at least 1.5 times its sparsest; the hint fires only when both ratios stay below. Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. How it was picked: round starting values, our claim, set before any real page was measured. Observed so far, not evidence: height ratios rhythm-flat 1, rhythm-sequence 3, test site A 23.38 at 1440 px and 33.5 at 390 px, test site B 15 at 1440 px and 16.55 at 390 px; density ratios rhythm-flat 1, test site A 9.02 at 1440 px and 4.56 at 390 px, test site B has a section of density 0 so the ratio has no bound | Needs pages outside the test sites: scroll recordings of award-listed pages and default-template pages, judged by reviewers ("does the page have a beat or does it repeat?") before the cutoff is applied; then compare height ratios of 1, 1.5 and 3 |
| H6 | UR6 (the climax sits where it was declared, rhythm.climax) | Cutoff: maxShift 0.2. Used only when the page's sections and the map's beats differ in number. The measured climax is the largest type itself (the middle of its first block), placed as a share of the page height. The map read is the one for the width measured: the Rhythm up to &lt;width&gt; line with the smallest width at or above the width measured, else the plain Rhythm line; a finding read from a Rhythm up to line names it. When the page has as many sections as the map has beats, each section is a beat, counted by its place down the page, and the largest type must sit in the climax beat, with no cutoff. Otherwise it may sit up to 0.2 of the page height from the middle of the declared climax beat. How it was picked: a round starting value, our claim, set before any real page was measured. Observed so far, not evidence: on rhythm-sequence (five sections) the largest headline sits at 35% of the page, in the third section; a five-beat map with the climax third passes by beat and one with the climax first hints (beat 1 declared, beat 3 measured); a three-beat map with the climax second is read by position, 50% declared and 35% measured, 0.15 apart, within the cutoff; the two real sites declare no map, so no real page has tested it | Needs pages outside the test sites: pages whose climax was placed on purpose and mapped by their authors, judged "on the beat" or not by reviewers before the cutoff is applied |
| H7 | UR5 (the sequence follows the declared map, rhythm.map) | A section marked "breathe" should not be denser than the median section of the page and one marked "accelerate" should not be sparser; the beat count must equal the section count. The map read is the one for the width measured: the Rhythm up to &lt;width&gt; line with the smallest width at or above the width measured, else the plain Rhythm line; a finding read from a Rhythm up to line names it. Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. Our claim, a hint only; no number is used as a cutoff. A section is flagged only when its density differs from the median by more than densityStep, the share of one row of the coverage grid in that section (8 px over the measured section height): that is the measuring resolution, not a cutoff, so a difference smaller than one row is not read as a difference. A file covered only by an options goal with no Rhythm line is not compared, and the notes say so. Observed so far: no real page declares a map | Needs pages outside the test sites: pages whose authors say they followed their map against pages built without one, before the hint is applied |
| H8 | UG2 (the grid is not the inherited default, layout.grid) | Cutoff: minViewport 768. The grid is judged only at viewports of 768 px and wider. How it was picked: 768 is the kit's default middle width (check-design reads 1440, 768 and 390), so a phone width is never judged; at a phone width almost every page is one column between two margins. It was not picked from a reading. The grid looks inherited when every section of the page sits between the same left and right edges, centered in the viewport. Sections are the children of the page below its single wrappers (or the elements marked data-section): a fixed child is no section, and an absolute child is no section unless every child is (then they are read as they are), a sticky child beside no sibling in the flow is no section, in-flow children that sit side by side and share rows are read as one section, a child set to display: contents is read through to its own children, and a main, also one held in div wrappers, is read through the div wrappers inside it to its own sections. Our claim, a hint only. Observed so far, not evidence: uniformGrid is false on test site A and test site B at both widths and true on the layout-uniform fixture | Needs pages outside the test sites: ask "was this layout chosen or inherited?" for award-listed pages and default-template pages and check the flag matches the answers |
| H9 | UR9 (hover changes the look, states.hover) | Our claim, a hint only; no number is used as a cutoff. With :hover forced by DevTools on one button or link per distinct look, the computed look of the element, its ::before, ::after and its children (the properties the states measurer reads) differs from its look at rest. Limits: a hover added by a script or styled on a parent is not seen and reads as unchanged; a property outside the read list is not seen; at most 40 looks are forced per page (a sampling limit, noted when it cuts); looks are read at rest (running animations finished or stopped), so a hover or press shown only by an animation is not seen, and motion driven by requestAnimationFrame (GSAP and similar) cannot be stopped and may be read mid-frame. Observed so far, not evidence: states-controls fixture 5 of 9 looks unchanged (dead, scripted, parent-styled, a big descendant tree, an endless animation read at rest); test site A 4 of 4 unchanged at 1440 and 390 px; test site B 7 of 8 at 1440 px and 6 of 8 at 390 px, where one hover comes from a script | Needs pages outside the test sites: pointer recordings of award-listed and default-template pages, with reviewers marking which controls answer the pointer, against the list of unchanged looks |
| H10 | UR10 (pressed changes the look, states.active) | Our claim, a hint only; no number is used as a cutoff. With :active forced alone on one button or link per distinct look, the computed look differs from its look at rest, on the same properties as H9. Limits: :active is forced alone, so a pressed look written for :hover:active is not seen; the H9 limits apply, among them that motion driven by requestAnimationFrame (GSAP and similar) cannot be stopped and may be read mid-frame. Observed so far, not evidence: states-controls fixture 8 of 9 looks unchanged; test site A 3 of 4 unchanged at 1440 and 390 px; test site B 0 of 8 at both widths (a site-wide pressed transform) | Needs pages outside the test sites: reviewers pressing each control of award-listed and default-template pages and saying whether the press showed, against the list |
| H11 | UR11 (disabled does not look enabled, states.disabled) | Our claim, a hint only; no number is used as a cutoff. A disabled button or field (disabled or aria-disabled) is listed when an enabled, valid control of the same kind on the page has an identical computed look. Limits: with no enabled peer of the kind nothing is compared (noted); a disabled look carried by a parent (a faded wrapper) is not seen. Observed so far, not evidence: states-controls fixture 1 of 2 disabled controls alike; test site A has no disabled control; test site B 4 checked, 0 alike at 1440 px and 3 checked, 0 alike at 390 px | Needs pages outside the test sites: forms with disabled controls, with reviewers saying which ones looked pressable, against the list |
| H12 | UR12 (an invalid field does not look valid, states.invalid) | Our claim, a hint only; no number is used as a cutoff. Each field marked aria-invalid is compared with valid, enabled fields; the hint lists the ones whose computed look is identical to a valid one. Limits: only an invalid field already in the render is seen, so the error state has to be staged (US8); an error shown only by a message beside the field is not part of the field's look. Observed so far, not evidence: states-controls fixture 1 of 2 invalid fields alike; neither test site A nor test site B renders an invalid field, so no real page has tested it | Needs pages outside the test sites: staged error renders of real forms, with reviewers finding the field in error, against the list |
| H13 | UR13 (the same component looks the same on every screen, coherence.same-component) | Our claim, a hint only; no number is used as a cutoff. A component is identified by kind plus text (buttons and links by their accessible name, fields by name, id or placeholder, headings by level, data-component by its value); one found on two or more screens is compared on its most common look per screen, and every property that differs is listed. Limits: buttons and links with no text or label are not matched; two different components with the same kind and text are one until marked with data-component; headings are grouped by level whatever their text, so a hero h1 set apart on purpose reads as a difference; fields with no name, id or placeholder are matched with every other such field of their type; a current-page marker made with a class alone reads as a difference. Observed so far, not evidence: coherence fixtures (three screens) 9 shared, 2 divergent (the planted button radius and card padding); test site B (the home and two inner pages) 8 shared and 1 divergent at 1440 px, 6 shared and 1 divergent at 390 px, the divergent one being the h1 headings (home hero against inner page titles); test site A (the home and two other pages) 2 shared and 2 divergent at both widths (h3 headings and one footer link) | Needs pages outside the test sites: products of several screens with reviewers marking which differences they see as the same component drifting, against the list |
| H14 | UR14 (few looks per kind, coherence.variants) | Cutoff: maxLooks 3. How it was picked: a round starting value, our claim (one main, one secondary and one quiet look per kind), set before any page was measured; the stub used the same. Buttons and fields are counted apart; a look is the full set of compared computed properties, so a one-pixel padding change is another look. Observed so far, not evidence: coherence fixtures 4 button looks and 1 field look; test site B 7 button looks at 1440 px and 6 at 390 px; test site A 7 at 1440 px and 9 at 390 px. Both test sites are above the cutoff at both widths, which is recorded here and not a reason to change it | Needs pages outside the test sites: products whose authors logged their variants, with reviewers judging "a set or a drift?", before the cutoff is applied; then compare cutoffs of 2, 3, 4 and 6 |
| H15 | UR15 (loading, empty, error and success are staged and reviewed) | Our claim, a hint only; no number is used as a cutoff. Staging each state through the app's own means and reviewing the captures finds problems a review of the default render misses. Observed so far, not evidence: no staged render has been reviewed yet; the test sites have no app data to stage | Needs pages outside the test sites: apps with data states, reviewed once on the default render only and once on staged renders, counting the state problems each review finds |
| H16 | The distance between two page fingerprints (UV1, variety.fingerprint, src/variety/distance.mjs) | Weights, our claim, fixed before any page was measured, summing to 1: the seven look axes 0.30 (0.30/7 for each axis that differs); the sequence of section layouts 0.20 (edit distance over piece:layout tokens divided by the longer sequence, 0 when both are empty); the element:form pairs 0.10 (Jaccard distance of the two sets, 0 when both are empty); the display font 0.10 and the text font 0.05 (1 when the first family rendered differs, ignoring case); the Brand hue 0.10 (same band 0, neighboring band 0.5, otherwise 1; neutral against neutral 0, neutral against a hue 1); the hero layout 0.15 (1 when it differs, both absent 0). The hue band is GR10's maxHueDeg (30 degrees, so 12 bands) and its minChroma (10) is the line under which the Brand action color counts as neutral, read from GR10's rule data, so changing GR10's numbers changes this field too. A distance is kept to 4 decimals (measuring resolution, not a cutoff). Observed so far, not evidence: only synthetic fingerprints and fixtures | Needs pages outside the test sites: pairs of real projects that reviewers rate "look alike" or "look different", checking the weighted distance ranks the pairs the same way, before any weight is changed |
| H17 | UV1 (far from recent projects, variety.fingerprint) | Cutoff: recentProjects 5, minDistance 0.35. The page is compared with the newest fingerprint of each of the 5 most recent other projects in the history (the project's own entry is left out), and a distance under 0.35 gives the hint. How it was picked: round starting values, our claim, set before any page was measured; 0.35 is as much as the hero layout and the whole section sequence differing together (0.15 plus 0.20). The history keeps the newest fingerprint of each of the last 50 projects (our claim, a storage limit). Observed so far, not evidence: only synthetic histories | Needs pages outside the test sites: the projects of a few designers over months, with reviewers marking which ones look like an earlier one, before the cutoff is applied; then compare cutoffs of 0.25, 0.35 and 0.5 and windows of 3, 5 and 10 projects |
| H18 | UV2 (no repeated run of layouts inside a project, variety.fingerprint) | Our claim, a hint only; no number is used as a cutoff. Two pages of one project share a run when their whole sequences of section layouts (piece:layout, top to bottom, the newest line of each page in .lazuli/fingerprints.jsonl) are equal; a layout repeats when the same piece:layout token follows itself. Limits: only pages checked with check-design are known; a section without data-piece is not read, and a section without data-layout reads as its default layout. Observed so far, not evidence: only synthetic fixtures | Needs pages outside the test sites: multi-page projects with reviewers saying which pages feel like the same page, against the pages that share a sequence |
| H19 | UV3 (no cluster of cliché markers, variety.markers) | Cutoff: minMarkers 3. The hint fires when a page holds at least 3 of the 10 markers. How it was picked: a round starting value, our claim, set before any page was measured: one marker can be a choice, two a coincidence. Every number of the markers themselves is in rules/ui/variety-markers.yaml, each our claim and fixed before measuring. Limits of the reader: the glow is read from gradients and blurred fills, not from a glow painted in an image or a canvas; the same entrance is read from CSS animations and opacity or transform transitions on the section or its first child, not from an entrance run only by a script with no CSS trace; the marquee and the border beams are read from the animations the page lists (CSS and Web Animations), not from loops driven by requestAnimationFrame; the pricing cards need a price-like text (a currency sign, per month or per year). Observed so far, not evidence: each marker fixture reads only its own marker | Needs pages outside the test sites: generated landing pages and award-listed pages for the same briefs, with reviewers marking "looks generated", against the marker count, before the cutoff is applied; then compare 2, 3 and 4 |
| H20 | UV4 (the look is not frozen, variety.frozen) | Our claim, a hint only; no number is used as a cutoff. The four traits are read from the render: every surface has one radius, every surface has a hairline border on all four sides and none has a shadow (the surface numbers of rules/ui/variety-markers.yaml, our claim), exactly one font family is rendered (the typography measurer), and every color of the first view is under GR10's chroma floor (the color measurer). The hint needs all four together. Limits: a page with no surface never holds the first two traits; colors outside the first view are not read. Observed so far, not evidence: only the frozen fixture | Needs pages outside the test sites: pages left at a component library's defaults and pages with a designed look, with reviewers marking "could be anyone's", against the hint |

Generated from rules/ui/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/ui.md, then run node scripts/gen-area-docs.mjs.
