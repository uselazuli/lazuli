# explain-decisions

Write the memo that explains each decision to the client, and keep `DESIGN.md` true to what was shipped.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`).

## Steps
1. **Gather the evidence.** Run `lazuli draft-memo` (or `lazuli draft-memo <target>` for one page). It writes `.lazuli/decisions-draft.md`, prints the path and lists the gaps. Exit 1 means there are gaps; that is information, not a failure to hide. Read the draft. It already quotes the first look for the capture the latest review used, so do not look the first look up again.
2. **Write `DECISIONS.md`** in the project folder, for the client. One paragraph per decision, in plain language, linking:
   - the goal it serves,
   - the rule followed or broken, named in words (the id in brackets); for a hint left open on purpose, say it was accepted and why; a decision with no rule line is a project-level choice,
   - the measure: a number only when it comes from a `check-design` report or a recorded review, or what the reviewer or first look said (name who said it). A measure that is a plan ("will measure") is a gap, not a result.
   Decisions and breaks are the builder's own log, and the draft labels them "Logged by the builder (not checked by the reviewer)". Keep that difference in the memo: say "we chose" or "we logged" for them, and name the reviewer only for what the reviewer judged. A broken rule is explained by the effect it was meant to cause and the check that was run. Use only what the draft contains. Do not add a reason the records do not hold.
3. **State each gap instead of hiding it.** End the file with a section for what is not backed up: a goal with no decision logged, an effect that is not met, a rule id that does not exist, a break with no check, a rule marked followed that the report fails. Say it as it is ("No check was run for the hero image").
4. **Update `DESIGN.md`** in the project folder, creating it when missing. Write the visual system actually shipped, read from the finished page and its styles, not from the plan: colors (values and roles), type (families, sizes, weights), grid (columns, spacing), and the idea from `## Idea` with where it shows on the page. If `DESIGN.md` already exists, change only the parts that no longer match what shipped.
5. **Offer the result** to the person: the two files, the gaps, and what is still open in `lazuli check-goals`.

## Delegate mode
Plain language, no design terms, and a closing list of every break kept.

## What never to say
Never write that an effect was achieved. Write what was declared, what was measured, and what a reviewer judged from the capture.
