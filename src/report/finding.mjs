// One finding per rule and width. fail only for norm and project rules; a hypothesis rule gives at most a hint.
export function makeFinding(rule, width, level, message, evidence = []) {
  let final = level;
  if (final === "fail" && ((rule.origin !== "norm" && rule.origin !== "project") || rule.status === "hypothesis")) final = "hint";
  let tag = "";
  if (rule.hypothesis && final === "hint") {
    const ids = Array.isArray(rule.hypothesis) ? rule.hypothesis : [rule.hypothesis];
    tag = ` (hypothesis ${[...ids, ...(rule.area ? [rule.area] : [])].join(", ")})`;
  }
  return { ruleId: rule.id, name: rule.name, area: rule.area, level: final, width, message: `${message}${tag}`, evidence };
}
