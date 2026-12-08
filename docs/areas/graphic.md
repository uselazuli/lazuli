# Graphic design

A symbol with an idea only this brand could have, read from large down to 16 px on light and dark, and derived pieces that take every color, font and symbol from the Brand tokens.

Skills:

- `lazuli-graphic-identity`: Use when creating or reviewing a logo, symbol or brand mark ("design a symbol for this brand", "our logo turns into a blob at 16 px", "is this mark too close to our sector?"), its simplified small version, favicon readiness, light and dark versions, and the Brand tokens of the identity.
- `lazuli-graphic-derived-pieces`: Use when making social posts for Instagram or LinkedIn, Open Graph share images, a favicon set or a presentation cover from the Brand tokens, and when checking that a piece uses only the brand colors, fonts and symbol.

## How it runs

`rules/graphic/` holds the rules for a symbol (`GI` identity, `GS` symbol), for the pieces made from it (`GD`) and for the checks (`GR`). Two skills carry the content: `lazuli-graphic-identity` (a symbol with an idea of its own, its small version and the Brand tokens) and `lazuli-graphic-derived-pieces` (social posts, Open Graph images, a favicon set, a presentation cover). Two runs:

- A symbol: `check-design --asset brand/symbol.svg --area graphic`. It renders the symbol at each size down to 16 px on white and on black, and measures the silhouette, the parts that vanish, the thinnest stroke (SVG only) and the edge on both backgrounds (GR1 to GR4). It writes `symbol-sheet.png` under `.lazuli/assets/`, and a neutral copy of it for the blind look, `sheet.png` in a `lz-<token>` folder in the system temp folder (each tile labeled with its size only), printed as `Blind look sheet:`; the next run of the same symbol replaces that folder.
- A piece: `check-design --asset piece.html --area graphic`. It measures that the content fits the canvas and that every color, font and symbol file is one the Brand declares (GR6 to GR9), and writes the PNG at each size and, for a favicon set, `favicon.ico`.

The Brand lines in `## Brand` of `LAZULI.md` are `- Color: ink #1a1a1a`, `- Font: Inter` and `- Symbol: brand/symbol.svg`; a simplified version for small sizes adds its range, `- Symbol: brand/symbol-small.svg (up to 32 px)`. There is no dark-symbol slot: a symbol that fails on one background gets a second file or one SVG that switches theme. A piece is a goal with a `Target:` (its HTML file) and a `Size:` (`1200x630`, or `16, 32, 180, 512` for a favicon set), taken from the platform's current page.

What is measured: pixels, geometry, computed colors and fonts and the files written. Every cutoff is a hypothesis with an id in `rules/graphic/HYPOTHESES.md`, so those findings are hints, never failures; WCAG norms stay norms. What is judged by people: whether the symbol carries an idea only the brand has, and the blind look (GR5). For the blind look a plain fresh agent that did not draw the symbol gets only the path printed as `Blind look sheet:` (never `symbol-sheet.png` inside the project, whose path names the file) and says what it sees at 16 and 32 px and whether those are the same mark as the large one; as for the first look, the host may hand every subagent the project's instructions, memory and commit messages, so keep the brand out of those. For a piece with text, the page check for color and typography runs before `--asset`, and `capture` puts both reports in the reviewer packet. Its answer is reported in words; it is not a measure, it is not stored as a record and the effect gate does not count it. A piece or a symbol is delivered like a page: `capture` it and run `review-design`. `--asset` measures but is not that review, and the post-edit hook does not run it, so run it after each edit. Lazuli never says a symbol is recognizable or that an effect was achieved.

## Rules

### Create

#### GI1 The symbol starts from the project's idea

Before any drawing, read `## Idea` in LAZULI.md and write in one sentence what only this brand has (a place, a craft, a way of working, a story) and the visual device that carries it (a cut, a fold, a letter turned into a shape, a rhythm of lines). Every symbol direction is drawn from that sentence. A symbol that could belong to any business of the sector is not started.

- Why: A mark drawn from what the brand alone has gives people something to recognize and to retell, while a mark drawn from the sector's habits blends into its neighbors. Writing the idea first keeps the drawing from deciding it by accident. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (award level for graphic design: a symbol with its own idea that only that brand could have and that works from billboard to favicon) and the kit's practice of writing the idea under `## Idea` before any piece.
- When to break: A brand that keeps an existing, recognized symbol and only needs it redrawn for small sizes may skip writing a new idea, declared with break-a-rule first, and write instead what in the old symbol must be kept.
- Effect of the break: The recognition the old symbol already has is kept, and the work goes into making it read at every size.
- Test: The reviewer checks that `## Idea` holds the sentence and the visual device before the first sketch, and that each direction shown can be traced to it.
- Example: A bakery that opens at four in the morning: idea "the first light over the oven", device "a loaf whose score line is a horizon". Every direction starts from the score line.
- Counterexample: A bakery symbol of a wheat ear and a chef's hat, drawn first and explained afterwards.
- Checked by: your agent or a reviewer

#### GI2 Several directions side by side at 16 px and large

Draw several symbol directions and show them side by side, each at 16 px and at a large size (a billboard or a full screen), before choosing one. Choose by what reads at both sizes and carries the idea, and log the choice with record-decision, naming the directions that were dropped and why.

- Why: A direction judged only large hides the detail that will vanish in a browser tab, and a choice made among several directions at both sizes is a choice, not the first drawing kept. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule; drawing several directions side by side, the 16 px size and logging the choice come from the kit author's internal product plan. Related reading, not the source of the rule: Smashing Magazine, Jon Tarr, How To Prepare Your Logo For Responsive Design Systems, https://www.smashingmagazine.com/2016/04/logo-design-responsive-websites/ (sections "A Simple Fact", "Spotify" and "Moving Forward", opened 2026-11-26) says a complex logo becomes hard to read when it is scaled down while a simple one scales cleanly, that Spotify's team tested its system on tiny mobile ads, and that how a brand appears scaled down is expected to become a standard test for logo projects.
- When to break: A redraw of an existing symbol with one obvious direction may show only that direction at both sizes, declared with break-a-rule first.
- Effect of the break: The time goes into refining one shape, at the cost of never seeing an alternative next to it.
- Test: The reviewer checks that the sheet shows every direction at 16 px and large side by side and that the choice is logged with record-decision before the symbol is refined.
- Example: Four directions on one sheet, each at 16 px and at 512 px, with a decision entry: chose the score-line loaf, dropped the sun (a disc at 16 px) and the hand-drawn loaf (its texture was gone at 16 px).
- Counterexample: One symbol drawn at 800 px, approved on a large monitor, and first seen at 16 px after launch.
- Checked by: your agent or a reviewer

#### GI3 Leave the sector's generic sign

Before choosing a direction, list the marks of three competitors of the sector and the signs the sector repeats (the tooth for dentists, the house for real estate, the leaf for anything natural). The chosen symbol must not be built on any of those devices. If the sector sign is wanted, it is reached through the brand's own idea, not drawn as the sector draws it.

- Why: A symbol built on the sector's common sign is read as the sector, not as the brand, so it is remembered as one of many. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 measures distance from a sector's marks. It comes from the kit author's internal product plan (graphic design is measured by distance from the default and consistency with the brand) and is checked by the reviewer until the A/B tests it.
- When to break: A sector where the common sign is a safety or legal signal (a pharmacy cross where the law expects it) may keep it, declared with break-a-rule first, and carries the brand in the rest of the mark.
- Effect of the break: People find the service by its expected sign, and the brand is told apart by what surrounds it.
- Test: The reviewer lists the marks of three competitors and the repeated signs of the sector, and checks that the chosen symbol uses none of their devices.
- Example: A dental clinic lists three competitors (two teeth, one smile line) and draws its symbol from its idea, a window over the river the clinic faces.
- Counterexample: A dental clinic symbol of a tooth with a sparkle, like the three clinics on the same street.
- Checked by: your agent or a reviewer

