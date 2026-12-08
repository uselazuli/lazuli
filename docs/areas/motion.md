# Motion

Microinteractions and transitions recorded frame by frame: durations, curves, jumps, long frames, bands, flashes, time to settle and reduced motion, measured, never described.

Skills:

- `lazuli-motion-micro-and-transitions`: Use when designing or reviewing animation and microinteractions ("the hover feels sluggish", "make the entrances less samey", "does this respect reduced motion?"), such as hover, press and focus feedback, entrances, page and scroll transitions, durations and easing curves, layout jumps, flashing or moving content, and reduced motion.

## How it runs

`rules/motion/` holds the rules to design motion (`MI` microinteractions, `MT` transitions and entrances) and the recorded checks (`MR`). One skill carries the content: `lazuli-motion-micro-and-transitions`. Run it with `check-design --area motion`, for example `check-design ./index.html --area motion`. It records the page three times in a real browser, at the first width of the run only: one pass reads the page's own animations and observers (the animation inventory, long frames, layout shifts), one pass captures frames (time to settle, flashes, moving content, gradient bands) and a third repeats the page with reduced motion asked for. Frames also make `filmstrip.png`, written under `.lazuli/motion` in a folder named for the target: one row for the load window and one for each scripted step that changed the screen, for a reviewer to look at.

What is exact and what is timed: the animation inventory (properties, curves, durations, which animations still run with reduced motion) is read exactly from the browser's own list. Everything that depends on time (frames, long frames, settle, flashes, moving content) comes from one run on this machine, so a number can differ a little between runs; each timed result is judged within a stated tolerance, and the report says when a result is close to a cutoff. Motion made by script has no duration in that list: it is seen from frames only.

The recorder hovers over and focuses the first controls of the first view, and scrolls the page. On a page that is not local (not a file on this machine, `localhost`, `127.0.0.1`, `[::1]`, `.localhost` or `.test`) it only loads, hovers, focuses and scrolls: it never clicks, types, selects or submits. On a local page it also clicks disclosure controls. Navigation stays guarded as in the UX walk. Frames from other hosts embedded in a local page are not filtered by the recorder's request blocking.

Which findings are hints and which are norms: MR1 to MR11 each rest on a hypothesis with an id in `rules/motion/HYPOTHESES.md` (durations and curves, layout properties, sameness of entrances, long frames, jumps, settle time, bands and reduced motion), so they are hints, never failures. MR11 (the motion explains the interface and carries the brand) has no measure: a reviewer judges it from `filmstrip.png`, in words. MR12 (WCAG 2.3.1, three flashes or below) and MR13 (WCAG 2.2.2, pause, stop, hide) are norms: a fail sets exit code 1 and a declared break never waives it. When flashes over the limit involve movement, the result is a hint to check the frames by eye, never a fail and never a pass. Both norms read the first view only: content lower down the page, or shown only after a scroll, is not read, so a pass covers the first view. The report never says motion is smooth or on brand.

The post-edit hook leaves motion out, because a recording takes from about 13 to more than 40 seconds a page. Run `check-design <target> --area motion` after motion work. When the motion area ran, open the filmstrip path that the report prints (`Frames for review: <path>`) and attach that file to the `review-design` review; the capture does not carry it.

## Rules

### Create

#### MI1 Every microinteraction answers something the person did

Give motion to a control only as an answer to something the person did or to its result: a hover, a press, a focus, a value saved, an item added. Before animating, name the action it answers in one line. Motion that answers nothing (a button that wobbles on its own, an icon that spins at rest) is not added.

- Why: Motion draws the eye. When it answers an action, it tells the person the interface heard them; when it answers nothing, it pulls attention away from the task and teaches people to ignore motion, including the motion that matters. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (motion row: microinteractions, award level "motion that explains the interface"). Related reading, not the source of the rule: W3C, Understanding SC 2.2.2 Pause, Stop, Hide, https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html (section "Intent", opened 2026-11-26) says moving content can be a severe distraction for some people.
- When to break: A brand moment that is meant to be looked at, not used (a mascot in an empty state, a logo reveal), may move without an action, declared with break-a-rule first, and still stops on its own or has a pause control.
- Effect of the break: The moment carries personality where there is nothing to do, at the cost of attention wherever it sits next to a task.
- Test: The reviewer lists every animated control in the code and names the action each answers; an animation with no action named is a finding.
- Example: A save button whose check mark draws in after the server answers, and nothing moves before the press.
- Counterexample: A call to action that pulses forever to attract clicks.
- Checked by: your agent or a reviewer

#### MI2 Short enough that the next action never waits

A microinteraction is short enough that the person's next action never waits on it: the control can be used again, and the next control can be reached, while or right after it plays. Keep feedback on a small control the shortest of the motion vocabulary (MI5) and never make a click wait for an animation to finish. The cutoff the kit uses is the hypothesis H1 in `HYPOTHESES.md` of this area.

- Why: Feedback that outlasts the action makes a fast person wait and reads as a slow interface, even when the work behind it is done. (our claim)
- Origin: Hypothesis H1
- Source: Our claim: the limit is the round starting value of H1, set before any page was measured. Related reading, not the source of the limit and never a reason to move it: Nielsen Norman Group, Page Laubheimer, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Animation Duration", opened 2026-11-26) gives a range for most UI animations and says small feedback should feel immediate; IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (section "Duration", opened 2026-11-26) names its shortest duration tokens for microinteractions such as a button and a toggle.
- When to break: A microinteraction that reports a slow result (an upload that finishes) may play longer, declared with break-a-rule first, as long as the control stays usable while it plays.
- Effect of the break: The result gets a moment of its own, and nothing waits on it because the control is free.
- Test: The reviewer reads the duration and delay of each microinteraction in the code against H1 and tries the next action while it plays; check-design --area motion records the length of each microinteraction (MR1).
- Example: A toggle whose knob slides with the shortest duration token of the vocabulary, and a second tap during the slide is taken at once.
- Counterexample: A like button that runs a long burst animation and ignores taps until it ends.
- Checked by: your agent or a reviewer

#### MI3 The state change reads without the motion

Motion adds to a visible state; it never is the state. The end state of every microinteraction (pressed, selected, open, saved, error) is visible at rest, designed with `lazuli-ui-states-and-system`, so with reduced motion or with the motion skipped the person loses nothing but the movement.

- Why: A state that exists only while something moves is missed by anyone who looked away, by reduced motion and by a slow device that drops the frames. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. Related reading, not the source of the rule: W3C, Understanding SC 2.3.3 Animation from Interactions (level AAA, not a norm here), https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html (sections "Intent" and "Key Terms", opened 2026-11-26) says motion animation triggered by interaction can be disabled unless it is essential, and defines essential as what, if removed, would fundamentally change the information or functionality.
- When to break: Never for a state the person must know (an error, a saved value). A purely decorative flourish on top of a state that already reads may be skipped by this rule because it carries no state at all.
- Effect of the break: None to buy: a state carried only by motion is a state some people never see.
- Test: The reviewer looks at the screenshot of each end state with motion turned off and names the state from the still image; the reduced motion run of check-design --area motion (MT6) shows what still moves.
- Example: A selected tab that slides its underline and, at rest, keeps the underline and a bolder label.
- Counterexample: A form that shakes on an error and shows no message once the shake ends.
- Checked by: your agent or a reviewer

