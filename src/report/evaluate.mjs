import { MEASURERS } from "../measure/registry.mjs";

// A measurer with no result at a width (it failed or did not run) skips its evaluators there.
// An evaluator that throws becomes a note on its measurer's result for that width.
export function evaluate(rules, measures, measurers = MEASURERS) {
  const findings = [];
  for (const m of measures) {
    for (const rule of rules) {
      if (!rule.measure) continue;
      const measurer = measurers.find((x) => x.ids.includes(rule.measure));
      const fn = measurer?.evaluators[rule.measure];
      if (!fn || m[measurer.name] == null) continue;
      let f;
      try {
        f = fn(rule, m);
      } catch (err) {
        const value = m[measurer.name];
        if (!Array.isArray(value.notes)) value.notes = [];
        const note = `${rule.measure} evaluator failed: ${err?.message ?? String(err)}`;
        if (!value.notes.includes(note)) value.notes.push(note);
        continue;
      }
      if (f) findings.push(f);
    }
  }
  return findings;
}
