import path from "node:path";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { MOMENTS } from "../rules/schema.mjs";

export class ListRulesInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "ListRulesInputError";
    this.code = "LIST_RULES_INPUT";
  }
}

// Kit rules plus the project's learned rules, optionally narrowed to one moment and some areas.
export async function listRules({ cwd = process.cwd(), moment, areas: wanted } = {}) {
  if (moment !== undefined && !MOMENTS.includes(moment)) {
    throw new ListRulesInputError(`Unknown moment ${moment}. Known moments: ${MOMENTS.join(", ")}.`);
  }
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(cwd, ".lazuli", "rules"),
  });
  // The project area exists only once a learned rule loads, but it is always a valid name to ask for.
  const known = [...new Set([...kit.areas.map((a) => a.area), "project"])];
  for (const name of wanted ?? []) {
    if (!known.includes(name)) {
      throw new ListRulesInputError(`Unknown area ${name}. Known areas: ${known.join(", ")}.`);
    }
  }
  const rules = kit.rules.filter((r) => (!moment || r.moment === moment) && (!wanted || wanted.includes(r.area)));
  const noLearned = (wanted ?? []).includes("project") && !rules.some((r) => r.area === "project");
  return { rules, areas: kit.areas, projectProblems: kit.projectProblems, noLearned };
}

export function formatRules({ rules, areas, projectProblems, noLearned }) {
  const lines = [];
  for (const a of areas) {
    const own = rules.filter((r) => r.area === a.area);
    if (own.length === 0) continue;
    if (lines.length) lines.push("");
    lines.push(a.title);
    for (const r of own) lines.push(`${r.id}  ${r.name}: ${r.rule}`);
  }
  if (noLearned && projectProblems.length === 0) lines.push("No learned rules yet.");
  if (projectProblems.length > 0) {
    if (lines.length) lines.push("");
    lines.push("Learned rules problems (these rules were skipped):", ...projectProblems.map((p) => `  - ${p}`));
  }
  return lines.join("\n");
}
