# remember-this

Turn a correction from the person into a rule this project checks from now on, with a condition and a test. The rule lives in `.lazuli/rules/learned.yaml` and is never a norm.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`).

## Steps
1. **Write the three parts of the correction.**
   - Condition: where it applies. When it is visual, give it as a CSS selector (for example `.hero h1`, `button.primary`).
   - Rule: what to do or avoid there, in one sentence.
   - Test: how to tell, as a property and a limit the page can be measured against, or as a check a reviewer can make from a capture.
   If the person's words leave one of the three open, ask for all that is open in one batch.
2. **Find the next free id.** Run `lazuli list-rules --area project`. Take `LR<n>` with the next number after the highest one listed (`LR1` when it says there are no learned rules yet).
3. **Write the rule** to `.lazuli/rules/learned.yaml` (create the file, or append a new item to its list; never rewrite another rule). Every field below is required:
   ```
   - id: LR<n>
     name: <short name, at most 60 characters>
     area: project
     origin: project
     moment: review
     skill: lazuli
     rule: <the rule, with its condition>
     why: <why the person wants it, in their words if you can>
     source: 'Correction by the person on <date>: "<their words>"'
     when_to_break: <when an exception is fine>
     break_effect: <the effect a break would give>
     test: <how to check it>
     example: <a page that follows it>
     counterexample: <a page that breaks it>
   ```
   Write `source` as a YAML single-quoted string and double any apostrophe in the person's words (`don''t`), or the whole file stops parsing.
   `moment` is `create`, `review`, `adapt`, `signal` or `check`; use `review` unless the rule is about a choice made before the page exists.
   - When the property can be measured, add `measure: style.value` and a `threshold` with the `selector`, the CSS `property`, and a limit: `min` and/or `max` (numbers) or `forbid` (a list of values). Example: `threshold: { selector: ".hero h1", property: "font-size", min: 40 }`.
   - When it cannot be measured, leave `measure` out. The `test` text is what the reviewer checks.
4. **Validate.** Run `lazuli list-rules --area project`. It must exit 0 and show the new rule, with no "Learned rules problems" block. A problem names the field to fix.
5. **Prove it on the page.** Run `lazuli check-design <target> --area project` on the corrected page: the LR finding passes. When the version before the correction still exists (a copy, a git checkout), run it on that too: the LR finding fails. A rule that cannot fail on the old version is not testing the correction, so fix the threshold. A note saying no visible element matches the selector means the condition did not hit the page: fix the selector. A rule with no `measure` is not measured by `check-design`; say that it is checked by the reviewer.
6. **Record it.** Add one line under `## Learned rules` in `LAZULI.md`: `- LR<n>: <name> (.lazuli/rules/learned.yaml)`.
7. **Tell the person** the id, the condition, whether it is measured or reviewed, and what the two runs showed.

## What never to say
Never say the rule is proven right. It records one correction and checks that the page follows it.
