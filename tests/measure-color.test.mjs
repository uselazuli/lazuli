import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureColor, mergeColorReports } from "../src/measure/color.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, width = 1000) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureColor(page);
  } finally {
    await page.context().close();
  }
}

const channel = (v) => {
  v /= 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const near = (a, b, tol) =>
  [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= tol);

test("defects: planted low contrast text fails", { skip: noBrowser }, async () => {
  const r = await measure("defects.html");
  assert.ok(r.contrast.some((c) => c.pass === false));
  const card = r.contrast.find((c) => c.text.startsWith("Primeira conversa"));
  assert.ok(card, "card paragraph reported");
  assert.ok(card.ratio < 4.5, String(card.ratio));
  assert.equal(card.pass, false);
  assert.ok(r.textChroma.chromaticPct > 0);
});

test("transparent background is composited over the ancestor", { skip: noBrowser }, async () => {
  const r = await measure("transparent-bg.html");
  const row = r.contrast.find((c) => c.text.startsWith("White text"));
  assert.ok(row, "veil text reported");
  assert.notEqual(row.bg, "#ffffff");
  assert.ok(near(row.bg, "#665500", 2), row.bg);
  assert.ok(Math.abs(row.ratio - ratio("#ffffff", row.bg)) < 0.1);
  assert.ok(Math.abs(row.ratio - ratio("#ffffff", "#665500")) < 0.1);
});

test("image hero dominates area", { skip: noBrowser }, async () => {
  const r = await measure("image-hero.html");
  assert.ok(r.area[0].pct > 30, String(r.area[0].pct));
  assert.ok(near(r.area[0].hex, "#2a46ae", 3), r.area[0].hex);
  assert.ok(r.notes.some((n) => /image/i.test(n)));
  const row = r.contrast.find((c) => c.text.startsWith("Headline"));
  assert.ok(near(row.bg, "#2a46ae", 3), row.bg);
});

test("svg text and modern color functions", { skip: noBrowser }, async () => {
  const r = await measure("svg-and-mix.html");
  const svgRow = r.contrast.find((c) => c.text.startsWith("Vector label"));
  assert.ok(svgRow, "svg text reported");
  assert.equal(svgRow.fg, "#ff00aa");
  assert.ok(near(svgRow.bg, "#fff7ed", 3), svgRow.bg);
  const mix = r.contrast.find((c) => c.text.startsWith("Mixed color"));
  assert.match(mix.fg, /^#[0-9a-f]{6}$/);
  assert.ok(near(mix.fg, "#800080", 2), mix.fg);
  const ok = r.contrast.find((c) => c.text.startsWith("Perceptual"));
  assert.match(ok.bg, /^#[0-9a-f]{6}$/);
  assert.ok(near(ok.bg, "#cc2a1b", 3), ok.bg);
});

test("canvas painted color appears in area", { skip: noBrowser }, async () => {
  const r = await measure("canvas.html");
  const jade = r.area.find((a) => near(a.hex, "#00a86b", 3));
  assert.ok(jade && jade.pct > 30, JSON.stringify(r.area[0]));
});

test("stroke-only SVG text uses the stroke as foreground", { skip: noBrowser }, async () => {
  const r = await measure("svg-and-mix.html");
  const row = r.contrast.find((c) => c.text.startsWith("Outline label"));
  assert.ok(row, "outline text reported");
  assert.equal(row.fg, "#7c3aed");
});

test("transparent text is skipped with a note", { skip: noBrowser }, async () => {
  const r = await measure("svg-and-mix.html");
  assert.ok(!r.contrast.some((c) => c.text.startsWith("Gradient clipped")));
  assert.ok(r.notes.some((n) => /transparent/i.test(n)));
});

test("text below the fold over an image is not measured against white", { skip: noBrowser }, async () => {
  const r = await measure("below-fold-image.html");
  const row = r.contrast.find((c) => c.text.startsWith("Below the fold"));
  assert.ok(row, "below-fold text reported");
  assert.notEqual(row.bg, "#ffffff");
  assert.ok(near(row.bg, "#2a46ae", 3), row.bg);
});

test("horizontal overflow does not misalign background lookup", { skip: noBrowser }, async () => {
  const r = await measure("overflow-image.html", 800);
  const row = r.contrast.find((c) => c.text.startsWith("Overflow headline"));
  assert.ok(row, "text reported");
  assert.ok(near(row.bg, "#2a46ae", 3), row.bg);
});

test("white text over a sibling image is measured against the image, not the white body", { skip: noBrowser }, async () => {
  const r = await measure("sibling-image.html");
  const row = r.contrast.find((c) => c.text.startsWith("Over the photo"));
  assert.ok(row, "text over the image reported");
  assert.ok(near(row.bg, "#1b2a4a", 4), row.bg);
  assert.equal(row.pass, true, JSON.stringify(row));
  assert.ok(!r.contrast.some((c) => c.pass === false), JSON.stringify(r.contrast));
  assert.ok(r.notes.some((n) => /pixels/i.test(n)), r.notes.join("|"));
});

test("default text on a dark color-scheme canvas is not measured against white", { skip: noBrowser }, async () => {
  const r = await measure("dark-scheme.html");
  const row = r.contrast.find((c) => c.text.startsWith("Dark canvas"));
  assert.ok(row, "text reported");
  assert.notEqual(row.bg, "#ffffff");
  assert.equal(row.pass, true, JSON.stringify(row));
});

test("a failing row whose pixels are unavailable becomes an uncertain note, not a fail", { skip: noBrowser }, async () => {
  const r = await measure("tall-uncertain.html");
  assert.ok(!r.contrast.some((c) => c.text.startsWith("Above the top")), JSON.stringify(r.contrast));
  assert.ok(r.notes.some((n) => /uncertain/i.test(n)), r.notes.join("|"));
});

test("a failing row outside the capture keeps its fail when an opaque ancestor gives the background", { skip: noBrowser }, async () => {
  const r = await measure("tall-opaque-fail.html");
  const row = r.contrast.find((c) => c.text.startsWith("Dark on dark"));
  assert.ok(row, `row reported; notes: ${r.notes.join("|")}`);
  assert.equal(row.pass, false);
  assert.equal(row.bg, "#1b2a4a");
  assert.ok(r.notes.some((n) => /checked from styles only \(outside the screenshot\)/.test(n)), r.notes.join("|"));
  assert.ok(!r.notes.some((n) => /uncertain/i.test(n)), r.notes.join("|"));
});

test("uncertain rows still count toward the text total", { skip: noBrowser }, async () => {
  const r = await measure("tall-uncertain-chroma.html");
  assert.ok(r.notes.some((n) => /uncertain/i.test(n)), r.notes.join("|"));
  assert.equal(r.textChroma.chromaticPct, 50);
});

test("text in an entrance animation is measured after the animation ends", { skip: noBrowser }, async () => {
  const r = await measure("fade-in.html");
  const row = r.contrast.find((c) => c.text.startsWith("Fading in"));
  assert.ok(row, "text reported");
  assert.equal(row.fg, "#222222", JSON.stringify(row));
  assert.equal(row.pass, true);
});

test("tight bold text over a gradient is not measured against its own glyph color", { skip: noBrowser }, async () => {
  const r = await measure("gradient-button.html");
  const row = r.contrast.find((c) => /comprar agora/i.test(c.text));
  assert.ok(row, "button text reported");
  assert.ok(!near(row.bg, row.fg, 24), JSON.stringify(row));
  assert.ok(row.ratio > 3, JSON.stringify(row));
});

test("text nearly the color of its background is still a fail", { skip: noBrowser }, async () => {
  const r = await measure("faint-text.html");
  const row = r.contrast.find((c) => c.text.startsWith("Almost invisible"));
  assert.ok(row, `row reported; notes: ${r.notes.join("|")}`);
  assert.equal(row.bg, "#ffffff");
  assert.equal(row.pass, false);
});

test("visually hidden text is not measured", { skip: noBrowser }, async () => {
  const r = await measure("hidden-text.html");
  assert.ok(r.contrast.some((c) => c.text.startsWith("Visible text")));
  assert.ok(!r.contrast.some((c) => c.text.startsWith("Screen reader")), "sr-only skipped");
  assert.ok(!r.contrast.some((c) => c.text.startsWith("Clip path")), "clip-path skipped");
});

test("very tall page resolves in tiles, with no height note", { skip: noBrowser }, async () => {
  const r = await measure("very-tall.html");
  assert.ok(r.area.length > 0);
  assert.ok(!r.notes.some((n) => /larger than|fell back|top-left/i.test(n)), r.notes.join("|"));
  assert.ok(r.contrast.some((c) => c.text.startsWith("Top text")));
});

test("text over an image placed only in the last tile gets a contrast row from that tile's pixels", { skip: noBrowser }, async () => {
  const r = await measure("tall.html", 390);
  const row = r.contrast.find((c) => c.text.startsWith("Last tile text"));
  assert.ok(row, JSON.stringify(r.contrast));
  assert.ok(near(row.bg, "#e00000", 3), row.bg);
  assert.ok(near(row.fg, "#ffffff", 3), row.fg);
  assert.ok(!r.notes.some((n) => n.includes("could not be located")), r.notes.join("|"));
});

test("uncertain rows in two tiles are summed in one note", { skip: noBrowser }, async () => {
  const r = await measure("tall-uncertain-tiles.html", 390);
  const counted = r.notes.filter((n) => n.includes("failed against the computed background but could not be checked against the screenshot"));
  assert.deepEqual(counted, ["2 text elements failed against the computed background but could not be checked against the screenshot; reported as uncertain, not as a fail."]);
  assert.ok(!r.contrast.some((c) => c.text.startsWith("Gray on gray")), JSON.stringify(r.contrast));
});

test("mergeColorReports sums uncertain rows of all parts in one note", () => {
  const part = (uncertain) => ({ report: { area: [], contrast: [], textChroma: { chromaticPct: 0, longColoredBlocks: 0 }, notes: [], uncertain } });
  const one = "1 text element failed against the computed background but could not be checked against the screenshot; reported as uncertain, not as a fail.";
  const three = "3 text elements failed against the computed background but could not be checked against the screenshot; reported as uncertain, not as a fail.";
  assert.deepEqual(mergeColorReports([part(1), part(0)]).notes, [one]);
  assert.deepEqual(mergeColorReports([part(1), part(2)]).notes, [three]);
  assert.deepEqual(mergeColorReports([part(0), part(0)]).notes, []);
});

test("mergeColorReports keeps area and textChroma from the first part and merges contrast across parts", () => {
  const row = (el, text, ratio, extra = {}) => ({ el, text, fg: "#000000", bg: "#ffffff", ratio, size: "normal", pass: ratio >= 4.5, ...extra });
  const first = {
    area: [{ hex: "#ffffff", pct: 90, h: 0, s: 0, l: 100 }],
    contrast: [row("0:Top", "Top", 21), row("1:Deep", "Deep", 21, { outside: true }), row("2:Edge", "Edge", 2.1)],
    textChroma: { chromaticPct: 10, longColoredBlocks: 1 },
    notes: ["Area comes from the first viewport.", "Note one."],
  };
  const last = {
    area: [{ hex: "#e00000", pct: 100, h: 0, s: 100, l: 44 }],
    contrast: [row("1:Deep", "Deep", 3.9), row("2:Edge", "Edge", 9), row("3:Low", "Low", 1.5)],
    textChroma: { chromaticPct: 80, longColoredBlocks: 0 },
    notes: ["Area comes from the first viewport.", "Note two."],
  };
  const m = mergeColorReports([{ report: first }, { report: last }]);
  assert.deepEqual(m.area, first.area);
  assert.deepEqual(m.textChroma, first.textChroma);
  assert.deepEqual(m.notes, ["Area comes from the first viewport.", "Note one.", "Note two."]);
  assert.deepEqual(m.contrast.map((c) => [c.text, c.ratio]), [["Low", 1.5], ["Edge", 2.1], ["Deep", 3.9], ["Top", 21]]);
  assert.ok(m.contrast.every((c) => !("el" in c) && !("outside" in c)), JSON.stringify(m.contrast));
});

test("a background that loads only after user input and scroll is measured, not white-on-white", { skip: noBrowser }, async () => {
  const r = await measure("lazy-background.html", 1440);
  const band = r.contrast.filter((row) => /late background/.test(row.text));
  assert.ok(!band.some((row) => row.fg === "#ffffff" && row.bg === "#ffffff"), JSON.stringify(band));
  assert.ok(!r.contrast.some((row) => !row.pass && /late background/.test(row.text)), JSON.stringify(r.contrast));
});

// contrast.js is one IIFE expression shared by the color and symbol measurers; evaluated here with vm.
test("contrast.js gives the WCAG ratio this test computes", async () => {
  const vm = await import("node:vm");
  const fsp = await import("node:fs/promises");
  const source = await fsp.readFile(new URL("../src/measure/in-page/contrast.js", import.meta.url), "utf8");
  const c = vm.runInNewContext(source);
  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  for (const [fg, bg, pinned] of [["#777777", "#ffffff", "4.48"], ["#111111", "#000000", "1.11"], ["#ffffff", "#000000", "21.00"]]) {
    const got = c.ratio(rgb(fg), rgb(bg));
    assert.equal(got, ratio(fg, bg), `${fg} on ${bg}`);
    assert.equal(got.toFixed(2), pinned, `${fg} on ${bg}`);
    assert.equal(c.lum(rgb(fg)), lum(fg));
  }
  assert.equal(c.lin(255), 1);
});

// ES5 judges only text marked or worded as a warning (gap 3). The lists come from the kit's ES5 threshold.
const colorRules = async () => {
  const { loadRules } = await import("../src/rules/load.mjs");
  const all = await loadRules(fileURLToPath(new URL("../rules/color", import.meta.url)));
  return all.filter((r) => r.id === "ES5" || r.id === "RV2");
};
async function es5Run(name) {
  const { evaluate } = await import("../src/report/evaluate.mjs");
  const rules = await colorRules();
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, 1000);
  try {
    const color = await measureColor(page, { rules });
    return { color, findings: evaluate(rules, [{ width: 1000, color }]) };
  } finally {
    await page.context().close();
  }
}

test("ES5 skips yellow text that is not marked as a warning", { skip: noBrowser }, async () => {
  const { color, findings } = await es5Run("es5-unmarked.html");
  const row = color.contrast.find((c) => c.text.startsWith("Discount of 40"));
  assert.ok(row && row.pass === false && row.warning === false, JSON.stringify(color.contrast));
  assert.ok(!findings.some((f) => f.ruleId === "ES5"), JSON.stringify(findings));
  assert.equal(findings.find((f) => f.ruleId === "RV2").level, "fail");
});

const es5Evidence = async () => (await es5Run("es5-marked.html")).findings.find((f) => f.ruleId === "ES5");

test("ES5 fails yellow text inside role=alert", { skip: noBrowser }, async () => {
  const es5 = await es5Evidence();
  assert.equal(es5.level, "fail");
  assert.ok(es5.evidence.some((e) => e.startsWith('"Role alert text in yellow"')), JSON.stringify(es5.evidence));
});

test("ES5 fails yellow text whose class contains warning", { skip: noBrowser }, async () => {
  const es5 = await es5Evidence();
  assert.equal(es5.level, "fail");
  assert.ok(es5.evidence.some((e) => e.startsWith('"Class mark text in yellow"')), JSON.stringify(es5.evidence));
});

test('ES5 fails yellow text starting with "Atenção:"', { skip: noBrowser }, async () => {
  const es5 = await es5Evidence();
  assert.equal(es5.level, "fail");
  assert.ok(es5.evidence.some((e) => e.startsWith('"Atenção: worded as a warning"')), JSON.stringify(es5.evidence));
});

test("hidden-low-contrast: rows under aria-hidden are marked hidden, visible rows are not", { skip: noBrowser }, async () => {
  const c = await measure("hidden-low-contrast.html");
  const row = (start) => c.contrast.find((r) => r.text.startsWith(start));
  assert.equal(row("Decorative ghost").hidden, true);
  assert.equal(row("Ghost text inside").hidden, true);
  assert.equal(row("Visible faint").hidden, false);
});

const rv2 = { id: "RV2", name: "Stub", area: "color", measure: "color.contrast", origin: "norm", status: "active", threshold: { normal: 4.5, large: 3 } };
const rv2Report = (rows) => ({ width: 1000, color: { area: [], contrast: rows, textChroma: { chromaticPct: 0, longColoredBlocks: 0 }, notes: [] } });
const faint = (over) => ({ text: "Ghost", fg: "#eeeeee", bg: "#ffffff", ratio: 1.16, size: "normal", pass: false, hidden: false, ...over });

test("RV2 fails aria-hidden low contrast text and says it is hidden", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const f = colorEvaluators["color.contrast"](rv2, rv2Report([faint({ hidden: true })]));
  assert.equal(f.level, "fail");
  assert.ok(
    f.evidence.includes('"Ghost" is hidden from assistive technology (aria-hidden). WCAG 1.4.3 exempts text that is pure decoration; if it is, record that as a decision. The fail stays.'),
    f.evidence.join("\n"),
  );
});

test("RV2 on visible text has no hidden line", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const f = colorEvaluators["color.contrast"](rv2, rv2Report([faint({})]));
  assert.equal(f.level, "fail");
  assert.ok(!f.evidence.some((e) => e.includes("hidden from assistive technology")), f.evidence.join("\n"));
});