#### MI4 Animate transform and opacity, not layout

Move, scale, rotate and fade with `transform` and `opacity`. Do not animate properties that trigger layout or paint (width, height, top, left, margin, padding, font-size) unless the effect cannot be made otherwise, and then say so in the code.

- Why: Transform and opacity can be animated at the composite stage without recomputing layout, while layout properties make the browser lay out and paint again on every frame, which drops frames and pushes other content around.
- Origin: Published source
- Source: web.dev, How to create high-performance CSS animations, https://web.dev/articles/animations-guide (sections "Avoid properties that trigger layout or paint", "Check whether an animation triggers layout" and "Animate at the composite stage", opened 2026-11-26): restrict animations to opacity and transform where possible, avoid any property that triggers layout or paint unless it is absolutely necessary, and an animation that moves an element using something other than transform is likely to be slow. web.dev, Optimize Cumulative Layout Shift, https://web.dev/articles/optimize-cls (section on animations, opened 2026-11-26): changing top and left causes layout shifts, and composited animations using translate do not count toward CLS. The clause "say so in the code" is our claim.
- When to break: An accordion that must push the content below it may animate its height, declared with break-a-rule first, on a small element with nothing heavy below.
- Effect of the break: The content below follows the panel smoothly, at the cost of a layout pass on every frame.
- Test: The reviewer reads the animated properties in the CSS and scripts and lists any layout property; check-design --area motion names the layout properties of each recorded animation (MR4).
- Example: A card that lifts on hover with `transform: translateY` and a shadow that fades in through opacity on a pseudo-element.
- Counterexample: A side menu that slides in by animating `left` from a negative value.
- Checked by: your agent or a reviewer

#### MI5 One motion vocabulary declared as tokens

Declare a few named durations and curves once, as CSS custom properties (for example `--motion-fast`, `--motion-medium`, `--ease-enter`, `--ease-exit`), and use only those names everywhere. A new duration or curve is added to the tokens with a reason, never written inline in one component.

- Why: A small named vocabulary makes the same kind of change move the same way across the product, which is how motion becomes recognizable, and it lets reduced motion and later tuning change one place. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule for every product. Related reading, not the source of the rule: IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (sections "Duration" and "Easing", opened 2026-11-26) ships named duration tokens and named easing curves for productive and expressive motion.
- When to break: A one-off brand piece (a launch animation) may use its own timing, declared with break-a-rule first, and stays out of the components.
- Effect of the break: The piece can be choreographed freely, and the product's vocabulary stays clean.
- Test: The reviewer searches the CSS and scripts for durations and curves written inline instead of through the tokens and lists each one.
- Example: `:root` declares four durations and three curves; every transition in the code reads `var(--motion-*)` and `var(--ease-*)`.
- Counterexample: Each component picks its own duration and curve by eye, so no two dropdowns open the same way.
- Checked by: your agent or a reviewer

#### MI6 Motion starts from the element touched

The motion that answers an action starts at, or grows out of, the element the person touched: a menu unfolds from its button, a ripple spreads from the press point, a detail view grows from the item chosen.

- Why: Motion that starts where the hand or pointer is ties the answer to the action, so the person sees what they caused without searching the screen. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (award level: motion that explains the interface).
- When to break: A global message (a connection lost banner) that answers no one element may enter from a screen edge, declared with break-a-rule first.
- Effect of the break: The message reads as about the whole screen, which is what it is.
- Test: The reviewer watches the filmstrip of each scripted interaction and names where each answer starts; an answer that starts away from the touched element is a finding.
- Example: A dropdown whose list scales from the top edge of its trigger.
- Counterexample: A dropdown whose list fades in at the center of the screen.
- Checked by: your agent or a reviewer

#### MT1 A transition shows where something came from and went

A change between states or pages keeps continuity: what stays on screen stays in place or moves to its new place, what is new comes from where it belongs (a detail from its list item, a panel from its edge), and what leaves goes back where it came from. A cut that swaps the whole screen is used only when nothing carries over.

- Why: When an element travels from its old place to its new one, the person does not have to find it again, and the structure of the interface reads from the movement itself. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (award level: motion that explains the interface).
- When to break: Two pages that share nothing (a sign-in page and the dashboard behind it) may cut, declared with break-a-rule first.
- Effect of the break: The cut says a new place starts, and no false link is drawn between the two.
- Test: The reviewer watches the filmstrip of each state or page change and names, for each element that is on both sides, whether it kept or traveled to its place.
- Example: A product thumbnail that grows into the product page header when chosen, and shrinks back into the grid on return.
- Counterexample: A list whose detail view fades in over a blank screen, with the chosen item nowhere in the motion.
- Checked by: your agent or a reviewer

#### MT2 Entrances differ by role and carry the brand

Entrances are chosen by the role of what enters (a heading, a figure, a list of items, a message) and carry the brand's motion vocabulary, not one fade for everything. The default to leave is the one the kit author's internal product plan names: "everything appears with the same fade". Write in one line, per role, how it enters and why.

- Why: One fade for every element says nothing about what each element is, and it is the motion every template ships, so it reads as no decision at all. Entrances that differ by role show the order of the page and give the brand a way of moving. (our claim)
- Origin: Hypothesis
- Source: Our claim: no page opened on 2026-11-26 states this as a rule. It comes from the kit author's internal product plan (award level for motion: default "everything appears with the same fade", award "motion that explains the interface and has the brand's personality").
- When to break: A quiet brand may decide on one restrained entrance for everything, declared with break-a-rule first and logged with record-decision, as a choice rather than a default.
- Effect of the break: The page stays calm and consistent, at the cost of motion telling the roles apart.
- Test: The reviewer lists the entrances seen in the filmstrip by role and checks whether they differ (MR11); check-design --area motion counts entrances that share the same properties and timing (MR5).
- Example: The heading rises a short way and settles, the figure is revealed by a mask that follows the brand's cut, and the list items arrive one after another from the side they will be read from.
- Counterexample: Heading, image, buttons and footer all fade in the same way, at the same speed, as each scrolls into view.
- Checked by: your agent or a reviewer

#### MT3 Movement eases into place and out of view

A finite move eases: an entering element slows into place (ease out), a leaving element speeds away (ease in), an element moving from one place on screen to another speeds up and slows down. Constant speed (linear) is kept for things that never stop moving on purpose, such as a progress spinner.

- Why: Objects in the world start and stop gradually, so constant speed looks mechanical, and an entrance that slows into place lets the eye land on it. (our claim)
- Origin: Hypothesis H3
- Source: Our claim, a hint only (H3). Related reading, not the source of the rule: Nielsen Norman Group, Page Laubheimer, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Easing Makes Motion Feel More Natural", opened 2026-11-26) says an ease-out animation that starts quickly and slows down is the most frequent choice and that constant-speed movement looks unnatural; IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (section "Easing", opened 2026-11-26) gives exit easing where the element speeds up as it leaves view, and standard easing for an element that leaves but stays nearby.
- When to break: A mechanical brand (a machine, a clock) may move at constant speed on purpose, declared with break-a-rule first.
- Effect of the break: The motion reads as the brand's machine, at the cost of looking stiff wherever it is not expected.
- Test: The reviewer reads the timing function of each finite move in the code and names any linear one; check-design --area motion reads the curve of each finite move (MR3).
- Example: A toast that enters with the vocabulary's entering curve and leaves with its exit curve.
- Counterexample: A modal that slides up at constant speed and stops abruptly.
- Checked by: your agent or a reviewer

