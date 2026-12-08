---
name: lazuli-ui-layout-review
description: Use when a rendered page needs its layout judged as a composition ("does the scroll have rhythm and a climax", "is this layout just the default", "how far is it from a generic template"), checking crossings, empty space and focal point.
---

# Reviewing the composition of a rendered page

A page can pass every check and still look like what any tool would make for the same brief. This skill reads the render as a composition: the first view, the sequence down the scroll and the structure distance from the default. The rules are UR1 to UR8 (`../lazuli/rules/ui/review.yaml`), with UC1 to UC9 and UG1 to UG3 as the choices they review (`compose.yaml`, `grid.yaml` in the same folder), after install (in a kit checkout: `rules/ui/`). Every cutoff is a hypothesis in `HYPOTHESES.md`: the report gives hints, never verdicts.

Do not use when:
- no page exists yet: use `lazuli-ui-composition`;
- the question is contrast, type or accessibility: use the matching area skill.

## Procedure
1. Render and measure: `check-design <target> --area ui --width 1440,768,390`. Without a render the review does not start.
2. Read `layout` in the report: the focal block (UR3), the empty cells of the first view (UR2), blocks that bleed off the page, and elements that cross a section edge. A bleed or a crossing is often a chosen move (UC1, UC3, UC7), so ask which it is before calling it a problem.
3. Read `rhythm`: the sections found, the steps between them (height and density) and where the climax falls (UR4 to UR6). Compare with the `Rhythm:` line of the goal.
4. If the measured sections do not match the page's real sections (a wrapper counted as one, two sections merged), mark them with `data-section` on each real section and measure again. Never judge a rhythm read from the wrong sections.
5. Distance from default (UR7). Have a fresh subagent get only the brief (no kit, no `LAZULI.md`, no conversation) and build a baseline page into `.lazuli/baseline/<piece>.html`. Tell it not to use any Lazuli skill. A host where the kit is installed may still load it, so call the baseline approximate. On a host without subagents, ask the person for a baseline made in a separate session without the kit; with none, report distance from default as not measured. Then run `compare-designs <target> --baseline .lazuli/baseline/<piece>.html --width 1440,390`.
6. Quote the distance as hypothesis H1 with its parts. It is a measurement of structure, not a verdict: a small distance asks "what did this page decide?", a large one asks "is that distance the idea or a mistake?". Say what you looked at yourself.
7. A piece meant for an award: read the jury's published criteria and paraphrase each one in the review (UR8). A piece with none in view skips this.
8. A move pushed past its `excess_when`, or a grid broken on purpose, is declared with `break-a-rule` and kept only after `review-design`; the `broken` decision is logged after that. A normal grid choice is logged with `record-decision` as followed.

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| layout.scale-contrast | UR1 | neither the biggest text nor the biggest block stands out in the first view |
| layout.empty-space | UR2 | empty space is spread evenly, so it reads as leftovers |
| layout.focal-point | UR3 | no block leads the first view; `declared` when move UC9 is declared and the two largest blocks lead the rest at the same cutoff |
| layout.grid | UG2 | every section sits between the same centered edges (judged at 768 px and wider) |
| rhythm.pace | UR4 | sections do not change pace |
| rhythm.map | UR5 | sections do not follow the declared map, or there is none |
| rhythm.climax | UR6 | the largest type is not in the declared climax beat, or far from it |
A hint id like `hypothesis H3, ui` names the cutoff's hypothesis in `HYPOTHESES.md`. Say it is a hint.

## Closing checklist
- Rendered at three widths and measured again after every fix.
- Each hint answered: fixed, or chosen and logged, or a break declared.
- Distance from default measured against a no-kit baseline, or said to be not measured.
- Jury criteria paraphrased when an award is the target.
- Nothing claimed about effect: the measures describe structure only.

## Common errors
- Reading a rhythm from a page whose sections were counted wrong.
- Treating a hint as a failure, or a small distance as proof the page is bad.
- Building the baseline with the kit loaded, then reporting it as clean.
- Logging a broken decision before the break was kept after review.
