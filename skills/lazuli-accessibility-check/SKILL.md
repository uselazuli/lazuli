---
name: lazuli-accessibility-check
description: Use when a page, mock or component exists and needs checking against WCAG 2.2 ("is this accessible", "can keyboard users reach everything", "check this page against WCAG", "buttons without names", "focus indicator", "tap targets too small", "screen reader"), alongside the work of any other area.
---

# Accessibility check on a finished screen

Accessibility is not a phase. This skill runs next to every other area: color, type and layout decisions all land on a page that people use with keyboards, screen readers, zoom and small screens. The rules are AP1 to AP6 (`../lazuli/rules/accessibility/perceivable.yaml`), AO1 to AO4 (`../lazuli/rules/accessibility/operable.yaml`), AU1, AU2 (`../lazuli/rules/accessibility/understandable.yaml`) and AR1 (`../lazuli/rules/accessibility/robust.yaml`) after install (in a kit checkout: `rules/accessibility/perceivable.yaml` and its siblings). The WCAG 2.2 rules are norms, which means a published standard that is met or not met and cannot be traded away: each cites its success criterion and level. Only AP4 (a W3C technique), AP5 (WCAG 1.4.10 read at every checked width, our claim), AP6 (hypothesis H2) and AU2 (a phrase list, `HYPOTHESES.md` H1) are hints.

Do not use when:
- the question is only text contrast: that is `lazuli-color-screen-review` (rule RV2), not repeated here;
- the page does not exist yet and the question is about choosing fonts or colors: use the matching area skill, then come back here.

## Procedure
1. Render and measure: `check-design <target> --area accessibility --width 1440,390`. Without a render, nothing is checked.
2. Read the fails first. A norm fail stays a fail: a declared break never waives it (`break-a-rule` does not apply to a norm). Say which criteria failed by number.
3. Read the hints (AP4, AP5, AP6, AU2) and decide for each whether it is a real problem or has context that answers it.
4. Fix, then measure again. The job is done only when the second measurement shows the fails gone.
5. Do the part the measurer cannot do (below), or say clearly that it was not done.

## What to vary and what not
A norm is met or it is not. What a designer can vary is how it is met: the look of the focus ring (AO1), a larger hit area through padding or more space around small targets (AO3), growing boxes instead of fixed heights (AP3), a stacked layout at 320 px (AP2), where a control's name comes from (AR1). Do not invent a break to excuse a fail.

## What the measurer cannot check
Give these to the agent or a person, and list them in the answer as not checked:
- the whole screen reader flow: reading order, whether alternatives and link texts are good words, live announcements;
- keyboard use beyond the first Tab stops: menus, dialogs, custom widgets, traps further in, shortcuts;
- flashes and moving content: run `check-design <target> --area motion` (norms MR12 and MR13 in the motion skill), which records them at the first width only and reads the first view only (content lower down the page, or shown only after a scroll, is not read);
- captions and transcripts for audio and video;
- cognitive load: plain wording, clear errors, predictable behavior;
- the width and height rules not measured (the 256 px height case of reflow, zoom to 200 percent) and exemptions that need judgment (Equivalent and Essential in AO3).

## Reading the report
| Measure | Rule | A fail or hint means | Fix |
|---|---|---|---|
| a11y.names | AR1 | a control has no accessible name | add a text label or aria-label |
| a11y.alt | AP1 | a content image has no text alternative | add alt text, or alt="" if purely decorative |
| a11y.reflow | AP2 | the page scrolls sideways at 320 px | stack the layout in one column |
| a11y.text-spacing | AP3 | text is cut off with the spacing override | let boxes grow, no fixed heights |
| layout.sideways | AP5 | the page scrolls sideways at a checked width (hint) | find the block wider than the viewport |
| a11y.decorative-images | AP6 | every large image is alt="" (hint) | give each image that carries content a text alternative |
| a11y.headings | AP4 | no h1 or a skipped level (hint) | one h1, then h2, h3 in order |
| a11y.focus-visible | AO1 | focus shows no change | add a visible outline on focus |
| a11y.focus-obscured | AO2 | focus is entirely covered | add scroll-padding-top equal to the sticky bar height |
| a11y.target-size | AO3 | a target under 24 by 24 px with no space around | pad it to 24 px or add space around |
| a11y.title | AO4 | empty page title | write a short title that names the page |
| a11y.lang | AU1 | no lang on the html element | set lang, for example pt-BR |
| a11y.generic-links | AU2 | a link named only by a generic phrase (hint) | name the link by where it goes |

Never write that a page "is accessible" or "passes WCAG". Write which criteria were checked, which failed, and which were not checked.

## Delegate mode
When the person is not technical, describe each problem in plain words ("this button has no name, so a screen reader says only 'button'"), fix it, and end with one list: what was checked, what was fixed, what still needs a person.

## Expected output
```
Checked with check-design (1440 and 390): criteria 1.1.1, 1.4.10, 1.4.12, 2.4.2, 2.4.7, 2.4.11, 2.5.8, 3.1.1, 4.1.2.
AR1 (4.1.2): 2 icon buttons without a name. Fix: aria-label.
AO3 (2.5.8): close and open icons 16 by 16 px, no space. Fix: 24 px hit area.
Not checked: screen reader flow, keyboard use beyond the first stops, captions.
After the fix: measured again? yes, 0 fails.
```

## Common errors
- Saying the page is accessible because the report is clean.
- Excusing a norm fail with a break.
- Fixing contrast here instead of in the color rules (RV2).
- Testing only 1440 and not the phone width.
