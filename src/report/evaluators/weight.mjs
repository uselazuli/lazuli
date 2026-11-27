import { makeFinding } from "../finding.mjs";

function weightOrder(rule, m) {
  const w = m.weight;
  if (!w) return null;
  const p = w.primary;
  if (!p) {
    return makeFinding(rule, m.width, "hint", "No main action was detected in the first view. Mark it with data-primary.");
  }
  // Without data-primary the main action is a guess; say so instead of stating it as fact.
  const who = p.explicit ? `The main action (${p.selector})` : `The first button-like element found (${p.selector})`;
  const exact = p.explicit ? "" : " Mark your main action with data-primary to make this exact.";
  if (p.rank === null || p.rank === undefined) {
    return makeFinding(rule, m.width, "hint", `${who} is not visible in the first view.${exact}`);
  }
  if (p.rank > 1) {
    const stronger = (w.order ?? []).slice(0, Math.min(3, p.rank - 1)).map((o) => o.label);
    const list = stronger.length ? `; stronger: ${stronger.join(", ")}.` : ".";
    return makeFinding(rule, m.width, "hint", `${who} ranks ${p.rank} in visual weight${list}${exact}`);
  }
  return makeFinding(rule, m.width, "pass", `${who} is the most prominent element.${exact}`);
}

export const weightEvaluators = { "weight.order": weightOrder };
