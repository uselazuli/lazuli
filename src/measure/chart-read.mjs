// Chart geometry: pure functions, no browser. The composition reader `read: "chart"`
// (in-page/composition.js) returns RawChart data; readChart turns one into a chart reading: series by paint,
// bars and their shared base, the value axis fitted from numeric tick labels, legend entries and direct labels.
// Every constant below is a definition or a measurement tolerance fixed before any chart was
// measured, never a rule cutoff and never edited after a reading. Rule cutoffs live in rules/data only.

// An svg or canvas smaller than this on either side is not a chart (icons, sparklines in table cells).
export const MIN_CHART_SIDE_PX = 120;
// An svg with no chart word is a chart only with at least this many data marks (and 2 numeric texts).
export const MIN_MARKS = 3;
// The numeric texts an svg with no chart word needs to be a chart.
const MIN_NUMERIC_TEXTS = 2;
// A chart word, matched against whole tokens of the role, aria-roledescription, aria-label,
// class and id of the element or its ancestors up to CONTAINER_LEVELS: the tokens are the lowercase value
// split on [^a-z0-9áà]+. A token equal to chart, graph, plot or grafico (singular or plural, with or without
// the accent), or a chart library name as a whole token (`vega-embed` splits into the
// tokens vega and embed and matches; `vegan`, `vegano` and `vegas` do not). `graphic`, `typography` or
// `paragraph` do not match.
export const CHART_WORDS = /^(?:charts?|graphs?|plots?|gr[aá]ficos?|recharts|highcharts|apexcharts|echarts|chartjs|plotly|vega)$/;
export const CONTAINER_LEVELS = 3;
// A legend (class, id or aria-label).
export const LEGEND_WORD = /legend/i;
// An axis, grid or tick shape (class or id on the shape or an ancestor inside the svg): not a data mark.
export const AXIS_WORDS = /axis|grid|tick/i;
// The composition tolerance: two edges within 2 px are one edge.
export const ALIGN_PX = 2;
// A legend swatch drawn by an HTML element is at most this many px on both sides.
export const SWATCH_PX = 24;
// A text this close to a mark labels it.
export const LABEL_GAP_PX = 8;
export const MIN_BARS = 2;
// Measurement tolerances: a base value within 1 percent of the tick range is zero; ticks are linear when
// every tick lies within 1 percent of the tick range of the fitted line.
export const ZERO_SHARE = 0.01;
export const LINEAR_SHARE = 0.01;
// Trailing number suffixes and their scale; currency signs are stripped.
export const NUMBER_SUFFIXES = { "%": 1, k: 1e3, K: 1e3, mil: 1e3, M: 1e6, mi: 1e6, B: 1e9, bi: 1e9 };
const CURRENCY = /^(?:R\$|\$|€|£)/;
// Sampling limits, noted when they cut.
export const MAX_CHARTS = 12;
export const MAX_MARKS = 2000;
export const MAX_TEXTS = 500;
export const MAX_SERIES = 20;
export const MAX_LISTED = 10;

// The options of the composition reader, regexes passed as { source, flags }.
const rx = (r) => ({ source: r.source, flags: r.flags });
export const READER_OPTS = {
  read: "chart",
  keepPinned: true,
  minSide: MIN_CHART_SIDE_PX,
  chartWords: rx(CHART_WORDS),
  legendWord: rx(LEGEND_WORD),
  axisWords: rx(AXIS_WORDS),
  containerLevels: CONTAINER_LEVELS,
  maxCharts: MAX_CHARTS,
  maxMarks: MAX_MARKS,
  maxTexts: MAX_TEXTS,
  swatchPx: SWATCH_PX,
};

const plural = (n, one, many) => (n === 1 ? one : many);

// ---- numbers ----
const SUFFIX = new RegExp(`\\s*(${Object.keys(NUMBER_SUFFIXES).sort((a, b) => b.length - a.length).map((s) => s.replace(/[%$]/g, "\\$&")).join("|")})$`);
// Digits with group separators of exactly three digits (one separator kind) and an optional decimal part
// with the other separator; or plain digits with one decimal separator.
const GROUPED = /^(\d{1,3})((?:([.,])\d{3})(?:\3\d{3})*)(?:([.,])(\d+))?$/;
const PLAIN = /^(\d+)(?:[.,](\d+))?$/;