#### MT4 Transitions end soon after the content is ready

A transition or an entrance, stagger included, ends soon after the content it shows is ready: the last item of a staggered list is in place shortly after the first, and no page holds its content behind an entrance that is still playing. Count the stagger: the delay of the last item plus its duration is the length of the entrance. The cutoff the kit uses is the hypothesis H2 in `HYPOTHESES.md` of this area.

- Why: Content that is ready but still on its way in makes the person wait for the motion, and a long stagger hides the end of a list from someone who reads fast. (our claim)
- Origin: Hypothesis H2
- Source: Our claim: the limit is the round starting value of H2, set before any page was measured. Related reading, not the source of the limit and never a reason to move it: Nielsen Norman Group, Page Laubheimer, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Animation Duration", opened 2026-11-26) says animations are more often too long than too short and gives longer durations only for large movements.
- When to break: A brand opening that is the content (a short story told in motion on a launch page) may run longer, declared with break-a-rule first, with a way to skip it.
- Effect of the break: The opening is watched as intended, and anyone in a hurry skips it.
- Test: The reviewer adds delay and duration of the last item of each entrance in the code and compares the sum with H2; check-design --area motion records the end of each entrance, delay included (MR2).
- Example: A list of twelve items that staggers only the first view, each item a short step after the previous one.
- Counterexample: A grid of thirty products where each item waits for the previous one, so the last appears long after the page loaded.
- Checked by: your agent or a reviewer

#### MT5 Nothing jumps; space is reserved before content arrives

Reserve the space of everything that arrives late before it arrives: images and videos with width and height (or `aspect-ratio`), embeds, ads and loaded panels with a minimum height or an aspect ratio. Content that appears after load is placed into space that was already there or overlays the page; it never pushes what the person is reading.

- Why: A late element that pushes the page moves what the person was reading or about to press, which makes them lose their place or press the wrong thing.
- Origin: Published source
- Source: web.dev, Optimize Cumulative Layout Shift, https://web.dev/articles/optimize-cls (sections on images without dimensions and on ads, embeds and other late-loaded content, opened 2026-11-26): always include width and height attributes on images and video, or reserve the space with CSS aspect-ratio; layout shifts of late-loaded content can be avoided by reserving the space in the initial layout, for example with a min-height rule. web.dev, Cumulative Layout Shift (CLS), https://web.dev/articles/cls (opened 2026-11-26) defines the score of unexpected layout shifts. The clause on what the person loses (place, wrong press) is our claim.
- When to break: Content whose size cannot be known (a user comment of any length) may grow below the fold, declared with break-a-rule first, as long as nothing above the person's view moves.
- Effect of the break: The content takes the space it needs, and the reader's place stays put.
- Test: The reviewer lists every late element in the code and the space reserved for it; check-design --area motion records layout shifts (MR7).
- Example: A hero image with width and height attributes and a reviews panel with a minimum height that its loaded content fills.
- Counterexample: A cookie banner inserted at the top of the page after load that pushes the heading down as the person reaches for a link.
- Checked by: your agent or a reviewer

#### MT6 Reduced motion stops what moves

When `prefers-reduced-motion: reduce` is set, moving parts stop moving (no slide, scale, parallax, auto scroll or loop) and changes become instant or a fade. Every state still shows (MI3). Write the reduced version in the same component, inside `@media (prefers-reduced-motion: reduce)`.

- Why: The setting tells the page the person wants motion removed, reduced or replaced; scaling or panning large objects can trigger discomfort for people with vestibular motion disorders.
- Origin: Published source
- Source: MDN Web Docs, prefers-reduced-motion, https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion (introduction and sections "Syntax" and "Examples", opened 2026-11-26): the feature detects a device setting to minimize non-essential motion, and conveys that the person prefers an interface that removes, reduces or replaces motion-based animations; animations such as scaling or panning large objects can be vestibular motion triggers, and the example tones a scaling animation down inside the reduce query. W3C, Understanding SC 2.3.3 Animation from Interactions (level AAA, related reading, not a norm here), https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html (sections "Intent" and "Techniques", opened 2026-11-26) lists C39, using the CSS prefers-reduced-motion query to prevent motion. Our claim, beyond the pages: that moving parts stop moving (the list slide, scale, parallax, auto scroll and loop), that changes become instant or a fade, and that the reduced version is written in the same component; MDN's own example keeps a muted animation instead.
- When to break: Motion that is essential to the information (a chart that draws to show a trend over time) may keep a reduced version that still moves, declared with break-a-rule first.
- Effect of the break: The information that only motion carries is kept, with the least movement that still shows it.
- Test: The reviewer reads the reduced motion query of every animated component; check-design --area motion runs the page again with reduced motion and compares what moves (MR10).
- Example: A carousel that slides with motion allowed and, with reduced motion, swaps slides with a short fade and stops auto advancing.
- Counterexample: A parallax hero that keeps moving its layers when reduced motion is set.
- Checked by: your agent or a reviewer

#### MT7 Nothing flashes or moves without end and without a pause

WCAG 2.3.1 Three Flashes or Below Threshold (level A): nothing on the page flashes more than three times in any one second period, unless the flash is below the general flash and red flash thresholds. WCAG 2.2.2 Pause, Stop, Hide (level A): moving, blinking or scrolling content that starts automatically, lasts more than five seconds and is presented in parallel with other content has a mechanism to pause, stop or hide it, unless the movement is part of an activity where it is essential; auto-updating content that starts automatically and is presented in parallel with other content has a way to pause, stop or hide it or to control the frequency of the update, unless the auto-updating is part of an activity where it is essential.

- Why: Flashing can cause seizures in some people, and moving content that cannot be stopped is a severe distraction for some people, especially people with attention deficit disorders.
- Origin: Norm
- Source: W3C, Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/ (Success Criteria 2.2.2 and 2.3.1, and the definitions "flash" and "general flash and red flash thresholds", opened 2026-11-26). W3C, Understanding SC 2.2.2 Pause, Stop, Hide, https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html (section "Intent", opened 2026-11-26): five seconds is long enough to get attention but not so long that a person cannot wait out the distraction; moving content can be a severe distraction, and blinking content distracts people with attention deficit disorders. W3C, Understanding SC 2.3.1 Three Flashes or Below Threshold, https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html (opened 2026-11-26): the 341 x 256 px field is the WCAG reference block of a 10 degree visual field when content is viewed at 1024 x 768 pixels, and the page also substitutes CSS pixels for it (341 x 256 CSS pixels).
- When to break: The criteria's own exceptions are the only room: a flash below the thresholds, movement essential to an activity, an animation in a preload phase where no interaction can happen. A declared break never waives either criterion beyond them.
- Effect of the break: No effect is bought outside the exceptions; inside them, the motion is the activity itself.
- Test: The reviewer lists every loop, ticker, carousel and auto-updating region in the code and the control that pauses each; check-design --area motion counts flashes (MR12) and content that moves without end with its pause control (MR13) from recorded frames.
- Example: A logo ticker with a visible Pause button before it in the focus order, and an alert that blinks twice and stops.
- Counterexample: A hero carousel that advances on its own forever with no pause control, next to the page's main text.
- Checked by: your agent or a reviewer