#### GI4 The identity is declared as Brand tokens

Declare the identity as a small system in the `## Brand` section of LAZULI.md: one `- Color: <name> #RRGGBB` line per brand color, one `- Font: <family>` line per font (with an optional role in parentheses, `(display)`, `(text)` or `(code)`), and one `- Symbol: <path or URL>` line per symbol file, the small version with its range. These lines are the only source every piece reads: a color, font or symbol that is not on them is not part of the brand.

- Why: When the identity lives in one short list, every piece can be checked against it and nobody has to guess the right blue from an old file; when it lives in scattered files, each piece drifts a little. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It follows the kit's practice of keeping project facts in LAZULI.md, where check-design reads them.
- When to break: A campaign with its own temporary colors may add them to `## Brand` for its time, declared with break-a-rule first, and remove them when it ends.
- Effect of the break: The campaign stands out from the everyday brand while it lasts, and every campaign piece is still checked against a declared list.
- Test: The reviewer checks that `## Brand` holds the Color, Font and Symbol lines before the first derived piece; check-design reads them when it checks a piece or a symbol.
- Example: - Color: ink #1a1a1a, - Color: dawn #f2b05e, - Font: Inter, - Symbol: brand/symbol.svg, - Symbol: brand/symbol-small.svg (up to 32 px).
- Counterexample: The brand colors live in a slide from the first meeting, the font in a designer's head, and the symbol in four files with different names.
- Checked by: your agent or a reviewer

#### GI5 Palette and type come from their own areas

Choose the identity's palette with the color skill lazuli-color-palette-by-intent and its fonts with the typography skill lazuli-typography-choose-and-pair, then write the result as Brand tokens. The identity work does not repeat those choices; it decides how the symbol uses them.

- Why: Palette and type have their own rules and checks in the kit; choosing them again inside the identity work would give two answers to the same question. (our claim)
- Origin: Hypothesis
- Source: Our claim: this is how the kit divides its areas. No page opened on 2026-11-26 is needed for it.
- When to break: A symbol in one color the brand already owns (an inherited color with recognition) may skip the palette skill, declared with break-a-rule first.
- Effect of the break: The inherited color keeps its recognition, and the palette work is limited to the colors around it.
- Test: The reviewer checks that the colors and fonts in `## Brand` were chosen with the color and typography skills and logged with record-decision there.
- Example: The palette is chosen with lazuli-color-palette-by-intent for "warm and early", the fonts with lazuli-typography-choose-and-pair, and both are written as Brand tokens before the symbol is colored.
- Counterexample: The symbol is drawn in a blue picked from the drawing tool's swatches, and the site later uses another blue.
- Checked by: your agent or a reviewer

#### GI6 Test the identity where it will live

Before the identity is approved, place it where it will live: a favicon in a browser tab, a social avatar in a circle, a large print or billboard, and a dark tab or dark mode. Look at each placement at its real size and fix what fails there before approval.

- Why: The sizes an icon is shown at depend on the system and change over time; that the places a symbol lives also crop it and change its background, each showing a failure the drawing board does not, is our claim.
- Origin: Published source
- Source: MDN Web Docs, Define your app icons, https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons (sections "Design your icon" and "Create the necessary icon sizes", opened 2026-11-26): the sizes at which an icon is shown depend on the operating system and may change, so test it on every device and system to be supported. Evil Martians, How to Favicon (fetched title "How to Favicon in 2026: Three files that fit most needs"), https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs (section on the SVG icon with a light and dark version, opened 2026-11-26): an SVG favicon can switch between light and dark system themes with a media query. That the same test covers an avatar, a billboard and the whole identity is our claim.
- When to break: An identity for a single printed object (a one-off event poster) may skip the screen placements, declared with break-a-rule first.
- Effect of the break: The work stays on the one place the identity will be seen.
- Test: The reviewer checks one screenshot per placement (favicon in a tab, avatar in a circle, a large print, a dark tab) and a blind look names the mark from the small placements without being told what it is.
- Example: A sheet with the symbol in a light and a dark browser tab, as a round avatar, and on a billboard mockup, each at its real size.
- Counterexample: The identity is approved from a presentation slide and first seen in a dark browser tab after launch, where it disappears.
- Checked by: your agent or a reviewer

#### GD1 Every piece takes its brand from the Brand tokens

Take every color, font and symbol of a piece from the `## Brand` section of LAZULI.md: colors from the `- Color:` lines, fonts from the `- Font:` lines, the symbol from a `- Symbol:` line (the small version where its range covers the size). Copy them into the piece as named values; never pick a color by eye from a screenshot or an old file.

- Why: Pieces made one by one drift a little each time, and after a year of posts the brand has five blues; reading one list keeps them the same and makes each piece checkable. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It follows GI4, where the identity is declared as Brand tokens.
- When to break: A partner piece that must carry another brand's colors (a co-branded event) may add them, declared with break-a-rule first, naming the partner.
- Effect of the break: Both brands appear as themselves, and the off-brand colors are explained instead of looking like drift.
- Test: check-design renders the piece and lists colors (GR7), fonts (GR8) and symbol files (GR9) that are not in `## Brand`; the reviewer checks any that are there on purpose.
- Example: An Open Graph piece whose background, text and accent are the ink, paper and dawn Brand colors, set in the Brand font, with the small symbol file.
- Counterexample: An Instagram post whose orange was picked from a photo of the shop front and whose font was the editor's default.
- Checked by: your agent or a reviewer

#### GD2 Each piece is an HTML file at its exact canvas

Make each piece as an HTML file at the exact canvas it ships at, and declare it under `## Goals` as a goal with a `Target:` line (the HTML file) and a `Size:` line (the canvas in pixels, such as 1200x630, or square sizes such as 16, 32, 180, 512). The piece is rendered from that file at that size; no piece is resized after it is rendered.

- Why: A piece made at its real canvas shows what will be cut, wrapped or crowded, and a declared size lets the render be checked against it instead of against a guess. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. Context: the Open Graph protocol, https://ogp.me/ (section "Structured Properties", opened 2026-11-26), gives og:image:width and og:image:height as pixel counts, so an image's size is a declared fact.
- When to break: A photograph used as a piece with no type or symbol on it may be exported from the photo tool, declared with break-a-rule first, with its size still declared.
- Effect of the break: The photo keeps its quality, and the size check still runs on the exported file.
- Test: check-design renders the piece at its declared Size and reports when the content runs past the canvas (GR6); the reviewer checks that the goal has both lines.
- Example: - Piece: link preview, - Target: pieces/og.html, - Size: 1200x630.
- Counterexample: A link preview drawn on a 1000x1000 canvas and stretched to the platform's shape at upload.
- Checked by: your agent or a reviewer

#### GD3 One idea per piece, composed on purpose

Give each piece one idea it must get across in the time a person looks at it, and compose it with the composition moves of the ui area (the lazuli-ui-composition skill), chosen for that idea. Do not fill a fixed layout with new words.

- Why: A piece seen for a second in a feed carries one thought at most, and a composition chosen for that thought is remembered where a recycled layout is scrolled past. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states it. It follows the kit's practice of composing each page as one composition with named moves.
- When to break: A series of pieces meant to be recognized as a series (a weekly tip) may share one composition, declared with break-a-rule first, with the idea changing inside it.
- Effect of the break: People learn to spot the series at a glance, and each piece is told apart by its one idea.
- Test: The reviewer names the one idea of the piece from the render and checks that its moves are named and fit that idea.
- Example: A post announcing early opening hours: the whole canvas is the score-line horizon, with the time set large where the sun would rise.
- Counterexample: Every post is the same photo on top, title in the middle and logo in the corner, with only the words changed.
- Checked by: your agent or a reviewer