// A tick label as a number: optional sign (- or U+2212), currency signs stripped, one decimal separator,
// group separators of exactly three digits (1.000 and 1,000 are 1000; 2,5 and 2.5 are 2.5; 1.000,5 is
// 1000.5), a trailing NUMBER_SUFFIXES entry scales. No-break and thin spaces are spaces. Anything else
// (a date, a word) is null. Known limit: 0,125 and 1.000 always read as thousands.
export function parseNumber(text) {
  let s = String(text ?? "").replace(/[   ]/g, " ").trim();
  let sign = 1;
  const takeSign = () => {
    if (/^[-−+]/.test(s)) {
      if (s[0] !== "+") sign = -sign;
      s = s.slice(1).trim();
    }
  };
  takeSign();
  if (CURRENCY.test(s)) {
    s = s.replace(CURRENCY, "").trim();
    takeSign();
  }
  let scale = 1;
  const suffix = SUFFIX.exec(s);
  if (suffix) {
    scale = NUMBER_SUFFIXES[suffix[1]];
    s = s.slice(0, suffix.index);
  }
  let value;
  const g = GROUPED.exec(s);
  if (g && (!g[4] || g[4] !== g[3])) {
    value = Number(`${g[1]}${g[2].replace(/[.,]/g, "")}${g[5] ? `.${g[5]}` : ""}`);
  } else {
    const p = PLAIN.exec(s);
    if (!p) return null;
    value = Number(`${p[1]}${p[2] ? `.${p[2]}` : ""}`);
  }
  return sign * value * scale || 0;
}

// ---- boxes ----
const right = (b) => b.x + b.w;
const bottom = (b) => b.y + b.h;
const cx = (b) => b.x + b.w / 2;
const cy = (b) => b.y + b.h / 2;
const near = (a, b) => Math.abs(a - b) <= ALIGN_PX;
const unionBox = (boxes) => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map(right)) - x, h: Math.max(...boxes.map(bottom)) - y };
};
const contains = (outer, inner) =>
  inner.x >= outer.x - ALIGN_PX && inner.y >= outer.y - ALIGN_PX && right(inner) <= right(outer) + ALIGN_PX && bottom(inner) <= bottom(outer) + ALIGN_PX;
const overlaps = (a, b) => Math.min(right(a), right(b)) > Math.max(a.x, b.x) && Math.min(bottom(a), bottom(b)) > Math.max(a.y, b.y);
// Distance between two boxes (0 when they touch or overlap).
const gap = (a, b) => {
  const dx = Math.max(0, a.x - right(b), b.x - right(a));
  const dy = Math.max(0, a.y - bottom(b), b.y - bottom(a));
  return Math.hypot(dx, dy);
};

// ---- series ----
// The data marks: not axis-like, not in a legend, not straight, color read, and not a background (a rect
// whose box holds every other candidate's box).
function dataMarks(marks) {
  const list = marks.filter((m) => !m.axisLike && !m.inLegend && !m.straight && m.color !== null);
  return list.filter((m) => !(m.tag === "rect" && list.length > 1 && list.every((o) => o === m || contains(m.box, o.box))));
}

function seriesAll(marks) {
  const groups = new Map();
  for (const m of dataMarks(marks)) {
    const g = groups.get(m.color) ?? [];
    g.push(m);
    groups.set(m.color, g);
  }
  return [...groups].map(([color, list]) => {
    const fills = list.filter((m) => m.shape === "fill").length;
    return { color, shape: fills * 2 >= list.length ? "fill" : "stroke", marks: list.length, box: unionBox(list.map((m) => m.box)) };
  }).sort((a, b) => b.marks - a.marks || (a.color < b.color ? -1 : a.color > b.color ? 1 : 0));
}

// The series of a chart: data marks grouped by color, the first MAX_SERIES by mark count, ties by color.
export function seriesOf(marks) {
  return seriesAll(marks).slice(0, MAX_SERIES);
}

// ---- bars ----
// A filled rect, or a filled path or polygon of 4 vertices (5 when it closes on its first point).
const rectLike = (m) => m.shape === "fill" && (m.tag === "rect" || ((m.tag === "path" || m.tag === "polygon") && (m.points === 4 || m.points === 5)));
const spread = (values) => Math.max(...values) - Math.min(...values);

// The bar candidates of a chart (every series together) and the orientation their sizes allow.
function barShape(marks) {
  const bars = dataMarks(marks).filter(rectLike).map((m) => m.box);
  if (bars.length < MIN_BARS) return null;
  const vertical = spread(bars.map((b) => b.w)) <= ALIGN_PX;
  const horizontal = spread(bars.map((b) => b.h)) <= ALIGN_PX;
  return vertical || horizontal ? { bars, vertical, horizontal } : null;
}