### Review

#### MR1 Microinteractions finish quickly

Check that every microinteraction (an animation started by a hover, a focus or a click on the element it answers) ends within the cutoff of H1, delay and every iteration included (MI2).

- Why: Feedback that outlasts the action makes a fast person wait and reads as a slow interface. (our claim)
- Origin: Hypothesis H1
- Source: Our claim: the cutoff is the round starting value of H1, set before any page was measured; the H1 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A microinteraction that reports a slow result (an upload that finishes) may play longer, declared with break-a-rule first, as long as the control stays usable while it plays.
- Effect of the break: The result gets a moment of its own, and nothing waits on it because the control is free.
- Test: The recorder hovers and focuses the first first-view controls on every page and clicks disclosure controls on a local page only. An animation counts for this rule when it starts within STEP_WINDOW_MS of the step on the element the step acted on, an element inside it or one that holds it; anything else that starts during a step is not judged by any duration (a note counts it). Its length is delay plus duration times iterations, read from the Web Animations API; the reverse transition after the pointer leaves counts once; endless animations and animations linked to scroll (animation-timeline), which have no length, are not judged. Hint when one is longer than the cutoff, pass when every one is within it, nothing when no microinteraction was recorded. Motion driven by script (requestAnimationFrame, canvas, video) is not in the API, so its length is not read.
- Example: A button whose hover lift uses the shortest duration token of the vocabulary.
- Counterexample: A card whose hover zoom plays for most of a second before the card can be read.
- Checked by: check-design, `motion.micro-duration`, cutoff `maxMs 400`

#### MR2 Transitions and entrances end soon, stagger included

Check that every transition and entrance that runs at load or after a scroll, stagger included, ends within the cutoff of H2 (MT4).

- Why: Content that is ready but still on its way in makes the person wait for the motion. (our claim)
- Origin: Hypothesis H2
- Source: Our claim: the cutoff is the round starting value of H2, set before any page was measured; the H2 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A brand opening that is the content may run longer, declared with break-a-rule first, with a way to skip it.
- Effect of the break: The opening is watched as intended, and anyone in a hurry skips it.
- Test: Each finite animation that starts in the load window or within STEP_WINDOW_MS of the scripted scroll, other than one linked to scroll (animation-timeline), which has no length, is measured as delay plus duration times iterations, so the last item of a stagger carries the whole stagger in its delay. Hint when one is longer than the cutoff, pass when every one is within it, nothing when none was recorded. The load window ends early after QUIET_MS with no animation, so an animation that starts later is not read (the report says when the recording ended); a stagger made of script timers is read per animation; script motion is not read.
- Example: A list whose items arrive a short step apart, the last one in place soon after the first.
- Counterexample: A grid of thirty products where each item waits for the previous one.
- Checked by: check-design, `motion.transition-duration`, cutoff `maxMs 1000`

#### MR3 Finite movement eases

Check that no finite animation that moves an element runs at constant speed (MT3).

- Why: Constant speed on a move that starts and stops looks mechanical. (our claim)
- Origin: Hypothesis H3
- Source: Our claim, a hint only (H3): no number is used as a cutoff; the H3 row says what is read.
- When to break: A mechanical brand may move at constant speed on purpose, declared with break-a-rule first.
- Effect of the break: The motion reads as the brand's machine, at the cost of looking stiff wherever it is not expected.
- Test: For each finite animation that changes a move property (transform, translate, scale, rotate, the inset properties, offset-distance), the curve is read from the Web Animations API: the effect's easing, or the keyframes' common easing when the effect is linear. Hint naming each one whose curve is linear or cubic-bezier(0, 0, 1, 1); pass when none is; nothing when no finite move was recorded. The CSS linear() function with stops is not read as constant speed; endless loops are not judged; script motion is not read; an animation linked to scroll (animation-timeline) is not judged and is counted in a note.
- Example: A toast that enters with the vocabulary's entering curve.
- Counterexample: A modal that slides up at constant speed and stops abruptly.
- Checked by: check-design, `motion.easing`

#### MR4 Animate no layout property

Check that no recorded animation changes a property that lays the page out again (MI4).

- Why: Layout properties make the browser lay out and paint again on every frame, while opacity and transform can stay on the compositing stage.
- Origin: Hypothesis H4
- Source: web.dev, How to create high-performance CSS animations, https://web.dev/articles/animations-guide (sections "Avoid properties that trigger layout or paint" and "Animate at the composite stage", opened 2026-11-26): avoid any property that triggers layout or paint unless it is absolutely necessary; where possible, restrict animations to opacity and transform. Our claim, beyond the page: that the LAYOUT_PROPS list read here is the set to avoid, and that a finding on a recorded animation is a useful hint (H4); the page names no list and no check.
- When to break: An accordion that must push the content below it may animate its height, declared with break-a-rule first, on a small element with nothing heavy below.
- Effect of the break: The content below follows the panel smoothly, at the cost of a layout pass on every frame.
- Test: Each recorded animation's properties are compared with LAYOUT_PROPS (sizes, insets, margins, paddings, border widths, font-size, line-height, letter-spacing, flex-basis, grid template sizes). Hint naming each animation and its layout properties; pass when none has one; nothing when no animation was recorded. Paint-only properties (color, background, shadow) are not named; script motion is not read.
- Example: A card that lifts on hover with transform and fades its shadow through opacity.
- Counterexample: A side menu that slides in by animating left.
- Checked by: check-design, `motion.properties`

#### MR5 Not every entrance is the same animation

Check that the entrances of the page are not all one animation, the default the kit author's internal product plan names: "everything appears with the same fade" (MT2).

- Why: One fade for every element says nothing about what each element is and reads as no decision at all. (our claim)
- Origin: Hypothesis H5
- Source: Our claim: the default line comes from the kit author's internal product plan (award level for motion: default "everything appears with the same fade"); the cutoff is the round starting value of H5, set before any page was measured.
- When to break: A quiet brand may decide on one restrained entrance for everything, declared with break-a-rule first and logged with record-decision.
- Effect of the break: The page stays calm and consistent, at the cost of motion telling the roles apart.
- Test: An entrance is a finite animation at load or after the scroll, not linked to scroll (animation-timeline), where opacity rises or a move property returns to rest. An entrance on an element taken out of the page after it (split words unwrapped once they have risen) is read on its nearest ancestor still in the page. Two entrances are the same animation when they change the same properties between the same values over the same duration with the same curve; delay and name do not count, so a stagger of one fade is one animation. With at least minEntrances entrances, hint when all of them are one animation and pass when they differ; with fewer, nothing. Whether they differ by role and carry the brand is judged by the reviewer from the filmstrip (MR11), never by this count.
- Example: A heading that rises, a figure revealed by a mask and list items that arrive from the side.
- Counterexample: Heading, image, buttons and footer all fade in the same way.
- Checked by: check-design, `motion.sameness`, cutoff `minEntrances 3`

#### MR6 No long frames while the page moves

Check that no frame takes longer than the cutoff of H6 while the page loads and the scripted steps run.