#### GD4 Text and symbol stay inside the safe area

Keep the text and the symbol of a piece inside the area the platform never crops or covers, taken from the platform's current page when the piece is made. Where no page gives a safe area, keep them away from the edges and check the piece in the platform's own preview.

- Why: Platforms crop pieces to circles, squares and other ratios, and what sits at the edge is the first thing lost; that they also lay buttons over a piece is our claim.
- Origin: Published source
- Source: MDN Web Docs, Define your app icons, https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons (section "Support masking", opened 2026-11-26): the safe zone of a maskable icon is a circle whose diameter is 80 percent of the icon's smaller side, and the content must stay inside it. LinkedIn Help, Make your website shareable on LinkedIn, https://www.linkedin.com/help/linkedin/answer/a521928 (section "Here's a tip", opened 2026-11-26): square and vertical images might be cropped when ads are shared organically. That the same cropping hits other shared pieces, that every platform has such an area, and the edge advice where none is given, are our claim.
- When to break: A piece whose idea is a crop (a symbol cut by the edge on purpose) may cross it, declared with break-a-rule first.
- Effect of the break: The cut reads as intended because the rest of the piece is inside the safe area.
- Test: The reviewer checks the piece against the safe area written from the platform's page, with the page's URL in the record-decision entry; check-design reports content that runs past the canvas.
- Example: A maskable app icon whose symbol sits inside the central circle of 80 percent of the side, on a full bleed brand color.
- Counterexample: A square app icon whose symbol touches the corners and is cut by the round mask.
- Checked by: your agent or a reviewer

#### GD5 Judge social and Open Graph pieces at feed size

Render an Open Graph or social piece at the canvas the platform's current page gives, then look at it scaled down to the size a feed or a link preview shows it, and judge the text and the symbol there. Give the Open Graph image its og:image:alt text. Text on the piece follows the color area's contrast rule RV2.

- Why: LinkedIn shows images under 401 px wide as a thumbnail; that people see a shared link as a small card in a feed, where type that reads at full canvas can be unreadable, is our claim.
- Origin: Published source
- Source: Meta for Developers, Images in Link Shares, https://developers.facebook.com/docs/sharing/webmasters/images/ (section "Requirements", opened 2026-11-26): images of at least 1200 x 630 pixels for the best display, at least 600 x 315 for link posts with larger images, and an aspect ratio close to 1.91:1 so the image shows uncropped. LinkedIn Help, Make your website shareable on LinkedIn, https://www.linkedin.com/help/linkedin/answer/a521928 (sections on the sharing module and "Important to know", opened 2026-11-26): at least 1200 x 627 pixels, ratio 1.91:1, and images under 401 pixels wide show as a thumbnail. The Open Graph protocol, https://ogp.me/ (section "Structured Properties", opened 2026-11-26): a page with og:image should give og:image:alt. Judging the piece at feed size is our claim.
- When to break: A piece meant to be opened full screen (a story read on a phone) may be judged at its full size, declared with break-a-rule first.
- Effect of the break: The piece can carry smaller text, because it is seen at its full canvas.
- Test: The reviewer looks at the render scaled to feed size and checks that the main text and the symbol read there; check-design checks the render equals the declared Size.
- Example: A 1200x630 link preview whose headline is set large enough to read when the card is scaled to the width the feed shows it, with og:image:alt describing the image.
- Counterexample: A link preview with a line of small print that turns into a gray stripe in the feed.
- Checked by: your agent or a reviewer

#### GD6 A favicon set rendered from the Brand symbols

Render the favicon set from the Brand Symbol lines: sizes inside the small version's range from the small symbol, larger sizes from the main one. The set holds 16 and 32 px, a favicon.ico holding them, an app icon size such as 180 px for Apple devices and 192 and 512 px for a web app manifest, and link them with rel icon and its sizes. Take each size from the pages opened for this rule and recheck them on the platform's current page before shipping.

- Why: Browsers pick the icon they need by its sizes; that a set rendered from the Brand symbols keeps the mark the same in the tab, on the home screen and in the app list is our claim.
- Origin: Published source
- Source: Evil Martians, How to Favicon (fetched title "How to Favicon in 2026: Three files that fit most needs"), https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs (sections on favicon.ico, the 180x180 PNG for Apple devices and the web app manifest with 192x192 and 512x512 icons, opened 2026-11-26): a favicon.ico at the root with a 32x32 image, plus a 16x16 one when 32 does not downscale well; a 180x180 apple-touch-icon; 192x192 and 512x512 manifest icons. web.dev, article on the web app manifest, https://web.dev/articles/add-manifest (section "icons", opened 2026-11-26): Chromium needs at least a 192x192 and a 512x512 icon. MDN Web Docs, rel attribute, https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel (section "icon", opened 2026-11-26): the favicon is linked with rel icon, and with several icons the browser chooses by media, type and sizes. Rendering every size from the Brand Symbol lines, each from the version whose range covers it, is our claim.
- When to break: A site that is never installed or saved to a home screen may ship only the favicon.ico and the SVG icon, declared with break-a-rule first.
- Effect of the break: Fewer files to keep, at the cost of a generic icon if someone does save it.
- Test: check-design renders the set at the declared Size and writes favicon.ico when the sizes include 16 and 32; check-design --asset on the small symbol gives the symbol checks GR1, GR2, GR3 and GR4 on what the small sizes are drawn from, and the blind copy of its contact sheet is what the blind look GR5 reads; the reviewer checks the sizes against the opened pages.
- Example: - Piece: favicon set, - Target: pieces/favicon.html, - Size: 16, 32, 180, 192, 512.
- Counterexample: A 512 px photo of the shop front scaled by the browser into a 16 px tab icon.
- Checked by: your agent or a reviewer

#### GD7 A presentation cover carries the idea

Make the cover of a presentation from the brand's idea and the Brand tokens, as a composition of its own, at the canvas of the presentation. Do not use a stock cover or a template theme with the logo placed on it.

- Why: The cover is the first and often the only slide people remember, and a stock cover tells them the presentation is like any other. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states it. It comes from the kit author's internal product plan (graphic design covers presentations among the derived pieces).
- When to break: A presentation inside a client's own template (a talk at their event) uses their cover, declared with break-a-rule first.
- Effect of the break: The talk fits the host's event, and the brand appears in the content instead.
- Test: The reviewer checks that the cover is built from the idea and the Brand tokens and is not a stock layout; check-design compares its colors, fonts and symbol with `## Brand`.
- Example: A cover where the score-line horizon fills the slide and the title sits on it in the Brand font.
- Counterexample: A stock gradient cover from the slide tool with the logo pasted in the corner.
- Checked by: your agent or a reviewer

#### GS1 Design for the smallest size from the first sketch

From the first sketch, look at every direction at the smallest size it will be used (16 px for a favicon) next to its large size. Shape the symbol so its main form survives there: few parts, open counters, no detail that only works large.