// One base line every bar ends on, within ALIGN_PX. Vertical bars prefer the bottom line, horizontal the left.
function baseOf(bars, lo, hi, preferHi) {
  const candidates = bars.flatMap((b) => (preferHi ? [hi(b), lo(b)] : [lo(b), hi(b)]));
  for (const line of candidates) {
    if (bars.every((b) => near(lo(b), line) || near(hi(b), line))) {
      const before = bars.filter((b) => near(hi(b), line) && !near(lo(b), line)).length;
      const after = bars.filter((b) => near(lo(b), line) && !near(hi(b), line)).length;
      return { base: line, sides: before && after ? "both" : "one" };
    }
  }
  return null;
}

// The bars of a chart: filled rect or rect-like data marks, at least MIN_BARS, of one width (vertical) or
// height (horizontal) within ALIGN_PX, all ending on one base line within ALIGN_PX ("both" when bars lie
// on both sides of it). null otherwise (stacked or floating bars share no base).
export function barsOf(marks) {
  const shape = barShape(marks);
  if (!shape) return null;
  const { bars } = shape;
  if (shape.vertical) {
    const b = baseOf(bars, (x) => x.y, bottom, true);
    if (b) return { orientation: "vertical", bars, ...b };
  }
  if (shape.horizontal) {
    const b = baseOf(bars, (x) => x.x, right, false);
    if (b) return { orientation: "horizontal", bars, ...b };
  }
  return null;
}

// ---- value axis ----
// Display precision of a base value, not a cutoff: the fitted base is rounded to the power of ten at or
// under the value one px stands for (60 units over 480 px gives tenths), so sub-pixel offsets of the tick
// text boxes do not print. The zero test uses the raw value.
const roundToPx = (v, perPx) => {
  const step = 10 ** Math.floor(Math.log10(perPx));
  return Math.round(v / step) * step;
};
const clean = (v) => Number(v.toPrecision(12)) || 0;

// The value axis of a bar chart: the numeric texts on the value side of the bars (left or right for
// vertical bars, below or above for horizontal, the side with more), one per distinct position; "none"
// under two; a least squares line of value against position; "not-linear" when a tick lies more than
// LINEAR_SHARE of the tick range from the line; else baseValue is the value of the tick whose text box
// holds the base line (within ALIGN_PX on the position axis; the nearest such tick by center), since a label
// can sit on its tick by its baseline, center or top; with no such tick, the line at
// the base, 0 when within ZERO_SHARE of the tick range.
export function valueAxis(texts, bars) {
  const plot = unionBox(bars.bars);
  const vertical = bars.orientation === "vertical";
  const numeric = texts.filter((t) => !t.inLegend).map((t) => ({ t, value: parseNumber(t.text) })).filter((n) => n.value !== null);
  const sides = vertical
    ? [numeric.filter((n) => right(n.t.box) <= plot.x + ALIGN_PX), numeric.filter((n) => n.t.box.x >= right(plot) - ALIGN_PX)]
    : [numeric.filter((n) => n.t.box.y >= bottom(plot) - ALIGN_PX), numeric.filter((n) => bottom(n.t.box) <= plot.y + ALIGN_PX)];
  const side = sides[1].length > sides[0].length ? sides[1] : sides[0];
  const ticks = [];
  for (const n of side) {
    const at = vertical ? cy(n.t.box) : cx(n.t.box);
    if (!ticks.some((k) => near(k.at, at))) ticks.push({ value: n.value, at, box: n.t.box });
  }
  const out = ticks.map(({ value, at }) => ({ value, at }));
  if (ticks.length < 2) return { kind: "none", ticks: out, baseValue: null };
  const n = ticks.length;
  const mx = ticks.reduce((s, k) => s + k.at, 0) / n;
  const my = ticks.reduce((s, k) => s + k.value, 0) / n;
  const sxx = ticks.reduce((s, k) => s + (k.at - mx) ** 2, 0);
  const sxy = ticks.reduce((s, k) => s + (k.at - mx) * (k.value - my), 0);
  const slope = sxy / sxx;
  const fit = (at) => my + slope * (at - mx);
  const range = spread(ticks.map((k) => k.value));
  if (!(range > 0) || ticks.some((k) => Math.abs(k.value - fit(k.at)) > LINEAR_SHARE * range)) {
    return { kind: "not-linear", ticks: out, baseValue: null };
  }
  const lo = (b) => (vertical ? b.y : b.x);
  const hi = (b) => (vertical ? bottom(b) : right(b));
  const holding = ticks
    .filter((k) => bars.base >= lo(k.box) - ALIGN_PX && bars.base <= hi(k.box) + ALIGN_PX)
    .sort((a, b) => Math.abs(a.at - bars.base) - Math.abs(b.at - bars.base));
  if (holding.length) return { kind: "linear", ticks: out, baseValue: holding[0].value };
  const base = fit(bars.base);
  return { kind: "linear", ticks: out, baseValue: Math.abs(base) <= ZERO_SHARE * range ? 0 : clean(roundToPx(base, Math.abs(slope))) };
}

