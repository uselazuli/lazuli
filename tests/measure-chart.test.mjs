import "./helpers/home.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { CANVAS_GAP_MS, CANVAS_TRIES, CHART_CAP_MS, ROW_LABEL_PX, TILE_LABEL_PX, TILE_PX, measureChart, sheetLabels } from "../src/measure/chart.mjs";
import { chartEvaluators } from "../src/report/evaluators/chart.mjs";
import { READER_OPTS } from "../src/measure/chart-read.mjs";
import { distances } from "../src/measure/cvd.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/charts/${name}`, import.meta.url));
const stubFile = fileURLToPath(new URL("../scripts/stub-rules/chart.yaml", import.meta.url));
const kitArea = fileURLToPath(new URL("../rules/data", import.meta.url));
const WIDTH = 1440;

// The stub rules as a loadable area (the pattern of tests/measure-motion.test.mjs): measures,
// origins, statuses and thresholds from the stub file as written; ids and required text filled in.
const stubs = parse(await fs.readFile(stubFile, "utf8"));
const rules = stubs.map((r, i) => ({
  id: `SC${i + 1}`,
  name: r.name,
  area: "data",
  moment: "review",
  skill: "lazuli-data-charts-and-dashboards",
  rule: "A stub rule.",
  why: "A stub needs one rule.",
  origin: r.origin,
  source: "Stub source",
  when_to_break: "Never.",
  break_effect: "None.",
  test: "check-design reads it.",
  example: "A stub.",
  counterexample: "Not a stub.",
  measure: r.measure,
  ...(r.status ? { status: r.status, hypothesis: "H1" } : {}),
  ...(r.threshold ? { threshold: r.threshold } : {}),
}));
const ruleFor = (measure) => rules.find((r) => r.measure === measure);

let rulesDir;
let previous;
before(async () => {
  rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-chart-rules-"));
  await fs.mkdir(path.join(rulesDir, "data"));
  const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [DC, DD, DR]", "prefixes: [SC]");
  assert.ok(area.includes("prefixes: [SC]"));
  await fs.writeFile(path.join(rulesDir, "data", "_area.yaml"), area);
  await fs.copyFile(path.join(kitArea, "HYPOTHESES.md"), path.join(rulesDir, "data", "HYPOTHESES.md"));
  await fs.writeFile(path.join(rulesDir, "data", "stub.yaml"), stringify(rules));
  previous = process.env.LAZULI_RULES_DIR;
  process.env.LAZULI_RULES_DIR = rulesDir;
});
after(async () => {
  if (previous === undefined) delete process.env.LAZULI_RULES_DIR;
  else process.env.LAZULI_RULES_DIR = previous;
  if (rulesDir) await fs.rm(rulesDir, { recursive: true, force: true });
});