// GR10: the first view shows a Brand color. The cutoffs are fixture values here; the kit's come from the rule data.
const GR10 = { id: "GR10", name: "Stub", area: "graphic", measure: "color.brand", origin: "hypothesis", status: "hypothesis", hypothesis: "H10", threshold: { maxDeltaE: 10, minShare: 0.005 } };
const BLUE = [{ name: "ink", hex: "#23399a" }];

async function measureBrand(name, brand) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, 1000);
  try {
    return await measureColor(page, { rules: [GR10], brand: { colors: brand, fonts: [], symbols: [] } });
  } finally {
    await page.context().close();
  }
}

test("GR10 passes when a Brand color covers the first view", { skip: noBrowser }, async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const r = await measureBrand("brand-present.html", BLUE);
  const f = colorEvaluators["color.brand"](GR10, { width: 1000, color: r });
  assert.equal(f.level, "pass");
  assert.equal(f.message, "ink #23399a covers 85.8% of the first view.");
});

test("GR10 hints when a color within Delta E 10 holds under the minimum share", { skip: noBrowser }, async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const r = await measureBrand("brand-absent.html", BLUE);
  const f = colorEvaluators["color.brand"](GR10, { width: 1000, color: r });
  assert.equal(f.level, "hint");
  assert.equal(f.message, "None of the Brand colors is in the first view. (hypothesis H10, graphic)");
  assert.deepEqual(f.evidence, ["ink #23399a: nearest #2f45a6 at Delta E 5.2, 0.2% of the first view, covered 0.18% within Delta E 10"]);
});

