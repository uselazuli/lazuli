// The commands of /lazuli, in the order the router and the usage text show them.
// runs: "cli" is run by bin/lazuli.mjs, "agent" is a procedure your AI agent follows.
// available: false means planned. Later sub-plans flip it when the command exists.
// ask-the-jury is a paid plan and is not part of v1.0, so it is not listed.
export const COMMANDS = [
  { name: "start-project", summary: "Creates LAZULI.md for the project, where goals, mode and breaks are recorded.", runs: "cli", available: true },
  { name: "set-goals", summary: "Writes what each piece must make people understand, feel and do.", runs: "agent", available: true },
  { name: "show-options", summary: "Shows 6 to 9 measured alternatives as thumbnails to choose from.", runs: "agent", available: true },
  { name: "create", summary: "Makes the piece you ask for, in any area.", runs: "agent", available: true },
  { name: "improve", summary: "Makes something that already exists better while keeping its identity.", runs: "agent", available: true },
  { name: "components", summary: "Starts a page section from one of Lazuli's pieces and carries it through the same checks.", runs: "agent", available: true },
  { name: "check-design", summary: "Measures a page against the kit's measurable rules (URL or HTML file) and reports findings by rule.", runs: "cli", available: true },
  { name: "add", summary: "Puts one of Lazuli's elements or sections into the project, with the Brand and Look tokens resolved.", runs: "cli", available: true },
  { name: "show-catalog", summary: "Writes a local page with every element and section in the project's look, to choose from.", runs: "cli", available: true },
  { name: "check-licenses", summary: "Reads the license of each library the project declares or logs and reports it as allowed, warned, blocked or unknown by the license policy.", runs: "cli", available: true },
  { name: "break-a-rule", summary: "Records a deliberate rule break with the effect you expect and the check planned for it.", runs: "agent", available: true },
  { name: "review-design", summary: "A reviewer who did not take part in the work gives a verdict: redo, fix or approve.", runs: "agent", available: true },
  { name: "remember-this", summary: "Turns a correction into a rule with a condition and a test.", runs: "agent", available: true },
  { name: "explain-decisions", summary: "Writes the memo that explains each decision to the client.", runs: "agent", available: true },
];

export function availableCommands() {
  return COMMANDS.filter((c) => c.available);
}

// Helpers the agent procedures call, in usage order. They are not slash commands; each is a CLI the agent runs.
// Later sub-plan tasks append theirs.
export const HELPERS = [
  { name: "list-rules", summary: "Lists the rules (kit and learned) for a moment or an area, as text or JSON." },
  { name: "record-break", summary: "Writes or updates one entry of the Breaks log in LAZULI.md." },
  { name: "record-decision", summary: "Writes or updates one entry of the Decisions log in LAZULI.md." },
  { name: "record-library", summary: "Writes or updates one entry of the Libraries log in LAZULI.md, reading its license with the license policy." },
  { name: "capture", summary: "Screenshots a page and writes a blind first-look prompt and a reviewer packet under .lazuli/captures." },
  { name: "record-first-look", summary: "Stores the blind first-look answers for a capture after checking every width is answered." },
  { name: "record-review", summary: "Stores a reviewer verdict for a capture after checking it judges every goal of the page." },
  { name: "check-goals", summary: "Reports each goal's recorded check (met, partly, missed, stale or not checked) and whether the gate passes." },
  { name: "draft-memo", summary: "Gathers decisions, breaks, first looks and verdicts per goal into a draft for explain-decisions, and lists the gaps." },
  { name: "render-options", summary: "Renders 6 to 9 option HTML files, measures each and writes one contact sheet per width, with no ranking." },
  { name: "compare-designs", summary: "Reports the structure distance of a page from a baseline made without the kit, per width, with no verdict (hypothesis H1); it reads layout structure only, not color, typefaces, images or texture. `--options <folder>` lists each option file of a folder by structure distance, low to high, against the baseline." },
  { name: "map-page", summary: "Maps one step of a simulated task, read only: screenshots and a numbered list of what can be used, stopping at forms and checkout off local targets." },
  { name: "record-task", summary: "Stores the tester's answer for the last mapped step of a simulated task and prints the next step, or closes the task with counts." },
  { name: "measure-reference", summary: "Reads a visual reference once (a page, or an image of the moodboard folder) and keeps its link and measurements, never an image, with one entry under ## References." },
  { name: "suggest-look", summary: "Proposes three looks for the project, each far from your most recent other projects, with the seed that repeats them." },
  { name: "set-history", summary: "Turns on or off the history of page fingerprints that check-design keeps on this computer to tell your projects apart." },
  { name: "forget-history", summary: "Empties the history of page fingerprints kept on this computer." },
];

// Setup commands, run once by the person, in usage order.
export const SETUP = [
  { name: "install", summary: "Copy the Lazuli skills into your agent (default ~/.claude/skills). Options: --target <dir>, --agents-target <dir>." },
  { name: "install-hooks", summary: "Add the opt-in Claude Code hooks to .claude/settings.local.json. Options: --project <dir>, --remove." },
  { name: "doctor", summary: "Check that the kit can run here (Node, playwright-core, Chrome or Edge, the Claude Code install) and say how to fix what is missing. Option: --json." },
];
