import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { parse } from "yaml";
import { cvd, cvdSource, distances } from "../src/measure/cvd.mjs";
import { MAX_SERIES } from "../src/measure/chart-read.mjs";
import { colorEvaluators } from "../src/report/evaluators/color.mjs";

// Machado, Oliveira and Fernandes 2009, Table 1 of the authors' page, severity 1.0, as the page printed them
// (rows of the 3x3, row-major, copied from that page).
const MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
// CSS Color 4, 19 "Sample code for Color Conversions", gam_sRGB, after clamping to 0 to 1 in linear.
const encode = (v) => {
  const c = Math.min(1, Math.max(0, v));
  const e = c > 0.0031308 ? 1.055 * Math.pow(c, 1 / 2.4) - 0.055 : 12.92 * c;
  return Math.round(e * 255);
};
// WCAG 2 relative luminance as in src/measure/in-page/contrast.js.
const wlin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const wlum = ({ r, g, b }) => 0.2126 * wlin(r) + 0.7152 * wlin(g) + 0.0722 * wlin(b);
const rgbOf = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const STUB = parse(fs.readFileSync(new URL("../scripts/stub-rules/chart.yaml", import.meta.url), "utf8"));
const MIN_DELTA_E = STUB.find((r) => r.measure === "chart.cvd").threshold.minDeltaE;
const fixture = (name) => fs.readFileSync(new URL(`./fixtures/charts/${name}`, import.meta.url), "utf8");

// Fixture colors chosen by running this library; pinned here.
const CONFUSION = ["#d26c3c", "#5a9824"];
const TRIO = ["#0040a0", "#e86000", "#d4d4d4"];

test("cvd.js is one plain expression with no import and no trailing semicolon, and cvdSource is its text", () => {
  const file = fs.readFileSync(new URL("../src/measure/in-page/cvd.js", import.meta.url), "utf8");
  assert.equal(cvdSource, file);
  assert.ok(!/^\s*import\b/m.test(file));
  assert.ok(!file.trimEnd().endsWith(";"));
  const lib = vm.runInNewContext(file);
  for (const k of ["VIEWS", "toLab", "deltaE", "simulate", "saturated", "simulateImage", "bucketsOf"]) assert.ok(k in lib, k);
  assert.deepEqual([...cvd.VIEWS], ["normal", "protanopia", "deuteranopia", "tritanopia", "grayscale"]);
  assert.equal(cvd.MAX_SERIES, MAX_SERIES);
});

test("the cvd.js header cites the model page, the severity, the space as our claim and the CSS Color 4 section", () => {
  const head = cvdSource.split("(() =>")[0];
  assert.ok(head.includes("https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html"));
  assert.ok(head.includes("opened 2026-11-26"));
  assert.ok(head.includes("severity 1.0"));
  assert.ok(head.includes("linear sRGB, (our claim)"));
  assert.ok(head.includes("Sample code for Color Conversions"));
  assert.ok(!cvdSource.includes(String.fromCharCode(0x2014)));
});

test("simulate maps pure red, green and blue to the columns of each severity 1.0 matrix", () => {
  const primaries = [{ r: 255, g: 0, b: 0 }, { r: 0, g: 255, b: 0 }, { r: 0, g: 0, b: 255 }];
  for (const [view, M] of Object.entries(MATRICES)) {
    primaries.forEach((p, j) => {
      const expected = { r: encode(M[0][j]), g: encode(M[1][j]), b: encode(M[2][j]) };
      assert.deepEqual({ ...cvd.simulate(p, view) }, expected, `${view} column ${j}`);
    });
  }
});

test("normal leaves a color unchanged and grayscale gives r, g and b equal with the WCAG luminance of the input", () => {
  for (const c of [{ r: 200, g: 40, b: 90 }, { r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }, { r: 12, g: 180, b: 230 }, { r: 3, g: 4, b: 2 }]) {
    assert.deepEqual({ ...cvd.simulate(c, "normal") }, c);
    const g = cvd.simulate(c, "grayscale");
    assert.equal(g.r, g.g);
    assert.equal(g.g, g.b);
    const y = wlum(c);
    const at = (v) => wlum({ r: v, g: v, b: v });
    assert.ok(at(Math.max(0, g.r - 1)) <= y + 1e-12 && y <= at(Math.min(255, g.r + 1)) + 1e-12, JSON.stringify(c));
  }
});