test("GR10 says nothing without Brand colors and notes it", { skip: noBrowser }, async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const r = await measureBrand("brand-present.html", []);
  assert.ok(r.notes.includes("LAZULI.md has no Brand Color lines, so the brand in the first view was not checked."), r.notes.join("\n"));
  assert.equal(colorEvaluators["color.brand"](GR10, { width: 1000, color: r }), null);
});

test("GR10 reads the nearest and the share from the area entries, with Delta E 1976", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const color = {
    area: [{ hex: "#ffffff", pct: 70, h: 0, s: 0, l: 100 }, { hex: "#243a9b", pct: 30, h: 0, s: 0, l: 0 }],
    brand: BLUE,
  };
  const f = colorEvaluators["color.brand"](GR10, { width: 1000, color });
  assert.equal(f.level, "pass");
  assert.equal(f.message, "ink #23399a covers 30% of the first view.");
  const thin = { ...color, area: [{ hex: "#ffffff", pct: 99.9, h: 0, s: 0, l: 100 }, { hex: "#243a9b", pct: 0.1, h: 0, s: 0, l: 0 }] };
  assert.equal(colorEvaluators["color.brand"](GR10, { width: 1000, color: thin }).level, "hint");
  assert.equal(colorEvaluators["color.brand"]({ ...GR10, threshold: undefined }, { width: 1000, color }), null);
});

