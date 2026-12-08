# libraries

Choose an external library for an interface part the kit does not hold (a data grid, a rich text editor, a map), read its license before it enters the project, and log the choice.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`).

## Where this starts
`procedures/components.md` comes first. Form fields, dialogs, menus, tabs, tables, a date field and the other parts the kit holds come from its own elements, and the bands of a page from its sections; `lazuli add --list` shows them all. An outside library is for what none of them covers, such as a data grid, a rich text editor or a map, and never replaces an element that does. This procedure picks up there.

## Mode
Read `## Mode` in `LAZULI.md`.
- `director`: propose, then wait for the person's choice before installing anything.
- `delegate`: choose and explain the choice in plain language, then keep going. The agent never chooses a blocked or unknown license in delegate mode, and never unblocks a license on its own: only the person can, in their own words.

## Steps
1. **Read `LAZULI.md`.** Check `lazuli add --list` first: when an element covers the part, use it and stop here. Then read `## Libraries`: a library already `approved` or `unblocked` for the same kind of part is reused before anything new is proposed. Read the goal of the screen, `## Platform and constraints` (the framework and what is already installed) and `## Brand`, because the library must take the Brand tokens.
2. **Search.** When the person connected an MCP server that lists libraries or components (a libraries catalog, a component server), use it. Otherwise search the web and read each library's repository. The kit never depends on any MCP server being present: a search through the web and the repositories is a complete search.
3. **Read each license at its source.** For each candidate, open the license file of its repository (and the `license` field of its `package.json` when it has one) and write down the license as written there. A catalog or a search result is a lead, not the source. Read the class the policy gives it: allowed, warned, blocked or unknown. Run `lazuli record-library` with `--status proposed` for each candidate (step 5 shows the command): it prints the policy warning for a warned license and says when a license is blocked or unknown.
4. **Propose 2 or 3 libraries** suited to the goal of the screen. For each: what it gives for this part, how it takes the Brand tokens (CSS variables, a theme file, unstyled parts), its license as read in step 3 with its class and, when warned, the policy warning in full. Never call a library the best; say what each one fits.
   - Director: wait for the person's choice. A blocked or unknown license is offered only when nothing else fits, with the reason, and it is installed only after the person unblocks it (step 5).
   - Delegate: choose among the allowed and warned ones and explain the choice. Never choose a blocked or unknown license. When every candidate is blocked or unknown, stop and ask the person.
5. **Log the choice with `record-library`.** Values go in single quotes so the command works in bash and PowerShell; a value that holds a single quote is written without it.
   - Chosen: `lazuli record-library --name '<library>' --source '<repository url>' --license '<license as read>' --use '<the parts it serves and where>' --status approved`
   - Candidates not chosen stay `proposed`; a library taken out later becomes `--status removed`.
   - A blocked or unknown license the person allows: `lazuli record-library --name '<library>' --source '<repository url>' --license '<license as read>' --use '<use>' --status unblocked --reason '<their words, date>'`. The reason is the person's own words, never yours.
   For `approved` and `unblocked`, `record-library` prints a `record-decision` command with `--rule none`. Run it with the goal piece and the goal it serves, so explain-decisions can tell the client why the dependency is there.
6. **Install with the library's own installer**, as its documentation says (its package manager command or its registry command). Do not copy its files by hand.
7. **Run `lazuli check-licenses`.** It reads `package.json`, the `license` field of each installed package under `node_modules` and the `## Libraries` log, and prints one line per package: allowed, warned with the warning, blocked or unknown. A library installed through a registry that copies files declares no license field, so it is judged by the `License:` line you wrote in step 5. It exits 1 while a package is blocked or unknown without an `unblocked` entry and a reason. When it reports that `LAZULI.md` and the installed package disagree on a license, read the repository again and log the license the package declares with `record-library`. Quote what it printed to the person.
8. **Build with it.** Give the library the Brand tokens, then go back to the step of `create` or `improve` that sent you here: decisions logged, `check-design` at 1440, 768 and 390, review.

## What never to say
Never give a license reading as legal advice: the policy is a starting point for design work. Never say a library is safe to ship; say what its license file says, which class the policy gives it and what `check-licenses` printed.