- Why: A complex mark becomes hard to read when it is scaled down while a simple one survives, and a symbol fixed for small sizes at the end usually loses what made it worth drawing (our claim).
- Origin: Published source
- Source: Smashing Magazine, Jon Tarr, How To Prepare Your Logo For Responsive Design Systems, https://www.smashingmagazine.com/2016/04/logo-design-responsive-websites/ (section "A Simple Fact", opened 2026-11-26): a complex logo is barely readable when scaled down, while a simple one scales cleanly and works at any size. Starting at the smallest size from the first sketch, and 16 px as that size, are our claim.
- When to break: A symbol made only for large formats (a building sign, a stage backdrop) may be drawn large first, declared with break-a-rule first, with a small version drawn separately under GS2.
- Effect of the break: The large symbol may carry rich detail, and the small version carries only the silhouette.
- Test: The reviewer checks that every direction was shown at 16 px from the first sheet; check-design renders the symbol down to 16 px once it is a file (GR1), and a blind look of the small sizes follows (GR5).
- Example: The first sheet shows each sketch at 16 px beside 256 px, and the direction whose thin rays merged at 16 px is dropped on day one.
- Counterexample: A detailed illustration approved at full size, then squeezed into a favicon where it reads as a gray smudge.
- Checked by: your agent or a reviewer

#### GS2 A simplified version for small sizes

When the symbol's detail cannot survive small sizes, draw a simplified version that keeps the silhouette and the idea and drops the rest, and declare it in `## Brand` as its own Symbol line with its range, for example `- Symbol: brand/symbol-small.svg (up to 32 px)`. Small placements use that file; larger ones use the main symbol.

- Why: A version drawn for small sizes keeps the mark recognizable where the full one would blur, and declaring its range tells every piece which file to use. (our claim)
- Origin: Published source
- Source: MDN Web Docs, Define your app icons, https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons (sections "Design your icon" and "Create the necessary icon sizes", opened 2026-11-26): create icon versions with fewer details for places where the icon is shown small, when an SVG does not scale down nicely. Evil Martians, How to Favicon (fetched title "How to Favicon in 2026: Three files that fit most needs"), https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs (section on favicon.ico, opened 2026-11-26): when the 16 px downscale is too blurry, ask for a custom tiny version of the logo. Declaring the version and its range in LAZULI.md is our claim.
- When to break: A symbol that already reads at 16 px without change needs no second version, declared with break-a-rule first so the reviewer knows it was checked.
- Effect of the break: One file serves every size, and there is one less file to keep in step.
- Test: The reviewer checks that the small version keeps the silhouette and the idea of the main one; check-design renders each Symbol line over its declared range and reports parts that are not drawn there (GR2).
- Example: The main symbol has a textured loaf with a score line; the small version is the flat loaf and the line, declared up to 32 px.
- Counterexample: The same textured file is used for the favicon, where the texture turns the loaf into noise.
- Checked by: your agent or a reviewer

#### GS3 No stroke or gap thinner than one pixel

At the smallest size a symbol version serves, no stroke and no gap between parts is thinner than one pixel. Work out the width at that size from the drawing (a 2 unit stroke in a 512 unit box is 0.0625 px at 16 px) and thicken the stroke or move to the small version when it falls under one pixel.

- Why: A line thinner than a pixel is drawn as a faint blur of its color, and a gap thinner than a pixel closes, so two parts merge into one. (our claim)
- Origin: Hypothesis
- Source: Our claim: the one pixel minimum and its use on brand symbols are not from an opened page. Related reading, about interface icon sets, not brand symbols: Lucide, Icon design guide, https://lucide.dev/contribute/icon-design-guide (sections "Design for the pixel grid" and "Keep at least 2 pixels between elements", opened 2026-11-26) aligns geometry to the pixel grid and keeps distinct elements apart on its own 24 px canvas; its figures are not kit values.
- When to break: A deliberate hairline that is allowed to fade at small sizes (a texture, not part of the silhouette) may stay, declared with break-a-rule first.
- Effect of the break: The large symbol keeps its fine line, and the small sizes show only the silhouette, as intended.
- Test: The reviewer checks the thinnest stroke and gap at the smallest size each version serves; check-design reads stroke widths from the SVG geometry once the symbol is a file (GR3).
- Example: The score line is 24 units in a 512 unit box, 0.75 px at 16 px, so the small version draws it at 48 units (1.5 px).
- Counterexample: A symbol of fine concentric rings that become one gray disc at 16 px.
- Checked by: your agent or a reviewer

#### GS4 The silhouette holds in one flat color

Fill the symbol in a single flat color and check that its silhouette still reads as the mark. Gradients, shadows and textures may be added later, but they never carry the shape: the shape is the silhouette.

- Why: The symbol will be printed in one color, cut in vinyl, embossed and shown as a monochrome system icon, and only a silhouette survives all of them. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states it. It is checked by the reviewer and a blind look of the flat version until the A/B tests it.
- When to break: A mark whose idea is a gradient or a light effect (a sunrise as a color shift) may rely on it, declared with break-a-rule first, with a one color fallback for print.
- Effect of the break: The screen mark carries the effect, and the one color fallback is a separate, recognizable shape.
- Test: The reviewer looks at the symbol filled in one flat color at 16 px and large, and a blind look names what it sees before being told the brand; check-design reports how much of the large silhouette each size keeps (GR1).
- Example: The loaf and its score line in solid black read as the same mark as the textured version.
- Counterexample: A mark that is two overlapping gradients: in one color it is a featureless blob.
- Checked by: your agent or a reviewer

#### GS5 It holds on a light and a dark background

Place the symbol on a light and a dark background, at large and small sizes. When it does not hold on one of them, draw a second version for that background (a light symbol for dark, or a reversed form), as a separate file or as one SVG that switches between the two with a light and dark media query. Text inside pieces still follows the color area's contrast rule RV2.

- Why: System themes switch a favicon's background between light and dark, and a mark tuned for white can vanish on black; browser tabs and photos do the same (our claim).
- Origin: Published source
- Source: W3C, Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (section "Graphical Objects", on logos and the essential exception, opened 2026-11-26): logos are exempt from the contrast requirement, but authors are encouraged to use a higher contrast version of a logo where the brand guidelines allow it, and a low contrast chosen by the author rather than by the brand is not exempt. Evil Martians, How to Favicon (fetched title "How to Favicon in 2026: Three files that fit most needs"), https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs (section on the SVG icon with a light and dark version, opened 2026-11-26): one SVG favicon can carry a light and a dark version through a media query. Drawing a separate second version for any placement is our claim; no contrast figure here is a norm for a logo, but a logo used as a link and shown in a low contrast the brand did not mandate falls under 1.4.11 (RV2).
- When to break: A brand used only on one kind of background (a printed menu on cream paper) may skip the second version, declared with break-a-rule first.
- Effect of the break: One version is kept, and its use stays limited to that background.
- Test: The reviewer checks the symbol on a white and a black background at large and small sizes; check-design reads the symbol's edge contrast on light and dark once it is a file (GR4).
- Example: The deep blue loaf holds on white and nearly disappears on black, so the SVG switches to a cream fill in dark themes.
- Counterexample: A navy favicon that vanishes in every dark browser tab.
- Checked by: your agent or a reviewer

#### GS6 No live text inside the symbol

Letters that are part of the symbol are drawn as outlines, never as live text that depends on an installed font. The wordmark (the brand name set in type) is a separate lockup placed next to the symbol, so the symbol can be used on its own where the name does not fit.

