---
name: lazuli-color-context-and-culture
description: Use when a chosen palette must work for a specific audience, country, sector, age group, religion or moment ("does this work in Brazil?", "audience 50+", "health, food, bank or government brand", "pink and blue for girl and boy?"), or when someone claims a color "means" something.
---

# Color meaning by context

Color associations are learned, not innate. The data behind them comes from about two thousand people in Germany, aged 14 to 97. Outside Germany, what was measured is a strong hypothesis, not a fact. This skill is a modifier: it runs after a palette exists and decides what stays, what changes and what needs a test with the real audience.

The rules live in `../lazuli/rules/color/adapt.yaml` after install (in a kit checkout: `rules/color/adapt.yaml`) (ids CX1 to CX8). Sector lines are in `references/sectors.md`, the table that rule CX6 checks against.

Do not use when:
- there is no palette yet: start with `lazuli-color-palette-by-intent`;
- the question is legibility, area or contrast: use `lazuli-color-screen-review`;
- the color is a state (error, success, alert): use `lazuli-color-states-and-signals`. Signal conventions are international.

## Procedure
1. Classify each association the palette relies on (CX1): physical basis, international convention, European or German, German idiom. Only the first two travel without a test.
2. Run the sector in `references/sectors.md` (CX6): the chord that usually works and the trap.
3. Run the audience: age (CX4), gender coding (CX5), religion and country (CX2), climate (CX3).
4. Check historical and political load for the destination country (CX7).
5. Check the names that will appear in copy, product or tokens (CX8).
6. For everything still a hypothesis in the target country, propose a short test (starting hypothesis: 5 to 8 people from the audience, a 5 second look at a screenshot; adjust to the project) and an open question ("what kind of company is this?", "what word comes to mind?"). Record the answers before asserting anything.

When someone says "studies prove color X means Y": answer with the origin (the most cited research is spontaneous association among Germans, not proof of effect), do not invent a local meaning in its place, and offer the test in step 6. Never use "color X means Y" as an argument in campaign copy.

For an audience of 50 and older, or a pale cool palette, the legibility risk belongs to `lazuli-color-screen-review` (RV2). Flag it and hand over.

## Rule index
| Ids | Theme |
|---|---|
| CX1 | classify the origin of an association before trusting it |
| CX2, CX3 | mourning, feast and sacred change by culture; climate changes warm and cool |
| CX4, CX5 | age shifts preference; do not code gender by color alone |
| CX6 | sector chord and trap |
| CX7, CX8 | political and historical load; the name changes the perception |

## Breaking a rule
Leaving a sector chord is allowed when the reason is written (see CX6 `when_to_break`). Use the break log procedure in the `lazuli` skill and keep the test from step 6 as the check.

## Expected output
```
Palette: blue, white, silver | Audience: Brazil, 35 to 60, health
CX1: blue = trust (European, strong hypothesis in Brazil; test) | blue = cold (physical, travels)
CX3: hot climate, cold reads as freshness (favorable hypothesis)
CX6 health: expected chord ok; trap = total white (see RV8)
Proposed test (illustrative): a few people, a short look at a screenshot, "what word comes to mind?"
```

## Common errors
- Quoting "red means X" as universal without saying where it comes from.
- Inventing a local meaning. With no source, the answer is "I do not know; test it like this".
- Using the religious or political sense of a color as decoration.
