---
name: lazuli-color-palette-by-intent
description: Use when choosing or proposing colors from scratch for a brand, landing page, product or interface from an intent, emotion or positioning ("make it feel trustworthy", "it must look premium", "something fun for kids"), or when a brief asks for a palette and only brings adjectives; it builds the palette from the effect it should have on people.
---

# Palette by intent

A color alone has no fixed effect. The effect comes from the chord: the main color plus the two or three that appear with it. The same color turns positive or negative with its company. This skill turns an intent into a chord, an area split and usage rules, then measures the palette on a render and leaves the effect to a separate reviewer or a test with people.

The rules live in `../lazuli/rules/color/create.yaml` after install (in a kit checkout: `rules/color/create.yaml`) (ids PA1 to PA11). Each one carries its hypothesis, its test, and when it may be broken on purpose. Read the rule text there, do not work from memory.

Do not use when:
- the screen already exists and the question is "is it good?": use `lazuli-color-screen-review`;
- the question is whether it works for a country, sector or age: choose here, then run `lazuli-color-context-and-culture`;
- the subject is error, alert, success, charts or component states: use `lazuli-color-states-and-signals`.

## Procedure
1. Read `LAZULI.md` (Goals, Audience, Mode). If there are no goals, run `/lazuli set-goals` first.
2. Translate the brief into one main intent and at most two secondary ones, using the names in `references/intent-chords.md`. If the brief has five adjectives, ask which wins when two fight. When two intents pull apart, the main one sets the chord and the secondary one sets the treatment (area, purity, finish; PA4, PA7, PA9).
3. Build the chord from the table: what leads, what accompanies, what to avoid. Cross every pair against the opposites list (PA3) and the accidental combinations (PA1, PA2).
4. Pick one temperature for the whole palette (PA5), then split area: one small pure color, the rest broken (PA4).
5. Write the palette as roles, not a hex list: background, surface, text, action accent, brand accent, metal or detail. Each role has a hex, ordered by area.
6. Declare the intended effect for each piece, then check it on a render with `check-design` (see the `lazuli` skill). Without a render, label the palette "unverified" and do not claim contrast ratios.
7. If the audience is not German or European, run `lazuli-color-context-and-culture` before closing.

A client color that fights the table stays, with a changed role: name the reading it risks, shrink it to text, detail or small accent, and show the alternative beside it.

## Breaking a rule
Every PA rule has `when_to_break` and `break_effect`. To break one, follow the break log procedure in the `lazuli` skill: name the rule id, state the intended effect, say how it will be checked, and log it in `## Breaks`.

## Rule index
| Ids | Theme |
|---|---|
| PA1, PA2, PA3 | the chord, black beside color, psychological opposites |
| PA4, PA5, PA6 | area split, one temperature, purity |
| PA7, PA9 | metal as a detail, elegance by renunciation |
| PA8, PA10 | cliche against surprise, how fast a color dates |
| PA11 | warm advances, cool recedes, light above heavy |

## Expected output
```
Intent: trust (main), modern (secondary)
Chord: blue leads; white and silver accompany; avoid brown and flat orange
Temperature: cool
Roles by area: background | surface | text | detail | action (smallest area, pure)
Opposites (PA3): none | Black (PA2): graphite in text only
Verified on a render: yes/no (which test, which result)
```

## Common errors
- Handing over five hex values with no role or area. Without proportion there is a swatch, not a chord.
- Completing the "emotion" color with a trendy one and creating an opposite pair.
- Using black as the neutral companion on a cheerful brand (PA2).
- Treating the result as universal. The research behind it asked people in Germany.
