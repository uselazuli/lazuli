import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { BACKGROUNDS } from "../../measure/symbol.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
// A share in 0 to 1 as a percent with at most one decimal (0.035 gives 3.5, never 3.5000000000000004).
const pct = (x) => String(+(x * 100).toFixed(1));
// What was not compared (an opaque box, a raster, no stroke) is noted by the measurer; the evaluators then
// return null, never a vacuous pass.

function silhouette(rule, m) {
  const r = m.symbol;
  const p = rule.threshold?.minOverlap;
  if (!r || !Array.isArray(r.silhouette) || r.silhouette.length === 0 || !Number.isFinite(p)) return null;
  const under = r.silhouette.filter((x) => x.overlap < p);
  if (under.length) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `The silhouette keeps less than ${pct(p)}% of its large shape at ${under.map((x) => x.size).join(", ")} px.`,
      listed(under.map((x) => `${x.size} px: ${pct(x.overlap)}% of the shape at ${r.ref} px`)),
    );
  }
  const min = Math.min(...r.silhouette.map((x) => x.size));
  return makeFinding(rule, m.width, "pass", `The silhouette keeps at least ${pct(p)}% of its large shape down to ${min} px.`);
}

// Parts of at least minPartShare of their file. A size draws every part when each such part of the file that
// renders it is kept there; the smallest such size counts only while every larger size draws every part too.
function detail(rule, m) {
  const r = m.symbol;
  const p = rule.threshold?.minPartShare;
  if (!r || !Array.isArray(r.parts) || !Number.isFinite(p)) return null;
  const parts = r.parts.filter((x) => x.share >= p);
  if (parts.length === 0) return null;
  const sizes = [...r.sizes].sort((a, b) => b - a);
  const min = sizes.at(-1);
  const lost = parts.filter((x) => x.lostAt.length > 0);
  if (lost.length === 0) {
    return makeFinding(rule, m.width, "pass", `Every part of the symbol of at least ${pct(p)}% of it is still drawn at ${min} px.`);
  }
  const drawsAll = (s) => parts.filter((x) => x.keptAt.includes(s) || x.lostAt.includes(s)).every((x) => x.keptAt.includes(s));
  let smallest = null;
  for (const s of sizes) {
    if (!drawsAll(s)) break;
    smallest = s;
  }
  const n = lost.length;
  const head = `${n} ${plural(n, "part of the symbol is", "parts of the symbol are")} not drawn at small sizes`;
  const tail = smallest !== null && smallest < r.ref ? `the smallest size that draws every part is ${smallest} px.` : `no size below ${r.ref} px draws every part.`;
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${head}; ${tail}`,
    listed(lost.map((x) => `${x.hex} (${pct(x.share)}% of the symbol) is gone at ${x.lostAt.join(", ")} px`)),
  );
}

function stroke(rule, m) {
  const r = m.symbol;
  const min = rule.threshold?.minStrokePx;
  if (!r || !Array.isArray(r.strokes) || r.strokes.length === 0 || !Array.isArray(r.thinnest) || r.thinnest.length === 0 || !Number.isFinite(min)) return null;
  const under = r.thinnest.filter((x) => x.px < min);
  if (under.length) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Strokes go under ${min} px at ${under.map((x) => x.size).join(", ")} px.`,
      listed(under.map((x) => `${x.size} px: ${x.selector} is ${x.px} px`)),
    );
  }
  const smallest = Math.min(...r.thinnest.map((x) => x.size));
  return makeFinding(rule, m.width, "pass", `Every stroke stays at ${min} px or more down to ${smallest} px.`);
}

// The message names each background under the cutoff with its count of sizes; the evidence lists each
// background and size.
function contrast(rule, m) {
  const r = m.symbol;
  const min = rule.threshold?.minContrast;
  if (!r || !Array.isArray(r.contrast) || !Number.isFinite(min)) return null;
  const read = r.contrast.filter((x) => x.median !== null);
  if (read.length === 0) return null;
  const under = read.filter((x) => x.median < min);
  if (under.length) {
    const on = BACKGROUNDS.map((b) => {
      const n = new Set(under.filter((x) => x.background === b.name).map((x) => x.size)).size;
      return n > 0 ? `on ${b.name} (${b.hex}) at ${n} ${plural(n, "size", "sizes")}` : null;
    }).filter(Boolean);
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Half of the symbol's edge is under ${min}:1 ${on.join(" and ")}.`,
      listed(under.map((x) => `On ${x.background} (${x.hex}) at ${x.size} px: median edge contrast ${x.median}:1`)),
    );
  }
  const on = BACKGROUNDS.map((b) => `${b.name} (${b.hex})`).join(" and ");
  return makeFinding(rule, m.width, "pass", `Half of the symbol's edge or more reaches ${min}:1 on ${on} at every size.`);
}

export const symbolEvaluators = {
  "symbol.silhouette": silhouette,
  "symbol.detail": detail,
  "symbol.stroke": stroke,
  "symbol.contrast": contrast,
};
