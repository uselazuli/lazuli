import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import {
  hasAxis, CHART_WORDS, READER_OPTS, ZERO_SHARE, axisTexts, barsOf, directLabels, legendEntries, parseNumber, readChart, seriesOf, valueAxis,
} from "../src/measure/chart-read.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// The color tests recolor bars-zero, lines-legend, lines-direct and canvas-bars: no test here pins
// their hex values; series are compared by count, shape, base and names.

const composition = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

// ---- pure units ----
const b = (x, y, w, h) => ({ x, y, w, h });
const mark = (box, extra = {}) => ({
  tag: "rect", selector: "rect", shape: "fill", color: "#112233", box, points: null, straight: false, axisLike: false, inLegend: false, ...extra,
});
const text = (t, box, extra = {}) => ({ text: t, selector: "text", box, px: 14, color: "#333333", inLegend: false, ...extra });

test("parseNumber reads 1.000 and 1,000 as 1000, 2,5 and 2.5 as 2.5, 1.000,5 as 1000.5, R$ 2 mil as 2000, 40% as 40 and 10k as 10000, and Jan, 2026-01 and empty as null", () => {
  assert.equal(parseNumber("1.000"), 1000);
  assert.equal(parseNumber("1,000"), 1000);
  assert.equal(parseNumber("2,5"), 2.5);
  assert.equal(parseNumber("2.5"), 2.5);
  assert.equal(parseNumber("1.000,5"), 1000.5);
  assert.equal(parseNumber("1,000.5"), 1000.5);
  assert.equal(parseNumber("R$ 2 mil"), 2000);
  assert.equal(parseNumber("40%"), 40);
  assert.equal(parseNumber("10k"), 10000);
  assert.equal(parseNumber("1,5 mi"), 1500000);
  assert.equal(parseNumber("-25"), -25);
  assert.equal(parseNumber("0"), 0);
  assert.equal(parseNumber("Jan"), null);
  assert.equal(parseNumber("2026-01"), null);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("1.000.5"), null);
});

test("parseNumber reads the minus sign U+2212 and no-break spaces", () => {
  assert.equal(parseNumber(`${String.fromCharCode(0x2212)}10`), -10);
  assert.equal(parseNumber(`R$${String.fromCharCode(0xa0)}1.000`), 1000);
  assert.equal(parseNumber(`R$${String.fromCharCode(0x202f)}3.000`), 3000);
});

// Vertical bars from y = 280 (bottom) and ticks left of them, 48 px per 10 from 50 at y = 280.
const vertical = { orientation: "vertical", bars: [b(100, 232, 60, 48), b(220, 112, 60, 168)], base: 280, sides: "one" };
const ticksLeft = (values, at) => values.map((v, i) => text(String(v), b(40, at(i) - 8, 20, 16)));

test("valueAxis fits ticks 50 to 100 and reads the base at 50", () => {
  const axis = valueAxis(ticksLeft([50, 60, 70, 80, 90, 100], (i) => 280 - 48 * i), vertical);
  assert.equal(axis.kind, "linear");
  assert.equal(axis.ticks.length, 6);
  assert.equal(axis.baseValue, 50);
});

test("valueAxis sets a base within ZERO_SHARE to 0", () => {
  // Ticks 25 to 100 at 2.4 px per unit, no 0 tick; the base sits 1 px below where 0 would be: 0.42 units
  // under 0, within ZERO_SHARE of the tick range 75. No tick text box holds the base, so the fit decides.
  const axis = valueAxis(ticksLeft([25, 50, 75, 100], (i) => 219 - 60 * i), vertical);
  assert.ok(1 / 2.4 < ZERO_SHARE * 75);
  assert.equal(axis.kind, "linear");
  assert.equal(axis.baseValue, 0);
});

test("valueAxis takes the value of the tick whose text box holds the base", () => {
  // Labels drawn on their alphabetic baseline sit above the tick: the box holds the tick line at its bottom.
  const above = [0, 25, 50, 75, 100].map((v, i) => text(String(v), b(40, 280 - 60 * i - 13, 20, 16)));
  const axis = valueAxis(above, vertical);
  assert.equal(axis.kind, "linear");
  assert.equal(axis.baseValue, 0);
  assert.deepEqual(Object.keys(axis.ticks[0]), ["value", "at"]);
});

