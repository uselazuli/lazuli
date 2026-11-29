---
name: lazuli-content-voice
description: Use when defining or reviewing how a product speaks, such as its brand voice and tone of voice, words to use and avoid, tone by moment in errors, empty states and success, plain language for the audience, and copy only this product could have instead of generic sentences that sound like any company.
---

# Voice

A voice is declared as three traits, kept in `## Voice` of `LAZULI.md`, and every line of copy can be held against it. Voice rules are CV1 to CV6 (`../lazuli/rules/content/voice.yaml`), the swap test is CR12 and the claims check is CR13 (`review.yaml`) in the same folder, after install (in a kit checkout: `rules/content/`). `## Voice` is prose that the CLI does not parse: no measure reads it.

Do not use when:
- the question is a button label, an error message or one name per thing: use `lazuli-content-interface-writing`;
- the question is the look of the type: use the typography skills.

## Define
1. Read `## Audience`, `## Language` and `## Idea` in `LAZULI.md`. The voice comes from the audience and the idea, not from a mood word.
2. Director mode: propose three voices and wait for the choice. Write each as three "this, not that" traits ("direct, not curt"), and rewrite the same three lines in each voice: the main heading, the main button and one error message. Delegate mode: pick one voice and say why in plain words, without design terms.
3. Write the choice under `## Voice` as the three traits, the words to use and the words to avoid (CV1, CV3). Log it under a text of its own:
   `lazuli record-decision --decision "Voice: <the three traits, this not that>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "CV1 followed" --measure "<not measured, judged by the swap test>"`

## Write
1. Move the tone with the moment and keep the voice: an error is calmer than a welcome, and neither drops a trait (CV4).
2. Use the audience's own words and a plain register (CV5). Prefer a specific fact to a superlative (CV6): "Open until 22:00" over "the best service".
3. Write the copy with the voice before layout is final, so the layout is built around real words.
4. The terms list and the labels are the work of `lazuli-content-interface-writing`; the voice decides how they sound.

## Review
1. A fresh agent that did not write the copy runs the swap test (CR12, CV2) on the main heading, the first paragraph and the main button: it replaces the product name with a competitor's and lists in words which lines still hold, which could belong to any company. Give it the capture and the page text, never the goals or the voice.
2. Quote its answer in words. A line that still holds with a competitor's name is rewritten around a fact only this product has, or kept through `break-a-rule` and `review-design`. A kept break is logged with `record-decision` under its own text.
3. Without subagents, ask the person or a separate session that has not seen the work. If neither is possible, say the swap test was not run.
4. Hold the copy against `## Voice` in words: which trait each line shows, which it ignores, which avoided word appears.
5. On a page with sales copy, walk CR13 while writing and have the reviewer walk it again: one line per claim (a number, a discount, a scarcity or deadline line, a health, income or result claim) with where its source is shown on the page, or "no source on the page". A discount is checked against the page's own prices, and a countdown or "few left" line must be true for every visitor, never generated. In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not.
6. When CR14 names large images shown recolored (a filter or a blend mode), ask for each whether it is proof: a customer, a result, the product as received. Proof stays close to the original, or the treatment is declared with `break-a-rule` and kept only after `review-design`.

## Closing checklist
- Three "this, not that" traits in `## Voice`, chosen by the person in director mode, with a reason in delegate mode.
- The decision logged; the swap test run by an agent that did not write the copy.
- Tone by moment and the audience's words checked in words.

## What never to say
Never say the copy has a voice, is clear, fits the audience or is on brand because of a measure. No measure reads voice: `check-design` never says it, and only a reviewer's words do.
