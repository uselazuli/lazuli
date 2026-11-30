import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { caseWords } from "../../measure/extreme.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
const cutHow = { ellipsis: "cut with an ellipsis", clamped: "clamped" };
// A case that did not run, failed or was not compared is noted by the measurer; the evaluators then return
// null, never a vacuous pass.

// What the case adds, grouped by element in first-seen order (spills, cut, cut away, overlaps, past the right
// edge): one entry per element with the ways it breaks.
function byElement(b) {
  const els = new Map();
  const add = (t, how) => {
    const key = t.id ?? `${t.selector} ${t.text}`;
    const e = els.get(key) ?? { selector: t.selector, text: t.text, bleedsAtRest: t.bleedsAtRest === true, how: [] };
    if (!e.how.includes(how)) e.how.push(how);
    els.set(key, e);
  };
  for (const t of b.spills ?? []) add(t, "spills");
  for (const t of b.cut ?? []) add(t, cutHow[t.cut] ?? "cut");
  for (const t of b.lost ?? []) add(t, "cut away");
  for (const [a, x] of b.overlaps ?? []) {
    add(a, `overlaps "${x.text}"`);
    add(x, `overlaps "${a.text}"`);
  }
  for (const t of b.wide ?? []) add(t, "runs past the right edge");
  return [...els.values()];
}

// UC1 read through CR7 and CR8: the move holds when every element the case names already bleeds at rest and
// the sideways scroll or the text past a clipped right edge, if any, is named by an element past the right edge. A page where no text
// (decorative included) bleeds at rest does not show the move: it reads as absent, and says when that is because the page
// scrolls sideways at rest. A reading without the count gives none.
function bleedMove(b, els) {
  if (!Number.isFinite(b.restBleeds)) return null;
  if (b.restBleeds === 0) return { holds: false, absent: true, detail: b.restSideways ? "the page scrolls sideways at rest, and a text past the edge of a scrolling page is not a bleed" : "no text crosses the edge of the view at rest" };
  if (!(b.wide?.length > 0)) {
    if (Number.isFinite(b.overflowX) && b.overflowX > 0) return { holds: false, detail: "no element was named for the sideways scroll" };
    if (Number.isFinite(b.clippedX) && b.clippedX > 0) return { holds: false, detail: "no element was named for the text past the clipped right edge" };
  }
  const selectors = (list) => [...new Set(list.map((e) => e.selector))].join(", ");
  const off = els.filter((e) => !e.bleedsAtRest);
  if (off.length === 0) return { holds: true, detail: `the elements that break are the ones that already bleed at rest: ${selectors(els)}` };
  return { holds: false, detail: `${off.length} of ${els.length} elements that break do not bleed at rest: ${selectors(off)}` };
}

// The finding of one case: a hint naming what the case adds, else a pass.
function judge(rule, m, kind, words) {
  const c = m.extreme?.cases?.[kind];
  const b = c?.breaks;
  if (!c || !c.ran || !b) return null;
  const parts = [];
  if (Number.isFinite(b.overflowX) && b.overflowX > 0) parts.push(`the page scrolls sideways by ${Math.round(b.overflowX)} px`);
  if (Number.isFinite(b.clippedX) && b.clippedX > 0) parts.push(`${Math.round(b.clippedX)} px of text runs past the clipped right edge`);
  const n = (list) => list?.length ?? 0;
  if (n(b.spills)) parts.push(`${n(b.spills)} ${plural(n(b.spills), "text spills out of its box", "texts spill out of their box")}`);
  if (n(b.cut)) parts.push(`${n(b.cut)} ${plural(n(b.cut), "text is cut", "texts are cut")}`);
  if (n(b.lost)) parts.push(`${n(b.lost)} ${plural(n(b.lost), "text is cut away entirely", "texts are cut away entirely")}`);
  if (n(b.overlaps)) parts.push(`${n(b.overlaps)} ${plural(n(b.overlaps), "pair of texts overlaps", "pairs of texts overlap")}`);
  if (parts.length === 0) {
    return makeFinding(rule, m.width, "pass", `With ${words}, nothing new spills, is cut or overlaps at ${m.width} px.`);
  }
  const els = byElement(b);
  const evidence = els.map((e) => `${e.selector} "${e.text}": ${e.how.join(", ")}${e.bleedsAtRest ? " (bleeds at rest)" : ""}`);
  const hint = makeFinding(rule, m.width, "hint", `With ${words}, things break at ${m.width} px: ${parts.join(", ")}.`, listed(evidence));
  const move = bleedMove(b, els);
  return move ? { ...hint, moves: { UC1: move } } : hint;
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
