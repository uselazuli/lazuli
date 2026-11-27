---
name: lazuli-typography-choose-and-pair
description: Use when type must be chosen or paired before a page exists ("which fonts should this site use", "pick a heading and body font", "type scale for a new brand", "give this product a typographic voice").
---

# Choosing and pairing type

Type is a decision about the effect on people, made before the form. Letterforms carry a voice before the words are read. This skill goes from intent to a small, defensible type system. The rules (TC1 to TC5) are in `../lazuli/rules/typography/create.yaml` after install (in a kit checkout: `rules/typography/create.yaml`). The numeric limits are hypotheses, listed in `../lazuli/rules/typography/HYPOTHESES.md`: hints, never verdicts.

Do not use when:
- a page already renders and its type needs judging: use `lazuli-typography-screen-review`;
- the question is about color: use the color skills.

## Procedure
1. Read `LAZULI.md` (`## Brand`, `## Audience`, `## Language`, `## Goals`). Without a goal, run `set-goals` first (TC1).
2. Write the voice in three adjectives and one sentence about what the reader should feel in the first second. Find the idea before the form: what would this voice look like if it were printed, carved or spoken?
3. Name two or three real alternatives, each with the voice it carries and what it gives up. Choose one. Say why the others lose, in one line each (TC1).
4. Pair by contrast of structure, with one family leading and one supporting. Name the difference you are using. If you cannot name it, drop the second family (TC4).
5. Count the families and give each a job. Add weights before adding families (TC2).
6. Build the scale: pick the base size for the real device and distance, then the steps, each with one role and clearly different from its neighbor (TC5, TC3).
7. Check the language: the candidate fonts must cover the accents of the project language (TA2).
8. Hand over the system (families, sizes, weights, roles) and the one move that gives the page character (see below).

## One award-level move
A system with no point of view is a template. Take one move from a rule's `break_effect` and commit to it. Examples: a display size so large and tight that the headline becomes the image (breaks TR2 for impact); a single family used alone, with weight as the only contrast (breaks TC4); one family in two voices, such as a serif at text size and the same serif in a loud cut for titles. State the effect you want, then check it on the render with `lazuli-typography-screen-review`.

## When to break each rule
| Rule | Break it when | Effect |
|---|---|---|
| TC1 | the brand already owns its type | trust through continuity |
| TC2 | the piece is a specimen or a collage | a gallery of voices |
| TC3 | a dense tool, or a one-size page | calm, exact uniformity |
| TC4 | one superfamily, or one family alone | one coherent voice |
| TC5 | captions and legal text, or a hero lead | the size sets the rank of the message |
Log a deliberate break with the `break-a-rule` procedure of the `lazuli` skill.

## Expected output
```
Voice: exact, calm, a little old-fashioned (a notary office)
Alternatives: sturdy text serif (gives up modern) | neutral grotesque (gives up warmth) | slab (too loud)
Choice: serif for titles and text, mono for fees. Reason: TC1, contrast of structure with the mono (TC4).
Scale: 16, 20, 28, 44 px, one role each (TC3). Families: 2 (TC2). Accents covered (TA2).
Move: a 64 px title at line height 1 that carries the page; check with the review skill.
```

## Common errors
- Choosing from a list of favorites, then inventing a reason (TC1).
- Two grotesques that differ by a hair (TC4).
- A scale of 15, 16, 17 and 18 px (TC3).
- Picking the font in a mock and never rendering real Portuguese words (TA2).