- Why: A long frame freezes every animation on the page and delays the answer to the person's action. (our claim)
- Origin: Hypothesis H6
- Source: Our claim: the cutoff is the round starting value of H6, set before any page was measured. Chrome for Developers, Long Animation Frames API, https://developer.chrome.com/docs/web-platform/long-animation-frames (sections "Background: the Long Tasks API" and "The Long Animation Frames API", opened 2026-11-26): a long animation frame is a rendering update delayed beyond 50 milliseconds, the same threshold as the Long Tasks API; that page sets the floor of what is reported, not the cutoff.
- When to break: A heavy first paint that no person can use yet (a loader screen) may hold a long frame, declared with break-a-rule first.
- Effect of the break: The page gets its heavy work done in one go, at the cost of a frozen moment.
- Test: Long frames come from a PerformanceObserver of type long-animation-frame (longtask when unsupported, named in the report) in the run that captures no pixels, from load to the end of the steps. They are judged with TIMING_TOLERANCE_MS: hint when a frame is longer than the cutoff plus the tolerance (above 150 ms), nothing and a note when the longest is within the tolerance of the cutoff (from 50 to 150 ms), pass only when no frame over 50 ms was reported; the API reports only frames of 50 ms or more, so a pass means no entry above that floor. A reading depends on this machine and its load.
- Example: A page whose load work is split so no frame blocks the first entrances.
- Counterexample: A hero script that parses a large file in one task while the entrance plays.
- Checked by: check-design, `motion.long-frames`, cutoff `maxFrameMs 100`

#### MR7 Nothing jumps

Check that the layout shift score of the recorded window stays at or under the cutoff of H7 (MT5).

- Why: A late element that pushes the page moves what the person was reading or about to press.
- Origin: Hypothesis H7
- Source: Our claim, borrowing a published value: web.dev, Cumulative Layout Shift (CLS), https://web.dev/articles/cls (opened 2026-11-26) says sites should strive for a CLS score of 0.1 or less, at the 75th percentile of page loads, and defines a session window as shifts less than 1 second apart, at most 5 seconds in total, the largest window counting. Applying that value to one recorded window with scripted steps on this machine is our claim (H7).
- When to break: Content whose size cannot be known may grow below the fold, declared with break-a-rule first, as long as nothing above the person's view moves.
- Effect of the break: The content takes the space it needs, and the reader's place stays put.
- Test: Layout shifts come from a PerformanceObserver of type layout-shift; shifts with recent input are left out; the score is the largest session window (SHIFT_GAP_MS, SHIFT_WINDOW_MS). Compared to three decimals, with no tolerance: hint above the cutoff, naming the elements that moved most (hidden or clipped sources left out), pass at or under it. The recorder's hover and scroll steps are not input for the API, so a shift they cause counts.
- Example: A hero image with width and height and a reviews panel with a minimum height.
- Counterexample: A banner inserted at the top after load that pushes the heading down.
- Checked by: check-design, `motion.layout-shift`, cutoff `maxShift 0.1`

#### MR8 The screen settles soon after load

Check that the screen stops changing within the cutoff of H8 after load.

- Why: A screen that keeps rearranging after load leaves the person waiting before they can read or act. (our claim)
- Origin: Hypothesis H8
- Source: Our claim: the cutoff is the round starting value of H8, set before any page was measured; the H8 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A brand opening that is the content may hold the screen longer, declared with break-a-rule first, with a way to skip it.
- Effect of the break: The opening is watched as intended, at the cost of a later start for anyone who came to read.
- Test: Frames captured at FRAME_SCALE over the load window give the last time any cell of CELL_PX frame px changed by more than PIXEL_NOISE levels. Areas that keep moving (moving content and endless animations) are left out with a note, since MR13 judges them. Judged with TIMING_TOLERANCE_MS: hint when the last change is past the cutoff plus the tolerance (after 1050 ms) or when the screen was still changing within QUIET_MS of the end of the recording, nothing and a note within the tolerance (950 to 1050 ms), pass at or before 950 ms. The capture sends no frame while nothing changes; a change that starts after the window is not read.
- Example: A page whose entrances are done and whose fonts are in place well within a second.
- Counterexample: A page whose sections keep sliding in one after another for seconds after load.
- Checked by: check-design, `motion.settle`, cutoff `maxSettleMs 1000`

#### MR9 Gradients show no bands

Check that no gradient in the first view shows flat bands wider than the cutoff of H9.

- Why: A gradient that breaks into visible steps looks cheap and draws the eye to its edges. (our claim)
- Origin: Hypothesis H9
- Source: Our claim: the cutoff is the round starting value of H9, set before any page was measured; the H9 row says how and lists what was observed afterwards, which is not evidence.
- When to break: A stepped gradient drawn on purpose (posterized art) may show bands, declared with break-a-rule first.
- Effect of the break: The steps read as a graphic choice, at the cost of a smooth surface.
- Test: Each visible gradient (at most MAX_GRADIENTS) is clipped losslessly at rest, at device scale 1, back at the top of the page, and read along its axis: neighbor runs at most BAND_LEVELS levels apart per channel are bands, a larger step is a content edge. Hint when a gradient's widest band is wider than the cutoff, pass otherwise, nothing when no gradient was clipped. The clip shows what this browser painted on this machine; another screen, color profile or browser can band differently.
- Example: A long dark gradient with a little noise, smooth at every width.
- Counterexample: A full-width gradient between two close dark tones that shows wide stripes.
- Checked by: check-design, `motion.banding`, cutoff `maxBandPx 32`

#### MR10 Reduced motion stops what moves

Check that, with reduced motion asked for, the animations that moved in the default run no longer move (MT6).

- Why: The setting tells the page the person wants motion removed, reduced or replaced; moving parts that keep moving ignore it.
- Origin: Hypothesis H10
- Source: Our claim, borrowing a criterion that is not a norm here: W3C, Understanding SC 2.3.3 Animation from Interactions, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html (Level AAA, sections "Intent" and "Techniques", opened 2026-11-26) says some users experience distraction or nausea from animated content and lists C39, using the CSS prefers-reduced-motion query to prevent motion. 2.3.3 is AAA, so this rule is a hypothesis (H10), never a norm, and it applies to every moving animation, not only those triggered by interaction (our claim).
- When to break: Motion that is essential to the information may keep a reduced version that still moves, declared with break-a-rule first.
- Effect of the break: The information that only motion carries is kept, with the least movement that still shows it.
- Test: Only when something moved in the default run, the page is recorded again with prefers-reduced-motion set to reduce and its inventory compared exactly with the default one, paired by element and animation name. Hint naming each moving animation that still runs with a duration above 0 ms (a reset to 1 ms reads as still moving; one to 0.01 ms rounds to 0 and does not); pass when none does; nothing when nothing moved. A fade that replaces a move is not a move. Script motion cannot be read or stopped by the setting check.
- Example: A carousel that swaps slides with a short fade and stops advancing when reduced motion is set.
- Counterexample: A parallax hero that keeps moving its layers when reduced motion is set.
- Checked by: check-design, `motion.reduced`

#### MR11 The motion explains the interface and carries the brand

Judge, from the filmstrip and the animation inventory, whether the motion tells where things came from and went, answers what the person did, and moves in a way that belongs to the brand (MI1, MI6, MT1, MT2).