test("GR10 judges the unrounded share and says how much is covered within the distance", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  // 0.49% of the view rounds to 0.5% in the area entry; the cutoff (0.5%) is judged on 0.49%.
  const color = { area: [{ hex: "#ffffff", pct: 99.5, share: 0.9951, h: 0, s: 0, l: 100 }, { hex: "#243a9b", pct: 0.5, share: 0.0049, h: 0, s: 0, l: 0 }], brand: BLUE };
  const f = colorEvaluators["color.brand"](GR10, { width: 1000, color });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ["ink #23399a: nearest #243a9b at Delta E 0.4, 0.5% of the first view, covered 0.49% within Delta E 10"]);
});

test("GR10 hints when every color of the first view is farther than Delta E 10", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const color = { area: [{ hex: "#ffffff", pct: 70, h: 0, s: 0, l: 100 }, { hex: "#c8102e", pct: 30, h: 0, s: 0, l: 0 }], brand: BLUE };
  const f = colorEvaluators["color.brand"](GR10, { width: 1000, color });
  assert.equal(f.level, "hint");
  assert.equal(f.message, "None of the Brand colors is in the first view. (hypothesis H10, graphic)");
  assert.deepEqual(f.evidence, ["ink #23399a: nearest #ffffff at Delta E 94.3, 70% of the first view, covered 0% within Delta E 10"]);
});

