# references

Gather the visual references the work leans on, measure each one once, and write with the person what to take from it and what to avoid. References steer the work; they do not decide it.

In this file `lazuli <command>` means `node "<KIT_PATH>/bin/lazuli.mjs" <command>` (see "Running the CLI" in `SKILL.md`). Run `measure-reference` one reference at a time, never in parallel.

## What is kept
A link and numbers, never an image. `measure-reference` reads a reference once and writes its measurements (palette with shares, families and sizes, scale contrast, focal point, empty space, section pace, weight order) to `.lazuli/references/<key>.json` and one entry under `## References`. No screenshot, thumbnail, crop or encoded copy of a reference is ever written, by the kit or by you.

## Mode
Read `## Mode` in `LAZULI.md`.
- `director`: collect the links with the person, then ask what to take and what to avoid from each, and wait for the answer before writing it.
- `delegate`: propose the references and their `Take` and `Avoid`, state the assumptions behind each (what you read in the goal, the audience or the brand that led you there), and write them. The person can change any of them later.

## The three sources
1. **Sites the person points to.** The person names the address. Measure it as it is.
2. **The moodboard folder.** Its path is the one line under `## Moodboard` in `LAZULI.md`. Its images are read in place for palette and aspect only, never copied. When the folder sits inside the project, the first image read writes a `.gitignore` holding `*` into it, once, and the command says so.
3. **Curated galleries** (Godly, Land-book, Awwwards and similar), searched from the screen's goal, within each gallery's terms. The kit never crawls a gallery.

## Galleries
Read the gallery's entry in `policy/galleries.yaml` (in the kit folder) before you touch it. Its `automated` status says what an agent may do with its own web tools:
- `allowed`: you may read a gallery page, and only a page its robots.txt allows. Read one page, not a crawl.
- `listing-only`: read only a page the person opened and pasted to you, never a search, a list or a filtered view.
- `forbidden` or `unknown`, and every case where automated reading is not clearly allowed: do not open the gallery. Write the search the person can run (the gallery, the words, the filters, all taken from the goal of the screen), give it to them, and ask them to paste the links of the original sites they like.

A gallery not listed in the file is `unknown`. Whatever the status, what gets measured is the original site the gallery points to, never the gallery page and never its screenshot. `measure-reference` refuses an address on a gallery's own host.

## Steps
1. **Read `LAZULI.md`.** The goal of the screen, `## Audience`, `## Brand`, `## Moodboard` and the references already under `## References`. A reference already measured is reused, not measured again, unless the site changed.
2. **Collect the references** from the three sources above, a few that pull in the same direction and one that pulls against it if the goal allows. For each, know why it is there in one sentence tied to the goal.
3. **Agree `Take` and `Avoid` before measuring.** Each is a comma list from `palette, type, rhythm, composition, weight`. Director mode: open the reference with the person and ask which aspects to take from it and which to avoid, and wait for the answer. Delegate mode: propose them from the goal and state your assumptions. Then each reference is read once, with its `Take` and `Avoid` in the same run.
4. **Measure each one once.** Values go in single quotes so the command works in bash and PowerShell; a value that holds a single quote is written without it.
   - A site the person named: `lazuli measure-reference 'https://site.example' --name '<short name>' --take 'type, rhythm' --avoid 'palette'`
   - An original site found through a gallery: `lazuli measure-reference 'https://site.example' --name '<short name>' --kind gallery --take 'composition' --avoid 'palette'`
   - An image of the moodboard folder: `lazuli measure-reference '<moodboard folder>/<image file>' --name '<short name>' --take 'palette'`
   The page is read at 1440 and 390 by default (`--width` changes that). A page that tries to leave, a checkout or payment page of a site that is not local, or a file outside the moodboard folder is refused with exit 2: say what was refused and ask for another link. A reference is read again only when it is run again with the same name: when the person changes its `Take` or `Avoid`, or the site changed. That run reads the page once more and updates the same entry and file.
5. **Use them.** `procedures/components.md` reads `Take` and `Avoid` to lean the piece variant and its defaults. `procedures/show-options.md` makes options that lean on a named reference (a `Leans on: <reference name>` line in an HTML comment of the option) and one that leans on none, and the sheet prints each option's distance from its reference.

## Brand wins
Taking a reference's palette never replaces the Brand tokens. Brand wins: the reference may lean how much of the view a color holds, or how light or dark the page sits, but the colors come from `## Brand`. When a reference's palette pulls against the Brand, the conflict is said in words to the person, with what each side reads, and the Brand stays.

## What never to say
Never say a page looks like its reference or achieves what the reference does. Say what the measurements read: a structure distance (hypothesis H1, a reading and not a verdict) and a palette overlap (a reading with no cutoff). References steer, they do not decide.