- Why: The award level of the kit author's internal product plan for motion is motion that explains the interface and has the brand's personality; no count can tell that. (our claim)
- Origin: Hypothesis H11
- Source: Our claim: the award row of the kit author's internal product plan for motion (default "everything appears with the same fade", award "motion that explains the interface and has the brand's personality"). Judged in words by the reviewer (H11).
- When to break: A product that decides on almost no motion may skip this, declared with break-a-rule first and logged with record-decision.
- Effect of the break: The interface stays still and fast, and the brand speaks through everything but motion.
- Test: The reviewer opens the filmstrip (filmstrip.png, written under .lazuli/motion with one row for the load window and one per scripted step that changed the screen) and the animation inventory in the report, and says in words what each movement explains and whether it carries the brand. This rule has no measure: the CLI never says motion has personality, explains anything or feels good.
- Example: A review that names how the product cards grow into the detail view and why the brand's slow settle suits it.
- Counterexample: A review that calls the motion smooth and delightful without naming a single movement.
- Checked by: your agent or a reviewer

#### MR12 Three flashes or below

WCAG 2.2 Success Criterion 2.3.1 Three Flashes or Below Threshold (Level A): web pages do not contain anything that flashes more than three times in any one second period, or the flash is below the general flash and red flash thresholds (MT7).

- Why: Flashing can cause seizures in some people.
- Origin: Norm
- Source: W3C, Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/ (Success Criterion 2.3.1, Level A, and the definition "general flash and red flash thresholds", opened 2026-11-26): no more than three general flashes and no more than three red flashes within any one-second period, or a combined area of concurrent flashes of no more than 25% of any 10 degree visual field; a general flash is a pair of opposing changes in relative luminance of 10% or more where the darker image is below 0.80; a red flash is a pair of opposing transitions where one state has R/(R + G + B) of 0.8 or more and the difference is more than 0.2 in the CIE 1976 UCS chromaticity diagram; Note 1 gives a 341 x 256 pixel rectangle at 1024 x 768 as the 10 degree field. W3C, Understanding SC 2.3.1, https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html (section "Intent", opened 2026-11-26): substituting CSS pixels, the combined area becomes 341 x 256 CSS pixels. Reading that field in CSS px of the recorded viewport at any width is our reading.
- When to break: The criterion's own exception is the only room: a flash below the general flash and red flash thresholds. A declared break never waives this norm.
- Effect of the break: No effect is bought by flashing past the threshold.
- Test: What is read: frames captured at FRAME_SCALE over the load window and the scripted steps are read in cells of CELL_PX frame px (32 CSS px); in each cell the mean luminance is followed from peak to valley, and a pair of opposing transitions of at least minLumaChange with the darker state under maxDarkLuma is a general flash, a pair touching a red ratio of redRatio or more with a change over redChange is a red flash (red has no luminance floor); flashes count when the cells that close them at the same time cover more than minAreaShare of a fieldWidth by fieldHeight CSS px field. Fail when more than maxFlashes flashes in one second happen in place. What is not seen: a cell mean can cancel a fine balanced pattern (stripes or a checkerboard finer than a cell), so such a pattern can pass, while the criterion's exception for patterns under 0.1 degree is not applied, so a pattern finer than that is never excused; frames during the scripted scroll and for SCROLL_SETTLE_MS after it are not read for flashes (the scroll is taken as over when the page stops scrolling for one frame); a flash whose cells cross the threshold in neighboring frames (a wipe) is split across frames and may be undercounted; content of period P that moves exactly P/2 per frame can read as flashing; movement of more than MAX_SHIFT_PX frame px between two captured frames, and zoom or rotation, are not recognized as movement. When the flashes over the limit involve movement (cells where a shift was found, or animations that move an element), the result is a hint to check the frames by eye with the filmstrip, never a fail and never a pass; only flashes in place fail. A count over the limit stands even when frames came slowly, since slow frames can only undercount; a count at or under the limit is not judged when frames came less often than one per 1000 / (2 x (maxFlashes + 1)) ms, and a pass says the interval it was read at, so a shorter flash is not seen. Changes within PIXEL_NOISE levels are no change; a pass counts the frames read, and when more than MAX_FRAMES came the later ones were not read (a note says so); the seconds a pass names are the load window, though the count covers the steps too; a time before load can read as a negative number of ms. Only the first view is read: a flash lower down the page, or shown only after a scroll, is not seen. Motion at the first width only, on this machine.
- Example: An alert that blinks twice and stops, and a video whose cut sequence was checked frame by frame.
- Counterexample: A hero that strobes between black and white several times a second.
- Checked by: check-design, `motion.flashes`, cutoff `maxFlashes 3, minLumaChange 0.1, maxDarkLuma 0.8, minAreaShare 0.25, fieldWidth 341, fieldHeight 256, redRatio 0.8, redChange 0.2`

#### MR13 Pause, stop, hide

WCAG 2.2 Success Criterion 2.2.2 Pause, Stop, Hide (Level A): for moving, blinking or scrolling information that starts automatically, lasts more than five seconds and is presented in parallel with other content, there is a mechanism for the user to pause, stop or hide it, unless the movement is part of an activity where it is essential (MT7).

- Why: Moving content can be a severe distraction for some people, and five seconds is long enough to get attention but not so long that a person cannot wait it out.
- Origin: Norm
- Source: W3C, Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/ (Success Criterion 2.2.2, Level A, opened 2026-11-26). W3C, Understanding SC 2.2.2 Pause, Stop, Hide, https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html (section "Intent", opened 2026-11-26): five seconds was chosen because it is long enough to get attention but not so long that a user cannot wait out the distraction; moving content can be a severe distraction for some people; a mechanism to pause must not tie up the user or the focus. Reading moving content from frame cells is our reading.
- When to break: The criterion's own exceptions are the only room: movement essential to an activity, an animation in a preload phase where no interaction can happen. A declared break never waives this norm.
- Effect of the break: No effect is bought outside the exceptions; inside them, the motion is the activity itself.
- Test: What is read: frames over the full load window (LOAD_WINDOW_MS) are read in cells of CELL_PX frame px; a cell moves when it changes by more than PIXEL_NOISE levels in at least MIN_MOVING_SECONDS distinct whole seconds over more than maxMovingMs, so one late image is not motion. Fail when content moves that long and the page has no control whose accessible name holds one of PAUSE_WORDS as a whole word (pause, stop, hide and their Portuguese forms) and no video or audio with controls, naming the moving element; pass with a note for the reviewer when such a control exists, since whether it pauses that content is not read; pass when nothing moved that long; nothing when the recording was not longer than maxMovingMs. The settle reading (MR8) leaves these areas out and they are judged here. What is not seen: content that starts after the first 2 s of the window (it cannot show more than maxMovingMs of movement before the window ends); an auto carousel whose cycle is longer than the window allows, so it changes in fewer than MIN_MOVING_SECONDS distinct seconds; a control whose name lacks the words, such as an icon button with no name or a name in another language; auto-updating content that changes rarely; content outside the first view (lower down the page, or shown only after a scroll), so a ticker or banner there is not read and its pass says nothing about it. Motion at the first width only, on this machine.
- Example: A logo ticker with a visible Pause button before it in the focus order.
- Counterexample: A hero carousel that advances on its own forever with no pause control, next to the page's main text.
- Checked by: check-design, `motion.moving`, cutoff `maxMovingMs 5000`

