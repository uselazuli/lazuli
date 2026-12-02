# components

Start a page section from one of Lazuli's own pieces instead of from a blank file, and carry it through the same checks as any other work.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run captures and checks one at a time, never in parallel.

## When a piece, when a library
A piece exists where a design decision lives: what leads the first view (`hero`), what proves a claim (`proof`), what is offered and at what price (`offer`), what is asked next (`cta`), one person's words (`testimonial`), how work is shown (`gallery`). Use a piece for those sections of a page.

Generic interface parts (form fields, dialogs, menus, tabs, tables) hold no decision of this kind. They come from an external library, not from a piece, and not from scratch.

## Mode
Read `## Mode` in `LAZULI.md`.
- `director`: propose the piece, and any variant, and wait for the person's answer before running `lazuli add`.
- `delegate`: choose, say why in plain language, and keep going. A break variant is applied only as the Variants section says.

## Steps
1. **Read `LAZULI.md`.** `## Brand` must hold the ink, paper and action colors and a font, because `add` resolves every token from it and stops with exit 2 naming the line to write when one is missing. It writes no neutral fallback. A font line takes an optional role: `- Font: Satoshi (display)`, `- Font: Inter (text)`. A single font line serves both. The section you build needs a goal with a `Target:` (run `set-goals` first when there is none), or `check-design` cannot match a break to the page.
2. **List the pieces.** Run `lazuli add --list` (`--json` for a machine reading, which also shows each variant's `measured_by`). Each piece prints its effect, the rules it is measured against and its variants.
3. **Let the references lean the choice.** When `## References` has entries, read the `Take` and `Avoid` lines of each before you propose a piece or a variant. They steer which variant to propose and which defaults to lean toward (for example a reference with a large scale contrast leans toward `hero-bleed`). The Brand tokens still win over a reference palette, and a conflict is said in words. When `## References` is empty, skip this step; to gather references first, follow `procedures/references.md`.
4. **Propose the piece for the goal.** Say which piece serves the goal of the section and why, in terms of the effect it aims for. That effect is a hypothesis: say what the piece aims for and never that it achieves it. Director mode waits for the choice.
5. **Map the colors when the names differ.** `add` reads a color by its Brand name (`action`, `ink`, `paper`, `accent`). When the Brand names its colors otherwise, run with `--map action=lapis,ink=graphite`. In director mode propose the mapping first. A `--map` that names a color not in `## Brand` exits 2.
6. **Add the piece.**
   - Project with files: `lazuli add <piece> --into <folder>` writes `<folder>/lazuli/tokens.css` and `<folder>/lazuli/<piece>.css` and prints the markup to paste. Link both stylesheets from the page.
   - Single-file page: `lazuli add <piece> --inline` prints one self-contained `<section>` with its own `<style>`. Paste it as it is.
   When `## Brand` holds dark colors (`- Color: paper dark #111318`), the piece follows the visitor's light or dark setting. On a site that is light only, `<html data-theme="light">` pins the pieces to light.
   The markup comes alone on stdout, with `{{slot}}` markers. The list of slots to fill, the data-primary reminder and, for a variant, the `record-break` command come on stderr, so they are never pasted into the page. `add` never writes copy. A file whose content was edited by hand since `add` wrote it is refused: do not use `--force` to get past that unless the person asked for the file to be replaced.
7. **Fill every slot with real copy.** Write the words with the voice of `## Voice` under `lazuli-content-voice`, for this client and this page. Placeholder text is never left in, and no `{{` marker may remain in the page. Mark the one main action of the section with `data-primary`.
8. **Work as in `create`.** Then follow steps 6 to 9 of `procedures/create.md`: log each decision with `record-decision`, run `check-design` at 1440, 768 and 390, review with `procedures/review-design.md` and `check-goals`, and deliver with explain-decisions. The piece is a starting structure you may change. Once you change it, it is the project's code, and the note at the top of the file says so.

## Variants
A variant breaks one rule on purpose. It goes through break-a-rule (the section of `SKILL.md`): the rule, the declared effect and the planned check come from the variant's manifest, and `add --variant` prints the `record-break` command with those filled in.

- **Director:** propose the variant with its rule, its declared effect and its planned check, and wait for the person. Run `lazuli add <piece> --variant <id>` only after they agree.
- **Delegate:** you may apply a variant on your own, in this order.
  1. Read the variant's `measured_by` (`lazuli add --list --json`). When it is empty, there is no measured check: the variant is proposed, never applied alone, even in delegate mode.
  2. Run `lazuli check-design <target> --width 1440,768,390` before the variant, to know the fails and hints the page already has.
  3. Run `lazuli add <piece> --variant <id>` with the same `--into` or `--inline`. The variant CSS is appended to the piece's file and its markup, when it has any, replaces the default markup.
  4. Run the `record-break` command that `add` printed, with `<goal>` replaced by the goal name. It is printed in single quotes, so a goal name that holds a single quote breaks the command: write the goal name without one. The command carries `--status trying`.
  5. Run the measured check: `lazuli check-design <target> --width 1440,768,390` with no `--area` filter, because one measured rule (CR14) reads images only when the accessibility area runs too. The check passes when every rule in `measured_by` comes back at level `break`, or at level `declared` when the variant breaks a move that rule reads through `declared_by` (`hero-bleed` breaks UC1, and CR7 and CR8 read that bleed), and the variant adds no new fail. A hint from a rule that shares the measure of the broken rule may show beside the break (PA11 with RV9): it is not a new fail.
  6. When the check does not pass, revert both halves. Run `lazuli add <piece>` with the same `--into` or `--inline` (an unchanged file is replaced by the default CSS), paste the default markup it prints back over the variant's markup on the page, then run `lazuli record-break --rule <id> --piece '<goal>' --status reverted`. Pasting the markup matters: the variant's classes would otherwise stay on the page with their CSS gone. Say what the check read.
  7. When it passes, the break stays `trying`. It becomes `kept` only through review-design. List every `trying` break at the end of your answer for the owner to review.

`hero-bleed` sets `overflow-x: clip` on the page root. That hides sideways overflow elsewhere on the page too, so look at the rest of the page at 390 px before you rely on it.

## What never to say
Never say the piece produced its effect. Say which piece you added, which variant if any, and what `check-design` and the review each read.
