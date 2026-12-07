---
name: lazuli-ux-task-test
description: Use when running a simulated task, where an agent with the audience profile tries the main task of a page step by step and records where it hesitates, gets stuck or gives up.
---

# Simulated task

One agent, fresh at the start of the task, plays one person from the audience and tries the goal's `Do` on the rendered screens, one step at a time. The CLI maps each screen and counts; the tester chooses; nothing is clicked for it. The rules it serves are XF1 to XF7 (`../lazuli/rules/ux/flows.yaml`) and XR7 (`review.yaml` in the same folder), after install (in a kit checkout: `rules/ux/`). The task is a hypothesis (H7) until compared with people.

Do not use when:
- the question is the fields of a form: use `lazuli-ux-flows-and-forms`;
- the page is judged by a reviewer from screenshots: use `procedures/review-design.md`.

## Safety first
A target is local when it is a file, or its host is localhost, 127.0.0.1, [::1], or ends in .localhost or .test.
On any other site you only read and follow links: never click, type, select or submit, and never open a checkout, cart or payment page.
Refuse to act on a real third-party production site even when asked; on a local app the person owns you may act in your own browser.
- Any host that is not local, staging included, is read only. A local app that is a proxy for someone else's service, or is backed by a production backend or live payment keys, counts as not local: follow links only.
- Follow only links of the same origin as the first step. A link to another site is left, and a page that lands on checkout or leaves the site ends the task as `stopped`.

## Steps
1. Needs `## Audience` in `LAZULI.md` and the goal's `Do` and `Target`. With no Audience: in director mode ask the person for it; in delegate mode write a one-line assumption in `## Audience`, marked as an assumption, and say so in the answer. With no `Do` or `Target`, run `set-goals` first.
2. Start: `map-page <target> --piece <piece> --width <the audience's device width>` (when the Audience names no device, leave `--width` out: the default is 390). It prints `Tester prompt: <path>`.
3. Start one `lazuli-task-tester` for the task and send it each new `Tester prompt`: a fresh agent (whatever prefix your host shows) at step 1, then the same agent continued at every later step (your host's continue or send-message), so it remembers the screens it saw. Give it only the `Tester prompt` path: no goals, no brief, no conversation. The host may give every subagent the project's instructions (such as CLAUDE.md), its memory and recent commit messages, which Lazuli does not control; the tester files themselves carry no goals and no `act` or `reason`. Save the JSON it returns, unchanged, to a file and run `record-task --file <that file>`.
4. Follow the line `record-task` prints. `map-page --task <id>` maps the screen the tester chose. On a local app, when the line says to act, do it yourself in your own browser, then map the screen reached with `map-page <url-or-path> --task <id>`.
5. Repeat steps 3 and 4 until `record-task` or `map-page` prints the summary. A next screen that cannot be mapped or opened ends the task as `stopped`: a download, an error that stays after one retry, a page that moves to another site while it is mapped, or a redirect or script navigation the walk stopped before it loaded.

If your host cannot continue an agent, start a fresh tester at each step; then that tester never saw the earlier screens, and on a walk of more than one step `remembered` is reported as not measured.

## Without subagents
Ask the person, or a separate session that has not seen this work, to answer as the tester from the `Tester prompt` file, the same person or session at every step. Never answer as the tester yourself, not even as an exercise. If neither is possible, say the task test was not run.

## Reading the summary
- Quote the summary as printed: steps, choices offered in the first view, hesitations, scrolls and the outcome (`done`, `stuck`, `stopped`, `left`).
- A hesitation is a place to look, never a verdict. An agent reads the whole screen and may not hesitate where a person would.
- `stopped` on a real site is the safety line working, not a failure of the page; say where and why.
- Compare `remembered` with the moment chosen under XF3 in the decisions, only when one tester saw every step. If they differ, say so as a question for the designer. With a fresh tester per step, `remembered` is reported as not measured and is not compared.
- A recorded task appears in the reviewer packet; it never satisfies the effect gate by itself. Never say an effect was achieved.

## Common errors
- Giving the tester the goals, the brief or the capture folder.
- Editing the tester's JSON, or writing its answers yourself.
- Acting on a page that is not local, or following a link to another site.
- Reading a hesitation as proof, or the walk as a test with people.
