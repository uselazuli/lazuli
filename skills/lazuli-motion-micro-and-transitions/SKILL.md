---
name: lazuli-motion-micro-and-transitions
description: Use when designing or reviewing animation and microinteractions ("the hover feels sluggish", "make the entrances less samey", "does this respect reduced motion?"), such as hover, press and focus feedback, entrances, page and scroll transitions, durations and easing curves, layout jumps, flashing or moving content, and reduced motion.
---

# Motion: microinteractions and transitions

Motion answers something the person did, tells where things came from and went, and stops when the person asks for less. The rules are MI1 to MI6 (`../lazuli/rules/motion/micro.yaml`), MT1 to MT7 (`transitions.yaml`) and the recorded checks MR1 to MR13 (`review.yaml`) in the same folder, after install (in a kit checkout: `rules/motion/`). The cutoffs of MR1 to MR11 are hypotheses with ids H1 to H11 in `HYPOTHESES.md`, so those findings are hints. MR12 and MR13 are WCAG 2.2 norms.

Do not use when:
- the question is the look of a control's states at rest: use `lazuli-ui-states-and-system`;
- the question is fonts or color: use the matching area skill.

## Create
1. For each thing that moves, write in one line what it answers or shows (MI1, MT1). Motion that answers nothing is cut. Log it under a text of its own:
   `lazuli record-decision --decision "Motion answers: <what each movement answers or shows>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "MI1 followed" --measure "<not measured, judged in the filmstrip>"`
2. Declare the motion tokens once, as CSS custom properties for a few durations and curves, and use only those names (MI5). Log them:
   `lazuli record-decision --decision "Motion tokens: <the names, their values and what each is for>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "MI5 followed" --measure "<check-design motion.micro-duration and motion.transition-duration>"`
3. Choose each entrance by the role of what enters (a heading, a figure, a list, a message), not one fade for all (MT2). Keep a stagger short, since its last item carries the whole delay (MT4). Log it:
   `lazuli record-decision --decision "Entrances by role: <role, movement and curve for each>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "MT2 followed" --measure "<check-design motion.sameness>"`
4. Animate `transform` and `opacity` (MI4), ease what moves and reserve the space of what arrives late (MT3, MT5).
5. Write a reduced-motion version for every moving part: with `prefers-reduced-motion: reduce` it stops moving and every state still shows (MT6, MI3). Log it:
   `lazuli record-decision --decision "Reduced motion: <what each moving part does instead>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "MT6 followed" --measure "<check-design motion.reduced>"`
6. Run `check-design <target> --area motion`. The post-edit hook does not record motion (each recording takes seconds), so this run is yours to make after motion work.

The same decision text on the same piece replaces the earlier entry, so each line above has its own text.

## Review
1. Measure: `check-design <target> --area motion`. Quote MR1 to MR10 with their hypothesis ids and these limits: motion is recorded at the first width of the run only, on this machine; only the first view is read, so a flash or a ticker lower down the page, or shown only after a scroll, is not seen, and a pass on MR12 or MR13 covers the first view only; durations come from the page's own animations, so motion driven by script is seen from frames only, with no duration; each timing is judged within a small tolerance, named in the report; and an iframe from another host on a local page is not filtered by the recorder's request blocking, so a hover over a control it covers can reach that frame.
2. On a page that is not local the recorder only loads, hovers, focuses and scrolls. It never clicks, types, selects or submits there. Clicks on disclosure controls happen only on a local page.
3. Open `filmstrip.png`, written under `.lazuli/motion` in a folder named for the target (the report prints its path as `Frames for review:`): one row for the load window and one for each step that changed the screen. Judge MR11 as a reviewer, in words: what each movement explains and whether it belongs to the brand. Name the movements. The CLI never calls motion smooth, delightful or on brand, and neither do you from a clean report.
4. MR12 (flashing) and MR13 (moving content with no way to pause) are norms. A fail blocks delivery and a break never waives it: fix it, for example with a visible pause control reachable before the moving content. MR13 passes with a note when a control named with a pause word exists: whether it really pauses that content is not read, so check it. When flashes over the limit involve movement, the report gives a hint to check the frames by eye, never a verdict: look at the filmstrip and say what you saw.
5. A hint judged false is noted with its evidence, not silenced by changing the page. Hints never block.
6. A kept break goes through `break-a-rule` and is kept only after `review-design`, and for that review open the filmstrip path that the motion report prints (`Frames for review: <path>`) and attach that file to the review, since the capture does not carry it.

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| motion.micro-duration | MR1 | a hover, focus or click animation outlasts the cutoff (H1) |
| motion.transition-duration | MR2 | an entrance or transition, stagger included, outlasts the cutoff (H2) |
| motion.easing, motion.properties | MR3, MR4 | a finite move runs at constant speed, or a layout property is animated |
| motion.sameness | MR5 | every entrance is one animation |
| motion.long-frames, motion.layout-shift, motion.settle | MR6 to MR8 | frozen frames, a page that jumps, a screen that keeps changing |
| motion.banding | MR9 | a gradient shows flat bands |
| motion.reduced | MR10 | something still moves with reduced motion asked for |
| motion.flashes, motion.moving | MR12, MR13 | norms: flashing, or moving content with no pause control |

## What never to say
Never say the motion is smooth, feels good, is on brand or that an effect was achieved. The report lists what was recorded and the reviewer judges the rest.