## Hypotheses

| ID | Principle | Candidate limit | How to validate |
| --- | --- | --- | --- |
| H1 | MI2 and MR1 (a microinteraction is short enough that the next action never waits on it) | Cutoff: maxMs 400. How it was picked: a round starting value, our claim, set before any page was measured. Published ranges opened on 2026-11-26 are related reading and never move it: Nielsen Norman Group, Page Laubheimer, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Animation Duration") puts most UI animations between 100 and 500 ms, simple feedback such as a checkbox or toggle at about 100 ms, and calls 400 ms a very slow animation for big movements across large screens; IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (section "Duration") names duration tokens of 70, 110, 150, 240, 400 and 700 ms, the 70 to 150 ms ones for microinteractions. The value was fixed before these pages were opened and was not moved by them. What is measured: for each animation started by a hover, a focus or a click, from the Web Animations API timing, its delay plus its duration times its iterations, per animation. Limits: motion driven by script (requestAnimationFrame, canvas, video) is not in the API, so its duration is not read; an animation with endless iterations has no end and is not judged here; an animation linked to scroll (animation-timeline) runs with the scroll position, has no length and is not judged here; a duration says nothing about how fast the motion feels, which also depends on the curve and the distance. How it is judged (MR1): only an animation that starts within STEP_WINDOW_MS of a hover, focus or click step, on the element the step acted on, inside it or holding it; the reverse transition counts once; anything else started during a step is not judged. Further limits: first width only; the steps are the first few first-view controls, clicks only on a local page and only on disclosure controls; this machine. Observed so far, not evidence: slow-hover.html, one hover transition of 900 ms (planted far from the cutoff). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, 3 microinteractions, all within 400 ms; test site B, 1 over 400 ms (a 600 ms hover fade on a div). | Needs microinteractions outside the test fixtures: recordings that people from the audience call quick or slow, checked against the durations read, before the cutoff is applied; then compare 200, 300, 400 and 500 ms on how well each separates the two groups |
| H2 | MT4 and MR2 (a transition or entrance, stagger included, ends soon after the content is ready) | Cutoff: maxMs 1000. How it was picked: a round starting value, our claim, set before any page was measured. Published ranges opened on 2026-11-26 are related reading and never move it: Nielsen Norman Group, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Animation Duration") says animations are more often too long than too short and that around 500 ms they start to feel like a drag; IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (section "Duration") names its longest token, 700 ms, for background dimming. What is measured: for each transition or entrance, from the Web Animations API timing, its delay plus its duration times its iterations, per animation, so the last item of a stagger carries the whole stagger in its delay. Limits: motion driven by script (requestAnimationFrame, canvas, video) is not in the API, so its duration is not read; an animation with endless iterations has no end and is not judged here; an animation linked to scroll (animation-timeline) runs with the scroll position, has no length and is not judged here; a stagger written as script timers that start separate animations is read per animation; a duration says nothing about how fast the motion feels. How it is judged (MR2): finite animations that start in the load window or within STEP_WINDOW_MS of the scripted scroll; the load window ends after QUIET_MS with no animation, so an animation that starts later is not read; first width only; this machine. Observed so far, not evidence: stagger-long.html, 4 entrances longer than 1000 ms, the last one 2100 ms with its delay (planted far from the cutoff). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, none at load or scroll judged; test site B, 3 over 1000 ms (one div 1700 ms, two divs 1040 ms). | Needs pages outside the test fixtures: entrances that people from the audience say made them wait, checked against the durations read, before the cutoff is applied; then compare 600, 800, 1000 and 1500 ms |
| H3 | MT3 and MR3 (movement eases: an entering element slows into place, a leaving one speeds away, no constant speed for a finite move) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; the curve of each finite animation is read from the Web Animations API timing (the effect's easing and the easing of each keyframe) and a linear curve on a finite move is named. Related reading, opened on 2026-11-26: Nielsen Norman Group, Executing UX Animations: Duration and Motion Characteristics, https://www.nngroup.com/articles/animation-duration/ (section "Easing Makes Motion Feel More Natural") says ease-out is the most frequent choice and constant speed looks unnatural; IBM Carbon Design System, Motion, https://carbondesignsystem.com/elements/motion/overview/ (section "Easing") lists standard, entrance and exit curves for productive and expressive motion, with exit easing speeding up as the element leaves view. What is measured: the curve name or cubic-bezier of each finite animation, per animation. Limits: motion driven by script is not in the API, so its curve is not read; an endless loop at constant speed (a spinner) is not a finite move and is not named; a curve says nothing about how the motion feels without its duration and distance; whether an element enters or leaves is read from its keyframes, not from intent; MR3 names linear and cubic-bezier(0, 0, 1, 1) only, so the CSS linear() function with stops is not read as constant speed; an animation linked to scroll (animation-timeline) is not judged, because the scroll position is its curve, and it is counted in a note; first width only. Observed so far, not evidence: slow-hover.html, one linear hover move (planted). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site B, 1 finite move, not linear; test site A, no finite move. | Needs pages outside the test fixtures: pairs of the same move with a linear and an eased curve, shown to people from the audience, checked against which one they call mechanical |
| H4 | MI4 and MR4 (animate no layout property, motion.properties) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; the properties of each recorded animation are compared with LAYOUT_PROPS, a list fixed before any page was measured (sizes, insets, margins, paddings, border widths, font-size, line-height, letter-spacing, flex-basis, grid template sizes). The reason comes from web.dev, How to create high-performance CSS animations, https://web.dev/articles/animations-guide (opened 2026-11-26): avoid properties that trigger layout or paint, restrict animations to opacity and transform where possible; that the list is the right one, and that a recorded animation on it is worth a hint, is our claim. What is measured: the property names of each animation in the Web Animations API (CSS animations, CSS transitions, Web Animations) on elements the composition walk keeps and that are in view. Limits: paint-only properties (color, background, box-shadow) are not named although they repaint; script motion (requestAnimationFrame, canvas, video) is not in the API; first width only; a layout property on a tiny element costs little and still gets the hint. Observed so far, not evidence: layout-anim.html, one animation of width (planted). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, 6 animations, none on a layout property; test site B, 25, none (200 of 348 recorded, the sampling limit). | Needs pages outside the test fixtures: pages where a layout animation was swapped for a transform, with long frames and the filmstrip compared before and after, before the hint is trusted |
| H5 | MT2 and MR5 (not every entrance is the same animation, motion.sameness) | Cutoff: minEntrances 3. The rule judges only when at least 3 entrances were recorded and hints when all of them are one animation. How it was picked: a round starting value, our claim, set before any page was measured: two entrances alike say little, three alike start to read as a default. Definitions it rests on: an entrance is a finite animation at load or after the scroll where opacity rises or a move property returns to rest; two are the same when properties, from and to values, duration and curve match (delay and name ignored). Limits: a scale entrance that ends at scale 1 with no opacity change is not read as an entrance (only none, an identity matrix or zeros read as rest); entrances made by script are not read; entrances that start after the load window ends (QUIET_MS with no animation) are not read; first width only; one fade with two curves reads as two animations. Observed so far, not evidence: entrances-same.html, 4 entrances, all opacity and transform over 600 ms, ease-out (planted); entrances-varied.html, 3 entrances, 3 animations. In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site B, 5 entrances, 3 different animations; test site A, fewer than 3 entrances. | Needs pages outside the test fixtures: award-listed pages against default templates, with reviewers saying whether the entrances read as one default; then compare 2, 3 and 5 entrances |
| H6 | MR6 (no long frames while the page moves, motion.long-frames) | Cutoff: maxFrameMs 100. How it was picked: a round starting value, our claim, set before any page was measured: one frame of 100 ms loses about six frames at 60 Hz, a stall a person sees in any running animation. The long-frame APIs report only frames of 50 ms or more (Chrome for Developers, Long Animation Frames API, https://developer.chrome.com/docs/web-platform/long-animation-frames, opened 2026-11-26), and the reading is judged with TIMING_TOLERANCE_MS (50 ms), so the band the reader sees is: hint above 150 ms, no finding and a note from 50 to 150 ms, pass only when no frame over 50 ms was reported. What is measured: entries of type long-animation-frame (longtask when unsupported, named in the report) from load to the end of the scripted steps, in the run that captures no pixels. Limits: the reading depends on this machine and its load at the time; a faster machine reads fewer long frames; scripted steps are a few hovers, focuses and one scroll, not a person's use; first width only. Observed so far, not evidence: long-frame.html, one frame of 315 to 317 ms over three runs (a planted 300 ms busy loop), start spread 14 ms. In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, the longest frame 100 ms (within the tolerance, not judged); test site B, 174 ms during the first hover (hint). | Needs recordings of real pages on a slow phone and on a fast laptop, with people saying where the page felt stuck, before the cutoff is applied; then compare 50, 100 and 200 ms |
| H7 | MT5 and MR7 (nothing jumps, motion.layout-shift) | Cutoff: maxShift 0.1. How it was picked: borrowed from web.dev, Cumulative Layout Shift (CLS), https://web.dev/articles/cls (opened 2026-11-26), which says sites should strive for a CLS score of 0.1 or less at the 75th percentile of page loads; set before any page was measured. Applying it to one recorded window with scripted steps on one machine is our claim. Definitions it rests on: the session window of that page (shifts less than SHIFT_GAP_MS apart, at most SHIFT_WINDOW_MS in total, the largest window counts); shifts with recent input are left out, and the recorder's hover and scroll are not input for the API, so shifts they cause count. The score is geometry based and compared to three decimals with no tolerance; timing enters only through the 1 s grouping. Limits: the API is assumed present (Chromium always has it), so a browser without it would read 0; one load, not a percentile of many; first width only; content that loads after the window is not read. Observed so far, not evidence: shift.html, 0.222 on three runs (a planted 200 px jump). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A 0.033; test site B 0.004. | Needs pages outside the test fixtures: recordings where people say content jumped, checked against the scores read, before the cutoff is trusted on a single recorded window; then compare 0.05, 0.1 and 0.25 |
| H8 | MR8 (the screen settles soon after load, motion.settle) | Cutoff: maxSettleMs 1000. How it was picked: a round starting value, our claim, set before any page was measured. Judged with TIMING_TOLERANCE_MS (50 ms): hint after 1050 ms, no finding and a note from 950 to 1050 ms, pass at or before 950 ms. Definitions it rests on: frames at FRAME_SCALE, cells of CELL_PX frame px, a change of more than PIXEL_NOISE levels per channel; the screen is unsettled when it still changed within QUIET_MS of the end of the load window; areas that keep moving (moving content and endless animations) are left out with a note and judged by MR13. Limits: the screencast sends no frame while nothing changes; a change that starts after the load window is not read; a cell at the edge of a carousel that changes in fewer than MIN_MOVING_SECONDS seconds is not moving content and still counts; this machine; first width only. Observed so far, not evidence: late-entrance.html reads the hint (a planted entrance at 2000 ms); marquee.html reads settled with the ticker left out; test site B at 1440 px, 5055 ms in an earlier run (before areas that keep moving were left out). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): both sites read 0 ms after leaving out the areas that keep moving (4 areas on test site A, 10 on test site B), so on both every change after load was inside an area judged by MR13. | Needs recordings of real pages with people saying when the page was ready to read, checked against the times read; then compare 500, 1000 and 2000 ms |
| H9 | MR9 (gradients show no bands, motion.banding) | Cutoff: maxBandPx 32. How it was picked: a round starting value, our claim, set before any page was measured. Definitions it rests on: one lossless clip per visible gradient (at most MAX_GRADIENTS) at rest, device scale 1, back at the top; neighbor runs at most BAND_LEVELS levels apart per channel are bands, a larger step is a content edge. Limits: only the first view's gradients; what this browser painted on this machine (another screen, color profile, dithering or browser can band differently); a gradient under text or an image reads the mix; first width only. Observed so far, not evidence: bands.html, 1 of 2 gradients with bands wider than 32 px (planted); test site B, two span gradients, widest band 4 px (an earlier run). In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, 1 gradient (on a button), widest band 2 px; test site B, 2 gradients (on two spans), widest band 4 px. | Needs gradients that people from the audience call smooth or stepped on common screens, checked against the widest band read; then compare 16, 32 and 64 px |
| H10 | MT6 and MR10 (reduced motion stops what moves, motion.reduced) | Our claim, a hint only; no number is used as a cutoff. How it was picked: no value is picked; it borrows WCAG 2.3.3 Animation from Interactions, Level AAA, so it is a hypothesis, never a norm (W3C, Understanding SC 2.3.3, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html, opened 2026-11-26, lists technique C39, the prefers-reduced-motion query). What is measured: only when something moved in the default run, a second run with prefers-reduced-motion set to reduce; each moving animation of the default run is paired by element and name with a moving one of the reduced run whose duration is above 0 ms. Limits: a reset to 1 ms reads as still moving, one to 0.01 ms rounds to 0 and does not; script motion is not in the API and is not compared; a reduced version that moves less (a shorter slide) still reads as moving; first width only. Observed so far, not evidence: reduced-ignored.html, 1 of 1 still moves (planted); reduced-respected.html, none still moves. In a check-design --area motion run of the smoke sites on 2026-11-26 at 1440 px on this machine (read only: hovered, focused and scrolled, nothing clicked): test site A, 2 of 2 moving animations (a rotation animation) still move with reduced motion; test site B, 0 of 1. | Needs people who set reduced motion, judging pages that keep, shorten or remove each movement, before the hint is trusted |
| H11 | MT2 and MR11 (the motion explains the interface and carries the brand) | Judged in words by the reviewer, no number and no measure. How it was picked: the award row of the kit author's internal product plan for motion (default "everything appears with the same fade", award "motion that explains the interface and has the brand's personality"), our claim that a reviewer can name it from the filmstrip and the animation inventory. What is read: filmstrip.png (one row for the load window and one per scripted step that changed the screen, tiles at FILM_OFFSETS_MS) and the inventory of the report; the CLI never says motion has personality. Limits: the filmstrip holds a few still frames, not the motion itself; only the scripted steps are shown; first width only. Observed so far, not evidence: none, it is not measured. | Needs reviews of award-listed and default-template pages by several reviewers from the filmstrip alone, checked for agreement on which motion explains the interface |

Generated from rules/motion/ by scripts/gen-area-docs.mjs. Edit the rules or docs/areas/notes/motion.md, then run node scripts/gen-area-docs.mjs.
