import { makeFinding } from "../finding.mjs";

function value(rule, m) {
  const s = m.style;
  if (!s) return null;
  const entry = s.rules?.[rule.id];
  if (!entry) return null;
  const t = rule.threshold ?? {};
  const count = entry.offending ?? entry.offenders.length;
  if (count > 0) {
    const first = entry.offenders[0];
    return makeFinding(
      rule,
      m.width,
      "fail",
      `${count} ${count === 1 ? "element" : "elements"} matching ${t.selector} have ${t.property} ${first?.value ?? ""}`.trimEnd(),
      [
        ...new Set(entry.offenders.map((o) => o.selector)),
        ...(rule.origin === "project" && rule.source ? [`Learned rule from the person: ${rule.source}`] : []),
      ],
    );
  }
  const compared = entry.compared ?? entry.checked;
  if (compared > 0) {
    return makeFinding(rule, m.width, "pass", `${compared} ${compared === 1 ? "element" : "elements"} matching ${t.selector} keep ${t.property} within the rule.`);
  }
  // Visible elements that could not be compared already carry a note from the measurer.
  if (entry.checked > 0) return null;
  const note = `${rule.id}: no visible element matches ${t.selector}`;
  if (!Array.isArray(s.notes)) s.notes = [];
  if (!s.notes.includes(note)) s.notes.push(note);
  return null;
}

export const styleEvaluators = { "style.value": value };
