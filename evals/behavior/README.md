# Behavior harness

Manual check of whether the skills change what an agent answers. It is not part of `npm test`, because it calls the model and costs tokens.

```
node evals/behavior/run.mjs              # all cases
node evals/behavior/run.mjs --case palette-trust # one case (repeat --case for more)
node evals/behavior/run.mjs --area typography  # every case of an area (repeat --area for more)
```

`--case` and `--area` can be mixed: a case runs when its id or its area is named. An unknown id or area stops the run and lists the known cases and areas. Importing `run.mjs` calls no model; only running it as a script does.

Each case in `cases.json` has these fields:

- `id`: a unique name, used by `--case`.
- `area`: a kit area (`color`, `typography`, `accessibility`, `ui`, `ux`, `graphic`, `motion`, `content`, `data`), or `procedures` for the cases about create, improve, review-design, remember-this and break-a-rule across areas.
- `audience`: `designer`, or `developer` for a prompt written as someone who is not a designer would ask, in plain words.
- `prompt`: what the person types.
- `look_for`: what a good answer does, with the rule ids of its area and the commands it should run. It never says the answer is good design.

Needs the `claude` CLI on your PATH. Each case runs twice through `claude -p`:

- `with`: the Lazuli plugin loaded from this repo (`--plugin-dir`).
- `without`: all skills disabled (`--disable-slash-commands`).

Each prompt is sent to `claude -p` on stdin, so quoting and paths with spaces are not an issue.

If Lazuli is also installed in `~/.claude/skills`, the `without` arm may still see it. To keep the comparison clean, remove or rename that copy (or point `CLAUDE_CONFIG_DIR` at an empty folder) before running.

Answers are saved to `evals/behavior/out/<case>/with.md` and `without.md` (ignored by git). Read each pair against the `look_for` line of the case in `cases.json`. The judgment is human: this harness collects evidence, it does not score it. One run per arm is an anecdote, not a measurement; repeat before drawing conclusions.
