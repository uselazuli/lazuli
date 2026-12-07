import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { joined, onScreens, screenNames } from "./coherence.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
// What was not compared is noted by the measurer; the evaluators then return null, never a vacuous pass.

function sameTarget(rule, m) {
  const r = m.terms;
  if (!r || !Array.isArray(r.destinations) || r.destinations.length === 0) return null;
  const names = screenNames(r.screens ?? []);
  const paths = screenNames(r.destinations.map((d) => d.href));
  const divergent = r.destinations.map((d, i) => ({ d, path: paths[i] })).filter(({ d }) => d.names.length >= 2);
  const n = divergent.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "destination is", "destinations are")} named in more than one way: ${joined(divergent.map((x) => x.path))}.`,
      listed(divergent.map(({ d, path }) => `${path}: ${d.names.map((x) => `"${x.name}" on ${onScreens(names, x.screens)}`).join("; ")}`)),
    );
  }
  const k = r.destinations.length;
  return makeFinding(rule, m.width, "pass", `Each of the ${k} ${plural(k, "destination", "destinations")} linked from navigation more than once keeps one name.`);
}

function spelling(rule, m) {
  const r = m.terms;
  if (!r || !Number.isFinite(r.words) || r.words === 0) return null;
  const list = Array.isArray(r.spellings) ? r.spellings : [];
  if (list.length > 0) {
    const names = screenNames(r.screens ?? []);
    const n = list.length;
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "term is", "terms are")} written in more than one way: ${list.map((s) => joined(s.forms.map((f) => `"${f.form}"`))).join("; ")}.`,
      listed(list.map((s) => s.forms.map((f) => `"${f.form}" on ${onScreens(names, f.screens)} (${f.count})`).join("; "))),
    );
  }
  return makeFinding(rule, m.width, "pass", `No term among ${r.words} distinct words is written in two ways.`);
}

export const termsEvaluators = {
  "terms.same-target": sameTarget,
  "terms.spelling": spelling,
};
