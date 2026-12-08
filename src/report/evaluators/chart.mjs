import { makeFinding } from "../finding.mjs";
import { cvd, distances } from "../../measure/cvd.mjs";
import { MAX_LISTED } from "../../measure/chart-read.mjs";

// The chart evaluators. Each reads m.chart (a ChartReport) and returns null when it compared
// nothing: no chart, no bar chart with a linear value axis, no svg text, fewer than two series or colors.
// Values are compared raw against the rule's cutoffs and rounded only for the message.

const plural = (n, one, many) => (n === 1 ? one : many);
const joined = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));
const SATURATION_KEYS = ["minSaturation", "minLightness", "maxLightness"];
// A value under its cutoff shown at one decimal, or cut down to two decimals when one decimal would reach the
// cutoff (11.96 px against 12 is shown 11.96, never 12).
const shown = (v, cutoff) => {
  const one = Math.round(v * 10) / 10;
  return one >= cutoff ? Math.floor(v * 100) / 100 : one;
};
const rgbOf = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const chartsOf = (m) => m.chart?.charts ?? null;
const listed = (evidence) => evidence.slice(0, MAX_LISTED);

function baseline(rule, m) {
  const charts = chartsOf(m)?.filter((c) => c.bars && c.axis?.kind === "linear" && c.axis.baseValue !== null);
  if (!charts?.length) return null;
  const n = charts.length;
  const off = charts.filter((c) => c.axis.baseValue !== 0);
  if (off.length === 0) return makeFinding(rule, m.width, "pass", `The bars of ${n} ${plural(n, "bar chart start", "bar charts start")} at zero.`);
  const k = off.length;
  const evidence = off.map((c) => {
    const values = c.axis.ticks.map((t) => t.value);
    return `${c.selector}: the bars start at ${c.axis.baseValue}, ticks from ${Math.min(...values)} to ${Math.max(...values)}`;
  });
  return makeFinding(rule, m.width, "hint", `${k} of ${n} ${plural(n, "bar chart", "bar charts")} ${plural(k, "does", "do")} not start at zero.`, listed(evidence));
}

function labelSize(rule, m) {
  const t = rule.threshold;
  if (!hasNumbers(t, ["minLabelPx"])) return null;
  const charts = chartsOf(m)?.filter((c) => c.kind === "svg" && c.labels && c.labels.count > 0);
  if (!charts?.length) return null;
  const n = charts.length;
  const k = charts.reduce((s, c) => s + c.labels.sizes.filter((px) => px < t.minLabelPx).length, 0);
  if (k === 0) return makeFinding(rule, m.width, "pass", `Every label of the ${n} ${plural(n, "chart", "charts")} is at least ${t.minLabelPx} px.`);
  const evidence = charts.flatMap((c) => c.labels.smallest.filter((s) => s.px < t.minLabelPx).map((s) => `${c.selector}: "${s.text}" at ${shown(s.px, t.minLabelPx)} px`));
  return makeFinding(rule, m.width, "hint", `${k} chart ${plural(k, "label is", "labels are")} smaller than ${t.minLabelPx} px.`, listed(evidence));
}

function directLabels(rule, m) {
  const charts = chartsOf(m)?.filter((c) => c.kind === "svg" && (c.series?.length ?? 0) >= 2);
  if (!charts?.length) return null;
  const n = charts.length;
  const evidence = [];
  for (const c of charts) {
    const labeled = new Set((c.direct ?? []).map((d) => d.color));
    const entries = c.legend ?? [];
    const legendOnly = entries.filter((e) => !labeled.has(e.color));
    // A series named neither at the data nor in the legend.
    const inLegend = new Set(entries.map((e) => e.color));
    const s = c.series.length;
    const u = c.series.filter((x) => !labeled.has(x.color) && !inLegend.has(x.color)).length;
    const parts = [];
    if (legendOnly.length) parts.push(`${joined(legendOnly.map((e) => e.name))} only in the legend`);
    if (u === s) parts.push(`${s} series and nothing names them`);
    else if (u > 0) parts.push(`${u} of the ${s} series named nowhere`);
    if (parts.length) evidence.push(`${c.selector}: ${parts.join("; ")}`);
  }
  if (evidence.length === 0) {
    return makeFinding(rule, m.width, "pass", `Each of the ${n} ${plural(n, "chart", "charts")} with several series labels every series at the data.`);
  }
  const k = evidence.length;
  return makeFinding(
    rule, m.width, "hint",
    `${k} of ${n} ${plural(n, "chart", "charts")} with several series ${plural(k, "names them", "name them")} only in a legend or not at all.`,
    listed(evidence),
  );
}