// GR10 hue line: the cutoffs are fixture values (the kit's come from the rule data).
const GR10_HUE = { ...GR10, threshold: { maxDeltaE: 10, minShare: 0.005, maxHueDeg: 30, minChroma: 10 } };
const GREEN = [{ hex: "#0c6b31", name: "leaf" }];

test("GR10 hint names a deep shade of the brand green as its hue", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const color = { area: [{ hex: "#0d3326", pct: 40, h: 0, s: 0, l: 0 }, { hex: "#ffffff", pct: 60, h: 0, s: 0, l: 100 }], brand: GREEN };
  const f = colorEvaluators["color.brand"](GR10_HUE, { width: 1000, color });
  assert.equal(f.level, "hint");
  assert.equal(f.message, "None of the Brand colors is in the first view. (hypothesis H10, graphic)");
  assert.deepEqual(f.evidence, [
    "leaf #0c6b31: nearest #0d3326 at Delta E 35.7, 40% of the first view, covered 0% within Delta E 10; the first view has 40% in its hue at another lightness or chroma (largest #0d3326 at 40%, hue 20 degrees off)",
  ]);
});

test("GR10 hint has no hue line for an unrelated red", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const color = { area: [{ hex: "#c8102e", pct: 40, h: 0, s: 0, l: 0 }, { hex: "#ffffff", pct: 60, h: 0, s: 0, l: 100 }], brand: GREEN };
  const f = colorEvaluators["color.brand"](GR10_HUE, { width: 1000, color });
  assert.equal(f.level, "hint");
  assert.equal(f.evidence.length, 1);
  assert.ok(!f.evidence[0].includes("in its hue"), f.evidence[0]);
});