// ---- texts ----
// Texts outside the plot box that share a center line (row or column) within ALIGN_PX with at least two
// other such texts: tick and category rows and columns.
export function axisTexts(texts, plot) {
  const outside = texts.filter((t) => !overlaps(t.box, plot));
  const found = new Set();
  for (const t of outside) {
    const row = outside.filter((o) => o !== t && near(cy(o.box), cy(t.box))).length;
    const col = outside.filter((o) => o !== t && near(cx(o.box), cx(t.box))).length;
    if (row >= 2 || col >= 2) found.add(t);
  }
  return found;
}

// Each legend swatch whose color is a series color, paired with the nearest legend text on its row (center
// within ALIGN_PX vertically, the text to its right). One entry per color, in swatch order.
export function legendEntries(legend, series) {
  if (!legend) return [];
  const colors = new Set(series.map((s) => s.color));
  const out = [];
  for (const sw of legend.swatches) {
    if (!colors.has(sw.color) || out.some((e) => e.color === sw.color)) continue;
    const onRow = legend.texts
      .filter((t) => near(cy(t.box), cy(sw.box)) && t.box.x >= right(sw.box) - ALIGN_PX)
      .sort((a, b) => a.box.x - b.box.x);
    if (onRow.length) out.push({ color: sw.color, name: onRow[0].text });
  }
  return out;
}

// Direct labels: non-numeric texts, not in the legend and not axis texts. A text in a series color labels
// that series; otherwise it labels at most one series: the one whose nearest data mark box
// is closest, within LABEL_GAP_PX (a tie labels none).
export function directLabels(series, marks, texts, axis, legend) {
  const out = new Map(series.map((s) => [s.color, []]));
  const data = dataMarks(marks).filter((m) => out.has(m.color));
  const legendTexts = new Set(legend?.texts ?? []);
  for (const t of texts) {
    if (t.inLegend || legendTexts.has(t) || axis.has(t) || parseNumber(t.text) !== null) continue;
    if (out.has(t.color)) {
      out.get(t.color).push(t.text);
      continue;
    }
    let best = null;
    let bestGap = Infinity;
    let tie = false;
    for (const s of series) {
      const d = Math.min(...data.filter((m) => m.color === s.color).map((m) => gap(t.box, m.box)));
      if (d < bestGap) {
        best = s.color;
        bestGap = d;
        tie = false;
      } else if (d === bestGap) {
        tie = true;
      }
    }
    if (best !== null && !tie && bestGap <= LABEL_GAP_PX) out.get(best).push(t.text);
  }
  return out;
}

// ---- the axis of a word-less svg ----
// Definition, not a cutoff: texts on one line share an edge or
// center within this many px.
export const AXIS_LINE_PX = 1;

// Whether the texts hold an axis for the marks: at least 2 numeric texts (not in a legend) on one line, lying
// along one edge of the marks' box: left or right of it with the same left, right or center x within
// AXIS_LINE_PX (a vertical axis), or below or above it with the same bottom, top or center y (one text
// baseline: a horizontal axis).
export function hasAxis(texts, marks) {
  if (!marks.length) return false;
  const plot = unionBox(marks.map((m) => m.box));
  const boxes = texts.filter((t) => !t.inLegend && parseNumber(t.text) !== null).map((t) => t.box);
  const lined = (list, keys) => keys.some((key) => list.some((a) => list.filter((b) => Math.abs(key(a) - key(b)) <= AXIS_LINE_PX).length >= 2));
  const xs = [(b) => b.x, right, cx];
  const ys = [(b) => b.y, bottom, cy];
  return (
    lined(boxes.filter((b) => right(b) <= plot.x + ALIGN_PX), xs) ||
    lined(boxes.filter((b) => b.x >= right(plot) - ALIGN_PX), xs) ||
    lined(boxes.filter((b) => b.y >= bottom(plot) - ALIGN_PX), ys) ||
    lined(boxes.filter((b) => bottom(b) <= plot.y + ALIGN_PX), ys)
  );
}