test("simulate clamps and rounds to whole values from 0 to 255", () => {
  for (const view of cvd.VIEWS) {
    for (const c of [{ r: 255, g: 0, b: 255 }, { r: 0, g: 255, b: 255 }, { r: 255, g: 255, b: 0 }]) {
      const s = cvd.simulate(c, view);
      for (const k of ["r", "g", "b"]) assert.ok(Number.isInteger(s[k]) && s[k] >= 0 && s[k] <= 255, `${view} ${k}`);
    }
  }
});

test("toLab of white is L 100, a 0, b 0 and of black L 0", () => {
  const w = cvd.toLab({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(w.L - 100) < 0.01 && Math.abs(w.a) < 0.01 && Math.abs(w.b) < 0.01, JSON.stringify(w));
  const k = cvd.toLab({ r: 0, g: 0, b: 0 });
  assert.ok(Math.abs(k.L) < 0.01, JSON.stringify(k));
});

test("deltaE of a color with itself is 0 and is symmetric", () => {
  const x = { r: 200, g: 40, b: 90 }, y = { r: 30, g: 140, b: 60 };
  assert.equal(cvd.deltaE(x, x), 0);
  assert.equal(cvd.deltaE(x, y), cvd.deltaE(y, x));
  assert.ok(cvd.deltaE(x, y) > 0);
});

// HSL to RGB, to build colors at the edges of each key.
const fromHsl = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return { r: f(0), g: f(8), b: f(4) };
};

test("saturated follows the three keys at their edges", () => {
  const t = { minSaturation: 60, minLightness: 25, maxLightness: 75 };
  assert.equal(cvd.saturated(fromHsl(0, t.minSaturation + 1, 50), t), true);
  assert.equal(cvd.saturated(fromHsl(0, t.minSaturation, 50), t), false);
  assert.equal(cvd.saturated(fromHsl(0, 100, t.minLightness), t), true);
  assert.equal(cvd.saturated(fromHsl(0, 100, t.minLightness - 1), t), false);
  assert.equal(cvd.saturated(fromHsl(0, 100, t.maxLightness), t), true);
  assert.equal(cvd.saturated(fromHsl(0, 100, t.maxLightness + 1), t), false);
});

test("saturated agrees with the color evaluator's PA4 predicate on a 16-level grid", () => {
  // The rounded HSL of the color measurer, taken from its source (src/measure/in-page/color.js `hsl`).
  const src = fs.readFileSync(new URL("../src/measure/in-page/color.js", import.meta.url), "utf8");
  const start = src.indexOf("const hsl = ");
  const end = src.indexOf("\n  };\n", start);
  const hsl = vm.runInNewContext(`(() => { ${src.slice(start, end + 5)} return hsl; })()`);
  const pa4 = parse(fs.readFileSync(new URL("../rules/color/create.yaml", import.meta.url), "utf8")).find((r) => r.id === "PA4");
  const keys = { minSaturation: pa4.threshold.minSaturation, minLightness: pa4.threshold.minLightness, maxLightness: pa4.threshold.maxLightness };
  const rule = { id: "PA4", name: "PA4", area: "color", origin: "hypothesis", threshold: { ...keys, maxPct: 0 } };
  const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
  let checked = 0, inside = 0;
  for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
    const c = { r, g, b };
    const row = { hex: hex(c), pct: 1, ...hsl(c) };
    const f = colorEvaluators["color.area"](rule, { width: 1440, color: { area: [row] } });
    const evaluator = f.level === "hint";
    assert.equal(cvd.saturated(c, keys), evaluator, row.hex);
    checked++;
    if (evaluator) inside++;
  }
  assert.equal(checked, 4096);
  assert.ok(inside > 0 && inside < checked);
});

const image = (w, h, fill) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = fill(i);
    data.set([c.r, c.g, c.b, 255], i * 4);
  }
  return { width: w, height: h, data };
};

test("bucketsOf drops the background and buckets under minShare", () => {
  // 100 by 100: 30 percent one color (two shades of one bucket), 10 percent another, 0.2 percent a third, white.
  const img = image(100, 100, (i) =>
    i < 1500 ? { r: 0xc0, g: 0x30, b: 0x30 } : i < 3000 ? { r: 0xc2, g: 0x32, b: 0x32 } : i < 4000 ? { r: 0x1f, g: 0x5f, b: 0xbf } : i < 4020 ? { r: 0x2a, g: 0x9d, b: 0x4b } : { r: 255, g: 255, b: 255 },
  );
  const out = cvd.bucketsOf(img, { minShare: 0.005 });
  assert.deepEqual(JSON.parse(JSON.stringify(out)), [{ hex: "#c13131", share: 0.3 }, { hex: "#1f5fbf", share: 0.1 }]);
});