const hueEntry = (hex, pct) => ({ hex, pct: Math.round(pct * 10) / 10, share: pct / 100, h: 0, s: 0, l: 0 });
const hueRow = async (brand, area) => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const f = colorEvaluators["color.brand"](GR10_HUE, { width: 1000, color: { brand, area } });
  assert.equal(f.level, "hint");
  return f.evidence;
};

test("a low-chroma entry is never in a hue family", async () => {
  // #9aaa9f has h 153.7 and C 8.3 (Lab D50): its hue is 7 degrees from the green token (h 146.4), so only minChroma 10 leaves it out.
  assert.deepEqual(await hueRow(GREEN, [hueEntry("#9aaa9f", 40), hueEntry("#ffffff", 60)]), [
    "leaf #0c6b31: nearest #9aaa9f at Delta E 46.5, 40% of the first view, covered 0% within Delta E 10",
  ]);
});

test("a low-chroma token never gets a hue line", async () => {
  // #7a8a80 has h 156.4 and C 8.3: the green #0c6b31 (h 146.4, C 44.6) is 10 degrees away and far in Delta E, so only the token's minChroma leaves the line out.
  assert.deepEqual(await hueRow([{ hex: "#7a8a80", name: "mist" }], [hueEntry("#0c6b31", 40), hueEntry("#ffffff", 60)]), [
    "mist #7a8a80: nearest #0c6b31 at Delta E 40.2, 40% of the first view, covered 0% within Delta E 10",
  ]);
});