// The saturated colors of a chart's colors, with the rule's keys (the color measurer's predicate).
const saturatedOf = (c, t) => c.colors.list.filter((x) => cvd.saturated(rgbOf(x.hex), t)).map((x) => x.hex);

function categories(rule, m) {
  const t = rule.threshold;
  if (!hasNumbers(t, ["maxCategories", ...SATURATION_KEYS])) return null;
  const charts = chartsOf(m)?.filter((c) => c.colors !== null);
  if (!charts?.length) return null;
  const n = charts.length;
  const over = charts.map((c) => ({ c, hexes: saturatedOf(c, t) })).filter((x) => x.hexes.length > t.maxCategories);
  if (over.length === 0) {
    return makeFinding(rule, m.width, "pass", `Every one of the ${n} ${plural(n, "chart", "charts")} uses at most ${t.maxCategories} saturated colors for its series.`);
  }
  const k = over.length;
  const evidence = over.map(({ c, hexes }) => `${c.selector}: ${hexes.length} saturated colors (${hexes.join(", ")})`);
  return makeFinding(rule, m.width, "hint", `${k} ${plural(k, "chart uses", "charts use")} more than ${t.maxCategories} saturated colors for their series.`, listed(evidence));
}

const viewWords = (view) => (view === "normal" ? "in normal vision" : `with ${view}`);

function colorVision(rule, m) {
  const t = rule.threshold;
  if (!hasNumbers(t, ["minDeltaE", ...SATURATION_KEYS])) return null;
  // The series colors of an svg chart; the saturated buckets of a canvas chart.
  const charts = (chartsOf(m) ?? [])
    .filter((c) => c.colors !== null)
    .map((c) => ({ c, colors: c.colors.source === "dom" ? c.colors.list.map((x) => x.hex) : saturatedOf(c, t) }))
    .filter((x) => x.colors.length >= 2);
  if (!charts.length) return null;
  const n = charts.length;
  const close = [];
  let labeledPairs = 0;
  for (const { c, colors } of charts) {
    const labeled = new Set((c.direct ?? []).map((d) => d.color));
    for (const pair of distances(colors)) {
      // Every view under minDeltaE, closest first.
      const under = cvd.VIEWS.filter((v) => pair[v] < t.minDeltaE).sort((a, b) => pair[a] - pair[b]);
      if (!under.length) continue;
      if (labeled.has(pair.a) && labeled.has(pair.b)) {
        labeledPairs += 1;
        continue;
      }
      close.push({ c, pair, under, closest: pair[under[0]] });
    }
  }
  const views = "normal vision, protanopia, deuteranopia, tritanopia and grayscale";
  if (close.length === 0) {
    if (labeledPairs === 0) {
      return makeFinding(rule, m.width, "pass", `Every pair of series colors in ${n} ${plural(n, "chart", "charts")} stays at least Delta E ${t.minDeltaE} apart in ${views}.`);
    }
    return makeFinding(
      rule, m.width, "pass",
      `Every pair of series colors in ${n} ${plural(n, "chart", "charts")} stays at least Delta E ${t.minDeltaE} apart in every view, except ${labeledPairs} ${plural(labeledPairs, "pair whose series are", "pairs whose series are")} both labeled at the data.`,
    );
  }
  const k = close.length;
  const evidence = close
    .sort((x, y) => x.closest - y.closest)
    .map(({ c, pair, under }) => `${c.selector}: ${pair.a} and ${pair.b}, ${under.map((v) => `Delta E ${shown(pair[v], t.minDeltaE)} ${viewWords(v)}`).join(", ")}`);
  return makeFinding(
    rule, m.width, "hint",
    `${k} ${plural(k, "pair of series colors is", "pairs of series colors are")} closer than Delta E ${t.minDeltaE} in at least one view.`,
    listed(evidence),
  );
}

export const chartEvaluators = {
  "chart.baseline": baseline,
  "chart.label-size": labelSize,
  "chart.direct-labels": directLabels,
  "chart.categories": categories,
  "chart.cvd": colorVision,
};