- Why: Live text in a symbol file changes with the fonts of each machine, and a symbol that must carry its name cannot be used where only a small square fits. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 says that letters inside a symbol are outlined or that live text changes with the installed fonts. Related reading for the lockup clause only, not the source of the rule: Smashing Magazine, Jon Tarr, How To Prepare Your Logo For Responsive Design Systems, https://www.smashingmagazine.com/2016/04/logo-design-responsive-websites/ (sections "No Words" and "A Simple Fact", opened 2026-11-26) says Twitter dropped the text from its mark over time and Skype can drop its wordmark when space is tight.
- When to break: A brand whose symbol is its name (a lettermark or a wordmark with no separate symbol) keeps the letters in the mark, outlined, declared with break-a-rule first.
- Effect of the break: The name is the mark, and small placements use its first letter or a small version under GS2.
- Test: The reviewer checks that the symbol file has no live text and that the wordmark is a separate lockup; check-design notes live text it finds in an SVG symbol.
- Example: The symbol file holds only paths; the lockup places the symbol to the left of the name, set in the brand font and outlined.
- Counterexample: An SVG symbol with the brand name as a text element, which renders in a fallback font on a machine without it.
- Checked by: your agent or a reviewer

### Review

#### GR1 The silhouette holds down to 16 px

Check that the symbol keeps the shape of its large render at every smaller size down to 16 px: the pixels it covers at a small size, laid over the large render, still cover most of the same shape.

- Why: A symbol whose outline breaks up, fills in or vanishes at small sizes is a different shape in a browser tab than on a sign, so the small placements lose the mark. (our claim)
- Origin: Hypothesis H1
- Source: Our claim, not verified yet. The cutoff is a starting value set before any symbol was measured; the H1 row says how and lists what was observed afterwards, which is not evidence. Designing for the smallest size is GS1, keeping the silhouette in one flat color is GS4.
- When to break: A mark made only for large formats, with a separate small version declared in Brand (GS2), may lose its silhouette at sizes that version does not serve, declared with break-a-rule first.
- Effect of the break: The large mark keeps its full outline, and the small placements show the small version instead.
- Test: check-design --asset renders the symbol on the size ladder and reports, per size, the share of the large shape that the small render still covers. Hint when a size falls under the cutoff; the reviewer then looks at the contact sheet.
- Example: A loaf with one score line covers nearly the same pixels at 16 px as at 512 px, scaled.
- Counterexample: A ring of fine concentric lines that is a solid disc at 32 px and nothing at 16 px.
- Checked by: check-design, `symbol.silhouette`, cutoff `minOverlap 0.8`

#### GR2 No part disappears in the sizes a version serves

Check that every color part of the symbol that is a real share of it is still drawn at each size the version serves. When a part vanishes at small sizes, move those sizes to a simplified version declared in Brand with its range (GS2), or make the part larger.

- Why: A part that is drawn large and gone small changes what the mark says at small sizes: a gold line that carried the idea is simply not there in the tab. (our claim)
- Origin: Hypothesis H2
- Source: Our claim, not verified yet. The cutoff is a starting value set before any symbol was measured; the H2 row says how and lists what was observed afterwards, which is not evidence. Parts smaller than the cutoff are not checked.
- When to break: A texture or highlight that is meant to fade at small sizes and is not part of the idea may disappear, declared with break-a-rule first.
- Effect of the break: The large symbol keeps its richness, and the small sizes show only the parts that carry the mark.
- Test: check-design --asset groups the symbol's pixels by color at its largest size and reports each part of at least the cutoff share that is not drawn at a smaller size. Hint naming the part and the sizes; the reviewer checks whether the part carried the idea.
- Example: The main symbol's gold score line is lost below 64 px, so the small version, declared up to 48 px, draws it twice as wide.
- Counterexample: A favicon rendered from the textured main file, where the accent color is gone at 16 px and nobody noticed.
- Checked by: check-design, `symbol.detail`, cutoff `minPartShare 0.02`

#### GR3 No stroke under one pixel at the smallest size served

Check that no stroke of an SVG symbol is thinner than one pixel at the smallest size its file serves. The width at a size is the drawn width scaled to that size; thicken the stroke or serve those sizes with a simplified version (GS2, GS3).

- Why: A stroke under one pixel is drawn as a faint blur of its color, so the line the drawing relies on turns into a smudge or vanishes. (our claim)
- Origin: Hypothesis H3
- Source: Our claim, not verified yet. The cutoff is one device pixel at scale 1, set before any symbol was measured; the H3 row says how and lists what was observed afterwards, which is not evidence. Strokes are read from an SVG only; a raster gives no stroke reading.
- When to break: A deliberate hairline that may fade at small sizes (a texture, not the silhouette) may stay, declared with break-a-rule first.
- Effect of the break: The large symbol keeps its fine line, and the small sizes show the silhouette without it.
- Test: check-design --asset reads every stroke width from the SVG geometry and reports the thinnest at each size. Hint when it falls under the cutoff, with the shape and its width.
- Example: A 24 unit score line in a 512 unit box is 0.75 px at 16 px, so the small version draws it at 48 units, 1.5 px.
- Counterexample: A ring with a 12 unit stroke in a 512 unit box, 0.375 px at 16 px, used as a favicon.
- Checked by: check-design, `symbol.stroke`, cutoff `minStrokePx 1`

#### GR4 The edge holds on light and dark

Check that at least half of the symbol's edge stands out from a white and from a black background at every size. When it does not hold on one of them, give that background its own version (GS5). A symbol used as the only content of a link or a button is an interface component, and its contrast in that use is the accessibility area's (with the color rule RV2), not this hint.

- Why: Browser tabs, system themes and photos put the symbol on light and dark grounds, and a mark whose edge melts into one of them is lost there. (our claim)
- Origin: Hypothesis H4
- Source: Our claim, not verified yet. Related reading: W3C, Understanding SC 1.4.11 Non-text Contrast, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (sections "Graphical Objects", "Logos" and "Essential exception", opened 2026-11-26): parts of graphics required to understand the content need 3:1 against adjacent colors, logos are exempt because they follow brand guidelines, the exemption does not hold when a low contrast is the author's choice, and the page notes the exemption can be a problem when a logo acts as a link. The page exempts logos, so it does not state this rule; applying its 3:1 to a symbol's edge on a background is our claim, and the median edge pixel is our measure (H4).
- When to break: A brand used only on one kind of background (a printed menu on cream paper) may skip the other, declared with break-a-rule first.
- Effect of the break: One version is kept, and its use stays limited to that background.
- Test: check-design --asset composites each edge pixel of the symbol over white and over black and reports the median contrast per size and background. Hint naming the background and the sizes under the cutoff; the reviewer checks the dark and light versions on the contact sheet.
- Example: The deep blue mark's edge stands out on white and melts into black, so the SVG switches to a light fill in dark themes.
- Counterexample: A navy favicon that disappears in every dark browser tab.
- Checked by: check-design, `symbol.contrast`, cutoff `minContrast 3`

#### GR5 The small sizes read as the same mark, judged blind

Show the contact sheet to a fresh agent that did not draw the symbol and was not told the brand, and ask what it sees at 16 px and 32 px and whether those are the same mark as the large one. When it names something else, or says the small ones are a different mark, simplify the small version (GS2) and look again.

- Why: Whoever drew the symbol sees the idea in it at any size, because they know what it is; only someone who does not know can say whether the small sizes still carry it. (our claim)
- Origin: Hypothesis H5
- Source: Our claim, not verified yet. The H5 row says how the blind look is to be validated; no number is used.
- When to break: A symbol that is never shown under 48 px (a building sign, a stage backdrop) needs no blind look at small sizes, declared with break-a-rule first.
- Effect of the break: The review time goes to the large uses, and the small sizes stay unchecked by design.
- Test: A blind look: a fresh agent that did not draw the symbol sees only sheet.png, the blind copy of symbol-sheet.png that check-design --asset writes outside the project with each tile labeled by its size only, and says, in words, what it sees at 16 px and at 32 px and whether they are the large one; the reviewer compares that with the idea. In v1.0 the answer is reported in words only and is not counted by the effect gate; the CLI never says a symbol is recognizable.
- Example: Shown only the sheet, the fresh agent says "a loaf with a cut, the same at every size", which matches the idea.
- Counterexample: The designer looks at their own favicon, knows it is a loaf, and approves a 16 px render that a stranger reads as a brown square.
- Checked by: your agent or a reviewer