test("an entry within Delta E 10 of the token is left out of the hue sum", async () => {
  // #0c6c31 is at Delta E 0.6 (0.3%, under minShare): it is covered, not a different shade.
  assert.deepEqual(await hueRow(GREEN, [hueEntry("#0c6c31", 0.3), hueEntry("#0d3326", 40), hueEntry("#ffffff", 59.7)]), [
    "leaf #0c6b31: nearest #0c6c31 at Delta E 0.6, 0.3% of the first view, covered 0.3% within Delta E 10; the first view has 40% in its hue at another lightness or chroma (largest #0d3326 at 40%, hue 20 degrees off)",
  ]);
});

test("same-hue entries are summed before minShare, one small entry gives no line", async () => {
  assert.deepEqual(await hueRow(GREEN, [hueEntry("#0d3326", 0.3), hueEntry("#a0b8a8", 0.3), hueEntry("#ffffff", 99.4)]), [
    "leaf #0c6b31: nearest #0d3326 at Delta E 35.7, 0.3% of the first view, covered 0% within Delta E 10; the first view has 0.6% in its hue at another lightness or chroma (largest #0d3326 at 0.3%, hue 20 degrees off)",
  ]);
  assert.deepEqual(await hueRow(GREEN, [hueEntry("#0d3326", 0.3), hueEntry("#ffffff", 99.7)]), [
    "leaf #0c6b31: nearest #0d3326 at Delta E 35.7, 0.3% of the first view, covered 0% within Delta E 10",
  ]);
});

test("the hue difference wraps around 0 and 360 degrees", async () => {
  // Token #c0305a has h 11.4, entry #b0407a has h 350.8: 20.6 degrees apart across 0, not 339.
  assert.deepEqual(await hueRow([{ hex: "#c0305a", name: "berry" }], [hueEntry("#b0407a", 40), hueEntry("#ffffff", 60)]), [
    "berry #c0305a: nearest #b0407a at Delta E 21.8, 40% of the first view, covered 0% within Delta E 10; the first view has 40% in its hue at another lightness or chroma (largest #b0407a at 40%, hue 21 degrees off)",
  ]);
});

test("a token just under minShare stays a hint however large its hue family", async () => {
  assert.deepEqual(await hueRow(GREEN, [hueEntry("#0c6c31", 0.49), hueEntry("#0d3326", 40), hueEntry("#ffffff", 59.51)]), [
    "leaf #0c6b31: nearest #0c6c31 at Delta E 0.6, 0.5% of the first view, covered 0.49% within Delta E 10; the first view has 40% in its hue at another lightness or chroma (largest #0d3326 at 40%, hue 20 degrees off)",
  ]);
});

test("GR10 pass is unchanged by the hue cutoffs", async () => {
  const { colorEvaluators } = await import("../src/report/evaluators/color.mjs");
  const color = { area: [{ hex: "#0c6b31", pct: 30, h: 0, s: 0, l: 0 }, { hex: "#0d3326", pct: 30, h: 0, s: 0, l: 0 }, { hex: "#ffffff", pct: 40, h: 0, s: 0, l: 100 }], brand: GREEN };
  const f = colorEvaluators["color.brand"](GR10_HUE, { width: 1000, color });
  assert.equal(f.level, "pass");
  assert.equal(f.message, "leaf #0c6b31 covers 30% of the first view.");
  assert.deepEqual(f.evidence, []);
});