test("valueAxis on ticks 1, 10, 100, 1000 at equal steps is not linear", () => {
  const axis = valueAxis(ticksLeft([1, 10, 100, 1000], (i) => 280 - 80 * i), vertical);
  assert.equal(axis.kind, "not-linear");
  assert.equal(axis.baseValue, null);
  assert.deepEqual(axis.ticks.map((t) => t.value), [1, 10, 100, 1000]);
});

test("valueAxis with one numeric text is none", () => {
  const axis = valueAxis([text("100", b(40, 32, 20, 16)), text("Jan", b(110, 290, 30, 16))], vertical);
  assert.equal(axis.kind, "none");
});

test("barsOf finds both sides around one base", () => {
  const bars = barsOf([mark(b(100, 88, 60, 72)), mark(b(220, 160, 60, 48)), mark(b(340, 52, 60, 108))]);
  assert.equal(bars.orientation, "vertical");
  assert.equal(bars.base, 160);
  assert.equal(bars.sides, "both");
  assert.equal(bars.bars.length, 3);
});

test("barsOf reads horizontal bars from their left end and gives null for stacked segments", () => {
  const h = barsOf([mark(b(100, 40, 400, 40)), mark(b(100, 100, 240, 40)), mark(b(100, 160, 320, 40))]);
  assert.equal(h.orientation, "horizontal");
  assert.equal(h.base, 100);
  assert.equal(h.sides, "one");
  const stacked = [mark(b(100, 232, 60, 48)), mark(b(100, 160, 60, 72), { color: "#445566" }), mark(b(220, 208, 60, 72)), mark(b(220, 112, 60, 96), { color: "#445566" })];
  assert.equal(barsOf(stacked), null);
});

test("seriesOf drops a background rect, straight grid lines, axis-like and legend shapes", () => {
  const marks = [
    mark(b(0, 0, 600, 320), { color: "#ffffff" }),
    mark(b(60, 160, 500, 1), { tag: "line", shape: "stroke", color: "#dddddd", points: 2, straight: true }),
    mark(b(60, 40, 1, 240), { tag: "path", shape: "stroke", color: "#666666", points: 2, axisLike: true }),
    mark(b(560, 54, 12, 12), { color: "#aa0000", inLegend: true }),
    mark(b(100, 184, 60, 96), { color: "#aa0000" }),
    mark(b(220, 112, 60, 168), { color: "#aa0000" }),
    mark(b(160, 150, 60, 130), { color: "#00aa00" }),
    mark(b(400, 20, 100, 100), { tag: "path", shape: "stroke", color: "#0000aa", points: 5, straight: false, box: b(400, 20, 100, 100) }),
  ];
  const series = seriesOf(marks);
  assert.deepEqual(series.map((s) => [s.color, s.shape, s.marks]), [["#aa0000", "fill", 2], ["#0000aa", "stroke", 1], ["#00aa00", "fill", 1]]);
});

test("legendEntries pairs each swatch with the text on its right", () => {
  const legend = {
    selector: "g.legend",
    swatches: [{ color: "#aa0000", box: b(560, 54, 12, 12) }, { color: "#00aa00", box: b(560, 104, 12, 12) }, { color: "#999999", box: b(560, 154, 12, 12) }],
    texts: [
      text("Before", b(500, 52, 40, 16), { inLegend: true }),
      text("Online", b(578, 52, 40, 16), { inLegend: true }),
      text("Stores", b(578, 102, 44, 16), { inLegend: true }),
      text("Other", b(578, 152, 40, 16), { inLegend: true }),
    ],
  };
  const series = [{ color: "#aa0000" }, { color: "#00aa00" }];
  assert.deepEqual(legendEntries(legend, series), [{ color: "#aa0000", name: "Online" }, { color: "#00aa00", name: "Stores" }]);
});

