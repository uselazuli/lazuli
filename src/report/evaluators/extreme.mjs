import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { caseWords } from "../../measure/extreme.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
const quoted = (t) => `"${t.text}" (${t.selector})`;
const cutHow = { ellipsis: ", with an ellipsis", clamped: ", clamped" };
// A case that did not run, failed or was not compared is noted by the measurer; the evaluators then return
// null, never a vacuous pass.

// The finding of one case: a hint naming what the case adds, else a pass.
function judge(rule, m, kind, words) {
  const c = m.extreme?.cases?.[kind];
  const b = c?.breaks;
  if (!c || !c.ran || !b) return null;
  const parts = [];
  if (Number.isFinite(b.overflowX) && b.overflowX > 0) parts.push(`the page scrolls sideways by ${Math.round(b.overflowX)} px`);
  const n = (list) => list?.length ?? 0;
  if (n(b.spills)) parts.push(`${n(b.spills)} ${plural(n(b.spills), "text spills out of its box", "texts spill out of their box")}`);
  if (n(b.cut)) parts.push(`${n(b.cut)} ${plural(n(b.cut), "text is cut", "texts are cut")}`);
  if (n(b.lost)) parts.push(`${n(b.lost)} ${plural(n(b.lost), "text is cut away entirely", "texts are cut away entirely")}`);
  if (n(b.overlaps)) parts.push(`${n(b.overlaps)} ${plural(n(b.overlaps), "pair of texts overlaps", "pairs of texts overlap")}`);
  if (parts.length === 0) {
    return makeFinding(rule, m.width, "pass", `With ${words}, nothing new spills, is cut or overlaps at ${m.width} px.`);
  }
  const evidence = [
    ...(b.spills ?? []).map((t) => `spills: ${quoted(t)}`),
    ...(b.cut ?? []).map((t) => `cut: ${quoted(t)}${cutHow[t.cut] ?? ""}`),
    ...(b.lost ?? []).map((t) => `cut away: ${quoted(t)}`),
    ...(b.overlaps ?? []).map(([a, x]) => `overlap: ${quoted(a)} and ${quoted(x)}`),
  ];
  return makeFinding(rule, m.width, "hint", `With ${words}, things break at ${m.width} px: ${parts.join(", ")}.`, listed(evidence));
}

function growth(rule, m) {
  const g = rule.threshold?.growth;
  if (!Number.isFinite(g)) return null;
  return judge(rule, m, "growth", caseWords("growth", { growth: g }));
}

const listCase = (kind) => (rule, m) => {
  const c = m.extreme?.cases?.[kind];
  if (!c) return null;
  return judge(rule, m, kind, caseWords(kind, { lists: c.lists, shortLists: c.shortLists }));
};

export const extremeEvaluators = {
  "extreme.growth": growth,
  "extreme.long-text": (rule, m) => judge(rule, m, "long-text", caseWords("long-text")),
  "extreme.empty": listCase("empty"),
  "extreme.one": listCase("one"),
  "extreme.many": listCase("many"),
};