// check-design on a fixture with the stub area; inspect(result, cwd) runs before the working folder goes.
async function run(name, { widths = [WIDTH], inspect = null } = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-chart-"));
  try {
    const result = await checkDesign({ target: fixture(name), widths, cwd, browser: await sharedBrowser() });
    if (inspect) await inspect(result, cwd);
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
const findingOf = (result, measure) => result.findings.find((f) => f.ruleId === ruleFor(measure).id);
const report = (result) => result.measures[0].chart;
const show = (result) => JSON.stringify({ findings: result.findings, notes: report(result)?.notes, errors: result.measures[0].errors }, null, 1);

// measureChart on an open page; before(page) runs after the open, after(page, report) before the close.
async function direct(name, { capMs, before: pre = null, after: post = null } = {}) {
  const browser = await sharedBrowser();
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-chart-"));
  const page = await openTarget(browser, fixture(name), WIDTH);
  try {
    if (pre) await pre(page);
    const ctx = { width: WIDTH, target: fixture(name), cwd, rules, once: async (k, fn) => fn() };
    const contexts = browser.contexts().length;
    const out = await measureChart(page, ctx, capMs === undefined ? {} : { capMs });
    const opened = browser.contexts().length - contexts;
    if (post) await post(page, out, cwd);
    return { out, opened, cwd };
  } finally {
    await page.context().close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

const CANVAS_NOTE = (sel) => `${sel} is a canvas: its baseline, labels and legend are drawn as pixels and were not read.`;
const STILL_NOTE = (sel) => `${sel}: the canvas was still changing after ${(CANVAS_TRIES - 1) * CANVAS_GAP_MS} ms; its colors were not read.`;

test("bars-truncated gives the baseline hint naming 50", { skip: noBrowser }, async () => {
  const result = await run("bars-truncated.html");
  const f = findingOf(result, "chart.baseline");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 of 1 bar chart does not start at zero."), f.message);
  assert.deepEqual(f.evidence, ["svg.chart: the bars start at 50, ticks from 50 to 100"]);
});

test("bars-horizontal-truncated names 40", { skip: noBrowser }, async () => {
  const result = await run("bars-horizontal-truncated.html");
  const f = findingOf(result, "chart.baseline");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.evidence[0].includes(": the bars start at 40, ticks from 40 to "), f.evidence.join("\n"));
});

test("bars-zero and bars-negative pass the baseline", { skip: noBrowser }, async () => {
  for (const name of ["bars-zero.html", "bars-negative.html"]) {
    const result = await run(name);
    const f = findingOf(result, "chart.baseline");
    assert.equal(f?.level, "pass", `${name}\n${show(result)}`);
    assert.equal(f.message, "The bars of 1 bar chart start at zero.");
  }
});

test("log-axis gives no baseline finding and its note", { skip: noBrowser }, async () => {
  const result = await run("log-axis.html");
  assert.equal(findingOf(result, "chart.baseline"), undefined, show(result));
  assert.ok(report(result).notes.some((n) => n.includes(": the value axis is not linear (ticks ") && n.endsWith("); the baseline was not read.")), show(result));
});

test("rainbow gives the categories hint with 9 saturated colors and the label-size hint at 9 px", { skip: noBrowser }, async () => {
  const result = await run("rainbow.html");
  const cat = findingOf(result, "chart.categories");
  assert.equal(cat?.level, "hint", show(result));
  assert.ok(cat.message.startsWith("1 chart uses more than 6 saturated colors for their series."), cat.message);
  assert.ok(cat.evidence[0].startsWith("svg.chart: 9 saturated colors (#"), cat.evidence.join("\n"));
  const size = findingOf(result, "chart.label-size");
  assert.equal(size?.level, "hint", show(result));
  assert.ok(size.message.startsWith("9 chart labels are smaller than 12 px."), size.message);
  assert.ok(size.evidence.includes('svg.chart: "40" at 9 px'), size.evidence.join("\n"));
});

test("lines-legend gives the direct-labels hint naming the three legend names and the cvd hint naming the confusion pair with deuteranopia", { skip: noBrowser }, async () => {
  const result = await run("lines-legend.html");
  const d = findingOf(result, "chart.direct-labels");
  assert.equal(d?.level, "hint", show(result));
  assert.ok(d.message.startsWith("1 of 1 chart with several series names them only in a legend or not at all."), d.message);
  assert.deepEqual(d.evidence, ["svg.chart: Online, Retail stores and Partners only in the legend"]);
  const c = findingOf(result, "chart.cvd");
  assert.equal(c?.level, "hint", show(result));
  assert.ok(c.message.startsWith("1 pair of series colors is closer than Delta E 10 in at least one view."), c.message);
  assert.equal(c.evidence.length, 1);
  // The pair in series order (series sort by mark count, then color).
  assert.ok(c.evidence[0].startsWith("svg.chart: #5a9824 and #d26c3c, Delta E "), c.evidence[0]);
  // Every view under the cutoff is named, closest first; deuteranopia is among them.
  assert.ok(c.evidence[0].includes(" with deuteranopia"), c.evidence[0]);
});

test("lines-direct passes direct labels and cvd", { skip: noBrowser }, async () => {
  const result = await run("lines-direct.html");
  const d = findingOf(result, "chart.direct-labels");
  assert.equal(d?.level, "pass", show(result));
  assert.equal(d.message, "Each of the 1 chart with several series labels every series at the data.");
  const c = findingOf(result, "chart.cvd");
  assert.equal(c?.level, "pass", show(result));
  assert.equal(c.message, "Every pair of series colors in 1 chart stays at least Delta E 10 apart in normal vision, protanopia, deuteranopia, tritanopia and grayscale.");
});

test("a close pair labeled at the data is not counted", { skip: noBrowser }, async () => {
  const result = await run("lines-direct-close.html");
  const c = findingOf(result, "chart.cvd");
  assert.equal(c?.level, "pass", show(result));
  assert.equal(c.message, "Every pair of series colors in 1 chart stays at least Delta E 10 apart in every view, except 1 pair whose series are both labeled at the data.");
});

test("canvas-bars reads its colors from pixels, gives the cvd hint and the canvas note, and no baseline, label or legend finding", { skip: noBrowser }, async () => {
  const result = await run("canvas-bars.html");
  const r = report(result);
  assert.equal(r.charts.length, 1, show(result));
  const colors = r.charts[0].colors;
  assert.equal(colors.source, "pixels");
  for (const hex of ["#0040a0", "#d26c3c", "#5a9824"]) assert.ok(colors.list.some((x) => x.hex === hex), JSON.stringify(colors));
  assert.ok(colors.list.every((x) => x.share >= 0.005));
  const c = findingOf(result, "chart.cvd");
  assert.equal(c?.level, "hint", show(result));
  assert.ok(c.evidence.some((e) => e.startsWith("canvas#orders: #5a9824 and #d26c3c, Delta E ")), c.evidence.join("\n"));
  assert.ok(r.notes.includes(CANVAS_NOTE("canvas#orders")), show(result));
  for (const m of ["chart.baseline", "chart.label-size", "chart.direct-labels"]) assert.equal(findingOf(result, m), undefined, m);
});

test("canvas-entry is read after its bars stop", { skip: noBrowser }, async () => {
  const first = (await direct("canvas-entry.html")).out;
  const second = (await direct("canvas-entry.html")).out;
  assert.equal(first.charts[0].colors?.source, "pixels", JSON.stringify(first.notes));
  assert.deepEqual(first.charts[0].colors, second.charts[0].colors);
  for (const hex of ["#0040a0", "#d26c3c", "#5a9824"]) assert.ok(first.charts[0].colors.list.some((x) => x.hex === hex), JSON.stringify(first.charts[0].colors));
});

test("canvas-busy gives null colors and the still-changing note, and still reads the svg chart", { skip: noBrowser }, async () => {
  const clips = [];
  const { out } = await direct("canvas-busy.html", {
    before: async (page) => {
      const original = page.screenshot.bind(page);
      page.screenshot = (opts, ...rest) => {
        clips.push(`${opts.clip.x},${opts.clip.y}`);
        return original(opts, ...rest);
      };
    },
  });
  const [a, b, svg] = out.charts;
  assert.equal(a.colors, null);
  assert.equal(b.colors, null);
  assert.ok(out.notes.includes(STILL_NOTE("canvas#live-a")), out.notes.join("\n"));
  assert.ok(out.notes.includes(STILL_NOTE("canvas#live-b")), out.notes.join("\n"));
  assert.deepEqual(svg.colors, { source: "dom", list: [{ hex: "#1f5fbf", share: null }] });
  // The canvas wait is rounds over every canvas, not a wait per canvas: after the svg clip, the two canvases are
  // clipped in turn, CANVAS_TRIES times each. Read from the order of the clips, not the clock, so a slow machine
  // gives the same answer.
  const [svgClip, ...canvasClips] = clips;
  const [first, second] = canvasClips;
  assert.notEqual(first, second, clips.join(" "));
  assert.ok(![first, second].includes(svgClip), clips.join(" "));
  assert.deepEqual(canvasClips, Array.from({ length: 2 * CANVAS_TRIES }, (_, i) => (i % 2 === 0 ? first : second)));
});

test("not-chart gives every chart finding null, no note, no written file and opens no context", { skip: noBrowser }, async () => {
  const result = await run("not-chart.html", {
    inspect: async (_, cwd) => {
      await assert.rejects(fs.access(path.join(cwd, ".lazuli", "charts")));
    },
  });
  for (const m of ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.categories", "chart.cvd"]) assert.equal(findingOf(result, m), undefined, m);
  assert.deepEqual(report(result).charts, []);
  assert.deepEqual(report(result).notes, []);
  assert.deepEqual(report(result).written, []);
  const { out, opened } = await direct("not-chart.html");
  assert.equal(opened, 0);
  assert.deepEqual(out.charts, []);
  assert.deepEqual(out.notes, []);
});

test("hidden counts one series", { skip: noBrowser }, async () => {
  const { out } = await direct("hidden.html");
  assert.equal(out.charts.length, 1);
  assert.deepEqual(out.charts[0].series.map((s) => s.color), ["#1f5fbf"]);
});

// Counts resize and scroll events from now on (window, capture phase).
const countMoves = (page) =>
  page.evaluate(() => {
    window.__moves = 0;
    for (const type of ["resize", "scroll"]) window.addEventListener(type, () => { window.__moves += 1; }, true);
  });

test("a chart below the first view is read from markup only; a canvas there gets the note and no pixels", { skip: noBrowser }, async () => {
  const { out } = await direct("below-fold.html", {
    before: countMoves,
    after: async (page) => assert.equal(await page.evaluate(() => window.__moves), 0),
  });
  const canvas = out.charts.find((c) => c.kind === "canvas");
  const svg = out.charts.find((c) => c.kind === "svg");
  assert.equal(canvas.colors, null);
  assert.ok(out.notes.includes("canvas#orders: below the first view; its pixels were not read."), out.notes.join("\n"));
  assert.deepEqual(svg.colors, { source: "dom", list: [{ hex: "#0040a0", share: null }] });
});

// The partly-outside note comes from the unrounded view geometry, above 1 px only.
const OUTSIDE = " px of the chart lie outside the first view; the capture shows the part in view.";
test("a chart wholly in view at fractional coordinates gives no outside note; lines-legend at 390 gives 350 px", { skip: noBrowser }, async () => {
  const { out } = await direct("fractional.html");
  assert.equal(out.charts.length, 1);
  assert.ok(!out.notes.some((n) => n.endsWith(OUTSIDE)), out.notes.join("\n"));
  const browser = await sharedBrowser();
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-chart-"));
  const page = await openTarget(browser, fixture("lines-legend.html"), 390);
  try {
    const narrow = await measureChart(page, { width: 390, target: fixture("lines-legend.html"), cwd, rules, once: async (k, fn) => fn() });
    assert.ok(narrow.notes.includes(`svg.chart: 350${OUTSIDE}`), narrow.notes.join("\n"));
  } finally {
    await page.context().close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a chart wider than its scroll box is captured on its visible part, with the note", { skip: noBrowser }, async () => {
  const { out } = await direct("scroll-box.html");
  assert.ok(out.notes.includes("canvas#wide: 400 px of the chart lie outside its scroll box; the capture shows the visible part."), out.notes.join("\n"));
  const list = out.charts[0].colors.list.map((x) => x.hex);
  assert.ok(list.includes("#0040a0"), list.join(", "));
  assert.ok(!list.includes("#d26c3c"), list.join(", "));
});

test("the sheet is written under .lazuli/charts with one row per chart", { skip: noBrowser }, async () => {
  await direct("two-charts.html", {
    after: async (_, out, cwd) => {
      assert.equal(out.written.length, 1);
      const file = out.written[0];
      assert.ok(file.startsWith(path.join(cwd, ".lazuli", "charts") + path.sep), file);
      assert.equal(path.basename(file), `charts-${WIDTH}.png`);
      assert.ok(out.notes.includes(`Charts for review: ${file}`), out.notes.join("\n"));
      const png = await fs.readFile(file);
      assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      // Two charts of 600 by 300 px: two rows, each a row label, a tile label and a tile 300/600 of TILE_PX high.
      const row = ROW_LABEL_PX + TILE_LABEL_PX + Math.round((300 * TILE_PX) / 600);
      assert.equal(png.readUInt32BE(16), 5 * TILE_PX);
      assert.equal(png.readUInt32BE(20), 2 * row);
    },
  });
});

test("the sheet labels carry view names only", () => {
  const labels = sheetLabels([{ selector: "svg.chart" }, { selector: "canvas#orders" }]);
  assert.deepEqual(labels, {
    rows: ["chart 1: svg.chart", "chart 2: canvas#orders"],
    tiles: ["normal", "protanopia", "deuteranopia", "tritanopia", "grayscale"],
  });
  const text = JSON.stringify(labels);
  for (const word of ["below-fold", ".html", "file:", "fixtures", "localhost"]) assert.ok(!text.includes(word), word);
});

test("the page is never acted on (a page taller than the view)", { skip: noBrowser }, async () => {
  let before;
  await direct("events.html", {
    before: async (page) => {
      // openTarget's reveal pass scrolls; the count starts after it. Canvas reads are counted from here too.
      before = await page.evaluate(() => {
        window.__events = 0;
        window.__canvasCalls = 0;
        const count = (proto, name) => {
          const original = proto[name];
          proto[name] = function (...args) {
            window.__canvasCalls += 1;
            return original.apply(this, args);
          };
        };
        count(HTMLCanvasElement.prototype, "getContext");
        count(HTMLCanvasElement.prototype, "toDataURL");
        count(HTMLCanvasElement.prototype, "toBlob");
        count(CanvasRenderingContext2D.prototype, "getImageData");
        return { w: innerWidth, h: innerHeight, y: scrollY };
      });
    },
    after: async (page, out) => {
      assert.equal(out.charts.length, 2, out.notes.join("\n"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight));
      assert.ok(out.notes.includes("canvas#orders: below the first view; its pixels were not read."), out.notes.join("\n"));
      const now = await page.evaluate(() => ({ events: window.__events, calls: window.__canvasCalls, w: innerWidth, h: innerHeight, y: scrollY }));
      assert.deepEqual(now, { events: 0, calls: 0, ...before });
      assert.equal(now.y, 0);
    },
  });
});

test("two runs give deepEqual reports", { skip: noBrowser }, async () => {
  const strip = ({ elapsedMs, notes, written, ...rest }) => ({ ...rest, notes: notes.filter((n) => !n.startsWith("Charts for review: ")), written: written.length });
  const a = (await direct("lines-legend.html")).out;
  const b = (await direct("lines-legend.html")).out;
  assert.deepEqual(strip(a), strip(b));
});

test("huge ends within the cap with the cut notes and contexts opened equal closed", { skip: noBrowser }, async () => {
  let uses = null;
  const { out, opened } = await direct("huge.html", {
    after: async (page) => {
      const script = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");
      const raw = await page.evaluate(`(${script})(${JSON.stringify(READER_OPTS)})`);
      uses = { read: raw.charts[0].marks.filter((m) => m.tag === "use").length, elements: await page.evaluate(() => document.querySelectorAll("svg#huge > g#uses > use").length) };
    },
  });
  assert.ok(out.elapsedMs < CHART_CAP_MS, String(out.elapsedMs));
  assert.equal(opened, 0);
  assert.ok(out.charts !== null && out.charts.length === 1, out.notes.join("\n"));
  assert.ok(out.notes.includes("svg#huge: the first 2000 marks were read."), out.notes.join("\n"));
  assert.ok(out.notes.includes("svg#huge: the first 500 texts were read."), out.notes.join("\n"));
  // A use is read as its own mark and never expanded.
  assert.deepEqual(uses, { read: 10, elements: 10 });
});

test("a cap of 1 ms gives null charts, the cap note, restOff run and no open context", { skip: noBrowser }, async () => {
  let shots = 0;
  let sheet = null;
  const { out, opened } = await direct("lines-legend.html", {
    capMs: 1,
    before: async (page) => {
      const original = page.screenshot.bind(page);
      page.screenshot = (...args) => {
        shots += 1;
        return original(...args);
      };
    },
    after: async (page, _, cwd) => {
      const left = await page.evaluate(() => ({ style: !!document.getElementById("lazuli-at-rest"), list: typeof window.__lazuliAtRest }));
      assert.deepEqual(left, { style: false, list: "undefined" });
      // No stray work goes on after the return.
      const taken = shots;
      await new Promise((r) => setTimeout(r, 1000));
      assert.equal(shots, taken);
      sheet = await fs.access(path.join(cwd, ".lazuli", "charts")).then(() => true, () => false);
    },
  });
  // The cancel flag stops the work before any clip.
  assert.equal(shots, 0);
  assert.equal(sheet, false);
  assert.equal(out.charts, null);
  assert.equal(opened, 0);
  assert.deepEqual(out.notes, [
    "The chart measure did not finish within 1 ms; Stub chart baseline, Stub chart label size, Stub chart direct labels, Stub chart categories and Stub chart color vision deficiency were not checked.",
  ]);
});

test("a cap that fires mid-work (canvas rounds) writes no file, leaves no context and stops taking clips", { skip: noBrowser }, async () => {
  let shots = 0;
  let later = null;
  const { out, opened } = await direct("canvas-busy.html", {
    capMs: 600,
    before: async (page) => {
      const original = page.screenshot.bind(page);
      page.screenshot = (...args) => {
        shots += 1;
        return original(...args);
      };
    },
    after: async (page, _, cwd) => {
      const taken = shots;
      await new Promise((r) => setTimeout(r, 1500));
      later = { more: shots - taken, sheet: await fs.access(path.join(cwd, ".lazuli", "charts")).then(() => true, () => false) };
    },
  });
  // The cap came after the first clips and before the rounds could end.
  assert.ok(shots >= 1, String(shots));
  assert.deepEqual(later, { more: 0, sheet: false });
  assert.equal(opened, 0);
  assert.equal(out.charts, null);
  assert.ok(out.notes[0].startsWith("The chart measure did not finish within 600 ms; "), out.notes.join("\n"));
});

test("with no browser to open the analysis page, canvas colors stay null with the note (P7d)", { skip: noBrowser }, async () => {
  const { out } = await direct("canvas-bars.html", {
    before: async (page) => {
      page.context = () => ({ browser: () => null });
    },
    // The own property goes; page.context() is the real one again for the close.
    after: async (page) => {
      delete page.context;
    },
  });
  assert.equal(out.charts[0].colors, null);
  assert.deepEqual(out.written, []);
  assert.ok(out.notes.includes("No browser was found to open the analysis page; canvas colors were not read and no sheet was written."), out.notes.join("\n"));
});

// ---- evaluator units on built reports ----
const m = (charts) => ({ width: WIDTH, chart: { width: WIDTH, charts, written: [], notes: [], elapsedMs: 0 } });
const svgChart = (extra) => ({
  index: 0, kind: "svg", selector: "svg.chart", box: { x: 0, y: 0, w: 600, h: 300 }, name: null,
  series: [], bars: null, axis: null, labels: null, legend: null, direct: [], notes: [], colors: { source: "dom", list: [] }, ...extra,
});
const hexes = (list) => ({ source: "dom", list: list.map((hex) => ({ hex, share: null })) });
const ev = (measure, report) => chartEvaluators[measure](ruleFor(measure), report);

test("each evaluator is null when nothing was compared", () => {
  for (const measure of Object.keys(chartEvaluators)) {
    assert.equal(ev(measure, m(null)), null, `${measure} null charts`);
    assert.equal(ev(measure, m([])), null, `${measure} no chart`);
  }
  // One svg chart with no bars, no text, one series and one color.
  const lone = svgChart({ series: [{ color: "#0040a0" }], colors: hexes(["#0040a0"]) });
  for (const measure of ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.cvd"]) assert.equal(ev(measure, m([lone])), null, measure);
  // A canvas whose colors were not read.
  const canvas = { ...svgChart({}), kind: "canvas", series: null, labels: null, direct: null, colors: null };
  for (const measure of Object.keys(chartEvaluators)) assert.equal(ev(measure, m([canvas])), null, `${measure} canvas`);
});

test("the categories hint at maxCategories + 1 and the pass at maxCategories", () => {
  // Seven of rainbow.html's colors, all saturated with the stub keys (the rainbow test reads nine).
  const saturated = ["#e6261f", "#eb7532", "#f7d038", "#a3e048", "#49da9a", "#34bbe6", "#4355db"];
  const seven = ev("chart.categories", m([svgChart({ colors: hexes(saturated) })]));
  assert.equal(seven.level, "hint");
  assert.ok(seven.message.startsWith("1 chart uses more than 6 saturated colors for their series."), seven.message);
  const six = ev("chart.categories", m([svgChart({ colors: hexes(saturated.slice(0, 6)) })]));
  assert.equal(six.level, "pass");
  assert.equal(six.message, "Every one of the 1 chart uses at most 6 saturated colors for its series.");
  const three = ev("chart.categories", m([1, 2, 3].map(() => svgChart({ colors: hexes(saturated.slice(0, 3)) }))));
  assert.equal(three.level, "pass");
  assert.equal(three.message, "Every one of the 3 charts uses at most 6 saturated colors for its series.");
});

test("a value just under its cutoff is never shown as the cutoff (two decimals, cut down)", () => {
  const labels = { count: 1, minPx: 11.96, sizes: [11.96], smallest: [{ text: "Q1", px: 11.96, selector: "text" }] };
  const f = ev("chart.label-size", m([svgChart({ labels })]));
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ['svg.chart: "Q1" at 11.96 px']);
  const far = ev("chart.label-size", m([svgChart({ labels: { ...labels, minPx: 9.04, sizes: [9.04], smallest: [{ text: "Q1", px: 9.04, selector: "text" }] } })]));
  assert.deepEqual(far.evidence, ['svg.chart: "Q1" at 9 px']);
});

test("a distance just under the cutoff is close even when it rounds to the cutoff (raw values)", () => {
  // A pair whose smallest distance rounds up at one decimal (like 9.96 shown as 10.0); the cutoff is set to
  // that rounded value, so only a raw comparison finds the pair close.
  const VIEWS = ["normal", "protanopia", "deuteranopia", "tritanopia", "grayscale"];
  const candidates = [["#0040a0", "#e86000"], ["#0040a0", "#d4d4d4"], ["#e86000", "#d4d4d4"], ["#d26c3c", "#5a9824"], ["#1f5fbf", "#e07b00"]];
  const found = candidates
    .map((pair) => ({ pair, min: Math.min(...VIEWS.map((v) => distances(pair)[0][v])) }))
    .find(({ min }) => Math.round(min * 10) / 10 > min);
  assert.ok(found, "no candidate pair rounds up");
  const cutoff = Math.round(found.min * 10) / 10;
  const rule = { ...ruleFor("chart.cvd"), threshold: { ...ruleFor("chart.cvd").threshold, minDeltaE: cutoff } };
  const report = m([svgChart({ series: found.pair.map((color) => ({ color })), colors: hexes(found.pair) })]);
  const f = chartEvaluators["chart.cvd"](rule, report);
  assert.equal(f.level, "hint", `${found.min} against ${cutoff}`);
  // Shown cut down to two decimals, never as the cutoff itself.
  assert.ok(f.evidence[0].includes(`Delta E ${Math.floor(found.min * 100) / 100} `), f.evidence[0]);
  assert.ok(!f.evidence[0].includes(`Delta E ${cutoff} `), f.evidence[0]);
});

test("direct-labels counts a series named neither at the data nor in the legend", () => {
  const three = [{ color: "#0040a0" }, { color: "#e86000" }, { color: "#5a9824" }];
  // No legend, one of three series labeled at the data.
  const noLegend = ev("chart.direct-labels", m([svgChart({ series: three, legend: null, direct: [{ color: "#0040a0", names: ["Online"] }] })]));
  assert.equal(noLegend.level, "hint");
  assert.ok(noLegend.message.startsWith("1 of 1 chart with several series names them only in a legend or not at all."), noLegend.message);
  assert.deepEqual(noLegend.evidence, ["svg.chart: 2 of the 3 series named nowhere"]);
  // Two series, a one-entry legend for the series labeled at the data; the second series is named nowhere.
  const two = three.slice(0, 2);
  const oneEntry = ev("chart.direct-labels", m([svgChart({
    series: two, legend: [{ color: "#0040a0", name: "Online" }], direct: [{ color: "#0040a0", names: ["Online"] }],
  })]));
  assert.equal(oneEntry.level, "hint");
  assert.deepEqual(oneEntry.evidence, ["svg.chart: 1 of the 2 series named nowhere"]);
  // Legend-only names and an unnamed series in one chart.
  const both = ev("chart.direct-labels", m([svgChart({
    series: three, legend: [{ color: "#0040a0", name: "Online" }, { color: "#e86000", name: "Retail" }], direct: [],
  })]));
  assert.deepEqual(both.evidence, ["svg.chart: Online and Retail only in the legend; 1 of the 3 series named nowhere"]);
  // Nothing names any series: the count of all of them, as before.
  const none = ev("chart.direct-labels", m([svgChart({ series: three, legend: null, direct: [] })]));
  assert.deepEqual(none.evidence, ["svg.chart: 3 series and nothing names them"]);
  // Every series labeled at the data still passes.
  const all = ev("chart.direct-labels", m([svgChart({ series: two, legend: null, direct: two.map((s, i) => ({ color: s.color, names: [`S${i}`] })) })]));
  assert.equal(all.level, "pass");
  assert.equal(all.message, "Each of the 1 chart with several series labels every series at the data.");
});