test("directLabels skips category labels below the bars", () => {
  const marks = [mark(b(100, 184, 60, 96), { color: "#aa0000" }), mark(b(220, 112, 60, 168), { color: "#aa0000" }), mark(b(340, 148, 60, 132), { color: "#aa0000" })];
  const texts = [
    text("Jan", b(118, 284, 24, 16)), text("Feb", b(238, 284, 24, 16)), text("Mar", b(358, 284, 24, 16)),
    text("Peak", b(222, 94, 30, 16)),
    text("40", b(120, 168, 16, 12)),
  ];
  const series = seriesOf(marks);
  const axis = axisTexts(texts, b(100, 112, 300, 168));
  assert.deepEqual([...axis].map((t) => t.text), ["Jan", "Feb", "Mar"]);
  const direct = directLabels(series, marks, texts, axis, null);
  assert.deepEqual([...direct], [["#aa0000", ["Peak"]]]);
});

test("directLabels gives a text equally near two series to neither", () => {
  const marks = [mark(b(80, 40, 440, 100), { tag: "path", shape: "stroke", color: "#aa0000", points: 5 }), mark(b(80, 60, 440, 100), { tag: "path", shape: "stroke", color: "#00aa00", points: 5 })];
  const series = seriesOf(marks);
  const direct = directLabels(series, marks, [text("Launch", b(280, 90, 40, 16))], new Set(), null);
  assert.deepEqual([...direct], [["#00aa00", []], ["#aa0000", []]]);
});

test("directLabels takes a text in a series color for that series, wherever it stands", () => {
  const marks = [mark(b(100, 184, 60, 96), { color: "#aa0000" }), mark(b(300, 112, 60, 168), { color: "#00aa00" })];
  const series = seriesOf(marks);
  const direct = directLabels(series, marks, [text("Retail", b(500, 20, 40, 16), { color: "#aa0000" })], new Set(), null);
  assert.deepEqual(direct.get("#aa0000"), ["Retail"]);
  assert.deepEqual(direct.get("#00aa00"), []);
});

test("readChart: a candidate with no marks is not a chart, even with a chart word", () => {
  const raw = {
    index: 0, kind: "svg", selector: "svg.chart", box: b(40, 40, 600, 320), name: null, chartWord: true, background: "#ffffff",
    marks: [], texts: [text("Revenue", b(60, 60, 80, 16))], legend: null, cut: { marks: false, texts: false }, unread: { paint: 0, clip: 0 },
  };
  assert.equal(readChart(raw), null);
});

test("CHART_WORDS takes library names as whole tokens only", () => {
  for (const t of ["vega", "recharts", "highcharts", "chart", "graficos"]) assert.ok(CHART_WORDS.test(t), t);
  for (const t of ["vegan", "vegano", "vegas", "rechartsx", "graphic", "typography"]) assert.ok(!CHART_WORDS.test(t), t);
});

test("readChart notes stacked bars and canvas charts", () => {
  const raw = {
    index: 0, kind: "svg", selector: "svg.chart", box: b(40, 40, 600, 320), name: null, chartWord: true, background: "#ffffff",
    marks: [mark(b(100, 232, 60, 48)), mark(b(100, 160, 60, 72), { color: "#445566" }), mark(b(220, 208, 60, 72)), mark(b(220, 112, 60, 96), { color: "#445566" })],
    texts: [], legend: null, cut: { marks: false, texts: false }, unread: { paint: 0, clip: 0 },
  };
  const c = readChart(raw);
  assert.equal(c.bars, null);
  assert.ok(c.notes.includes("svg.chart: the bars do not share one base (stacked or floating); the baseline was not read."));
  const canvas = readChart({ ...raw, kind: "canvas", selector: "canvas#orders", marks: [] });
  assert.deepEqual(canvas.notes, ["canvas#orders is a canvas: its baseline, labels and legend are drawn as pixels and were not read."]);
  assert.equal(readChart({ ...raw, kind: "canvas", chartWord: false }), null);
});

// ---- the reader on fixtures ----

