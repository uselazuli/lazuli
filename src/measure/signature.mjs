// A page's structural signature (first view, grid and scroll sequence) and the distance between two.
// The distance is hypothesis H1 of the ui area (rules/ui/HYPOTHESES.md): every component weighs the same,
// which is our claim, and no cutoff says what distance is "different enough".

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (n) => Math.round(n * 100) / 100;
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

export function signatureOf(layout, rhythm) {
  // Sections with no blocks have null edges and are skipped, as uniformGrid skips them.
  const edged = (layout.sections ?? []).filter((s) => s.left !== null && s.left !== undefined && s.right !== null && s.right !== undefined);
  const f = layout.focal;
  return {
    sections: (rhythm.sections ?? []).map((s) => ({ heightVh: num(s.heightVh), density: num(s.density), scale: num(s.scale) })),
    centered: edged.length > 0 && edged.every((s) => s.centered === true),
    uniformGrid: layout.uniformGrid === true,
    textRatio: num(layout.textRatio),
    areaRatio: num(layout.areaRatio),
    emptyShare: num(layout.emptyShare),
    emptySpread: num(layout.emptySpread),
    focal: f && num(f.x) !== null && num(f.y) !== null ? { x: f.x, y: f.y } : null,
  };
}

// 0 when both are 0 or both null, 1 when only one is null, else |a - b| / max(|a|, |b|).
function scalarDiff(a, b) {
  if (a === null && b === null) return 0;
  if (a === null || b === null) return 1;
  const top = Math.max(Math.abs(a), Math.abs(b));
  return top === 0 ? 0 : Math.abs(a - b) / top;
}

// The item at the same relative position when a sequence is stretched to `longer` items (nearest).
const resample = (seq, longer) =>
  Array.from({ length: longer }, (_, i) => seq[longer === 1 ? 0 : Math.round((i * (seq.length - 1)) / (longer - 1))]);

function sectionsDiff(a, b) {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0 || b.length === 0) return 1;
  const longer = Math.max(a.length, b.length);
  const ra = resample(a, longer);
  const rb = resample(b, longer);
  return mean(ra.map((x, i) => mean(["heightVh", "density", "scale"].map((k) => scalarDiff(x[k], rb[i][k])))));
}

function focalDiff(a, b) {
  if (a === null && b === null) return 0;
  if (a === null || b === null) return 1;
  return Math.hypot(a.x - b.x, a.y - b.y) / Math.SQRT2;
}

// Diffs are rounded for the report; value is the mean of the unrounded diffs, then rounded.
export function distance(a, b) {
  const na = a.sections.length;
  const nb = b.sections.length;
  const parts = [
    { name: "sections", a: a.sections, b: b.sections, diff: sectionsDiff(a.sections, b.sections) },
    { name: "section count", a: na, b: nb, diff: Math.max(na, nb) === 0 ? 0 : Math.abs(na - nb) / Math.max(na, nb) },
    { name: "centered", a: a.centered, b: b.centered, diff: a.centered === b.centered ? 0 : 1 },
    { name: "uniformGrid", a: a.uniformGrid, b: b.uniformGrid, diff: a.uniformGrid === b.uniformGrid ? 0 : 1 },
    ...["textRatio", "areaRatio", "emptyShare", "emptySpread"].map((k) => ({ name: k, a: a[k], b: b[k], diff: scalarDiff(a[k], b[k]) })),
    { name: "focal", a: a.focal, b: b.focal, diff: focalDiff(a.focal, b.focal) },
  ];
  return { value: round(mean(parts.map((p) => p.diff))), components: parts.map((p) => ({ ...p, diff: round(p.diff) })) };
}

// A signature as measure-reference stored it: a null value was dropped when it was written, so every missing
// value reads as null again (never undefined, so no part turns into NaN).
export function storedSignature(s) {
  const f = s.focal;
  return {
    sections: (Array.isArray(s.sections) ? s.sections : []).map((x) => ({ heightVh: num(x?.heightVh), density: num(x?.density), scale: num(x?.scale) })),
    centered: s.centered === true,
    uniformGrid: s.uniformGrid === true,
    textRatio: num(s.textRatio),
    areaRatio: num(s.areaRatio),
    emptyShare: num(s.emptyShare),
    emptySpread: num(s.emptySpread),
    focal: f && num(f.x) !== null && num(f.y) !== null ? { x: f.x, y: f.y } : null,
  };
}
