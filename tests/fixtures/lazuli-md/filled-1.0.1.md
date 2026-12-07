# LAZULI.md

This file is the project memory for Lazuli. Your agent reads it before design work and writes to it.

## Product

A booking site for a small physiotherapy clinic.

## Audience

Adults 30 to 65 in Brazil, mostly on a phone, booking between other tasks.

## Brand

Calm, plain, local.

<!-- Brand tokens: one bullet each, as many as the brand has. Every color, font and symbol of a derived piece is read from these lines.
- Color: ink #1a1a1a
- Font: Inter
- Symbol: brand/symbol.svg
- Symbol: brand/symbol-small.svg (up to 32 px)
A color is a name and a hex. One Symbol line is the main symbol; a simplified version for small sizes says up to how many pixels it serves. -->

- Color: ink #1a1a1a
- Color: sea #23399A
- Font: Inter

## Platform and constraints

Web. WCAG 2.2 AA.

## Language

Portuguese (Brazil).

## Voice

Warm, not cute. Direct, not curt. Calm, not slow.

## Mode

director

<!-- director: you decide, the kit asks before it changes anything. delegate: the kit decides and explains. Write one of the two words on the line above. -->

## Idea

The wave of the clinic's sea logo becomes the line that guides each page.

## Goals

One entry per screen or piece: what it must make people understand, feel and do.

<!-- Do: is written as a task a person can try on that page (for example book a first visit). The simulated task walks it. -->

- Piece: Home
  - Target: ./index.html
  - Understand: the clinic treats back pain
  - Feel: calm
  - Do: book a first visit
  - Rhythm: breathe, steady, climax, breathe
- Piece: Open Graph
  - Target: ./og.html
  - Understand: the clinic name
  - Feel: calm
  - Do: open the site
  - Size: 1200x630

## Breaks

A log of rules broken on purpose, one entry each. Copy the format below outside the comment.

<!--
- Rule: (rule id, for example PA4)
  - Piece: (name of the piece, as in Goals)
  - Effect: (the effect you intend)
  - Check: (the check planned for the effect when the break is logged: a measurement, a separate reviewer or a test with people)
  - Status: (trying, kept or reverted)
-->

- Rule: PA11
  - Piece: Home
  - Effect: a dark sea band on top anchors the page
  - Check: check-design on ./index.html and a separate reviewer
  - Status: trying

## Decisions

Design decisions that follow or break a rule, one entry each. Copy the format below outside the comment.

<!--
- Decision: (what you decided, in a few words)
  - Piece: (name of the piece, as in Goals)
  - Goal: (the goal it serves)
  - Rule: (rule id and followed, broken or accepted, for example PA4 followed; accepted is a hint left open on purpose, its reason in the decision; none when the decision is tied to no rule)
  - Measure: (what you measured)
-->

- Decision: Grid: twelve columns, the wave crosses them
  - Piece: Home
  - Goal: calm
  - Rule: UG1 followed
  - Measure: the options sheet

## Learned rules

Rules this project discovered by itself, with the evidence that supports them.