// Opens a fixture and evaluates the chart reader with its constants, then readChart on each.
async function readFixture(name, width = 1440) {
  const file = fileURLToPath(new URL(`./fixtures/charts/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    const raw = await page.evaluate(`(${composition})(${JSON.stringify(READER_OPTS)})`);
    return { raw, charts: raw.charts.map(readChart).filter(Boolean) };
  } finally {
    await page.context().close();
  }
}
const one = async (name) => {
  const { charts } = await readFixture(name);
  assert.equal(charts.length, 1, `${name} reads one chart`);
  return charts[0];
};

test("bars-zero reads one series, vertical bars and base 0", { skip: noBrowser }, async () => {
  const c = await one("bars-zero.html");
  assert.equal(c.kind, "svg");
  assert.equal(c.name, "Sales by month");
  assert.equal(c.series.length, 1);
  assert.equal(c.series[0].shape, "fill");
  assert.equal(c.series[0].marks, 4);
  assert.equal(c.bars.orientation, "vertical");
  assert.equal(c.bars.sides, "one");
  assert.equal(c.axis.kind, "linear");
  assert.deepEqual(c.axis.ticks.map((t) => t.value), [0, 25, 50, 75, 100]);
  assert.equal(c.axis.baseValue, 0);
  assert.equal(c.labels.minPx, 14);
  assert.deepEqual(c.notes, []);
});

test("bars-truncated reads base 50", { skip: noBrowser }, async () => {
  const c = await one("bars-truncated.html");
  assert.equal(c.axis.kind, "linear");
  assert.equal(c.axis.baseValue, 50);
});

test("bars-horizontal-truncated reads horizontal bars and base 40", { skip: noBrowser }, async () => {
  const c = await one("bars-horizontal-truncated.html");
  assert.equal(c.bars.orientation, "horizontal");
  assert.equal(c.axis.kind, "linear");
  assert.equal(c.axis.ticks.length, 7);
  assert.equal(c.axis.baseValue, 40);
});

test("bars-negative reads both sides and base 0", { skip: noBrowser }, async () => {
  const c = await one("bars-negative.html");
  assert.equal(c.bars.sides, "both");
  assert.deepEqual(c.axis.ticks.map((t) => t.value), [-50, -25, 0, 25, 50]);
  assert.equal(c.axis.baseValue, 0);
});

test("bars-stacked reads no shared base and notes it", { skip: noBrowser }, async () => {
  const c = await one("bars-stacked.html");
  assert.equal(c.series.length, 2);
  assert.equal(c.bars, null);
  assert.ok(c.notes.includes("svg.chart: the bars do not share one base (stacked or floating); the baseline was not read."));
});

test("tick labels on their alphabetic baseline or hanging from the tick read base 0", { skip: noBrowser }, async () => {
  for (const name of ["bars-baseline-alphabetic.html", "bars-baseline-hanging.html"]) {
    const c = await one(name);
    assert.equal(c.axis.kind, "linear", name);
    assert.equal(c.axis.baseValue, 0, name);
  }
});

test("vega-embed reads a chart; a decorative svg in div.vegan-menu does not", { skip: noBrowser }, async () => {
  const c = await one("vega-embed.html");
  assert.equal(c.selector, "svg.marks");
  assert.equal(c.axis.baseValue, 0);
});

test("paint-clip notes a gradient mark and a clip that is not one rect, drops an opacity 0 series and names the chart by its title", { skip: noBrowser }, async () => {
  const { raw, charts } = await readFixture("paint-clip.html");
  const c = charts[0];
  assert.equal(c.name, "Visits by week");
  assert.equal(raw.charts[0].unread.paint, 1);
  assert.equal(raw.charts[0].unread.clip, 3);
  // The notes name the chart they concern.
  assert.ok(c.notes.includes("svg.chart: 1 mark paints with a gradient or pattern; its color was not read."), c.notes.join("\n"));
  assert.ok(c.notes.includes("svg.chart: 3 marks sit under a clip path that is not one rect; it was not applied."), c.notes.join("\n"));
  // Every label size is kept (the label-size evaluator counts them all, past the listed ten).
  assert.equal(c.labels.sizes.length, c.labels.count);
  assert.ok(!raw.charts[0].marks.some((m) => m.color === "#e07b00"));
  assert.deepEqual(c.series.map((s) => s.marks), [3]);
});

test("log-axis reads not-linear with its note", { skip: noBrowser }, async () => {
  const c = await one("log-axis.html");
  assert.equal(c.axis.kind, "not-linear");
  assert.equal(c.axis.baseValue, null);
  assert.ok(c.notes.includes("svg.chart: the value axis is not linear (ticks 1, 10, 100, 1000); the baseline was not read."));
});

test("pt-axis reads base 0 from R$ ticks", { skip: noBrowser }, async () => {
  const c = await one("pt-axis.html");
  assert.deepEqual(c.axis.ticks.map((t) => t.value), [0, 1000, 2000, 3000]);
  assert.equal(c.axis.kind, "linear");
  assert.equal(c.axis.baseValue, 0);
});

test("lines-legend reads three stroke series, three legend entries by name and no direct label", { skip: noBrowser }, async () => {
  const c = await one("lines-legend.html");
  assert.equal(c.series.length, 3);
  assert.ok(c.series.every((s) => s.shape === "stroke" && s.marks === 1));
  assert.equal(c.bars, null);
  assert.equal(c.axis, null);
  const colors = c.series.map((s) => s.color);
  assert.deepEqual(c.legend.map((e) => e.name).sort(), ["Online", "Partners", "Retail stores"]);
  assert.ok(c.legend.every((e) => colors.includes(e.color)));
  assert.deepEqual(c.direct, []);
});

test("lines-direct reads three direct labels and no legend", { skip: noBrowser }, async () => {
  const c = await one("lines-direct.html");
  assert.equal(c.series.length, 3);
  assert.equal(c.legend, null);
  assert.equal(c.direct.length, 3);
  assert.deepEqual(c.direct.flatMap((d) => d.names).sort(), ["Online", "Partners", "Retail stores"]);
  assert.ok(c.direct.every((d) => d.names.length === 1));
});

test("recharts-like reads the path bars, leaves the grid out and pairs the HTML legend names", { skip: noBrowser }, async () => {
  const { raw, charts } = await readFixture("recharts-like.html");
  // The two 14 px legend icons are under the chart size.
  assert.equal(raw.charts.length, 1);
  assert.equal(charts.length, 1);
  const c = charts[0];
  assert.equal(c.selector, "svg.recharts-surface");
  assert.deepEqual(c.series.map((s) => [s.color, s.marks]), [["#82ca9d", 4], ["#8884d8", 4]]);
  assert.equal(c.bars.bars.length, 8);
  assert.equal(c.bars.orientation, "vertical");
  assert.equal(c.axis.baseValue, 0);
  assert.ok(raw.charts[0].marks.filter((m) => m.tag === "line").every((m) => m.axisLike));
  assert.deepEqual(c.legend, [{ color: "#8884d8", name: "Page views" }, { color: "#82ca9d", name: "Unique visitors" }]);
  assert.deepEqual(c.direct, []);
  assert.equal(raw.charts[0].unread.clip, 0);
});

test("rainbow reads nine series and labels at 9 px", { skip: noBrowser }, async () => {
  const c = await one("rainbow.html");
  assert.equal(c.series.length, 9);
  assert.equal(c.bars.bars.length, 9);
  assert.equal(c.legend.length, 9);
  assert.equal(c.labels.minPx, 9);
  // The nine 9 px value labels come first among the ten smallest; the tenth is a 12 px legend name.
  assert.deepEqual(c.labels.smallest.map((s) => s.px), [9, 9, 9, 9, 9, 9, 9, 9, 9, 12]);
  assert.equal(c.labels.sizes.filter((px) => px < 12).length, 9);
});

test("hidden reads one chart with one series, no 25 tick and no bar past the viewBox", { skip: noBrowser }, async () => {
  const { raw, charts } = await readFixture("hidden.html");
  assert.deepEqual(raw.charts.map((r) => r.selector), ["svg#shown"]);
  assert.equal(charts.length, 1);
  const c = charts[0];
  assert.equal(c.series.length, 1);
  assert.equal(c.series[0].marks, 3);
  assert.equal(c.bars.bars.length, 3);
  assert.deepEqual(c.axis.ticks.map((t) => t.value), [0, 50, 75, 100]);
  assert.ok(!raw.charts[0].texts.some((t) => t.text === "25"));
});

test("not-chart reads no chart", { skip: noBrowser }, async () => {
  const { raw, charts } = await readFixture("not-chart.html");
  // The decorative svgs (one in div.vegan-menu) and the two canvases are of chart size; none is a chart.
  assert.equal(raw.charts.length, 5);
  assert.ok(raw.charts.every((r) => r.chartWord === false));
  assert.deepEqual(charts, []);
  assert.deepEqual(raw.notes, []);
});

test("canvas-bars reads one canvas chart with the canvas note and null readings", { skip: noBrowser }, async () => {
  const c = await one("canvas-bars.html");
  assert.equal(c.kind, "canvas");
  assert.equal(c.selector, "canvas#orders");
  assert.equal(c.name, "Orders by channel");
  for (const key of ["series", "bars", "axis", "labels", "legend", "direct"]) assert.equal(c[key], null, key);
  assert.deepEqual(c.notes, ["canvas#orders is a canvas: its baseline, labels and legend are drawn as pixels and were not read."]);
});

test("the chart reader never touches a page canvas context or its pixels", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/charts/canvas-bars.html", import.meta.url));
  const page = await openTarget(browser, file, 1440);
  try {
    const calls = await page.evaluate(`(() => {
      const calls = [];
      const pageCanvases = new Set(document.querySelectorAll("canvas"));
      for (const name of ["getContext", "toDataURL", "toBlob"]) {
        const real = HTMLCanvasElement.prototype[name];
        HTMLCanvasElement.prototype[name] = function (...args) {
          if (pageCanvases.has(this)) calls.push(name);
          return real.apply(this, args);
        };
      }
      (${composition})(${JSON.stringify(READER_OPTS)});
      return calls;
    })()`);
    assert.deepEqual(calls, []);
  } finally {
    await page.context().close();
  }
});

test("two reads of lines-legend are deepEqual", { skip: noBrowser }, async () => {
  const first = await readFixture("lines-legend.html");
  const second = await readFixture("lines-legend.html");
  assert.deepEqual(first, second);
});

// A word-less svg is a chart only with an axis.
test("a word-less process diagram (numbers inside or beside shapes, on no edge) is not a chart", { skip: noBrowser }, async () => {
  const { raw, charts } = await readFixture("process-diagram.html");
  assert.equal(raw.charts.length, 1);
  assert.equal(raw.charts[0].chartWord, false);
  assert.deepEqual(charts, []);
});

test("word-less bar charts with a value axis on the left or below still read as charts", { skip: noBrowser }, async () => {
  for (const [name, base] of [["plain-bars.html", 0], ["plain-hbars.html", 40]]) {
    const { raw, charts } = await readFixture(name);
    assert.equal(raw.charts[0].chartWord, false, name);
    assert.equal(charts.length, 1, name);
    assert.equal(charts[0].axis.baseValue, base, name);
  }
});

test("hasAxis: two numeric texts on one line along one edge of the marks, within a pixel", () => {
  const mark = (x, y, w, h) => ({ box: { x, y, w, h } });
  const marks = [mark(100, 100, 40, 100), mark(200, 50, 40, 150), mark(300, 80, 40, 120)];
  const text = (t, x, y, w = 20, h = 14) => ({ text: t, box: { x, y, w, h }, inLegend: false });
  // Right edges aligned left of the marks: a vertical axis.
  assert.equal(hasAxis([text("0", 70, 193), text("100", 60.5, 43, 29.5)], marks), true);
  // The same texts 3 px apart on the right edge: no line.
  assert.equal(hasAxis([text("0", 70, 193), text("100", 63, 43, 30)], marks), false);
  // Below the marks on one baseline: a horizontal axis.
  assert.equal(hasAxis([text("10", 110, 210), text("20", 210, 210.5)], marks), true);
  // Numbers inside the marks: no axis.
  assert.equal(hasAxis([text("1", 110, 150), text("2", 210, 150)], marks), false);
  // One number only, or words: no axis.
  assert.equal(hasAxis([text("0", 70, 193)], marks), false);
  assert.equal(hasAxis([text("Jan", 110, 210), text("Feb", 210, 210)], marks), false);
});
