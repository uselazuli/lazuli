import fs from "node:fs/promises";

// Sampling limit, not a rule cutoff: offenders listed per rule (the rule still counts all of them).
const MAX_OFFENDERS_LISTED = 5;

let script;

// Lets a learned rule be an executable test: a computed CSS property checked against forbid, min or max.
export async function measureStyle(page, ctx = {}) {
  script ??= await fs.readFile(new URL("./in-page/style.js", import.meta.url), "utf8");
  const rules = (ctx.rules ?? []).map((r) => ({ id: r.id, threshold: r.threshold }));
  return page.evaluate(`(${script})(${JSON.stringify(rules)}, ${MAX_OFFENDERS_LISTED})`);
}
