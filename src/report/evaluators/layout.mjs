import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";

const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));
const times = (v) => (v === null ? "not measured" : `${v}x`);
const pct = (v) => `${Math.round(v * 100)}%`;

function scaleContrast(rule, m) {
  const r = m.layout;
  const t = rule.threshold;
  if (!r || !hasNumbers(t, ["minTextRatio", "minAreaRatio"])) return null;
  if ((r.blocks ?? []).length === 0) return null;
  const textLow = r.textRatio === null || r.textRatio < t.minTextRatio;
  const areaLow = r.areaRatio === null || r.areaRatio < t.minAreaRatio;
  const evidence = [
    `largest text: ${times(r.textRatio)} the body size (cutoff ${t.minTextRatio}x)`,
    `largest block: ${times(r.areaRatio)} the median block (cutoff ${t.minAreaRatio}x)`,
  ];
  if (textLow && areaLow) {
    return makeFinding(rule, m.width, "hint", "The first view has little scale contrast: neither the largest text nor the largest block stands far above the rest.", evidence);
  }
  return makeFinding(rule, m.width, "pass", "The first view has scale contrast in its text or in its blocks.", evidence);
}

function emptySpace(rule, m) {
  const r = m.layout;
  const t = rule.threshold;
  if (!r || !hasNumbers(t, ["minSpread"])) return null;
  if ((r.blocks ?? []).length === 0) return null; // nothing measured in the first view

  const cells = r.emptyCells ?? [];
  const side = Math.round(Math.sqrt(cells.length));
  const evidence = [];
  for (let row = 0; row < side; row++) evidence.push(`row ${row + 1} empty: ${cells.slice(row * side, row * side + side).map(pct).join(", ")}`);
  if (r.emptySpread < t.minSpread) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Empty space is spread evenly over the first view (the emptiest and fullest areas differ by ${pct(r.emptySpread)}, cutoff ${pct(t.minSpread)}): it reads as leftovers, not a shape.`,
      evidence,
    );
  }
  return makeFinding(rule, m.width, "pass", `Empty space gathers in part of the first view (the emptiest and fullest areas differ by ${pct(r.emptySpread)}).`, evidence);
}

// UC9 read through UR3: the pair of the two largest blocks leads the rest at the UR3 cutoff applied to the
// pair. With no third block nothing shows the pair leading, so the move does not hold.
function tensionPair(f, cutoff) {
  const space = f.pairGapPx === null ? "" : f.pairGapPx < 0 ? `; they overlap by ${-f.pairGapPx} px` : `; ${f.pairGapPx} px apart`;
  if (f.pairLead === null) return { holds: false, detail: `the first view has only two blocks, ${f.selector} and ${f.second}, so no third block shows the pair leading${space}` };
  return { holds: f.pairLead >= cutoff, detail: `the two largest blocks, ${f.selector} and ${f.second}, lead the rest at ${f.pairLead}x the third (cutoff ${cutoff}x)${space}` };
}

function focalPoint(rule, m) {
  const r = m.layout;
  const t = rule.threshold;
  if (!r || !hasNumbers(t, ["minDominance"]) || !r.focal) return null;
  const f = r.focal;
  if (f.dominance === null) return makeFinding(rule, m.width, "pass", `The first view has one block, ${f.selector}.`);
  const evidence = [`${f.selector}: ${f.dominance}x the next largest block, center at ${pct(f.x)} across and ${pct(f.y)} down`];
  if (f.dominance < t.minDominance) {
    const hint = makeFinding(rule, m.width, "hint", `No block leads the first view: the largest is ${f.dominance}x the next (cutoff ${t.minDominance}x).`, evidence);
    return f.second ? { ...hint, moves: { UC9: tensionPair(f, t.minDominance) } } : hint;
  }
  return makeFinding(rule, m.width, "pass", `${f.selector} leads the first view at ${f.dominance}x the next block.`, evidence);
}

// UG2: judged only from minViewport up; at a phone width almost every page is one centered column.
function grid(rule, m) {
  const r = m.layout;
  const t = rule.threshold;
  if (!r || !hasNumbers(t, ["minViewport"]) || (r.sections ?? []).length < 2) return null;
  if (!(m.width >= t.minViewport)) return null;
  if (r.uniformGrid) {
    const s = r.sections.find((x) => x.left !== null);
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Every section sits in the same centered container (${s.left} px to ${s.right} px): the grid looks inherited, not chosen. If it was chosen, log it as a decision.`,
      listed(r.sections.map((x) => `${x.selector}: ${x.left} px to ${x.right} px`)),
    );
  }
  return makeFinding(rule, m.width, "pass", "Sections do not all sit in one centered container.");
}

// AP5: read at every checked width; the composition tolerance decides, so the rule has no threshold.
// Always a hint at most: the 320 px norm is AP2.
function sideways(rule, m) {
  const r = m.layout;
  if (!r || typeof r.sideways !== "boolean") return null;
  if (r.sideways) return makeFinding(rule, m.width, "hint", `At ${m.width} px the page scrolls sideways (content ${r.scrollWidth} px wide).`);
  return makeFinding(rule, m.width, "pass", `At ${m.width} px the page does not scroll sideways.`);
}

export const layoutEvaluators = {
  "layout.sideways": sideways,
  "layout.scale-contrast": scaleContrast,
  "layout.empty-space": emptySpace,
  "layout.focal-point": focalPoint,
  "layout.grid": grid,
};
