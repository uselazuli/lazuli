# LAZULI.md

This file is the project memory for Lazuli. Your agent reads it before design work and writes to it.

## Product

What it is and what it does, in one or two sentences.

## Audience

Who uses it, their age range, country, device and context of use. The simulated task walks the main task as this person.

## Brand

Personality in a few words, colors or logos already fixed, references you like or dislike.

<!-- Brand tokens: one bullet each, as many as the brand has. Every color, font and symbol of a derived piece is read from these lines.
- Color: ink #1a1a1a
- Font: Satoshi (display)
- Font: Inter (text)
- Font: JetBrains Mono (code)
- Symbol: brand/symbol.svg
- Symbol: brand/symbol-small.svg (up to 32 px)
A color is a name and a hex; a note after the hex, such as (buttons), is left out. A Font can say (display) for headings, (text) for body copy or (code) for code; one Font with no role serves display and text, and code without a (code) Font is the browser's monospace. A generic family after the name (Inter, sans-serif) says what kind of face it is. One Symbol line is the main symbol; a simplified version for small sizes says up to how many pixels it serves. -->

## Look

<!-- One line per axis, such as "- shape: soft", for shape, depth, type, density, motion, texture and ground; or "- preset: Studio" with axis lines after it that change one axis; "- history: off" keeps this project out of the history. lazuli suggest-look proposes looks far from your other projects. -->

## Platform and constraints

Web, app or print. Fixed fonts, frameworks, accessibility targets, deadlines.

## Language

The language of the interface and the copy.

## Voice

Three traits of how the product speaks, each as "this, not that", with one sample sentence each. Words you always use and words you avoid. How the tone changes in errors, empty states and success.

## Mode

director

<!-- director: you decide, the kit asks before it changes anything. delegate: the kit decides and explains. Write one of the two words on the line above. -->

## Idea

One sentence that links something only this client has to a visual device. Every screen carries it.

## Goals

One entry per screen or piece: what it must make people understand, feel and do.

<!-- Do: is written as a task a person can try on that page (for example book a first visit). The simulated task walks it. -->

<!-- A band that sits side by side on a wide screen and stacks on a narrow one changes the count of sections: add a line Rhythm up to <width>: <beats> under the Rhythm line, read at that width in px and below. The plain Rhythm line is the map above every such width. -->

<!-- For the options stage, one goal can cover a folder: Target: ./options/*.html. A break or decision can add Target: <one file> to apply to that file only. -->

- Piece: (name)
  - Target: (URL or file path of the page, optional)
  - Understand:
  - Feel:
  - Do:
  - Rhythm: (optional: one beat per section, top to bottom, from breathe, steady, accelerate, climax; exactly one climax)
  - Size: (derived pieces only: the canvas in pixels, 1200x630, or square sizes 16, 32, 180, 512)

## Breaks

A log of rules broken on purpose, one entry each. Copy the format below outside the comment.

<!--
- Rule: (rule id, for example PA4)
  - Piece: (name of the piece, as in Goals)
  - Effect: (the effect you intend)
  - Check: (the check planned for the effect when the break is logged: a measurement, a separate reviewer or a test with people)
  - Status: (trying, kept, reverted or superseded)
-->

## Decisions

Design decisions that follow or break a rule, one entry each. Copy the format below outside the comment.

<!--
- Decision: (what you decided, in a few words)
  - Piece: (name of the piece, as in Goals)
  - Goal: (the goal it serves)
  - Rule: (rule id and followed, broken or accepted, for example PA4 followed; accepted is a hint left open on purpose, its reason in the decision; none when the decision is tied to no rule)
  - Measure: (what you measured)
-->

## Libraries

External libraries the project uses or considered, one entry each, written with record-library.

- Library: (name)
  - Source: (link to the library's repository)
  - License: (SPDX id or the license text, read from the repository)
  - Use: (what it does in the project)
  - Status: (proposed, approved, unblocked or removed)
  - Reason: (why, for unblocked libraries: the person's words and the date)

## References

Sites and images the work leans on, one entry each, written with measure-reference: a link and its measurements, never an image.

- Reference: (name)
  - Source: (the site's address, or the path of an image in the moodboard folder)
  - Kind: (site, moodboard or gallery)
  - Take: (what to lean on: palette, type, rhythm, composition, weight)
  - Avoid: (what to stay away from, from the same list)
  - Measured: (the file measure-reference wrote under .lazuli/references)

## Moodboard

(the path of your moodboard folder, absolute or relative to this file; its images are read in place, never copied)

## Learned rules

Rules this project discovered by itself, with the evidence that supports them.