#### GR6 The piece fits its declared canvas

Check that the content of a piece stays inside the canvas its goal declares with `Size:` (GD2), at every size: nothing runs past the right or the bottom edge, where the rendered image cuts it. A raster piece is an image of exactly the declared size.

- Why: What runs past the canvas is cut from the image that ships, and the part cut is often the end of a line or the edge of the symbol. (our claim)
- Origin: Hypothesis H6
- Source: Our claim, not verified yet. The H6 row says how the spill is read; no number is used as a cutoff. Making each piece at its exact canvas is GD2.
- When to break: A piece whose idea is a crop (a symbol cut by the edge on purpose, GD4) may run past the canvas, declared with break-a-rule first.
- Effect of the break: The cut reads as intended, and the rest of the piece stays inside the canvas.
- Test: check-design --asset renders the piece at each declared Size, writes the PNG and reports how far the content runs past the right or bottom edge, or compares a raster piece with its natural size. Hint when it spills or the size differs; the reviewer looks at the PNG.
- Example: A 1200x630 link preview whose headline wraps inside the canvas and whose PNG shows every line.
- Counterexample: A link preview whose last line sits 40 px below the canvas and is missing from the PNG.
- Checked by: check-design, `piece.fit`

#### GR7 Every color of a piece is a Brand color

Check that every color drawn in the piece (text, backgrounds, borders, gradient stops, SVG fills and strokes) is one of the `- Color:` lines of `## Brand` in LAZULI.md, as GD1 asks. A color that is not there is drift, or a choice to declare.

- Why: Pieces made one at a time drift a shade each time, and an exact comparison with the Brand list catches the drift before it ships. (our claim)
- Origin: Hypothesis H7
- Source: Our claim, not verified yet. The H7 row says how colors are read and what is not read; no number is used as a cutoff. Taking every color from the Brand tokens is GD1.
- When to break: A co-branded piece that must carry a partner's colors may add them, declared with break-a-rule first, naming the partner (GD1).
- Effect of the break: Both brands appear as themselves, and the partner's colors are explained instead of reading as drift.
- Test: check-design --asset reads the computed colors of the piece and lists each one that is not a Brand color, with where it is drawn. Hint when one is off; the reviewer checks whether it is there on purpose.
- Example: An Open Graph piece whose background, headline and accent are the ink, paper and dawn Brand colors and nothing else.
- Counterexample: A post whose pink badge was picked from a photo, a color the Brand never declared.
- Checked by: check-design, `piece.palette`

#### GR8 Every font of a piece is a Brand font

Check that every font family the piece renders is one of the `- Font:` lines of `## Brand` in LAZULI.md, as GD1 asks. A family that is not there is usually a font that did not load or the system default; a few glyphs the Brand font lacks drawn in another family are not counted (H8).

- Why: A piece set in the system default because its font did not load looks like someone else's, and only the rendered family shows it. (our claim)
- Origin: Hypothesis H8
- Source: Our claim, not verified yet. The H8 row says how fonts are read and what is not counted; no number is used as a cutoff. Taking every font from the Brand tokens is GD1.
- When to break: A piece that quotes another brand's type on purpose (a partner logo set in its own face) may add it, declared with break-a-rule first.
- Effect of the break: The quoted face reads as the partner's, and the rest of the piece stays in the Brand font.
- Test: check-design --asset reads the font families the browser rendered for the visible text of the piece and lists each one that is not a Brand font. Hint when one is off; the reviewer checks the font loads where the piece is rendered.
- Example: A presentation cover whose title and subtitle both render in the Brand font, loaded from the piece's own files.
- Counterexample: A cover meant to be in the Brand font that rendered in Arial because the font file path was wrong.
- Checked by: check-design, `piece.fonts`

#### GR9 The piece shows the Brand symbol file

Check that the piece shows the symbol by pointing to a file named on a `- Symbol:` line of `## Brand` in LAZULI.md (an img, an SVG image or use, or a CSS background), the small version where its range covers the size, as GD1 asks. Do not paste a copy of the symbol's markup into the piece.

- Why: A pasted or redrawn copy of the symbol drifts from the file the brand keeps, and pointing to the file keeps every piece on the current mark. (our claim)
- Origin: Hypothesis H9
- Source: Our claim, not verified yet. The H9 row says how the reference is found and what is not recognized; no number is used as a cutoff. Taking the symbol from the Brand tokens is GD1.
- When to break: A piece meant to carry no symbol (a quote post in a series the symbol already frames) may leave it out, declared with break-a-rule first.
- Effect of the break: The piece stays quiet, and the series carries the brand.
- Test: check-design --asset looks for a reference to a Brand symbol file among the piece's images, SVG images and uses and CSS backgrounds, and reports the file and the size it is drawn at. Hint when none points to a Brand symbol; the reviewer checks the version fits the size.
- Example: A favicon piece whose img points to brand/symbol-small.svg, the Brand symbol declared up to 32 px.
- Counterexample: An Open Graph piece with the symbol's paths pasted inline, a copy that still shows last year's mark.
- Checked by: check-design, `piece.symbol`

#### GR10 The first view shows a Brand color

Check that the first view of a page shows at least one color of the Brand (a `- Color:` line of `## Brand` in LAZULI.md): the colors the first view is made of include one within the cutoff distance of a Brand color, over at least the cutoff share of the view. When none is, either bring a Brand color into the first view or declare the move away from the brand.

