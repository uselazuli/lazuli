---
name: lazuli-content-interface-writing
description: Use when writing or reviewing the words of an interface, such as button and link labels that only say Submit or OK, headings, form labels, the wording of error messages that only say Invalid and of empty states, one consistent name or term per thing across screens, and checking that layouts survive longer translated text, long Portuguese text, empty lists, one item and hundreds of items.
---

# Interface writing

The words of the interface say what happens, what went wrong and what a thing is called, and they keep working when they grow. Writing rules are CW1 to CW8 (`../lazuli/rules/content/writing.yaml`), review rules CR1 to CR13 (`review.yaml`) in the same folder, after install (in a kit checkout: `rules/content/`). The cutoffs and phrase lists of CR1 to CR11 are hypotheses with ids in `HYPOTHESES.md`, so those findings are hints. CW6 is WCAG 2.4.6, a norm.

Do not use when:
- the question is how the product sounds (voice, tone, words to avoid): use `lazuli-content-voice`;
- the question is where an error message sits and how it is tied to its field: use `lazuli-ux-flows-and-forms`;
- the question is a link name alone or a page title: use `lazuli-accessibility-check`;
- the question is a state of a component rather than its words: use `lazuli-ui-states-and-system`.

## Write
1. Read `## Audience`, `## Language` and `## Voice` in `LAZULI.md` first. Write in the audience's words, in its language.
2. Each button names its outcome: "Send message", never "Submit" or "OK" (CW1). A label leads with the verb and the object and stays short (CW3).
3. One name per thing. Keep a short terms list in `DESIGN.md` and reuse it on every screen (CW2). Log it under a text of its own:
   `lazuli record-decision --decision "Terms: <each thing and the one name it keeps>" --piece "<goal piece>" --goal "<the goal it serves>" --rule "CW2 followed" --measure "<check-design with --site, CR5 and CR6>"`
4. An error message says what went wrong, where, and how to fix it (CW4). Use one capitalization style for every control (CW5).
5. Headings and labels describe their topic or purpose (CW6). This is a norm: never waived by a break.
6. Design for growth and for zero, one and hundreds of items (CW7, CW8): leave room, let boxes grow, and write what an empty list says.

The same decision text on the same piece replaces the earlier entry, so each line you log has its own text.

## Check
1. Run `check-design <target> --area content` at the widths of the project. Copy the words of CR1 to CR4 with their limits: only buttons and messages already on the page are read, the phrase lists are our claim, each a hypothesis, and meaning is never judged.
2. CR5 and CR6 compare screens and run only with two or more screens: add `--site`, or give every screen as a target. On one screen they do not run, and the report says so.
3. CR7 to CR11 open a script-free copy of the page (nothing runs, and nothing but styles, fonts and images is requested, on any host) and report only what the case adds over the untouched copy. Quote their limits: text the walk does not keep is never tested, inline elements moved inside one block are not compared for overlap, text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest of CR7 and CR8, line boxes are clamped to their line-height for overlap, a visible layer behind the text or an absolutely positioned label taking long text can form pairs, and the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans can still be read as one). A slow page may leave the list cases unchecked, with a note.
4. Judge in words what no measure reads: whether a label's outcome is true, whether an error's fix is useful (CW4), the heading words (CW6) and what an empty list says (CW8).
5. A hint judged false is noted with its evidence. Do not rewrite the page to silence a hint. Hints never block.
6. A kept break goes through `break-a-rule` and is kept only after `review-design`. When the content area ran, the reviewer also runs the swap test (CR12, see `lazuli-content-voice`).
7. Run it yourself after writing copy, because the hook does not run content (the extreme cases are too long for it).

## Reading the report
| Measure | Rule | A finding means |
|---|---|---|
| content.generic-labels | CR1 | a button is named only by a word that names no outcome |
| content.label-length | CR2 | a button name uses more words than the cutoff |
| content.label-case | CR3 | buttons mix capitalization styles |
| content.errors | CR4 | a message is generic, a code alone, or does not name its field |
| terms.same-target, terms.spelling | CR5, CR6 | needs two or more screens: a destination has two names, a term two spellings |
| extreme.growth, extreme.long-text, extreme.empty, extreme.one, extreme.many | CR7 to CR11 | longer, Portuguese, empty, one or hundreds of items add a break |

## Closing checklist
- Audience, language and voice read; the terms list written and logged.
- CR1 to CR11 quoted with limits; CR5 and CR6 run with two or more screens.
- Meaning, heading words and empty states judged in words.
- Nothing claimed about clarity: the measures describe the page only.

## What never to say
Never say the copy is clear, on brand or has a voice because the report is clean. The report lists labels, messages, names and layout breaks, and a reviewer judges the rest.