// ---- the chart ----
const keyOf = (t) => `${t.selector}|${t.text}|${t.box.x},${t.box.y}`;

// A chart reading from a RawChart, or null when it is not a chart: an svg is one when a chart word names it
// or it holds at least MIN_MARKS data marks and 2 numeric texts that form an axis along their edge (hasAxis);
// a canvas only when a chart word names it.
export function readChart(raw) {
  const head = { index: raw.index, kind: raw.kind, selector: raw.selector, box: raw.box, name: raw.name };
  if (raw.kind === "canvas") {
    if (!raw.chartWord) return null;
    return {
      ...head, series: null, bars: null, axis: null, labels: null, legend: null, direct: null,
      notes: [`${raw.selector} is a canvas: its baseline, labels and legend are drawn as pixels and were not read.`],
    };
  }
  const data = dataMarks(raw.marks);
  const numeric = raw.texts.filter((t) => parseNumber(t.text) !== null).length;
  // A candidate with no marks is not a chart, whatever word names it.
  if (!raw.marks.length || (!raw.chartWord && !(data.length >= MIN_MARKS && numeric >= MIN_NUMERIC_TEXTS && hasAxis(raw.texts, data)))) return null;
  const notes = [];
  const all = seriesAll(raw.marks);
  const series = all.slice(0, MAX_SERIES);
  if (all.length > MAX_SERIES) notes.push(`${raw.selector}: the first ${MAX_SERIES} of ${all.length} series were read.`);
  const bars = barsOf(raw.marks);
  let axis = null;
  if (bars) {
    axis = valueAxis(raw.texts, bars);
    if (axis.kind === "none") notes.push(`${raw.selector}: the bars have no value axis labels; the baseline was not read.`);
    if (axis.kind === "not-linear") notes.push(`${raw.selector}: the value axis is not linear (ticks ${axis.ticks.map((k) => k.value).join(", ")}); the baseline was not read.`);
  } else if (barShape(raw.marks)) {
    notes.push(`${raw.selector}: the bars do not share one base (stacked or floating); the baseline was not read.`);
  }
  const own = new Set(raw.texts.map(keyOf));
  const labelTexts = [...raw.texts, ...(raw.legend?.texts ?? []).filter((t) => !own.has(keyOf(t)))];
  const labels = labelTexts.length
    ? {
        count: labelTexts.length,
        minPx: Math.min(...labelTexts.map((t) => t.px)),
        // Every label size, ascending (the label-size evaluator counts past the listed ones).
        sizes: labelTexts.map((t) => t.px).sort((a, b) => a - b),
        smallest: labelTexts
          .map((t, i) => ({ t, i }))
          .sort((a, b) => a.t.px - b.t.px || a.i - b.i)
          .slice(0, MAX_LISTED)
          .map(({ t }) => ({ text: t.text, px: t.px, selector: t.selector })),
      }
    : null;
  const legend = raw.legend ? legendEntries(raw.legend, series) : null;
  const plot = data.length ? unionBox(data.map((m) => m.box)) : null;
  const axisSet = plot ? axisTexts(raw.texts, plot) : new Set();
  const direct = [...directLabels(series, raw.marks, raw.texts, axisSet, raw.legend)]
    .filter(([, names]) => names.length)
    .map(([color, names]) => ({ color, names }));
  if (raw.unread.paint) {
    const n = raw.unread.paint;
    notes.push(`${raw.selector}: ${n} ${plural(n, "mark paints with a gradient or pattern; its color was not read.", "marks paint with a gradient or pattern; their colors were not read.")}`);
  }
  if (raw.unread.clip) {
    const n = raw.unread.clip;
    notes.push(`${raw.selector}: ${n} ${plural(n, "mark sits", "marks sit")} under a clip path that is not one rect; it was not applied.`);
  }
  if (raw.cut.marks) notes.push(`${raw.selector}: the first ${MAX_MARKS} marks were read.`);
  if (raw.cut.texts) notes.push(`${raw.selector}: the first ${MAX_TEXTS} texts were read.`);
  return { ...head, series, bars, axis, labels, legend, direct, notes };
}