test("bucketsOf returns at most MAX_SERIES buckets, largest first", () => {
  // 25 colors of 300 px each (3 percent) on a white background.
  const img = image(100, 100, (i) => (i < 7500 ? { r: 16 * (Math.floor(i / 300) % 5) + 8, g: 16 * Math.floor(i / 1500) + 8, b: 200 } : { r: 255, g: 255, b: 255 }));
  const out = cvd.bucketsOf(img, { minShare: 0.005 });
  assert.equal(out.length, MAX_SERIES);
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].share >= out[i].share);
});

test("simulateImage of a one-pixel image equals simulate of its pixel for every view", () => {
  for (const c of [{ r: 200, g: 40, b: 90 }, { r: 31, g: 95, b: 191 }, { r: 255, g: 255, b: 0 }]) {
    for (const view of cvd.VIEWS) {
      const out = cvd.simulateImage({ width: 1, height: 1, data: new Uint8ClampedArray([c.r, c.g, c.b, 255]) }, view);
      const s = cvd.simulate(c, view);
      assert.equal(out.width, 1);
      assert.equal(out.height, 1);
      assert.deepEqual([...out.data], [s.r, s.g, s.b, 255], view);
    }
  }
});

test("distances lists every pair once in color order, raw values", () => {
  const colors = ["#aa0000", "#00aa00", "#0000aa"];
  const d = distances(colors);
  assert.deepEqual(d.map((p) => [p.a, p.b]), [["#aa0000", "#00aa00"], ["#aa0000", "#0000aa"], ["#00aa00", "#0000aa"]]);
  for (const p of d) {
    for (const view of cvd.VIEWS) {
      assert.equal(p[view], cvd.deltaE(cvd.simulate(rgbOf(p.a), view), cvd.simulate(rgbOf(p.b), view)), view);
    }
  }
  assert.ok(d.some((p) => cvd.VIEWS.some((v) => p[v] !== Math.round(p[v] * 10) / 10)), "values are not rounded");
});

test("the stub rules carry the five chart ids and cutoffs", () => {
  assert.deepEqual(
    STUB.map((r) => [r.id, r.measure, r.threshold ?? null]),
    [
      ["STUB-C1", "chart.baseline", null],
      ["STUB-C2", "chart.label-size", { minLabelPx: 12 }],
      ["STUB-C3", "chart.direct-labels", null],
      ["STUB-C4", "chart.categories", { maxCategories: 6, minSaturation: 60, minLightness: 25, maxLightness: 75 }],
      ["STUB-C5", "chart.cvd", { minDeltaE: 10, minSaturation: 60, minLightness: 25, maxLightness: 75 }],
    ],
  );
});

test("the confusion pair stays far from the cutoff", () => {
  const [p] = distances(CONFUSION);
  const [r, g] = CONFUSION.map(rgbOf);
  assert.ok(r.r > r.g && g.g > g.r, "a red and a green");
  assert.ok(Math.abs(wlum(r) - wlum(g)) / wlum(r) < 0.02, "on a line of equal WCAG luminance");
  assert.ok(p.normal >= 2 * MIN_DELTA_E, `normal ${p.normal}`);
  assert.ok(p.deuteranopia <= MIN_DELTA_E / 2, `deuteranopia ${p.deuteranopia}`);
  const keys = STUB.find((x) => x.measure === "chart.cvd").threshold;
  assert.ok(cvd.saturated(r, keys) && cvd.saturated(g, keys), "both read as series on a canvas");
  for (const name of ["lines-legend.html", "canvas-bars.html"]) {
    for (const hex of CONFUSION) assert.ok(fixture(name).includes(hex), `${name} ${hex}`);
  }
});

test("the safe trio stays apart in every view", () => {
  for (const p of distances(TRIO)) {
    for (const view of cvd.VIEWS) assert.ok(p[view] >= 2 * MIN_DELTA_E, `${p.a} ${p.b} ${view} ${p[view]}`);
  }
  for (const hex of TRIO) assert.ok(fixture("lines-direct.html").includes(hex), hex);
  assert.ok(fixture("bars-zero.html").includes(TRIO[0]));
  // The third series of lines-legend and canvas-bars is the trio's blue, apart from the pair in every view.
  for (const p of distances([TRIO[0], ...CONFUSION])) {
    if (p.a !== TRIO[0]) continue;
    for (const view of cvd.VIEWS) assert.ok(p[view] >= 2 * MIN_DELTA_E, `${p.a} ${p.b} ${view} ${p[view]}`);
  }
  for (const name of ["lines-legend.html", "canvas-bars.html"]) assert.ok(fixture(name).includes(TRIO[0]), name);
});