- Why: The Brand colors are how a page is recognized as this brand. A first view made only of other colors reads as another brand, and nothing else in a page check would say so. (our claim)
- Origin: Hypothesis H10
- Source: Our claim, not verified yet. maxDeltaE and minShare are carried over from numbers the kit already uses; maxHueDeg and minChroma are our claim; all four were set before any page was read; the H10 row says where each comes from and lists what was observed afterwards, which is not evidence. Declaring the Brand tokens is GI4.
- When to break: A page that moves the brand to another color on purpose (a campaign, a rebrand in progress), declared with break-a-rule first.
- Effect of the break: The page shows the new color in the first view, and a visitor who knows the brand may not recognize it at first sight.
- Test: check-design reads the colors of the first view from the screenshot and takes, for each Brand Color line, the colors within the cutoff distance (Delta E 1976). A Brand color is present when those colors cover at least the cutoff share of the first view, summed on the unrounded shares. Hint when none is, naming for each Brand color the nearest color of the view, its distance and its share, and the share covered within the cutoff distance. When a Brand color has a chroma of at least minChroma, the hint also says how much of the first view is in its hue at another lightness or chroma: the colors of the view with a chroma of at least minChroma, a hue within maxHueDeg of the token's and a distance above the cutoff distance, summed on the unrounded shares, when that sum reaches the cutoff share; this line never turns a hint into a pass. With no Brand Color line there is no finding, and a note says so.
- Example: A first view whose hero is the brand's blue, or whose button and logo carry it.
- Counterexample: A first view in red and white for a brand whose only Color line is a green.
- Checked by: check-design, `color.brand`, cutoff `maxDeltaE 10, minShare 0.005, maxHueDeg 30, minChroma 10`

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | GR1 (the silhouette holds down to 16 px, symbol.silhouette) | Cutoff: minOverlap 0.8. How it was picked: a round starting value, our claim, set before any symbol was measured; the stub used the same. At each size the pixels of the symbol are laid over those of its largest size (nearest neighbour onto the large grid, both boxes laid out the same way) and the overlap is the shared pixels over the pixels of either; the hint fires at a size under 0.8. Definitions it rests on, fixed in advance and not cutoffs: the symbol is drawn through an image at device scale 1 on the ladder 512, 256, 128, 64, 48, 32, 24 and 16 px, starting at a raster's own longer side; a size is the longer side of the symbol's box; a pixel belongs to the symbol at alpha 128 of 255 or more (half coverage). Limits: a symbol drawn at a scale of 2 or 3 on a phone is sharper than at scale 1, so the readings are those of a scale 1 screen; a hand-hinted small raster is read as drawn; an opaque box (an app icon on its own square) has no silhouette and is not measured. Observed so far, not evidence: lazuli-symbol.svg 0.92 at 32 px and 0.881 at 16 px, the lowest of its ladder; lazuli-symbol-simple.svg, square.svg and dark-square.svg at or above 0.8 at every size; lazuli-favicon-32.png and lazuli-favicon.ico at or above 0.8 at 24 and 16 px; ring.svg 0.72 at 64 px down to 0 at 16 px; wordmark-wide.svg 0.801 at 48 px, 0.731 at 24 px and 0.582 at 16 px; stripes.svg 0 from 128 px down; lazuli-app-light-512.png not measured (opaque); smoke favicons (2026-11-26): test site A's 192 px PNG icon, read from 128 px down, 0.993 at 16 px; test site B's 180 px apple-icon PNG is an opaque square, not measured | Needs symbols outside the test assets: marks that reviewers, shown the same contact sheet, say read or do not read at 16 px, before the cutoff is applied; then compare overlaps of 0.6, 0.7, 0.8 and 0.9 on how well each separates the two groups |
| H2 | GR2 (no part of the symbol disappears in the sizes a version serves, symbol.detail) | Cutoff: minPartShare 0.02. How it was picked: a round starting value, our claim, set before any symbol was measured; the stub used the same. A part is a color bucket of the symbol's pixels at the largest size of its file (4 bits per channel, the color measurer's buckets, the 24 largest read), with its share of the symbol's pixels; only parts of at least 0.02 are checked, and a part is drawn at a size when at least one symbol pixel there falls in its bucket. Definitions it rests on, fixed in advance and not cutoffs: the symbol is drawn through an image at device scale 1 on the ladder 512, 256, 128, 64, 48, 32, 24 and 16 px; a size is the longer side of the symbol's box; a pixel belongs to the symbol at alpha 128 of 255 or more (half coverage). Limits: gradients and textures split into many buckets, each small, so their loss is read only for buckets at or above the cutoff; antialiased edges add buckets of mixed colors; a symbol drawn at a scale of 2 or 3 on a phone is sharper than at scale 1; a hand-hinted small raster is read as drawn. Observed so far, not evidence: lazuli-symbol.svg has 263 buckets at 512 px, 17 of them at 0.02 or more, none of those lost (three under the cutoff are lost: 0.016 at 24 px, 0.012 at 24 and 16 px, 0.008 at 16 px); gold-lines.svg loses its gold part (0.035) from 64 px down; ring.svg loses its one part at 16 px and stripes.svg from 128 px down; lazuli-favicon-32.png and lazuli-favicon.ico each have two parts at exactly 0.02, on the cutoff, lost at 24 and 16 px; square.svg, dark-square.svg, wordmark-wide.svg, lazuli-symbol-simple.svg and lazuli-app-light-512.png keep every part; smoke favicons (2026-11-26): test site A's icon has two parts at 0.02 or more (0.624 and 0.295), both kept down to 16 px; test site B's icon has one (0.941), kept | Needs symbols outside the test assets: marks whose authors name the part that carries the idea, checked against which parts the hint lists, before the cutoff is applied; then compare shares of 0.01, 0.02 and 0.05 |
| H3 | GR3 (no stroke under one pixel at the smallest size a version serves, symbol.stroke) | Cutoff: minStrokePx 1. How it was picked: one device pixel at scale 1, the wording of the kit author's internal product plan, set before any symbol was measured; the stub used the same. The width of a stroke at a size is its drawn width scaled by its screen transform at the largest size of its file, times the size over that largest size (a non-scaling stroke keeps its width); every stroke of the file that serves a size is checked and the thinnest is reported. Definitions it rests on, fixed in advance and not cutoffs: the symbol is drawn at device scale 1 on the ladder 512, 256, 128, 64, 48, 32, 24 and 16 px; a size is the longer side of the symbol's box. Limits: strokes are read from an SVG only, so a raster gives no reading and a thin filled shape is left to the parts check (H2); a stroke drawn through a use of a shape kept in defs is not read; a symbol drawn at a scale of 2 or 3 on a phone is sharper than at scale 1; a hand-hinted small raster is read as drawn. Observed so far, not evidence: ring.svg 12 px at 512 px, 1.5 at 64, 1.125 at 48, 0.75 at 32, 0.563 at 24 and 0.375 at 16; lazuli-symbol.svg thinnest 1.28 px at 512 px down to 0.04 px at 16 px (a highlight line), under the cutoff from 256 px down; square.svg, dark-square.svg, gold-lines.svg, stripes.svg, wordmark-wide.svg and lazuli-symbol-simple.svg have no stroke; the smoke favicons of test site A and test site B are PNG files, so no stroke was read | Needs symbols outside the test assets: renders of marks at 16 and 32 px judged by reviewers ("is this line still there?") against the stroke widths, before the cutoff is applied; then compare 0.5, 1 and 1.5 px |
| H4 | GR4 (the edge holds on light and dark, symbol.contrast) | Cutoff: minContrast 3. How it was picked: the 3:1 of WCAG 2.2 1.4.11, borrowed, our claim, set before any symbol was measured; the stub used the same. 1.4.11 exempts logos, so the number is borrowed, not a norm. Each edge pixel (a symbol pixel with a 4-neighbour that is not of the symbol or lies outside the tile) is composited over the background and its contrast ratio to the background taken; the reading is the median edge pixel, so the hint fires when half of the edge is under 3:1 on either background at any size. Definitions it rests on, fixed in advance and not cutoffs: the two backgrounds are the extremes white (#ffffff) and black (#000000); the ladder 512, 256, 128, 64, 48, 32, 24 and 16 px at device scale 1; a size is the longer side of the symbol's box; a pixel belongs to the symbol at alpha 128 of 255 or more (half coverage). Limits: an opaque box is read on its box edge, so an app icon square is judged by its own background color; the median hides an outline thinner than half the edge; a symbol drawn at a scale of 2 or 3 on a phone is sharper than at scale 1; a hand-hinted small raster is read as drawn. Observed so far, not evidence: lazuli-symbol.svg on white 2.54 at 512 px and 2.49 at 256 px, 4.33 to 6.43 below; on black 2.52 to 3.95, under 3 from 128 px down; square.svg 2.12 on black at every size; dark-square.svg 1.11 on black; gold-lines.svg 2.3 on black; ring.svg 1.98 at 512 px down to 1.31 at 24 px on black, no edge drawn at 16 px; stripes.svg 2.12 on black at 512 and 256 px, no edge drawn below; lazuli-symbol-simple.svg 2 to 2.63 on black; lazuli-app-light-512.png 1.13 on white at every size (a light square); lazuli-favicon-32.png and lazuli-favicon.ico 1.99, 2.63 and 2.59 on black at 32, 24 and 16 px; smoke favicons (2026-11-26): test site A 2.43 on white and 8.65 on black at every size; test site B's opaque black square 21 on white and 1 on black at every size | Needs symbols outside the test assets: marks shown on white and black tabs at 16 and 32 px, with reviewers saying where the edge is lost, before the cutoff is applied; then compare 2, 3 and 4.5 |
| H5 | GR5 (the small sizes read as the same mark, judged blind) | Our claim, judged in words; no number is used as a cutoff. How it was picked: the kit leaves to a blind look what a measure cannot say (whether 16 and 32 px are still the mark), and the CLI never says a symbol is recognizable. A fresh agent that did not draw the symbol and is not told the brand sees only sheet.png, the blind copy of symbol-sheet.png outside the project (the ladder on white and black, the small sizes also enlarged, each tile labeled with its size only), and says what it sees at 16 and 32 px and whether they are the large one. Limits: an agent's naming is not a person's; an agent may know a famous mark from training; the answer is reported in words only in v1.0 and is not counted by the effect gate. Observed so far, not evidence: no blind look has been recorded yet | Validated with the same sheet shown to people from the audience who do not know the brand, comparing what each names at 16 px, 32 px and large with what the fresh agent named; the look holds when the agent and the people name the same thing |
| H6 | GR6 (the piece fits its declared canvas, piece.fit) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; the render is compared with the declared Size exactly. An HTML piece is opened at each declared canvas at device scale 1, read at rest, and the spill is how far the document reaches past the canvas to the right and below (its scroll width and height against the viewport), the part the PNG cuts; a raster piece is compared with its natural size. Limits: content that runs past the left or top edge is not read; a spill inside a box whose overflow is hidden is not read, since that box already cuts it; overflow hidden on html or body still shows the spill; a raster piece is read for its size only. Observed so far, not evidence: og-good.html fits 1200x630; og-off.html runs 40 px below 1200x630; hidden-spill.html, with overflow hidden on html and body, runs 40 px below 400x300; the piece template fits 1200x630; app-light-512.png is the declared 512x512 and is not 1200x630; smoke (2026-11-26): no og:image was run, since test site A declares an SVG og:image (skipped as not jpeg, png or webp) and the home of test site B declares none; run by hand as a 1200x630 piece, the 192 px favicon PNG of test site A reads 192x192, not the declared size | Needs pieces outside the test assets: renders whose authors say whether the cut part mattered, checked against the spill each hint names |
| H7 | GR7 (every color of a piece is a Brand color, piece.palette) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; each color read is compared with the Brand Color lines as an exact lowercase hex. Read: the html and body backgrounds, then each visible element the walk keeps (text color where it has its own text, background color, border colors, gradient stops converted by the browser into sRGB) and the drawn fill and stroke of the shapes inside each inline svg (a shape drawn through a use of an in-document symbol is read with the paint its copy gets). Limits: colors in images, canvas and filters are not read; alpha is dropped, so a token used at 40 percent opacity counts as the token; pseudo-element colors (::before, ::after) are not read; a paint that is not a color (a url() paint server) is counted as unread in a note, never compared; a shape drawn through a use whose fill comes only from a style sheet rule on the referenced symbol is read with the use's own color; an element hidden or clipped away is not read. Observed so far, not evidence: og-good.html reads #23399a and #f4efe6, both Brand colors; og-off.html reads #e0457b on a band and a badge, off brand; body-bg.html reads #e0457b on body; sprite.html reads #e0457b on one use and #23399a on the other; svg.html reads two rect colors and one url() paint unread; smoke (2026-11-26): no og:image was read (an SVG on test site A, none on test site B), and a raster piece is read for its size only | Needs pieces outside the test assets: pieces whose authors list the colors they meant, checked against what the hint lists and misses, before the read is trusted as complete |
| H8 | GR8 (every font of a piece is a Brand font, piece.fonts) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; each rendered family is compared with the Brand Font lines by name, as the type measurer matches names. The families are those the browser reports it rendered for the visible text, read by the type measurer. Limits: fallbacks are counted as the type measurer counts them: a family that paints most of an element's glyphs counts (a font that did not load), one that paints only a few glyphs the main font lacks (an arrow, an accent) does not; text that is hidden, clipped away by a box or placed off the canvas is never counted, so an off-brand font there is not listed; a box that scrolls and spans the canvas does not clip; text drawn in images, canvas or SVG outlines is not read; a piece with no text gives no reading. Observed so far, not evidence: og-good.html renders one family, the Brand font of its test; favicon.html renders no text, so its fonts were not checked; smoke (2026-11-26): no og:image was read (an SVG on test site A, none on test site B), and a raster piece is read for its size only | Needs pieces outside the test assets: renders where the author checks which font shows on screen, against the families the hint lists |
| H9 | GR9 (the piece shows the Brand symbol file, piece.symbol) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; the address of each image, SVG image, use of another file and CSS background url of the visible piece is compared with the Brand Symbol files as the goal matcher compares targets. Limits: an inline copy of the symbol's markup is not recognized, so reference the file; a copy of the file under another name or address is not recognized; the size reported is the box the reference is drawn in, not the symbol's own pixels; whether the version fits the size (GS2) is left to the reviewer. Observed so far, not evidence: og-good.html shows lazuli-symbol.svg at 240 px; svg.html shows it at 160 px through an SVG image; favicon.html at 32 px shows lazuli-symbol-simple.svg at 24 px; og-off.html shows no Brand symbol file; smoke (2026-11-26): no og:image was read (an SVG on test site A, none on test site B), and a raster piece is read for its size only | Needs pieces outside the test assets: pieces that show the symbol in each way (file, inline copy, redrawn), checked against what the hint finds |
| H10 | GR10 (the first view shows a Brand color, color.brand) | Cutoff: maxDeltaE 10, minShare 0.005, maxHueDeg 30, minChroma 10. maxHueDeg and minChroma are our claim, set in the 1.0.3 plan before any page was read: hue `h = atan2(b, a)` in degrees and chroma `C = sqrt(a^2 + b^2)` of the Lab the kit already computes (CSS Color 4 Lab to LCH, section 19 sample code); the hue difference is the smaller angle; below minChroma a color has no reliable hue. They only feed a line in the hint (the share of the first view in the token's hue at another lightness or chroma) and never change the level. How it was picked: for maxDeltaE and minShare, carried over, not picked from a site, both set before any page was read. maxDeltaE is data H4's minDeltaE, the kit's distance under which two colors read as one (our claim there too). minShare is the chart measurer's MIN_SERIES_SHARE, the share at which a color bucket counts as present. Distance: Delta E 1976 with the conversion of in-page/cvd.js. A Brand color is present when the first-view area entries within maxDeltaE of it cover at least minShare of the first view. Definitions it rests on, fixed in advance and not cutoffs: the first view is the first viewport at the run's width and height; the entries are the color measurer's buckets (4 bits per channel, mean color of each bucket, share in percent). Limits: the screenshot is read as drawn, so text and images count by their pixels; a Brand color that appears only as a thin line or a small icon may stay under minShare; a photo of the product in brand colors counts as the brand; Delta E 1976 is not uniform across hues, so a pair near the cutoff can read differently to a person. Observed so far, not evidence: a synthetic page with a 780 px block in the Brand blue, no text on it, covers 86.7% of the first view; one with a red hero finds the blue absent, its nearest bucket at Delta E 5.3 holding under 0.1% of the view (the share is rounded to 0.1 in the color report, so a bucket under 0.05% reads 0); smoke (2026-11-29, one made-up Brand blue, 1440 px): the first views of test site A and test site B found it absent, the nearest buckets at Delta E 9.3 and 60.8, both at 0% | Needs pages whose first views people sorted into showing and not showing the brand, with the Brand tokens written by the brand's own team, checked against the cutoffs before they are applied; then compare Delta E of 5, 10 and 15 and shares of 0.005, 0.02 and 0.05 |

Generated from rules/graphic/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/graphic.md, then run node scripts/gen-area-docs.mjs.
