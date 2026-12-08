import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeFinding } from "../src/report/finding.mjs";
import { evaluate } from "../src/report/evaluate.mjs";
import { formatReport } from "../src/report/format.mjs";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { areaCoverage, checkDesign, measureAsset } from "../src/commands/check-design.mjs";
import { renderOptions } from "../src/commands/render-options.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";
import { sheetHtml, sheetLabel } from "../src/measure/symbol.mjs";
import { AssetInputError, MAX_ASSET_BYTES, assetDir, hopRefusal, loadAssetBytes, resolveAsset } from "../src/measure/asset.mjs";
import { emptyBrand, parseLazuliMd, readLazuliMd } from "../src/project/lazuli-md.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { NOT_MOTION } from "./helpers/areas.mjs";
import { NO_SHEET_NOTE } from "../src/measure/chart.mjs";
import { createHash } from "node:crypto";
import { canonicalFolder, projectHash } from "../src/variety/history.mjs";

const EMDASH = String.fromCharCode(0x2014);

const rv2 = { id: "RV2", measure: "color.contrast", threshold: { normal: 4.5, large: 3 }, origin: "norm", status: "active" };
const rv3 = { id: "RV3", measure: "color.text-chroma", threshold: { maxChromaticPct: 10 }, origin: "source", status: "hypothesis", hypothesis: "H10" };
const PA4_THRESHOLD = { minSaturation: 60, minLightness: 25, maxLightness: 75, maxPct: 25 };
const pa11 = { id: "PA11", measure: "weight.order", origin: "source", status: "hypothesis", hypothesis: "H9" };
const noMeasure = { id: "PA1", origin: "source", status: "active" };
const emptyMeasure = { area: [], contrast: [], textChroma: { chromaticPct: 0, longColoredBlocks: 0 }, notes: [] };

test("contrast 3.1 on normal text is a fail for the WCAG rule", () => {
  const color = {
    ...emptyMeasure,
    contrast: [{ text: "Hello", fg: "#999999", bg: "#ffffff", ratio: 3.1, size: "normal", pass: false }],
  };
  const findings = evaluate([rv2, noMeasure], [{ width: 1440, color, weight: null }]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "RV2");
  assert.equal(findings[0].level, "fail");
  assert.equal(findings[0].width, 1440);
});

test("contrast that passes gives a pass finding", () => {
  const color = {
    ...emptyMeasure,
    contrast: [{ text: "Hi", fg: "#000000", bg: "#ffffff", ratio: 21, size: "normal", pass: true }],
  };
  const [f] = evaluate([rv2], [{ width: 390, color, weight: null }]);
  assert.equal(f.level, "pass");
});

test("text chroma over the candidate limit is a hint, never a fail", () => {
  const color = { ...emptyMeasure, textChroma: { chromaticPct: 40, longColoredBlocks: 2 } };
  const [f] = evaluate([rv3], [{ width: 1440, color, weight: null }]);
  assert.equal(f.level, "hint");
  assert.match(f.message, /hypothesis H10/);
});

test("weight order hints when the main action is not first, or not visible", () => {
  const w = (primary) => ({ blurPx: 20, order: [], primary });
  const base = { width: 1440, color: emptyMeasure };
  const [a] = evaluate([pa11], [{ ...base, weight: w({ selector: "a.cta", rank: 3 }) }]);
  assert.equal(a.level, "hint");
  assert.match(a.message, /hypothesis H9/);
  const [b] = evaluate([pa11], [{ ...base, weight: w({ selector: "a.cta", rank: null }) }]);
  assert.equal(b.level, "hint");
  const [c] = evaluate([pa11], [{ ...base, weight: w({ selector: "a.cta", rank: 1 }) }]);
  assert.equal(c.level, "pass");
});

test("a guessed main action is worded as a guess and names what is stronger", () => {
  const order = [
    { selector: "img.hero", label: "Hero", score: 1 },
    { selector: "h1", label: "Welcome", score: 0.8 },
    { selector: "h2", label: "Plans", score: 0.6 },
    { selector: "button.go", label: "Go", score: 0.5 },
  ];
  const [f] = evaluate([pa11], [{ width: 1440, color: emptyMeasure, weight: { blurPx: 20, order, primary: { selector: "button.go", rank: 4, explicit: false } } }]);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("The first button-like element found (button.go) ranks 4 in visual weight; stronger: Hero, Welcome, Plans."), f.message);
  assert.match(f.message, /Mark your main action with data-primary to make this exact\./);
});

test("ES5 only judges yellow text marked as a warning and is skipped when none is listed", () => {
  const es5 = { id: "ES5", measure: "color.contrast", threshold: { normal: 4.5, large: 3, minHue: 40, maxHue: 70, minSaturation: 40 }, origin: "norm", hypothesis: "H21" };
  const gray = { text: "Gray", fg: "#999999", bg: "#ffffff", ratio: 2.8, size: "normal", pass: false, warning: true };
  const yellow = { text: "Attention", fg: "#facc15", bg: "#ffffff", ratio: 1.5, size: "normal", pass: false, warning: true };
  const run = (contrast) => evaluate([es5, rv2], [{ width: 1440, color: { ...emptyMeasure, contrast }, weight: null }]);
  const onlyGray = run([gray]);
  assert.deepEqual(onlyGray.map((f) => f.ruleId), ["RV2"]);
  const both = run([gray, yellow]);
  const es = both.find((f) => f.ruleId === "ES5");
  assert.equal(es.level, "fail");
  assert.equal(es.evidence.length, 1);
  assert.match(es.evidence[0], /Attention/);
});

test("no main action gives the data-primary pointer", () => {
  const [f] = evaluate([pa11], [{ width: 1440, color: emptyMeasure, weight: { blurPx: 20, order: [], primary: null, primaryReason: "x" } }]);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("No main action was detected in the first view. Mark it with data-primary."), f.message);
});

test("area: a large saturated color is a hint (H1)", () => {
  const pa4 = { id: "PA4", measure: "color.area", threshold: PA4_THRESHOLD, origin: "source", status: "hypothesis", hypothesis: "H1" };
  const color = { ...emptyMeasure, area: [{ hex: "#2563eb", pct: 40, h: 221, s: 83, l: 53 }] };
  const [f] = evaluate([pa4], [{ width: 1440, color, weight: null }]);
  assert.equal(f.level, "hint");
  assert.match(f.message, /hypothesis H1/);
});

const pa4Rule = (threshold) => ({
  id: "PA4",
  area: "color",
  measure: "color.area",
  ...(threshold ? { threshold } : {}),
  origin: "source",
  status: "hypothesis",
  hypothesis: ["H1", "H2"],
});
const blueArea = { ...emptyMeasure, area: [{ hex: "#2a46ae", pct: 40, s: 70, l: 45 }] };

test("findings carry the rule area", () => {
  const [f] = evaluate([{ ...rv2, area: "color" }], [{ width: 1440, color: emptyMeasure, weight: null }]);
  assert.equal(f.area, "color");
  assert.equal(f.ruleId, "RV2");
});

test("PA4 cutoff comes from rule data", () => {
  const run = (maxPct) => evaluate([pa4Rule({ ...PA4_THRESHOLD, maxPct })], [{ width: 1440, color: blueArea, weight: null }]);
  assert.equal(run(25)[0].level, "hint");
  assert.equal(run(50)[0].level, "pass");
});

test("a rule without its threshold gives no finding", () => {
  const { threshold, ...noThreshold } = rv2;
  const color = { ...emptyMeasure, contrast: [{ text: "Hello", fg: "#999999", bg: "#ffffff", ratio: 3.1, size: "normal", pass: false }] };
  assert.deepEqual(evaluate([noThreshold], [{ width: 1440, color, weight: null }]), []);
  assert.deepEqual(evaluate([pa4Rule()], [{ width: 1440, color: blueArea, weight: null }]), []);
});

test("hint tag lists hypothesis ids and area", () => {
  const [f] = evaluate([pa4Rule(PA4_THRESHOLD)], [{ width: 1440, color: blueArea, weight: null }]);
  assert.match(f.message, /\(hypothesis H1, H2, color\)/);
});

test("a throwing measurer becomes a note", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-boom-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const weight = {
      name: "weight",
      scope: "page",
      ids: ["weight.order"],
      run: async () => {
        throw new Error("boom");
      },
      evaluators: {},
    };
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [MEASURERS[0], weight] });
    assert.ok(result.findings.some((f) => f.ruleId === "RV2"));
    assert.equal(result.measures[0].errors.weight, "boom");
    assert.ok(formatReport(result).includes("weight: weight measurer failed: boom"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a page that would not come back to the top says so in the text report", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-offtop-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/pinned-down.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [MEASURERS[0]], allMeasurers: true });
    const text = formatReport(result);
    assert.ok(text.includes("page: The page did not come back to the top after the scroll that loads lazy content; it was measured where it was."), text);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("checkDesign on defects.html writes the report and finds no LAZULI.md", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
  const target = fileURLToPath(new URL("./fixtures/pages/defects.html", import.meta.url));
  const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
  assert.equal(result.hasLazuliMd, false);
  assert.ok(result.findings.some((f) => f.level === "fail"));
  const saved = JSON.parse(await fs.readFile(path.join(cwd, ".lazuli", "report.json"), "utf8"));
  assert.equal(saved.findings.length, result.findings.length);
  await fs.rm(cwd, { recursive: true, force: true });
});

test("check-design --out keeps .lazuli/report.json and writes the copy", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
  const target = fileURLToPath(new URL("./fixtures/pages/defects.html", import.meta.url));
  const copy = path.join(cwd, "elsewhere", "copy.json");
  const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION, copyTo: "elsewhere/copy.json" });
  const kept = JSON.parse(await fs.readFile(path.join(cwd, ".lazuli", "report.json"), "utf8"));
  const copied = JSON.parse(await fs.readFile(copy, "utf8"));
  assert.equal(copied.findings.length, kept.findings.length);
  assert.equal(result.copiedTo, copy);
  assert.ok(formatReport(result).includes(`Report also written to ${copy}`));
  await fs.rm(cwd, { recursive: true, force: true });
});

for (const [name, kind] of [["report.txt", "text"], ["report.TXT", "text"], ["report.json", "json"]]) {
  test(`check-design --out ${name} holds ${kind}`, { skip: noBrowser }, async () => {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
    const target = fileURLToPath(new URL("./fixtures/pages/defects.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION, copyTo: `sub/${name}` });
    const body = await fs.readFile(path.join(cwd, "sub", name), "utf8");
    if (kind === "text") {
      assert.ok(body.startsWith("Lazuli design check:"), body.slice(0, 80));
      assert.equal(body, formatReport(result) + "\n");
    } else {
      assert.equal(JSON.parse(body).findings.length, result.findings.length);
    }
    const kept = JSON.parse(await fs.readFile(path.join(cwd, ".lazuli", "report.json"), "utf8"));
    assert.equal(kept.findings.length, result.findings.length);
    await fs.rm(cwd, { recursive: true, force: true });
  });
}

test("formatReport shows fail, rule id and the tip without LAZULI.md", () => {
  const findings = [
    { ruleId: "RV2", level: "fail", width: 1440, message: "Text contrast is below the minimum.", evidence: ["a"] },
    { ruleId: "RV3", level: "hint", width: 1440, message: "Much colored text (hypothesis H10).", evidence: [] },
    { ruleId: "PA11", level: "pass", width: 1440, message: "ok", evidence: [] },
  ];
  const out = formatReport({ findings, measures: [], hasLazuliMd: false });
  assert.match(out, /fail/);
  assert.match(out, /RV2/);
  assert.match(out, /\(hypothesis H10\)/);
  assert.ok(out.includes("Tip: run lazuli start-project (or /lazuli start-project in your agent) to record your goals."));
  assert.ok(!out.includes(EMDASH));
  const withMd = formatReport({ findings, measures: [], hasLazuliMd: true });
  assert.ok(!withMd.includes("Tip:"));
  assert.ok(out.indexOf("RV2") < out.indexOf("RV3"));
});

test("formatReport shows rules that share a finding once, with all ids", () => {
  const mk = (ruleId, level, message) => ({ ruleId, level, width: 1440, message, evidence: ["e"] });
  const findings = [
    mk("RV2", "fail", "Contrast."),
    mk("ES5", "fail", "Contrast."),
    mk("PA11", "hint", "No."),
    mk("RV9", "hint", "No."),
  ];
  const out = formatReport({ findings, measures: [], hasLazuliMd: true });
  assert.match(out, /fail {2}RV2, ES5 {2}Contrast./);
  assert.equal(out.split("Contrast.").length - 1, 1);
  assert.match(out, /2 fail, 2 hint/); // counted in rules, not in display groups
});

test("formatReport merges identical findings across widths and prints target, notes and report path", () => {
  const mk = (width, ruleId = "RV2", level = "fail") => ({ ruleId, level, width, message: "Contrast.", evidence: ["e"] });
  const findings = [mk(1440), mk(768), mk(390), mk(390, "PA4", "hint")];
  const note = (n) => ({ ...emptyMeasure, notes: [n, "Shared note."] });
  const measures = [
    { width: 1440, color: note("Only wide."), weight: null },
    { width: 768, color: note("Shared note."), weight: null },
    { width: 390, color: note("Shared note."), weight: null },
  ];
  const out = formatReport({ target: "site.html", findings, measures, hasLazuliMd: true, reportPath: "C:/x/.lazuli/report.json" });
  assert.match(out, /^Lazuli design check: 1 fail, 1 hint, 0 pass/);
  assert.equal(out.split("Contrast.").length - 1, 2, out);
  assert.ok(out.includes("RV2  Contrast. (at 1440, 768, 390 px)"), out);
  assert.ok(out.includes("PA4  Contrast. (at 390 px)"), out);
  assert.ok(out.includes("Target: site.html"));
  assert.equal(out.split("Shared note.").length - 1, 1, out);
  assert.ok(out.includes("Only wide. (at 1440 px)"), out);
  assert.ok(out.includes("C:/x/.lazuli/report.json"));
  assert.ok(!out.includes(EMDASH));
});

test("formatReport prints the width a finding was measured at when it was measured once for every width", () => {
  const mk = (width, level) => ({ ruleId: "AP2", level, width, message: `Reflow ${level}.`, evidence: [], measuredAt: [320] });
  const out = formatReport({ findings: [mk(1440, "fail"), mk(390, "fail")], measures: [], hasLazuliMd: true });
  assert.ok(out.includes("AP2  Reflow fail. (at 320 px)"), out);
  assert.ok(!out.includes("(at 1440, 390 px)"), out);
  const pass = formatReport({ findings: [mk(1440, "pass"), mk(390, "pass")], measures: [], hasLazuliMd: true });
  assert.ok(pass.includes("pass  AP2 (at 320 px)"), pass);
});

test("evaluate skips color rules when there is no color measure", () => {
  assert.deepEqual(evaluate([rv2, rv3], [{ width: 1440, color: null, weight: null }]), []);
});

test("ES5 without its yellow band gives no finding", () => {
  const es5 = { id: "ES5", measure: "color.contrast", threshold: { normal: 4.5, large: 3 }, origin: "norm" };
  const yellow = { text: "Attention", fg: "#facc15", bg: "#ffffff", ratio: 1.5, size: "normal", pass: false };
  assert.deepEqual(evaluate([es5], [{ width: 1440, color: { ...emptyMeasure, contrast: [yellow] }, weight: null }]), []);
});

test("formatReport groups findings under area headings in manifest order", () => {
  const mk = (ruleId, area, level, message) => ({ ruleId, area, level, width: 1440, message, evidence: [] });
  const findings = [mk("AL1", "alpha", "hint", "Alpha thing."), mk("RV2", "color", "fail", "Color thing.")];
  const areas = [
    { area: "color", title: "Color", rules: 4, measured: 3 },
    { area: "alpha", title: "Alpha", rules: 2, measured: 1 },
  ];
  const out = formatReport({ findings, areas, measures: [], hasLazuliMd: true });
  const c = out.indexOf("Color: 1 fail, 0 hint, 0 pass (3 of 4 rules measured here; the others are checked by your agent or by people)");
  const a = out.indexOf("Alpha: 0 fail, 1 hint, 0 pass (1 of 2 rules measured here; the others are checked by your agent or by people)");
  assert.ok(c >= 0 && a > c, out);
  const rv2 = out.indexOf("RV2  Color thing.");
  const al1 = out.indexOf("AL1  Alpha thing.");
  assert.ok(rv2 > c && rv2 < a, out);
  assert.ok(al1 > a, out);
});

test("an area with no measured rule says so", () => {
  const areas = [{ area: "alpha", title: "Alpha", rules: 2, measured: 0 }];
  const out = formatReport({ findings: [], areas, measures: [], hasLazuliMd: true });
  assert.ok(out.includes("Alpha: no rule of this area is measured by check-design yet."), out);
});

test("formatReport without areas groups by finding area, then Other", () => {
  const mk = (ruleId, area) => ({ ruleId, ...(area ? { area } : {}), level: "fail", width: 1440, message: `m${ruleId}`, evidence: [] });
  const out = formatReport({ findings: [mk("B1", "type"), mk("A1", "color"), mk("Z1"), mk("B2", "type")], measures: [], hasLazuliMd: true });
  const t = out.indexOf("Type: 2 fail");
  const c = out.indexOf("Color: 1 fail");
  const o = out.indexOf("Other: 1 fail");
  assert.ok(t >= 0 && c > t && o > c, out);
});

test("checkDesign rejects an unknown area before opening a browser", async () => {
  const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  await assert.rejects(
    () => checkDesign({ target, areas: ["nope"], browser: null }),
    (err) => err.code === "UNKNOWN_AREA" && err.message.includes("Unknown area nope.") && err.message.includes("color"),
  );
});

test("checkDesign result lists areas with coverage", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-areas-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: ["color"] });
    assert.equal(result.areas.length, 1);
    assert.equal(result.areas[0].area, "color");
    assert.ok(result.areas[0].measured > 0 && result.areas[0].measured <= result.areas[0].rules);
    assert.ok(result.findings.every((f) => f.area === "color"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a throwing evaluator becomes a note and the run continues", () => {
  const boom = () => {
    throw new Error("bad data");
  };
  const measurers = [
    { name: "color", ids: ["color.contrast", "color.text-chroma"], evaluators: { "color.contrast": boom, "color.text-chroma": MEASURERS[0].evaluators["color.text-chroma"] } },
  ];
  const m = { width: 1440, errors: {}, color: { ...emptyMeasure, notes: [] } };
  const findings = evaluate([rv2, rv3], [m], measurers);
  assert.deepEqual(findings.map((f) => f.ruleId), ["RV3"]);
  assert.deepEqual(m.color.notes, ["color.contrast evaluator failed: bad data"]);
  assert.deepEqual(m.errors, {});
  assert.ok(formatReport({ findings, measures: [m], hasLazuliMd: true }).includes("color: color.contrast evaluator failed: bad data"));
});

test("evaluators are skipped when their measure is missing", () => {
  let called = 0;
  const measurers = [{ name: "color", ids: ["color.contrast"], evaluators: { "color.contrast": () => ((called += 1), null) } }];
  assert.deepEqual(evaluate([rv2], [{ width: 1440, errors: {} }, { width: 390, errors: {}, color: null }], measurers), []);
  assert.equal(called, 0);
});

test("findings carry the rule name and the report prints it next to the ids", () => {
  const color = { ...emptyMeasure, contrast: [{ text: "Hello", fg: "#999999", bg: "#ffffff", ratio: 3.1, size: "normal", pass: false }] };
  const [f] = evaluate([{ ...rv2, name: "Text contrast on its real background" }], [{ width: 1440, color }]);
  assert.equal(f.name, "Text contrast on its real background");
  const out = formatReport({ findings: [f], measures: [], hasLazuliMd: true });
  assert.ok(out.includes("fail  RV2  Text contrast on its real background: 1 text element below"), out);
  const mk = (ruleId, name) => ({ ruleId, name, level: "fail", width: 1440, message: "Contrast.", evidence: [] });
  const same = formatReport({ findings: [mk("RV2", "Contrast"), mk("ES5", "Contrast")], measures: [], hasLazuliMd: true });
  assert.ok(same.includes("fail  RV2, ES5  Contrast: Contrast."), same);
  const differ = formatReport({ findings: [mk("RV2", "Text contrast"), mk("ES5", "Yellow text")], measures: [], hasLazuliMd: true });
  assert.ok(differ.includes("fail  RV2 (Text contrast), ES5 (Yellow text)  Contrast."), differ);
});

test("the top line counts rules, each at its worst level", () => {
  const mk = (ruleId, level, width, message = `m${ruleId}${level}`) => ({ ruleId, area: "color", level, width, message, evidence: [] });
  const findings = [mk("RV2", "fail", 390), mk("RV2", "pass", 1440), mk("ES5", "fail", 390, "mRV2fail"), mk("RV3", "hint", 390), mk("PA4", "pass", 390), mk("PA4", "pass", 1440, "other")];
  const areas = [{ area: "color", title: "Color", rules: 9, measured: 4 }];
  const out = formatReport({ findings, areas, measures: [], hasLazuliMd: true });
  assert.match(out, /^Lazuli design check: 2 fail, 1 hint, 1 pass \(rules\)$/m);
  assert.ok(out.includes("Color: 2 fail, 1 hint, 1 pass (4 of 9 rules measured here;"), out);
});

test("the top line says when a measurer failed and when a norm could not be checked", () => {
  const measures = [{ width: 1440, errors: { color: "boom" }, color: null }];
  const areas = [{ area: "color", title: "Color", rules: 9, measured: 0, failed: ["color"] }];
  const out = formatReport({ findings: [], areas, measures, uncheckedNorms: ["RV2", "ES5"], hasLazuliMd: true });
  assert.match(out, /^Lazuli design check: Nothing was measured, 1 measurer failed\.$/m);
  assert.ok(out.includes("Norms and learned rules not checked because their measurer failed: RV2, ES5."), out);
  const some = formatReport({ findings: [{ ruleId: "PA11", area: "color", level: "hint", width: 1440, message: "x", evidence: [] }], areas, measures, hasLazuliMd: true });
  assert.match(some, /^Lazuli design check: 0 fail, 1 hint, 0 pass \(rules\), 1 measurer failed$/m);
  assert.ok(!some.includes("not checked because"), some);
});

test("nothing measured says so in the top line", () => {
  const areas = [{ area: "alpha", title: "Alpha", rules: 2, measured: 0 }];
  const out = formatReport({ findings: [], areas, measures: [], hasLazuliMd: true });
  assert.match(out, /^Lazuli design check: Nothing was measured\.$/m);
});

test("findings of an area not in result.areas go to an Other block", () => {
  const areas = [{ area: "color", title: "Color", rules: 2, measured: 1 }];
  const findings = [{ ruleId: "TY1", area: "type", level: "hint", width: 1440, message: "Stray.", evidence: [] }];
  const out = formatReport({ findings, areas, measures: [], hasLazuliMd: true });
  assert.ok(out.includes("Other: 0 fail, 1 hint, 0 pass"), out);
  assert.ok(out.includes("TY1  Stray."), out);
});

test("checkDesign lists norms whose measurer failed", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-unchecked-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const color = { ...MEASURERS[0], run: async () => { throw new Error("boom"); } };
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [color, MEASURERS[1]] });
    assert.ok(result.uncheckedNorms.includes("RV2"), JSON.stringify(result.uncheckedNorms));
    const fine = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    assert.deepEqual(fine.uncheckedNorms, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a project rule keeps its fail", () => {
  assert.equal(makeFinding({ id: "LR1", origin: "project", area: "project" }, 1440, "fail", "x").level, "fail");
});

test("a source rule still caps fail at hint", () => {
  assert.equal(makeFinding({ id: "PA1", origin: "source", area: "color" }, 1440, "fail", "x").level, "hint");
});

async function projectCwd(rulesFixture) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-project-"));
  const page = fileURLToPath(new URL("./fixtures/pages/style-black.html", import.meta.url));
  await fs.copyFile(page, path.join(cwd, "style-black.html"));
  const rulesDir = path.join(cwd, ".lazuli", "rules");
  await fs.mkdir(rulesDir, { recursive: true });
  const src = fileURLToPath(new URL(`./fixtures/project-rules/${rulesFixture}/learned.yaml`, import.meta.url));
  await fs.copyFile(src, path.join(rulesDir, "learned.yaml"));
  return cwd;
}

test("check-design runs learned rules from .lazuli/rules", { skip: noBrowser }, async () => {
  const cwd = await projectCwd("style");
  try {
    const result = await checkDesign({ target: path.join(cwd, "style-black.html"), widths: [1000], cwd, browser: await sharedBrowser(), areas: [...NOT_MOTION, "project"] });
    assert.ok(result.areas.some((a) => a.area === "project"), JSON.stringify(result.areas));
    assert.ok(result.findings.some((f) => f.ruleId === "LR1" && f.level === "fail"), JSON.stringify(result.findings.filter((f) => f.area === "project")));
    assert.deepEqual(result.projectProblems, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a broken learned rule file does not stop the check", { skip: noBrowser }, async () => {
  const cwd = await projectCwd("bad");
  try {
    const result = await checkDesign({ target: path.join(cwd, "style-black.html"), widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    assert.equal(result.projectProblems.length, 2);
    assert.ok(result.findings.some((f) => f.area === "color"));
    const out = formatReport(result);
    assert.ok(out.includes("Learned rules problems (these rules were skipped):"), out);
    for (const p of result.projectProblems) assert.ok(out.includes(`  - ${p}`), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("formatReport prints no learned rules block when there are no problems", () => {
  const out = formatReport({ findings: [], areas: [], measures: [], hasLazuliMd: true, projectProblems: [] });
  assert.ok(!out.includes("Learned rules problems"), out);
});

test("measurers receive the matched goals in ctx.goals", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-ctxgoals-"));
  try {
    await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url)), path.join(cwd, "plain.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      [
        "## Goals",
        "",
        "- Piece: Hero",
        "  - Target: ./plain.html",
        "  - Rhythm: breathe, climax",
        "- Piece: Elsewhere",
        "  - Target: ./other.html",
        "- Piece: Footer",
        "  - Target: ./plain.html",
        "",
      ].join("\n"),
    );
    const seen = [];
    const spy = {
      name: "spy",
      scope: "page",
      ids: ["spy.goals"],
      run: async (_page, ctx) => {
        seen.push({ width: ctx.width, pieces: ctx.goals.map((g) => g.piece), rhythm: ctx.goals[0]?.rhythm ?? null });
        return {};
      },
      evaluators: {},
    };
    const result = await checkDesign({ target: path.join(cwd, "plain.html"), widths: [1000, 390], cwd, browser: await sharedBrowser(), measurers: [spy], allMeasurers: true });
    assert.deepEqual(seen, [
      { width: 1000, pieces: ["Hero", "Footer"], rhythm: ["breathe", "climax"] },
      { width: 390, pieces: ["Hero", "Footer"], rhythm: ["breathe", "climax"] },
    ]);
    assert.deepEqual(result.goals.map((g) => g.piece), ["Hero", "Footer"]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("without LAZULI.md measurers receive empty ctx.goals", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-ctxgoals-"));
  try {
    const seen = [];
    const spy = { name: "spy", scope: "page", ids: ["spy.goals"], run: async (_page, ctx) => (seen.push(ctx.goals), {}), evaluators: {} };
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [spy], allMeasurers: true });
    assert.deepEqual(seen, [[]]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// Several screens: a stub site measurer records the screens it gets per width; a page spy records what it gets.
const plainPage = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
const homePage = fileURLToPath(new URL("./fixtures/pages/coherence-home.html", import.meta.url));

function screenSpies() {
  const site = [];
  const page = [];
  const siteStub = {
    name: "sitestub",
    scope: "site",
    ids: ["sitestub.x"],
    run: async (pages, ctx) => {
      if (!Array.isArray(pages)) throw new Error("the site measurer got a single page");
      site.push({ width: ctx.width, targets: pages.map((p) => p.target), screens: ctx.screens });
      return { notes: ["site stub note"] };
    },
    evaluators: {},
  };
  const pageSpy = {
    name: "pagespy",
    scope: "page",
    ids: ["pagespy.x"],
    run: async (p, ctx) => {
      if (Array.isArray(p)) throw new Error("the page measurer got several pages");
      page.push({ width: ctx.width, target: ctx.target });
      return {};
    },
    evaluators: {},
  };
  return { site, page, measurers: [pageSpy, siteStub] };
}

test("site measurers get every distinct screen at each width", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    const spies = screenSpies();
    const result = await checkDesign({ target: plainPage, screens: [homePage], widths: [1000, 500], cwd, browser: await sharedBrowser(), measurers: spies.measurers, allMeasurers: true });
    assert.deepEqual(spies.site, [
      { width: 1000, targets: [plainPage, homePage], screens: [plainPage, homePage] },
      { width: 500, targets: [plainPage, homePage], screens: [plainPage, homePage] },
    ]);
    // Page measurers run on the target only, and the page phase never runs a site measurer.
    assert.deepEqual(spies.page, [{ width: 1000, target: plainPage }, { width: 500, target: plainPage }]);
    assert.deepEqual(result.measures.map((m) => m.errors), [{}, {}]);
    assert.ok(result.measures.every((m) => !("sitestub" in m)));
    assert.deepEqual(result.screens, [plainPage, homePage]);
    assert.equal(result.siteSkipped, false);
    assert.deepEqual(result.siteMeasures, [
      { width: 1000, height: 900, errors: {}, sitestub: { notes: ["site stub note"] } },
      { width: 500, height: 900, errors: {}, sitestub: { notes: ["site stub note"] } },
    ]);
    assert.ok(formatReport(result).includes("sitestub: site stub note"), formatReport(result));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the same screen twice runs no site measurer and sets siteSkipped", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    const spies = screenSpies();
    const result = await checkDesign({ target: path.join(cwd, "a.html"), screens: ["./a.html"], widths: [1000], cwd, browser: await sharedBrowser(), measurers: spies.measurers, allMeasurers: true });
    assert.deepEqual(spies.site, []);
    assert.equal(spies.page.length, 1);
    assert.deepEqual(result.screens, [path.join(cwd, "a.html")]);
    assert.equal(result.siteSkipped, true);
    assert.deepEqual(result.siteMeasures, []);
    // The note names the site measurers that did not run.
    assert.deepEqual(result.siteNotMeasured, ["sitestub"]);
    assert.ok(formatReport(result).includes("Sitestub across screens was not measured: it needs two or more screens (give more targets or use --site)."));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the not-measured note names coherence and terms when both were skipped", () => {
  const base = { findings: [], areas: [], measures: [], screens: ["a.html"], siteMeasures: [] };
  const line = (r) => formatReport(r).split("\n").find((l) => l.includes("across screens"));
  assert.equal(
    line({ ...base, siteSkipped: true, siteNotMeasured: ["coherence", "terms"] }),
    "Coherence and terms across screens were not measured: they need two or more screens (give more targets or use --site).",
  );
  assert.equal(line({ ...base, siteSkipped: true, siteNotMeasured: ["coherence"] }), "Coherence across screens was not measured: it needs two or more screens (give more targets or use --site).");
  // A report written before the names were kept.
  assert.equal(line({ ...base, siteSkipped: true }), "Coherence across screens was not measured: it needs two or more screens (give more targets or use --site).");
  assert.equal(line({ ...base, siteSkipped: false, siteNotMeasured: [] }), undefined);
});

test("--site with one distinct screen throws SCREENS_INPUT before a browser starts", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    const browser = {
      newContext: async () => {
        throw new Error("the browser was used");
      },
      close: async () => {},
    };
    const message = "check-design --site needs two or more screens: add Target lines to the goals in LAZULI.md or give more targets.";
    const check = (err) => err.code === "SCREENS_INPUT" && err.message === message;
    // No LAZULI.md.
    await assert.rejects(() => checkDesign({ target: path.join(cwd, "a.html"), site: true, widths: [1000], cwd, browser }), check);
    // The page's own goal is the only one with a Target, written another way.
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Goals", "", "- Piece: Home", "  - Target: ./a.html", "- Piece: Loose", ""].join("\n"));
    await assert.rejects(() => checkDesign({ target: path.join(cwd, "a.html"), site: true, widths: [1000], cwd, browser }), check);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("--site adds the goal targets of LAZULI.md", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    await fs.copyFile(homePage, path.join(cwd, "b.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      ["## Goals", "", "- Piece: Home", "  - Target: ./a.html", "- Piece: About", "  - Target: ./b.html", "- Piece: About again", "  - Target: b.html", ""].join("\n"),
    );
    const spies = screenSpies();
    const target = path.join(cwd, "a.html");
    const result = await checkDesign({ target, site: true, widths: [1000], cwd, browser: await sharedBrowser(), measurers: spies.measurers, allMeasurers: true });
    assert.deepEqual(result.screens, [target, "./b.html"]);
    assert.deepEqual(spies.site, [{ width: 1000, targets: [target, "./b.html"], screens: [target, "./b.html"] }]);
    assert.equal(result.siteSkipped, false);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a screen that cannot open is isolated", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    const spies = screenSpies();
    const color = MEASURERS.find((m) => m.name === "color");
    const result = await checkDesign({
      target: plainPage,
      screens: ["http://127.0.0.1:9/"],
      widths: [1000],
      cwd,
      browser: await sharedBrowser(),
      measurers: [color, ...spies.measurers],
      allMeasurers: true,
    });
    assert.deepEqual(spies.site, []);
    const [site] = result.siteMeasures;
    assert.equal(site.sitestub, null);
    assert.ok(site.errors.sitestub.startsWith("Screen http://127.0.0.1:9/ could not be opened:"), site.errors.sitestub);
    // Page measures and page findings are intact.
    assert.deepEqual(result.measures[0].errors, {});
    assert.ok(result.measures[0].color);
    assert.deepEqual(spies.page, [{ width: 1000, target: plainPage }]);
    assert.ok(result.findings.some((f) => f.ruleId === "RV2"));
    assert.ok(formatReport(result).includes("sitestub: sitestub measurer failed: Screen http://127.0.0.1:9/ could not be opened:"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("site rules are not counted as measured when siteSkipped", () => {
  const areas = [{ area: "ui", title: "UI" }];
  const rules = [
    { id: "U1", area: "ui", measure: "pagex.a" },
    { id: "U2", area: "ui", measure: "sitex.b" },
    { id: "U3", area: "ui" },
  ];
  const measurers = [
    { name: "pagex", scope: "page", ids: ["pagex.a"] },
    { name: "sitex", scope: "site", ids: ["sitex.b"] },
  ];
  assert.deepEqual(areaCoverage(areas, rules, measurers), [{ area: "ui", title: "UI", rules: 3, measured: 2 }]);
  assert.deepEqual(areaCoverage(areas, rules, measurers, { siteSkipped: true }), [{ area: "ui", title: "UI", rules: 3, measured: 1 }]);
  // A failed site measurer is listed with the area and its rules no longer count as measured.
  assert.deepEqual(areaCoverage(areas, rules, measurers, { failed: new Set(["sitex"]) }), [{ area: "ui", title: "UI", rules: 3, measured: 1, failed: ["sitex"] }]);
  assert.deepEqual(areaCoverage(areas, rules, measurers, { failed: new Set(["pagex"]), siteSkipped: true }), [{ area: "ui", title: "UI", rules: 3, measured: 0, failed: ["pagex"] }]);
});

function siteResult(extra = {}) {
  const screens = ["./index.html", "./about.html", "./pricing.html"];
  return {
    target: "./index.html",
    screens,
    areas: [{ area: "ui", title: "UI", rules: 3, measured: 3 }],
    findings: [
      { ruleId: "UR1", name: "Page rule", area: "ui", level: "hint", width: 1440, message: "The page says one thing.", evidence: [] },
      { ruleId: "UR13", name: "Same component", area: "ui", level: "hint", width: 1440, message: "The button differs.", evidence: ["radius 8px on ./index.html"], screens },
      { ruleId: "UR14", name: "Few variants", area: "ui", level: "pass", width: 1440, message: "Buttons stay within 3 looks.", evidence: [], screens },
    ],
    measures: [{ width: 1440, errors: {} }],
    siteMeasures: [{ width: 1440, errors: {}, coherence: { notes: ["A coherence note."] } }],
    siteSkipped: false,
    hasLazuliMd: true,
    ...extra,
  };
}

test("formatReport: a site finding says across n screens", () => {
  const out = formatReport(siteResult());
  assert.ok(out.includes("hint  UR13  Same component: The button differs. (across 3 screens at 1440 px)"), out);
  assert.ok(out.includes("hint  UR1  Page rule: The page says one thing. (at 1440 px)"), out);
  assert.ok(out.includes("pass  UR14 (across 3 screens at 1440 px)"), out);
  assert.ok(out.includes("coherence: A coherence note."), out);
});

test("formatReport: the report names the target of page findings and the screens compared", () => {
  const lines = formatReport(siteResult()).split("\n");
  const at = lines.indexOf("Target: ./index.html");
  assert.ok(at > -1, lines.join("\n"));
  assert.equal(lines[at + 1], 'Page findings are for the target. Findings marked "across" compare 3 screens: ./index.html, ./about.html, ./pricing.html.');
  const single = formatReport(siteResult({ screens: ["./index.html"], findings: [], siteMeasures: [] }));
  assert.ok(!single.includes("Page findings are for the target."), single);
  // Several screens but no site measure ran (no site rule selected, --area without ui): no "across" header.
  const none = formatReport(siteResult({ findings: [], siteMeasures: [] }));
  assert.ok(!none.includes("Page findings are for the target."), none);
});

test("check-design over the three coherence fixtures gives a UR13 hint across 3 screens", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-ur13-"));
  try {
    const page = (name) => fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
    const screens = [page("coherence-home.html"), page("coherence-about.html"), page("coherence-pricing.html")];
    const result = await checkDesign({ target: screens[0], screens: screens.slice(1), widths: [1440], areas: ["ui"], cwd, browser: await sharedBrowser() });
    assert.equal(result.siteSkipped, false);
    const ur13 = result.findings.find((f) => f.ruleId === "UR13");
    assert.ok(ur13, JSON.stringify(result.findings.map((f) => f.ruleId)));
    assert.equal(ur13.level, "hint");
    assert.equal(ur13.screens.length, 3);
    const out = formatReport(result);
    const line = out.split("\n").find((l) => l.includes("UR13"));
    assert.ok(line && line.includes("(across 3 screens at 1440 px)"), out);
    assert.ok(out.includes('Page findings are for the target. Findings marked "across" compare 3 screens:'), out);
    // UR14 reads the button text, never a CSS selector.
    const ur14 = result.findings.find((f) => f.ruleId === "UR14");
    assert.ok(ur14.evidence.some((e) => e.startsWith('Buttons, look 1 ("Menu", 5 elements):')), JSON.stringify(ur14.evidence));
    assert.ok(!ur14.evidence.some((e) => e.includes("button.")), JSON.stringify(ur14.evidence));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a single screen leaves site rules uncounted and says nothing about coherence", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-ur13-"));
  try {
    const result = await checkDesign({ target: homePage, widths: [1440], areas: ["ui"], cwd, browser: await sharedBrowser() });
    assert.equal(result.siteSkipped, false);
    assert.deepEqual(result.siteMeasures, []);
    assert.ok(!result.findings.some((f) => f.ruleId === "UR13" || f.ruleId === "UR14"));
    const ui = result.areas.find((a) => a.area === "ui");
    const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
    const measuredUi = kit.rules.filter((r) => r.area === "ui" && r.measure);
    const siteUi = measuredUi.filter((r) => r.measure.startsWith("coherence."));
    assert.ok(siteUi.length === 2, JSON.stringify(siteUi.map((r) => r.id)));
    assert.equal(ui.measured, measuredUi.length - siteUi.length);
    const out = formatReport(result);
    assert.ok(!out.includes("Coherence across screens was not measured"), out);
    assert.ok(!out.includes("Page findings are for the target."), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("--site skips piece and symbol goals: they are not screens", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    await fs.writeFile(path.join(cwd, "og.html"), "<p>og</p>");
    const browser = {
      newContext: async () => {
        throw new Error("the browser was used");
      },
      close: async () => {},
    };
    // A piece with a Size, a symbol file that exists and one that does not: none is a screen, none is resolved.
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      [
        "## Goals",
        "",
        "- Piece: Home",
        "  - Target: ./a.html",
        "- Piece: Open Graph",
        "  - Target: ./og.html",
        "  - Size: 1200x630",
        "- Piece: Symbol",
        "  - Target: ./gone-symbol.svg",
        "- Piece: Favicon",
        "  - Target: ./gone-favicon.png",
        "",
      ].join("\n"),
    );
    await assert.rejects(
      () => checkDesign({ target: path.join(cwd, "a.html"), site: true, widths: [1000], cwd, browser }),
      (err) => err.code === "SCREENS_INPUT",
    );
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("--site with a goal Target that is a missing file names the Target line", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Goals", "", "- Piece: Home", "  - Target: ./a.html", "- Piece: About", "  - Target: ./gone.html", ""].join("\n"));
    const browser = {
      newContext: async () => {
        throw new Error("the browser was used");
      },
      close: async () => {},
    };
    const missing = path.join(cwd, "gone.html");
    await assert.rejects(
      () => checkDesign({ target: path.join(cwd, "a.html"), site: true, widths: [1000], cwd, browser }),
      (err) => err.code === "FILE_NOT_FOUND" && err.message === `File not found: ${missing} (from the line "Target: ./gone.html" of the goal "About" in LAZULI.md).`,
    );
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("formatReport: siteSkipped prints the one-line reason", () => {
  const line = "Coherence across screens was not measured: it needs two or more screens (give more targets or use --site).";
  assert.ok(formatReport(siteResult({ screens: ["./index.html"], siteMeasures: [], siteSkipped: true })).includes(line));
  assert.ok(!formatReport(siteResult()).includes(line));
});

test("check-design on forms-signup.html with --area ux gives XR1 and XR6 hints", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-xr-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/forms-signup.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1440], areas: ["ux"], cwd, browser: await sharedBrowser() });
    assert.ok(result.measures.every((m) => m.forms != null), JSON.stringify(result.measures.map((m) => m.errors ?? null)));
    const xr1 = result.findings.find((f) => f.ruleId === "XR1");
    assert.ok(xr1, JSON.stringify(result.findings.map((f) => f.ruleId)));
    assert.equal(xr1.level, "hint");
    assert.ok(xr1.message.includes("fields have no visible label"), xr1.message);
    const xr6 = result.findings.find((f) => f.ruleId === "XR6");
    assert.equal(xr6?.level, "hint");
    assert.ok(xr6.message.includes("1 form asks more than 6 questions: form#signup asks 14."), xr6.message);
    assert.ok(result.findings.every((f) => f.area === "ux"), JSON.stringify(result.findings.map((f) => f.area)));
    const ux = result.areas.find((a) => a.area === "ux");
    assert.equal(ux.measured, 6);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// Asset scope. Stub asset measurers are pushed into MEASURERS for one test (rules are validated against the
// registry) and taken out in finally; stub rules come from a temp folder through LAZULI_RULES_DIR.
function stubRule(id, area, measure) {
  return [
    `- id: ${id}`,
    `  name: Stub rule ${id}`,
    `  area: ${area}`,
    "  moment: review",
    "  skill: stub-skill",
    "  rule: A stub rule.",
    "  why: A stub needs one rule.",
    "  origin: source",
    "  source: Stub source",
    "  when_to_break: Never.",
    "  break_effect: None.",
    "  test: check-design reads it.",
    "  example: A stub.",
    "  counterexample: Not a stub.",
    ...(measure ? [`  measure: ${measure}`] : []),
  ].join("\n");
}

async function stubArea(dir, area, title, prefix, order, rules) {
  await fs.mkdir(path.join(dir, area), { recursive: true });
  await fs.writeFile(path.join(dir, area, "_area.yaml"), [`area: ${area}`, `title: ${title}`, `summary: Stub area ${area}.`, `order: ${order}`, `prefixes: [${prefix}]`, "skills:", "  - stub-skill", ""].join("\n"));
  await fs.writeFile(path.join(dir, area, "rules.yaml"), rules.join("\n\n") + "\n");
}

function assetStubs() {
  const calls = [];
  // The files this run wrote, as each finish call received them.
  const finished = [];
  const symbol = {
    name: "symstub",
    scope: "asset",
    kind: "symbol",
    ids: ["symstub.read"],
    thresholdIds: [],
    run: async (asset, ctx) => {
      calls.push({ name: "symstub", kind: asset.kind, size: ctx.size, brand: ctx.brand, dir: ctx.dir, rules: ctx.rules.map((r) => r.id) });
      return { sizes: [512, 64, 16], written: [], notes: ["symbol stub note"] };
    },
    evaluators: { "symstub.read": (rule, m) => makeFinding(rule, m.width, "hint", "Stub symbol finding.") },
  };
  const piece = {
    name: "piecestub",
    scope: "asset",
    kind: "piece",
    ids: ["piecestub.read"],
    thresholdIds: [],
    run: async (asset, ctx) => {
      calls.push({ name: "piecestub", kind: asset.kind, size: ctx.size, brand: ctx.brand, dir: ctx.dir, rules: ctx.rules.map((r) => r.id) });
      return { written: [path.join(ctx.dir, `${ctx.size.width}x${ctx.size.height}.png`)], notes: [] };
    },
    finish: async (_asset, ctx) => {
      finished.push(ctx.written);
      return { written: [path.join(ctx.dir, "favicon.ico")], notes: ["Stub finish note."] };
    },
    evaluators: { "piecestub.read": (rule, m) => makeFinding(rule, m.width, "hint", "Stub piece finding.") },
  };
  return { calls, finished, symbol, piece };
}

// Runs fn with the stubs registered and a stub kit: graphic (GR1 symbol, GR2 piece) and alpha (no measure).
async function withAssetKit(stubs, fn, { more } = {}) {
  const rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-asset-rules-"));
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli asset cwd-"));
  const before = process.env.LAZULI_RULES_DIR;
  MEASURERS.push(...stubs);
  try {
    await stubArea(rulesDir, "graphic", "Graphic design", "GR", 60, [stubRule("GR1", "graphic", "symstub.read"), stubRule("GR2", "graphic", "piecestub.read")]);
    await stubArea(rulesDir, "alpha", "Alpha", "AA", 10, [stubRule("AA1", "alpha")]);
    if (more) await more(rulesDir);
    process.env.LAZULI_RULES_DIR = rulesDir;
    await fn({ cwd, rulesDir });
  } finally {
    for (const s of stubs) MEASURERS.splice(MEASURERS.indexOf(s), 1);
    if (before === undefined) delete process.env.LAZULI_RULES_DIR;
    else process.env.LAZULI_RULES_DIR = before;
    await fs.rm(rulesDir, { recursive: true, force: true });
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

// A browser that must never be used: an asset run on a local file of known kind opens no context itself.
const unusedBrowser = {
  newContext: async () => {
    throw new Error("the browser was used");
  },
  close: async () => {},
};

const SIZE_LINE = (t) => `check-design --asset ${t} needs the piece size: add "Size: 1200x630" under the goal whose Target is ${t} in LAZULI.md, or pass --size 1200x630.`;
const SVG_TEXT = `<svg xmlns="http://www.w3.org/2000/svg"/>`;

test("resolveAsset kinds", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli asset-kinds-"));
  try {
    for (const f of ["s.svg", "f.png", "f.ico", "og.html", "og.jpg", "og.webp", "a.gif"]) await fs.writeFile(path.join(cwd, f), "x");
    const md = parseLazuliMd(["## Goals", "", "- Piece: Open Graph", "  - Target: ./og.html", "  - Size: 1200x630, 1080x1920", ""].join("\n"));
    const pick = (a) => ({ ext: a.ext, kind: a.kind, raster: a.raster, sizes: a.sizes, notes: a.notes });
    assert.deepEqual(pick(resolveAsset({ target: "s.svg", cwd })), { ext: ".svg", kind: "symbol", raster: false, sizes: null, notes: [] });
    assert.deepEqual(pick(resolveAsset({ target: "f.png", cwd })), { ext: ".png", kind: "symbol", raster: true, sizes: null, notes: [] });
    assert.deepEqual(pick(resolveAsset({ target: "f.ico", cwd })), { ext: ".ico", kind: "symbol", raster: true, sizes: null, notes: [] });
    assert.deepEqual(pick(resolveAsset({ target: "f.png", sizes: [{ width: 32, height: 32 }], cwd })), { ext: ".png", kind: "piece", raster: true, sizes: [{ width: 32, height: 32 }], notes: [] });
    assert.deepEqual(pick(resolveAsset({ target: "./og.html", cwd, md })), {
      ext: ".html",
      kind: "piece",
      raster: false,
      sizes: [{ width: 1200, height: 630 }, { width: 1080, height: 1920 }],
      notes: [],
    });
    // --size wins over the goal Size.
    assert.deepEqual(resolveAsset({ target: "og.html", sizes: [{ width: 600, height: 600 }], cwd, md }).sizes, [{ width: 600, height: 600 }]);
    assert.deepEqual(pick(resolveAsset({ target: "og.jpg", sizes: [{ width: 1200, height: 630 }], cwd })), { ext: ".jpg", kind: "piece", raster: true, sizes: [{ width: 1200, height: 630 }], notes: [] });
    assert.equal(resolveAsset({ target: "og.webp", sizes: [{ width: 1200, height: 630 }], cwd }).kind, "piece");
    // --size on an SVG is a note, not an error.
    assert.deepEqual(resolveAsset({ target: "s.svg", sizes: [{ width: 32, height: 32 }], cwd }).notes, ["--size does not apply to a symbol; it was ignored."]);
    assert.throws(
      () => resolveAsset({ target: "a.gif", cwd }),
      (err) => err.code === "ASSET_INPUT" && err.message === "check-design --asset reads an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece: a.gif.",
    );
    assert.throws(() => resolveAsset({ target: "og.html", cwd }), (err) => err.code === "ASSET_INPUT" && err.message === SIZE_LINE("og.html"));
    assert.throws(() => resolveAsset({ target: "og.jpg", cwd }), (err) => err.code === "ASSET_INPUT" && err.message === SIZE_LINE("og.jpg"));
    // A URL path with no known extension (the query does not count) waits for its content type.
    assert.equal(resolveAsset({ target: "https://example.com/icon?id=1.svg", cwd }).kind, null);
    assert.equal(resolveAsset({ target: "https://example.com/a/mark.svg?v=2", cwd }).kind, "symbol");
    assert.ok(assetDir(cwd, "s.svg").startsWith(path.join(cwd, ".lazuli", "assets")));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a missing asset file fails before a browser starts", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-asset-missing-"));
  try {
    for (const name of ["gone.svg", "logo.png", "og.html"]) {
      await assert.rejects(() => checkDesign({ asset: name, cwd, browser: unusedBrowser }), (err) => err.code === "FILE_NOT_FOUND" && err.message.includes(name));
    }
    await assert.rejects(
      () => checkDesign({ asset: "s.svg", target: "a.html", cwd, browser: unusedBrowser }),
      (err) => err.code === "ASSET_INPUT" && err.message === "check-design --asset checks one asset; give no page target with it.",
    );
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a piece runs once per size and a symbol once", async () => {
  const stubs = assetStubs();
  await withAssetKit([stubs.symbol, stubs.piece], async ({ cwd }) => {
    await fs.writeFile(path.join(cwd, "og.html"), "<p>og</p>");
    await fs.writeFile(path.join(cwd, "mark.svg"), SVG_TEXT);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Brand", "", "- Color: ink #1A1A1A", "", "## Goals", "", "- Piece: Open Graph", "  - Target: ./og.html", "  - Size: 1200x630, 1080x1920", ""].join("\n"));
    const piece = await checkDesign({ asset: "./og.html", cwd, browser: unusedBrowser });
    const dir = assetDir(cwd, "./og.html");
    const md = await readLazuliMd(cwd);
    assert.ok(md.brand.colors.length > 0);
    assert.deepEqual(stubs.calls, [
      { name: "piecestub", kind: "piece", size: { width: 1200, height: 630 }, brand: md.brand, dir, rules: ["GR2"] },
      { name: "piecestub", kind: "piece", size: { width: 1080, height: 1920 }, brand: md.brand, dir, rules: ["GR2"] },
    ]);
    assert.deepEqual(piece.measures.map((m) => m.width), ["1200x630", "1080x1920"]);
    assert.deepEqual(piece.asset, {
      target: "./og.html",
      kind: "piece",
      raster: false,
      sizes: [{ width: 1200, height: 630 }, { width: 1080, height: 1920 }],
      written: [path.join(dir, "1200x630.png"), path.join(dir, "1080x1920.png"), path.join(dir, "favicon.ico")],
      notes: ["Stub finish note."],
    });
    // finish gets the files this run wrote, never what an earlier run left in the folder.
    assert.deepEqual(stubs.finished, [[path.join(dir, "1200x630.png"), path.join(dir, "1080x1920.png")]]);
    assert.equal(piece.target, "./og.html");
    assert.deepEqual(piece.screens, ["./og.html"]);
    assert.deepEqual(piece.siteMeasures, []);
    assert.deepEqual(piece.goals.map((g) => g.piece), ["Open Graph"]);
    assert.deepEqual(piece.findings.map((f) => [f.ruleId, f.width]), [["GR2", "1200x630"], ["GR2", "1080x1920"]]);
    stubs.calls.length = 0;
    const symbol = await checkDesign({ asset: "mark.svg", sizes: [{ width: 32, height: 32 }], cwd, browser: unusedBrowser });
    assert.deepEqual(stubs.calls.map((c) => [c.name, c.size]), [["symstub", null]]);
    assert.deepEqual(symbol.measures.map((m) => m.width), ["512 to 16"]);
    assert.deepEqual(symbol.asset.notes, ["--size does not apply to a symbol; it was ignored."]);
    const out = formatReport(symbol);
    assert.ok(out.includes("Asset: mark.svg (symbol)"), out);
    assert.ok(out.includes("Sizes: 512 to 16 px"), out);
    assert.ok(out.includes("GR1  Stub rule GR1: Stub symbol finding."), out);
    assert.ok(out.includes("(at 512 to 16 px)"), out);
    assert.ok(out.includes("  - --size does not apply to a symbol; it was ignored."), out);
    assert.ok(out.includes("  - symstub: symbol stub note"), out);
  });
});

test("measureAsset passes an empty brand without LAZULI.md and labels a symbol that read nothing", async () => {
  const stubs = assetStubs();
  const seen = [];
  const quiet = { ...stubs.symbol, run: async (_asset, ctx) => (seen.push(ctx.brand), { notes: [] }) };
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-asset-brand-"));
  try {
    await fs.writeFile(path.join(cwd, "mark.svg"), SVG_TEXT);
    const asset = resolveAsset({ target: "mark.svg", cwd });
    const md = await readLazuliMd(cwd);
    assert.equal(md, null);
    const r = await measureAsset({ asset, browser: unusedBrowser, measurers: [quiet, stubs.piece], rules: [], cwd, md, goals: [] });
    assert.deepEqual(seen, [emptyBrand()]);
    assert.deepEqual(r.measures.map((m) => m.width), ["no size read"]);
    assert.deepEqual(r.written, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("checkDesign --asset without LAZULI.md gives the measurer an empty brand", async () => {
  const stubs = assetStubs();
  await withAssetKit([stubs.symbol, stubs.piece], async ({ cwd }) => {
    await fs.writeFile(path.join(cwd, "mark.svg"), SVG_TEXT);
    const result = await checkDesign({ asset: "mark.svg", cwd, browser: unusedBrowser });
    assert.equal(result.hasLazuliMd, false);
    assert.deepEqual(stubs.calls.map((c) => c.brand), [emptyBrand()]);
  });
});

test("stub asset measurers given with allMeasurers run on the real kit without registering", async () => {
  const stubs = assetStubs();
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-asset-all-"));
  try {
    await fs.writeFile(path.join(cwd, "og.html"), "<p>og</p>");
    const result = await checkDesign({ asset: "og.html", sizes: [{ width: 1200, height: 630 }], cwd, browser: unusedBrowser, measurers: [stubs.symbol, stubs.piece], allMeasurers: true });
    assert.deepEqual(stubs.calls.map((c) => [c.name, c.size, c.brand]), [["piecestub", { width: 1200, height: 630 }, emptyBrand()]]);
    assert.deepEqual(result.measures.map((m) => m.width), ["1200x630"]);
    assert.ok(!MEASURERS.includes(stubs.piece));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("an asset run selects only areas with an asset rule, and --area adds others", async () => {
  const stubs = assetStubs();
  await withAssetKit([stubs.symbol, stubs.piece], async ({ cwd }) => {
    await fs.writeFile(path.join(cwd, "mark.svg"), SVG_TEXT);
    const only = await checkDesign({ asset: "mark.svg", cwd, browser: unusedBrowser });
    assert.deepEqual(only.areas, [{ area: "graphic", title: "Graphic design", rules: 2, measured: 1 }]);
    const both = await checkDesign({ asset: "mark.svg", areas: ["alpha", "graphic"], cwd, browser: unusedBrowser });
    assert.deepEqual(both.areas, [
      { area: "alpha", title: "Alpha", rules: 1, measured: 0 },
      { area: "graphic", title: "Graphic design", rules: 2, measured: 1 },
    ]);
    stubs.calls.length = 0;
    const alpha = await checkDesign({ asset: "mark.svg", areas: ["alpha"], cwd, browser: unusedBrowser });
    assert.deepEqual(stubs.calls, []);
    assert.deepEqual(alpha.measures, []);
    const text = formatReport(alpha);
    assert.ok(text.includes("Alpha: no rule of this area is measured by check-design yet."), text);
    assert.ok(text.includes("Lazuli design check: Nothing was measured."), text);
    assert.ok(!text.includes("Sizes:"), text);
  });
});

test("areaCoverage: an area of asset rules only is assetOnly on a page run; a mixed area is not", () => {
  const page = { name: "pagex", scope: "page", ids: ["pagex.a"] };
  const sym = { name: "symx", scope: "asset", kind: "symbol", ids: ["symx.a"] };
  const pieceX = { name: "piecex", scope: "asset", kind: "piece", ids: ["piecex.a"] };
  const areas = [
    { area: "graphic", title: "Graphic" },
    { area: "mixed", title: "Mixed" },
    { area: "plain", title: "Plain" },
  ];
  const rules = [
    { id: "GR1", area: "graphic", measure: "symx.a" },
    { id: "GR2", area: "graphic", measure: "piecex.a" },
    { id: "GR3", area: "graphic" },
    { id: "MX1", area: "mixed", measure: "symx.a" },
    { id: "MX2", area: "mixed", measure: "pagex.a" },
    { id: "PL1", area: "plain" },
  ];
  const all = [page, sym, pieceX];
  assert.deepEqual(areaCoverage(areas, rules, [page], { all }), [
    { area: "graphic", title: "Graphic", rules: 3, measured: 0, assetOnly: true },
    { area: "mixed", title: "Mixed", rules: 2, measured: 1 },
    { area: "plain", title: "Plain", rules: 1, measured: 0 },
  ]);
  assert.deepEqual(areaCoverage(areas, rules, [sym], { all, kind: "symbol" }), [
    { area: "graphic", title: "Graphic", rules: 3, measured: 1 },
    { area: "mixed", title: "Mixed", rules: 2, measured: 1 },
    { area: "plain", title: "Plain", rules: 1, measured: 0 },
  ]);
  // The report leaves out an assetOnly area with no finding, and keeps one that has a finding.
  const quiet = formatReport({ findings: [], areas: areaCoverage(areas, rules, [page], { all }), measures: [], hasLazuliMd: true });
  assert.ok(!quiet.includes("Graphic"), quiet);
  assert.ok(quiet.includes("Plain: no rule of this area is measured by check-design yet."), quiet);
  const finding = { ruleId: "GR1", area: "graphic", level: "hint", width: 1440, message: "m", evidence: [] };
  const loud = formatReport({ findings: [finding], areas: [{ area: "graphic", title: "Graphic", rules: 3, measured: 0, assetOnly: true }], measures: [{ width: 1440, errors: {} }], hasLazuliMd: true });
  assert.ok(loud.includes("Graphic: 0 fail, 1 hint"), loud);
});

test("a page run neither runs asset measurers nor prints an asset-only area", { skip: noBrowser }, async () => {
  const stubs = assetStubs();
  await withAssetKit(
    [stubs.symbol, stubs.piece],
    async ({ cwd }) => {
      const result = await checkDesign({ target: plainPage, widths: [1000], cwd, browser: await sharedBrowser() });
      assert.deepEqual(stubs.calls, []);
      assert.deepEqual(result.areas.find((a) => a.area === "graphic"), { area: "graphic", title: "Graphic design", rules: 2, measured: 0, assetOnly: true });
      const color = result.areas.find((a) => a.area === "color");
      assert.ok(color.measured > 0 && !color.assetOnly);
      assert.equal(result.asset, undefined);
      const out = formatReport(result);
      assert.ok(!out.includes("Graphic"), out);
      assert.ok(out.includes(`Target: ${plainPage}`), out);
      assert.ok(out.includes("Widths: 1000 px"), out);
      // With every measurer given (tests), the asset ones still do not run on a page.
      await checkDesign({ target: plainPage, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [stubs.symbol, stubs.piece], allMeasurers: true });
      assert.deepEqual(stubs.calls, []);
    },
    { more: (dir) => fs.cp(path.join(KIT_RULES_DIR, "color"), path.join(dir, "color"), { recursive: true }) },
  );
});

test("formatReport prints Asset, Sizes and Files written", () => {
  const base = { findings: [], areas: [], hasLazuliMd: true, target: "og.html" };
  const piece = formatReport({
    ...base,
    asset: { target: "og.html", kind: "piece", raster: false, sizes: [{ width: 1200, height: 630 }], written: ["a/1200x630.png", "a/favicon.ico"], notes: [] },
    measures: [{ width: "1200x630", errors: {} }],
  });
  assert.ok(piece.includes("Asset: og.html (piece)"), piece);
  assert.ok(!piece.includes("Target:"), piece);
  assert.ok(piece.includes("Sizes: 1200x630 px"), piece);
  assert.ok(!piece.includes("Widths:"), piece);
  assert.ok(piece.includes("Files written: a/1200x630.png, a/favicon.ico"), piece);
  const raster = formatReport({ ...base, asset: { target: "og.jpg", kind: "piece", raster: true, sizes: [], written: [], notes: [] }, measures: [] });
  assert.ok(raster.includes("Asset: og.jpg (piece, raster)"), raster);
  assert.ok(!raster.includes("Files written"), raster);
  const findings = [
    { ruleId: "GR2", area: "graphic", level: "hint", width: "1200x630", message: "Same.", evidence: [] },
    { ruleId: "GR2", area: "graphic", level: "hint", width: "1080x1920", message: "Same.", evidence: [] },
  ];
  const merged = formatReport({
    ...base,
    findings,
    areas: [{ area: "graphic", title: "Graphic", rules: 1, measured: 1 }],
    asset: { target: "og.html", kind: "piece", raster: false, sizes: [], written: [], notes: [] },
    measures: [{ width: "1200x630", errors: {} }, { width: "1080x1920", errors: {} }],
  });
  assert.ok(merged.includes("GR2  Same. (at 1200x630, 1080x1920 px)"), merged);
});

test("a throwing asset measurer becomes an error note and its context is closed", async () => {
  const stubs = assetStubs();
  let opened = 0;
  let closed = 0;
  const browser = {
    newContext: async () => {
      opened += 1;
      return {
        close: async () => {
          closed += 1;
        },
      };
    },
    close: async () => {},
  };
  const boom = {
    ...stubs.symbol,
    run: async (_asset, ctx) => {
      const context = await ctx.browser.newContext();
      try {
        throw new Error("boom");
      } finally {
        await context.close();
      }
    },
  };
  await withAssetKit([boom, stubs.piece], async ({ cwd }) => {
    await fs.writeFile(path.join(cwd, "mark.svg"), SVG_TEXT);
    const result = await checkDesign({ asset: "mark.svg", cwd, browser });
    assert.deepEqual([opened, closed], [1, 1]);
    assert.equal(result.measures[0].errors.symstub, "boom");
    assert.equal(result.measures[0].width, "no size read");
    assert.ok(formatReport(result).split("\n").includes("Sizes: no size read"));
    assert.deepEqual(result.areas, [{ area: "graphic", title: "Graphic design", rules: 2, measured: 0, failed: ["symstub"] }]);
    assert.ok(formatReport(result).includes("symstub: symstub measurer failed: boom"));
  });
});

test("an AssetInputError from a measurer is rethrown", async () => {
  const stubs = assetStubs();
  const small = {
    ...stubs.symbol,
    run: async () => {
      throw new AssetInputError("The symbol is 12 px on its longer side; check-design --asset needs 16 px or more.");
    },
  };
  await withAssetKit([small, stubs.piece], async ({ cwd }) => {
    await fs.writeFile(path.join(cwd, "tiny.png"), "x");
    await assert.rejects(
      () => checkDesign({ asset: "tiny.png", cwd, browser: unusedBrowser }),
      (err) => err.code === "ASSET_INPUT" && err.message === "The symbol is 12 px on its longer side; check-design --asset needs 16 px or more.",
    );
  });
});

test("hopRefusal: scheme, public to private and checkout hops are refused", () => {
  assert.equal(hopRefusal("https://example.com/a.png", "https://cdn.example.com/a.png"), null);
  assert.equal(hopRefusal("http://127.0.0.1:3000/a", "/b.svg"), null);
  assert.equal(hopRefusal("http://localhost:3000/a", "http://192.168.0.2/b.svg"), null);
  assert.equal(hopRefusal("https://example.com/a", "file:///C:/x.svg"), "it redirects to file:///C:/x.svg, which is not an http or https address");
  for (const to of ["http://127.0.0.1/x.png", "http://localhost/x.png", "http://10.0.0.5/x.png", "http://192.168.1.1/x.png", "http://172.16.0.1/x.png", "http://169.254.169.254/x", "http://[::1]/x"]) {
    assert.equal(hopRefusal("https://example.com/a", to), `it redirects from a public host to the private address ${new URL(to).href}`, to);
  }
  assert.equal(hopRefusal("https://example.com/a", "https://example.com/checkout/pay"), "it redirects to a checkout or payment page, https://example.com/checkout/pay");
});

// A local server: each route answers one way; hits lists every request it sees.
async function assetServer() {
  const hits = [];
  const ranges = [];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>fetch("/from-script")</script><image href="/external.png" width="10" height="10"/><rect width="10" height="10"/></svg>`;
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    ranges.push(`${req.url} ${req.headers.range ?? "none"}`);
    const u = req.url;
    if (u === "/icon") {
      res.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8" });
      res.end(svg);
    } else if (u === "/big") {
      res.writeHead(200, { "content-type": "image/png", "content-length": String(MAX_ASSET_BYTES + 1) });
      res.end(Buffer.alloc(MAX_ASSET_BYTES + 1));
    } else if (u === "/big-chunked") {
      res.writeHead(200, { "content-type": "image/png" });
      res.write(Buffer.alloc(MAX_ASSET_BYTES));
      res.end(Buffer.alloc(16));
    } else if (u.startsWith("/loop")) {
      res.writeHead(302, { location: `/loop${Number(u.slice(5) || 0) + 1}` });
      res.end();
    } else if (u === "/hop") {
      res.writeHead(302, { location: "/icon" });
      res.end();
    } else if (u === "/to-file") {
      res.writeHead(302, { location: "file:///C:/Windows/win.ini" });
      res.end();
    } else if (u === "/gif") {
      res.writeHead(200, { "content-type": "image/gif" });
      res.end("GIF89a");
    } else if (u === "/page") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<p>piece</p>");
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("no");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, hits, ranges, close: () => new Promise((r) => server.close(r)) };
}

test("loadAssetBytes against a local node:http server", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const srv = await assetServer();
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-asset-load-"));
  const load = (p) => loadAssetBytes(resolveAsset({ target: `${srv.base}${p}`, cwd }), browser);
  try {
    await assert.rejects(() => load("/missing.svg"), (err) => err.code === "ASSET_INPUT" && err.message === `Asset could not be loaded: ${srv.base}/missing.svg (status 404).`);
    // A served SVG with a script and an external image is fetched as bytes only: the server sees one request.
    srv.hits.length = 0;
    const got = await load("/icon");
    assert.equal(got.type, "image/svg+xml; charset=utf-8");
    assert.ok(got.bytes.toString("utf8").includes("<script>"));
    assert.deepEqual(srv.hits, ["/icon"]);
    // Every GET, a redirect hop included, asks for the first MAX_ASSET_BYTES + 1 bytes only.
    srv.ranges.length = 0;
    await load("/hop");
    assert.deepEqual(srv.ranges, [`/hop bytes=0-${MAX_ASSET_BYTES}`, `/icon bytes=0-${MAX_ASSET_BYTES}`]);
    const limit = "Asset is larger than the 10 MB limit: ";
    await assert.rejects(() => load("/big"), (err) => err.code === "ASSET_INPUT" && err.message === `${limit}${srv.base}/big.`);
    await assert.rejects(() => load("/big-chunked"), (err) => err.code === "ASSET_INPUT" && err.message === `${limit}${srv.base}/big-chunked.`);
    srv.hits.length = 0;
    await assert.rejects(() => load("/loop"), (err) => err.message === `Asset could not be loaded: ${srv.base}/loop: it redirects more than 5 times.`);
    assert.equal(srv.hits.length, 6);
    await assert.rejects(
      () => load("/to-file"),
      (err) => err.message === `Asset could not be loaded: ${srv.base}/to-file: it redirects to file:///C:/Windows/win.ini, which is not an http or https address.`,
    );
    // A refused port: the network message names the URL and the first line of the error.
    const gone = await assetServer();
    await gone.close();
    await assert.rejects(
      () => loadAssetBytes(resolveAsset({ target: `${gone.base}/x.svg`, cwd }), browser),
      (err) => err.code === "ASSET_INPUT" && err.message.startsWith(`Asset could not be loaded: ${gone.base}/x.svg: `) && err.message.endsWith(".") && !err.message.includes("\n"),
    );
  } finally {
    await srv.close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a URL with no extension takes its kind from the content type", { skip: noBrowser }, async () => {
  const stubs = assetStubs();
  const srv = await assetServer();
  try {
    await withAssetKit([stubs.symbol, stubs.piece], async ({ cwd }) => {
      const browser = await sharedBrowser();
      srv.hits.length = 0;
      const symbol = await checkDesign({ asset: `${srv.base}/icon`, cwd, browser });
      assert.deepEqual([symbol.asset.kind, symbol.asset.raster], ["symbol", false]);
      assert.deepEqual(stubs.calls.map((c) => c.name), ["symstub"]);
      assert.deepEqual(srv.hits, ["/icon"]);
      await assert.rejects(
        () => checkDesign({ asset: `${srv.base}/gif`, cwd, browser }),
        (err) => err.code === "ASSET_INPUT" && err.message === `check-design --asset reads an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece: ${srv.base}/gif.`,
      );
      await assert.rejects(() => checkDesign({ asset: `${srv.base}/page`, cwd, browser }), (err) => err.code === "ASSET_INPUT" && err.message === SIZE_LINE(`${srv.base}/page`));
      const piece = await checkDesign({ asset: `${srv.base}/page`, sizes: [{ width: 1200, height: 630 }], cwd, browser });
      assert.deepEqual([piece.asset.kind, piece.asset.raster], ["piece", false]);
    });
  } finally {
    await srv.close();
  }
});

// The kit's GR rules read the symbol measurer.
const ringSvg = fileURLToPath(new URL("./fixtures/assets/ring.svg", import.meta.url));

test("check-design --asset ring.svg gives GR3 and the report prints Asset and Sizes", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli asset-ring-"));
  let result;
  try {
    result = await checkDesign({ asset: ringSvg, cwd, browser: await sharedBrowser() });
    const gr3 = result.findings.filter((f) => f.ruleId === "GR3");
    assert.equal(gr3.length, 1, JSON.stringify(result.findings.map((f) => f.ruleId)));
    assert.equal(gr3[0].level, "hint");
    assert.equal(gr3[0].message, "Strokes go under 1 px at 32, 24, 16 px. (hypothesis H3, graphic)");
    assert.equal(gr3[0].width, "512 to 16");
    assert.ok(result.findings.every((f) => f.ruleId.startsWith("GR")), JSON.stringify(result.findings.map((f) => f.ruleId)));
    assert.deepEqual(result.areas.map((a) => a.area), ["graphic"]);
    const out = formatReport(result);
    assert.ok(out.includes(`Asset: ${ringSvg} (symbol)`), out);
    assert.ok(out.includes("Sizes: 512 to 16"), out);
    assert.ok(out.includes("Strokes go under 1 px at 32, 24, 16 px."), out);
    assert.ok(!out.includes("recognizable"), out);
  } finally {
    if (result?.asset?.blindSheet) await fs.rm(path.dirname(result.asset.blindSheet), { recursive: true, force: true });
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the blind look gets a neutral copy of the sheet outside the project, with no file name in its path or labels", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli blind-sheet-"));
  const made = [];
  try {
    await fs.mkdir(path.join(cwd, "brand"));
    const file = path.join(cwd, "brand", "padaria-ze-logo.svg");
    await fs.copyFile(ringSvg, file);
    const one = await checkDesign({ asset: "brand/padaria-ze-logo.svg", cwd, browser: await sharedBrowser() });
    const copy = one.asset.blindSheet;
    made.push(path.dirname(copy));
    assert.equal(path.basename(copy), "sheet.png");
    assert.match(path.basename(path.dirname(copy)), /^lz-[0-9a-f]{12}$/);
    const key = path.basename(assetDir(cwd, "brand/padaria-ze-logo.svg"));
    for (const leak of ["padaria", "logo", "brand", key, cwd]) assert.ok(!copy.toLowerCase().includes(leak.toLowerCase()), `${leak} in ${copy}`);
    const sheet = one.measures[0].symbol.written.find((f) => path.basename(f) === "symbol-sheet.png");
    assert.deepEqual(await fs.readFile(copy), await fs.readFile(sheet));
    assert.ok(formatReport(one).includes(`Blind look sheet (GR5, the only path to give a fresh agent): ${copy}`));
    // A second run makes a fresh folder and removes the first.
    const two = await checkDesign({ asset: "brand/padaria-ze-logo.svg", cwd, browser: await sharedBrowser() });
    made.push(path.dirname(two.asset.blindSheet));
    assert.notEqual(path.dirname(two.asset.blindSheet), path.dirname(copy));
    await assert.rejects(() => fs.access(path.dirname(copy)));
    await fs.access(two.asset.blindSheet);
  } finally {
    for (const d of made) await fs.rm(d, { recursive: true, force: true });
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the sheet labels a tile with its size only", () => {
  assert.equal(sheetLabel(16), "16 px");
  const html = sheetHtml([{ size: 16, file: "padaria-ze-logo.svg", shot: "data:image/png;base64,AA==" }]);
  assert.ok(html.includes("<span>16 px</span>"), html);
  assert.ok(!html.includes("padaria"), html);
});

const ogOff = fileURLToPath(new URL("./fixtures/pieces/og-off.html", import.meta.url));

test("check-design --asset og-off.html with a goal Size gives GR6, GR7 and GR9 hints and writes the PNG", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli asset-og-"));
  try {
    const md = ["## Brand", "", "- Color: blue #23399a", "- Color: paper #f4efe6", "- Font: Inter", "- Symbol: brand/symbol.svg", "", "## Goals", "", "- Piece: link preview", `  - Target: ${ogOff}`, "  - Size: 1200x630", ""];
    await fs.writeFile(path.join(cwd, "LAZULI.md"), md.join("\n"));
    const result = await checkDesign({ asset: ogOff, cwd, browser: await sharedBrowser() });
    assert.equal(result.asset.kind, "piece");
    assert.deepEqual(result.areas.map((a) => a.area), ["graphic"]);
    assert.ok(result.findings.every((f) => f.width === "1200x630"), JSON.stringify(result.findings));
    const one = (id) => {
      const found = result.findings.filter((f) => f.ruleId === id);
      assert.equal(found.length, 1, `${id}: ${JSON.stringify(result.findings.map((f) => f.ruleId))}`);
      return found[0];
    };
    assert.equal(one("GR6").level, "hint");
    assert.equal(one("GR6").message, "The content runs past the 1200x630 canvas and is cut from the image: 40 px below. (hypothesis H6, graphic)");
    assert.equal(one("GR7").level, "hint");
    assert.equal(one("GR7").message, "1 color is not a Brand color. (hypothesis H7, graphic)");
    assert.ok(one("GR7").evidence.some((e) => e.startsWith("#e0457b on ")), JSON.stringify(one("GR7").evidence));
    // The rendered family of sans-serif depends on the system, so only the level is pinned.
    assert.equal(one("GR8").level, "hint");
    assert.equal(one("GR9").level, "hint");
    assert.equal(one("GR9").message, "The piece shows no Brand symbol file (an img, an SVG image or use, or a CSS background that points to it). (hypothesis H9, graphic)");
    const png = path.join(assetDir(cwd, ogOff), "1200x630.png");
    assert.deepEqual(result.asset.written, [png]);
    await fs.access(png);
    const out = formatReport(result);
    assert.ok(out.includes("Files written:"), out);
    assert.ok(out.includes(png), out);
    assert.ok(out.includes("Sizes: 1200x630"), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the piece template fits its canvas and shows the Brand symbol it points to", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli piece-template-"));
  try {
    const template = fileURLToPath(new URL("../skills/lazuli-graphic-derived-pieces/references/piece-template.html", import.meta.url));
    await fs.copyFile(template, path.join(cwd, "og.html"));
    await fs.mkdir(path.join(cwd, "brand"));
    await fs.copyFile(fileURLToPath(new URL("./fixtures/assets/square.svg", import.meta.url)), path.join(cwd, "brand", "symbol.svg"));
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Brand", "", "- Symbol: brand/symbol.svg", ""].join("\n"));
    const result = await checkDesign({ asset: "./og.html", sizes: [{ width: 1200, height: 630 }], cwd, browser: await sharedBrowser() });
    const level = (id) => result.findings.find((f) => f.ruleId === id)?.level;
    assert.equal(level("GR6"), "pass", JSON.stringify(result.findings));
    assert.equal(level("GR9"), "pass", JSON.stringify(result.findings));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a page run on the real kit has no graphic finding without Brand colors (GR10 is its one page rule)", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-quiet-graphic-"));
  try {
    const result = await checkDesign({ target: plainPage, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    const graphic = result.areas.find((a) => a.area === "graphic");
    assert.equal(graphic.assetOnly, undefined, JSON.stringify(graphic));
    assert.equal(graphic.measured, 1);
    assert.ok(!result.findings.some((f) => f.area === "graphic"));
    const out = formatReport(result);
    assert.ok(!out.includes("Graphic design: no rule of this area is measured by check-design yet."), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// Motion with the kit rules: MR13 is a norm, so a ticker with no pause control fails.
const motionFixture = (name) => fileURLToPath(new URL(`./fixtures/motion/${name}`, import.meta.url));
const BIN = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));

test("check-design marquee.html --area motion fails MR13 and exits 1", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-kit-"));
  try {
    const env = { ...process.env };
    delete env.LAZULI_RULES_DIR;
    const r = spawnSync(process.execPath, [BIN, "check-design", motionFixture("marquee.html"), "--width", "1440", "--area", "motion", "--json"], { encoding: "utf8", cwd, env, timeout: 240000 });
    assert.equal(r.status, 1, r.stderr);
    const result = JSON.parse(r.stdout);
    assert.deepEqual(result.areas.map((a) => a.area), ["motion"]);
    const f = result.findings.find((x) => x.ruleId === "MR13");
    assert.equal(f?.level, "fail", JSON.stringify(result.findings));
    assert.equal(f.message, "Content moves for more than 5 s and the page has no control named pause, stop or hide.");
    assert.ok(f.evidence.some((e) => e.startsWith("div#ticker moved from ")), f.evidence.join("\n"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("slow-hover.html gives MR1 and MR3 hints with their hypothesis ids", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-kit-"));
  try {
    const result = await checkDesign({ target: motionFixture("slow-hover.html"), widths: [1440], areas: ["motion"], cwd, browser: await sharedBrowser() });
    const mr1 = result.findings.find((x) => x.ruleId === "MR1");
    const mr3 = result.findings.find((x) => x.ruleId === "MR3");
    assert.equal(mr1?.level, "hint", JSON.stringify(result.findings));
    assert.equal(mr1.message, "1 microinteraction takes longer than 400 ms. (hypothesis H1, motion)");
    assert.equal(mr3?.level, "hint", JSON.stringify(result.findings));
    assert.equal(mr3.message, "1 moving animation runs at a constant speed (linear). (hypothesis H3, motion)");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// The motion smoke checks (scripts/smoke-real-sites.mjs): pure parts, no network.
test("the motion smoke checks pass on a good result and name the failing check", async () => {
  const { MOTION_CHECKS, SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  for (const c of MOTION_CHECKS) assert.ok(SHAPE_CHECKS.includes(c));
  const steps = [{ id: "s1", kind: "hover" }, { id: "s2", kind: "focus" }, { id: "s3", kind: "scroll" }];
  const good = {
    areas: [{ area: "color", measured: 3 }, { area: "motion", measured: 9 }],
    measures: [{ width: 1440, errors: {}, motion: { steps, elapsedMs: 50000 } }, { width: 390, errors: {}, motion: null }],
    findings: [{ ruleId: "MR13", area: "motion", level: "fail", width: 1440 }, { ruleId: "PA4", area: "color", level: "hint", width: 390 }],
  };
  const fails = (r) => MOTION_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  assert.deepEqual(fails(good), []);
  const clicked = { ...good, measures: [{ ...good.measures[0], motion: { steps: [...steps, { id: "s4", kind: "click", name: "Menu" }] } }, good.measures[1]] };
  assert.deepEqual(fails(clicked), ['a motion step clicked on a site that is not local: {"id":"s4","kind":"click","name":"Menu"}']);
  assert.deepEqual(fails({ ...good, measures: [{ width: 1440, errors: { motion: "boom" }, motion: null }, good.measures[1]] }), [
    'the first measure has no motion report with steps (errors: {"motion":"boom"})',
  ]);
  assert.deepEqual(fails({ ...good, measures: [good.measures[0], { width: 390, errors: {}, motion: { steps } }] }), ["a measure after the first width has a motion report (width 390)"]);
  assert.deepEqual(fails({ ...good, findings: [{ ruleId: "MR7", area: "motion", level: "hint", width: 390 }] }), [
    'a motion finding is not at the first width 1440: {"ruleId":"MR7","area":"motion","level":"hint","width":390}',
  ]);
  assert.deepEqual(fails({ ...good, areas: [{ area: "motion", measured: 0 }] }), ["areas has no motion entry with measured > 0"]);
});

// The content smoke checks: pure parts, no network.
test("the content smoke checks pass on a good result and name the failing check", async () => {
  const { CONTENT_CHECKS, SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  for (const c of CONTENT_CHECKS) assert.ok(SHAPE_CHECKS.includes(c));
  const extreme = (width) => ({ width, cases: { growth: { ran: true, breaks: null } }, requests: { sent: 3, byType: { other: 2, script: 1 }, fromMemory: 9 }, notes: [], elapsedMs: 9000 });
  const good = {
    areas: [{ area: "color", measured: 3 }, { area: "content", measured: 9 }],
    measures: [{ width: 1440, errors: {}, extreme: extreme(1440) }, { width: 390, errors: {}, extreme: extreme(390) }],
  };
  const fails = (r) => CONTENT_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  assert.deepEqual(fails(good), []);
  assert.deepEqual(fails({ ...good, measures: [good.measures[0], { width: 390, errors: { extreme: "boom" }, extreme: null }] }), [
    'the measure at width 390 has no extreme report with cases and requests (errors: {"extreme":"boom"})',
  ]);
  const miscounted = { ...extreme(390), requests: { sent: 3, byType: { other: 1 } } };
  assert.deepEqual(fails({ ...good, measures: [good.measures[0], { width: 390, errors: {}, extreme: miscounted }] }), [
    "the extreme requests at width 390 do not count every blocked request by type: 3 blocked, 1 by type",
  ]);
  assert.deepEqual(fails({ ...good, areas: [{ area: "content", measured: 0 }] }), ["areas has no content entry with measured > 0"]);
});

// ---- the data area with the kit rules, and the chart smoke checks ----
const chartFixture = (name) => fileURLToPath(new URL(`./fixtures/charts/${name}`, import.meta.url));
async function dataRun(name, opts = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-data-"));
  try {
    const result = await checkDesign({ target: chartFixture(name), widths: [1440], areas: ["data"], cwd, browser: await sharedBrowser(), ...opts });
    const files = await fs.readdir(path.join(cwd, ".lazuli", "charts"), { recursive: true }).catch(() => []);
    return { result, files };
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("check-design lines-legend.html --area data gives DR3 and DR5 hints with their hypothesis ids", { skip: noBrowser }, async () => {
  const { result } = await dataRun("lines-legend.html");
  const dr3 = result.findings.find((f) => f.ruleId === "DR3");
  const dr5 = result.findings.find((f) => f.ruleId === "DR5");
  assert.equal(dr3?.level, "hint", JSON.stringify(result.findings));
  assert.equal(dr3.message, "1 of 1 chart with several series names them only in a legend or not at all. (hypothesis H2, data)");
  assert.deepEqual(dr3.evidence, ["svg.chart: Online, Retail stores and Partners only in the legend"]);
  assert.equal(dr5?.level, "hint");
  assert.equal(dr5.message, "1 pair of series colors is closer than Delta E 10 in at least one view. (hypothesis H4, data)");
  assert.ok(dr5.evidence[0].startsWith("svg.chart: #5a9824 and #d26c3c, Delta E "), dr5.evidence[0]);
  assert.ok(result.findings.every((f) => f.area === "data"));
  assert.equal(result.areas[0].area, "data");
  assert.equal(result.areas[0].measured, 5);
  assert.ok(result.measures[0].chart.written.some((f) => f.endsWith("charts-1440.png")));
});

test("bars-truncated.html gives the DR1 finding", { skip: noBrowser }, async () => {
  const { result } = await dataRun("bars-truncated.html");
  const dr1 = result.findings.find((f) => f.ruleId === "DR1");
  assert.equal(dr1?.level, "hint", JSON.stringify(result.findings));
  assert.equal(dr1.message, "1 of 1 bar chart does not start at zero.");
  assert.deepEqual(dr1.evidence, ["svg.chart: the bars start at 50, ticks from 50 to 100"]);
});

test("a page with no chart prints the Data block with no finding", { skip: noBrowser }, async () => {
  const { result, files } = await dataRun("not-chart.html");
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.measures[0].chart.charts, []);
  assert.deepEqual(result.measures[0].chart.notes, []);
  assert.deepEqual(files, []);
  const out = formatReport(result);
  assert.ok(out.includes("Data: 0 fail, 0 hint, 0 pass (5 of 20 rules measured here;"), out);
});

// The post-edit check never writes the chart sheet into the project.
test("with sheets off the chart measure writes no sheet and keeps its findings", { skip: noBrowser }, async () => {
  const on = await dataRun("two-charts.html");
  const off = await dataRun("two-charts.html", { sheets: false });
  assert.ok(on.files.length > 0, "the normal run writes the sheet");
  assert.deepEqual(off.files, []);
  assert.deepEqual(off.result.measures[0].chart.written, []);
  assert.ok(off.result.measures[0].chart.notes.includes(NO_SHEET_NOTE), off.result.measures[0].chart.notes.join("\n"));
  const strip = (r) => r.findings.map((f) => [f.ruleId, f.level, f.message, f.evidence]);
  assert.deepEqual(strip(off.result), strip(on.result));
  // Canvas colors are still read from pixels without the sheet.
  assert.ok(off.result.measures[0].chart.charts.some((c) => c.kind === "canvas" && c.colors?.source === "pixels"));
});

test("the chart smoke checks pass on a good result and name the failing check", async () => {
  const { CHART_CHECKS, SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  for (const c of CHART_CHECKS) assert.ok(SHAPE_CHECKS.includes(c));
  const chart = (width) => ({ width, charts: [], written: [], notes: [], elapsedMs: 40 });
  const good = {
    areas: [{ area: "color", measured: 3 }, { area: "data", measured: 5 }],
    measures: [{ width: 1440, errors: {}, chart: chart(1440) }, { width: 390, errors: {}, chart: chart(390) }],
    findings: [{ ruleId: "DR2", area: "data", level: "hint", width: 1440 }],
  };
  const fails = (r) => CHART_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  assert.deepEqual(fails(good), []);
  assert.deepEqual(fails({ ...good, measures: [good.measures[0], { width: 390, errors: { chart: "boom" }, chart: null }] }), [
    'a measure at width 390 has no chart report with a charts list (errors: {"chart":"boom"})',
  ]);
  assert.deepEqual(fails({ ...good, measures: [{ width: 1440, errors: {}, chart: { ...chart(1440), charts: null } }, good.measures[1]] }), [
    "a measure at width 1440 has no chart report with a charts list (errors: {})",
  ]);
  assert.deepEqual(fails({ ...good, areas: [{ area: "data", measured: 0 }] }), ["areas has no data entry with measured > 0"]);
  assert.deepEqual(fails({ ...good, findings: [{ ruleId: "DR4", area: "data", level: "hint" }] }), [
    'a chart finding has no width: {"ruleId":"DR4","area":"data","level":"hint"}',
  ]);
});

test("the smoke log line gives the chart seconds per width", async () => {
  const { chartSeconds } = await import("../scripts/smoke-real-sites.mjs");
  const result = { measures: [{ width: 1440, chart: { elapsedMs: 420 } }, { width: 390, chart: { elapsedMs: 1260 } }] };
  assert.equal(chartSeconds(result), "chart measured in 0.4 s at 1440, 1.3 s at 390");
  assert.equal(chartSeconds({ measures: [{ width: 1440, chart: null }] }), null);
});

test("a smoke run past its time is a failure, never a network problem", async () => {
  const { runTimedOut, unreachable } = await import("../scripts/smoke-real-sites.mjs");
  assert.equal(runTimedOut(360000), "The run took longer than 360000 ms and was stopped.");
  assert.equal(unreachable(runTimedOut(360000)), false);
});

// The favicon smoke (scripts/smoke-real-sites.mjs): pure parts, no network.
test("the asset smoke checks pass on a good result and name the failing check", async () => {
  const { ASSET_CHECKS, SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  assert.notEqual(ASSET_CHECKS, SHAPE_CHECKS);
  const good = {
    asset: { target: "https://x.test/icon.png", kind: "symbol", raster: true, sizes: null, written: [], notes: [] },
    measures: [{ width: "32 to 16", errors: {}, symbol: { ref: 32, written: ["C:/t/symbol-sheet.png"] } }],
    findings: [{ ruleId: "GR1", area: "graphic", level: "pass", width: "32 to 16" }, { ruleId: "GR4", area: "graphic", level: "hint", width: "32 to 16" }],
  };
  assert.deepEqual(ASSET_CHECKS.map((c) => c(good)), ASSET_CHECKS.map(() => null));
  const fails = (r) => ASSET_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  const noReport = { ...good, measures: [{ width: "32 to 16", errors: { symbol: "boom" }, symbol: null }] };
  assert.deepEqual(fails(noReport), ['there is not one measures entry with a non-null symbol report (errors: [{"symbol":"boom"}])']);
  assert.deepEqual(fails({ ...good, asset: { ...good.asset, kind: "piece" } }), ["asset.kind is piece, not symbol"]);
  assert.deepEqual(fails({ ...good, findings: [...good.findings, { ruleId: "PA1", area: "color", level: "hint", width: 1440 }] }), [
    'a finding whose ruleId does not start with GR: {"ruleId":"PA1","area":"color","level":"hint","width":1440}',
  ]);
  // Asset findings keep the size label as their width (G11); the page checks would refuse it.
  assert.notEqual(SHAPE_CHECKS[1](good), null);
});

test("the asset smoke counts a failed asset load as unreachable", async () => {
  const { unreachable } = await import("../scripts/smoke-real-sites.mjs");
  // The lines as the CLI prints them (src/measure/asset.mjs), the DNS one as read from a real run.
  assert.equal(unreachable("Asset could not be loaded: https://x.test/favicon.ico (status 404).\n"), true);
  assert.equal(unreachable("Asset could not be loaded: https://x.invalid/favicon.ico: apiRequestContext.get: getaddrinfo ENOTFOUND x.invalid.\n"), true);
  assert.equal(unreachable("Asset could not be loaded: https://127.0.0.1:9/favicon.ico: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:9.\n"), true);
  assert.equal(unreachable("page.goto: net::ERR_NAME_NOT_RESOLVED at https://x.test/"), true);
  assert.equal(unreachable("page.goto: Timeout 30000ms exceeded."), true);
  assert.equal(unreachable("check-design --asset reads an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece: https://x.test/a.gif."), false);
  assert.equal(unreachable("TypeError: x is not a function"), false);
});

test("the asset smoke reports a loader safety refusal as refused, never as unreachable", async () => {
  const { refused, unreachable } = await import("../scripts/smoke-real-sites.mjs");
  // The refusal lines as the CLI prints them (src/measure/asset.mjs hopRefusal and the hop limit).
  const lines = [
    "Asset could not be loaded: https://x.test/loop: it redirects more than 5 times.\n",
    "Asset could not be loaded: https://x.test/a.svg: it redirects from a public host to the private address http://10.0.0.1/a.svg.\n",
    "Asset could not be loaded: https://x.test/a.svg: it redirects to file:///C:/Windows/win.ini, which is not an http or https address.\n",
    "Asset could not be loaded: https://x.test/a.svg: it redirects to a checkout or payment page, https://x.test/checkout.\n",
  ];
  for (const l of lines) {
    assert.equal(refused(l), true, l);
    assert.equal(unreachable(l), false, l);
  }
  assert.equal(refused("Asset could not be loaded: https://x.test/favicon.ico (status 404).\n"), false);
  assert.equal(refused("page.goto: net::ERR_NAME_NOT_RESOLVED at https://x.test/"), false);
});

test("the asset smoke picks the largest declared icon of the home page", async () => {
  const { pickIcon } = await import("../scripts/smoke-real-sites.mjs");
  const page = "https://x.test/pt/home";
  const html = [
    '<link rel="mask-icon" href="/mask.svg" color="#000">',
    '<link rel="icon" href="data:image/png;base64,AAAA" sizes="512x512">',
    '<link rel="icon" href="icon-32.png" sizes="32x32">',
    '<LINK REL="apple-touch-icon" HREF="/apple.png" SIZES="180x180">',
    '<link href="//cdn.x.test/i.png" rel="shortcut icon" sizes="16x16 48x48">',
  ].join("\n");
  assert.deepEqual(pickIcon(html, page), { url: "https://x.test/apple.png", skipped: ["data:image/png;base64,AAAA"] });
  // sizes="any" (a scalable icon) wins over any listed size.
  assert.deepEqual(pickIcon(`${html}<link rel="icon" type="image/svg+xml" href="/i.svg" sizes="any">`, page).url, "https://x.test/i.svg");
  // With no sizes the first declared icon is taken, resolved against the page URL.
  assert.deepEqual(pickIcon('<link rel="icon" href="a.ico"><link rel="icon" href="b.png">', page), { url: "https://x.test/pt/a.ico", skipped: [] });
  // A protocol-relative href, and the multi-size list read by its largest entry.
  assert.deepEqual(pickIcon('<link rel="icon" href="/s.png" sizes="32x32"><link href="//cdn.x.test/i.png" rel="icon" sizes="16x16 48x48">', page).url, "https://cdn.x.test/i.png");
  // No usable icon gives /favicon.ico; a mask-icon is not an icon.
  assert.deepEqual(pickIcon('<link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/s.css">', page), { url: "https://x.test/favicon.ico", skipped: [] });
  assert.deepEqual(pickIcon('<link rel="icon" href="javascript:alert(1)">', page), { url: "https://x.test/favicon.ico", skipped: ["javascript:alert(1)"] });
});

test("the og:image smoke picks the home's og:image and skips what is not an http(s) jpeg, png or webp", async () => {
  const { pickOgImage, ogImageType } = await import("../scripts/smoke-real-sites.mjs");
  const page = "https://x.test/pt/home";
  // Resolved against the page URL; an unquoted attribute as a real site writes it; the first og:image wins.
  assert.deepEqual(pickOgImage('<meta property=og:image content="/og/cover.png"/><meta property="og:image" content="b.png">', page), { url: "https://x.test/og/cover.png", skipped: null });
  assert.deepEqual(pickOgImage('<META CONTENT="og.jpg" PROPERTY="og:image">', page), { url: "https://x.test/pt/og.jpg", skipped: null });
  // og:image:width and twitter:image are not the og:image; none gives null.
  assert.deepEqual(pickOgImage('<meta property="og:image:width" content="1200"><meta name="twitter:image" content="/t.png">', page), { url: null, skipped: null });
  assert.deepEqual(pickOgImage('<meta property="og:image" content="data:image/png;base64,AAAA">', page), { url: null, skipped: "data:image/png;base64,AAAA" });
  // The type by extension: run (jpeg, png, webp), skip (another image type) or ask the server (no image extension).
  assert.equal(ogImageType("https://x.test/a.PNG?v=2"), "image/png");
  assert.equal(ogImageType("https://x.test/a.jpeg"), "image/jpeg");
  assert.equal(ogImageType("https://x.test/a.webp"), "image/webp");
  assert.equal(ogImageType("https://x.test/logo.svg"), "image/svg+xml");
  assert.equal(ogImageType("https://x.test/a.gif"), "image/gif");
  assert.equal(ogImageType("https://x.test/opengraph-image?x=1"), null);
  assert.equal(ogImageType("https://x.test/og.php?id=1.png"), null);
});

test("the og:image smoke checks a raster piece with its natural size and one GR6 finding", async () => {
  const { PIECE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  const good = {
    asset: { target: "https://x.test/og.png", kind: "piece", raster: true, sizes: [{ width: 1200, height: 630 }], written: [], notes: [] },
    measures: [{ width: "1200x630", errors: {}, piece: { width: 1200, height: 630, raster: true, natural: { width: 1200, height: 630 } } }],
    findings: [{ ruleId: "GR6", area: "graphic", level: "pass", width: "1200x630" }],
  };
  assert.deepEqual(PIECE_CHECKS.map((c) => c(good)), PIECE_CHECKS.map(() => null));
  const fails = (r) => PIECE_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  assert.deepEqual(fails({ ...good, asset: { ...good.asset, kind: "symbol" } }), ["asset.kind is symbol, not piece"]);
  assert.deepEqual(fails({ ...good, asset: { ...good.asset, raster: false } }), ["asset.raster is not true"]);
  assert.deepEqual(fails({ ...good, measures: [{ width: "1200x630", errors: { piece: "boom" }, piece: null }] }), [
    'there is not one measures entry with a piece report and a natural size (errors: [{"piece":"boom"}])',
  ]);
  assert.deepEqual(fails({ ...good, findings: [...good.findings, { ruleId: "GR6", area: "graphic", level: "hint", width: "1200x630" }] }), ["there are 2 GR6 findings, not one"]);
});

// The kit's CR rules through the CLI, one width each.
test("check-design labels.html --area content gives CR1, CR2 and CR3 hints with their hypothesis ids", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-cr-cli-"));
  try {
    const page = fileURLToPath(new URL("./fixtures/content/labels.html", import.meta.url));
    const r = spawnSync(process.execPath, [BIN, "check-design", page, "--width", "1440", "--area", "content", "--json"], { encoding: "utf8", cwd, timeout: 240000 });
    assert.equal(r.status, 0, r.stderr);
    const result = JSON.parse(r.stdout);
    const of = (id) => result.findings.find((f) => f.ruleId === id);
    assert.equal(of("CR1")?.level, "hint", JSON.stringify(result.findings));
    assert.equal(of("CR1").message, '3 buttons are named only by a generic word: "Submit", "OK", "Enviar". (hypothesis H1, content)');
    assert.equal(of("CR2")?.level, "hint");
    assert.equal(of("CR2").message, "1 button uses more than 5 words. (hypothesis H2, content)");
    assert.equal(of("CR3")?.level, "hint");
    assert.equal(of("CR3").message, "Buttons mix 3 capitalization styles: sentence (3), title (3), uppercase (1). (hypothesis H3, content)");
    // One target: terms did not run, and the report says why.
    assert.deepEqual(result.siteMeasures, []);
    assert.deepEqual(result.siteNotMeasured, ["terms"]);
    assert.ok(formatReport(result).includes("Terms across screens were not measured: they need two or more screens (give more targets or use --site)."), formatReport(result));
    assert.ok(result.areas.find((a) => a.area === "content").measured > 0);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("fixed-card.html --area content --width 390 gives the CR8 hint", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-cr8-cli-"));
  try {
    const page = fileURLToPath(new URL("./fixtures/extreme/fixed-card.html", import.meta.url));
    const r = spawnSync(process.execPath, [BIN, "check-design", page, "--width", "390", "--area", "content", "--json"], { encoding: "utf8", cwd, timeout: 240000 });
    assert.equal(r.status, 0, r.stderr);
    const result = JSON.parse(r.stdout);
    const cr8 = result.findings.find((f) => f.ruleId === "CR8");
    assert.equal(cr8?.level, "hint", JSON.stringify(result.findings));
    assert.ok(cr8.message.startsWith("With long Portuguese text in every label, heading and paragraph, things break at 390 px: "), cr8.message);
    assert.ok(cr8.message.endsWith("(hypothesis H8, content)"), cr8.message);
    assert.ok(cr8.evidence.includes('a "See details": cut away'), cr8.evidence.join("\n"));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// Terms through the CLI: a stub content area holding only the two terms rules,
// one width, two targets.
test("check-design terms-a.html terms-b.html --area content gives terms findings with their screens", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-terms-cli-"));
  const rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-terms-cli-rules-"));
  try {
    const kitArea = path.join(KIT_RULES_DIR, "content");
    await fs.mkdir(path.join(rulesDir, "content"));
    const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [CW, CV, CR]", "prefixes: [ST]");
    await fs.writeFile(path.join(rulesDir, "content", "_area.yaml"), area);
    await fs.copyFile(path.join(kitArea, "HYPOTHESES.md"), path.join(rulesDir, "content", "HYPOTHESES.md"));
    const stub = (id, name, measure) => ({
      id, name, area: "content", moment: "review", skill: "lazuli-content-interface-writing", rule: "A stub rule.", why: "A stub needs one rule.",
      origin: "hypothesis", status: "hypothesis", hypothesis: "H5", source: "Stub source", when_to_break: "Never.", break_effect: "None.",
      test: "check-design reads it.", example: "A stub.", counterexample: "Not a stub.", measure,
    });
    // JSON is YAML.
    await fs.writeFile(path.join(rulesDir, "content", "stub.yaml"), JSON.stringify([stub("ST1", "Stub one destination one name", "terms.same-target"), stub("ST2", "Stub one term one spelling", "terms.spelling")]));
    const content = (name) => fileURLToPath(new URL(`./fixtures/content/${name}`, import.meta.url));
    const targets = [content("terms-a.html"), content("terms-b.html")];
    const env = { ...process.env, LAZULI_RULES_DIR: rulesDir };
    const r = spawnSync(process.execPath, [BIN, "check-design", ...targets, "--width", "1440", "--area", "content", "--json"], { encoding: "utf8", cwd, env, timeout: 240000 });
    assert.equal(r.status, 0, r.stderr);
    const result = JSON.parse(r.stdout);
    const st1 = result.findings.find((f) => f.ruleId === "ST1");
    const st2 = result.findings.find((f) => f.ruleId === "ST2");
    assert.equal(st1?.level, "hint", JSON.stringify(result.findings));
    assert.ok(st1.message.startsWith("1 destination is named in more than one way: pricing.html."), st1.message);
    assert.equal(st2?.level, "hint", JSON.stringify(result.findings));
    assert.ok(st2.message.startsWith('2 terms are written in more than one way: "log in" and "login"; "e-mail" and "email".'), st2.message);
    for (const f of [st1, st2]) assert.deepEqual(f.screens, targets);
    const out = formatReport(result);
    assert.ok(out.split("\n").some((l) => l.includes("ST1") && l.includes("(across 2 screens at 1440 px)")), out);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
    await fs.rm(rulesDir, { recursive: true, force: true });
  }
});

test("a guess that changes between widths says so in both findings", async () => {
  const { noteGuessChanges } = await import("../src/report/evaluators/weight.mjs");
  const guess = (label, href) => ({ blurPx: 20, order: [], primary: { selector: "a.go", label, href, rank: 1, explicit: false, top: 100, bottom: 160, viewportPx: 900 } });
  const measures = [
    { width: 1440, color: emptyMeasure, weight: guess("Start now", "#hero") },
    { width: 390, color: emptyMeasure, weight: guess("COMPRAR AGORA", "#buy") },
  ];
  const out = noteGuessChanges(evaluate([pa11], measures), measures);
  const line = 'The guessed main action differs between widths: "Start now" at 1440 px, "COMPRAR AGORA" at 390 px. Mark it with data-primary.';
  assert.equal(out.length, 2);
  for (const f of out) assert.ok(f.evidence.includes(line), JSON.stringify(f.evidence));
});

test("the same guess at every width adds no line", async () => {
  const { noteGuessChanges } = await import("../src/report/evaluators/weight.mjs");
  const guess = { blurPx: 20, order: [], primary: { selector: "a.go", label: "Start now", href: "#hero", rank: 1, explicit: false, top: 100, bottom: 160, viewportPx: 900 } };
  const measures = [
    { width: 1440, color: emptyMeasure, weight: guess },
    { width: 390, color: emptyMeasure, weight: guess },
  ];
  const findings = evaluate([pa11], measures);
  assert.deepEqual(noteGuessChanges(findings, measures), findings);
});

test("check-design measures a page with leftover data-block marks as a page", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/leftover-marks.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    const { layout, rhythm } = result.measures[0];
    assert.ok(layout.blocks.every((b) => b.kind !== "block"), JSON.stringify(layout.blocks));
    assert.equal(rhythm.sections[rhythm.climax.index].selector, "section.offer", JSON.stringify(rhythm.sections));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the marks-ignored note names the options goal condition", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/leftover-marks.html", import.meta.url));
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), areas: NOT_MOTION });
    const note = "This page has data-block marks; check-design measures it as a finished page and ignores them (only a file covered by an options goal is read by its marks).";
    assert.ok(result.measures[0].layout.notes.includes(note), JSON.stringify(result.measures[0].layout.notes));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-design --height 844 reads the first view at 844 px", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/weight-phone-edge.html", import.meta.url));
    const result = await checkDesign({ target, widths: [390], height: 844, cwd, browser: await sharedBrowser(), areas: ["color"] });
    assert.equal(result.viewportHeight, 844);
    assert.equal(result.measures[0].height, 844);
    const finding = result.findings.find((f) => f.ruleId === "PA11");
    assert.ok(finding, JSON.stringify(result.findings.map((f) => f.ruleId)));
    assert.ok(finding.message.includes("of the 844 px first view."), finding.message);
    const normal = await checkDesign({ target, widths: [390], cwd, browser: await sharedBrowser(), areas: ["color"] });
    assert.equal(normal.viewportHeight, 900);
    assert.equal(normal.measures[0].height, 900);
    assert.ok(normal.findings.find((f) => f.ruleId === "PA11").message.includes("of the 900 px first view."));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("checkDesign refuses a height that is not a whole number from 100 to 10000", async () => {
  const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  for (const height of [50, 10001, 844.5, NaN]) {
    await assert.rejects(checkDesign({ target, height, browser: null }), (err) => err.code === "HEIGHT_INPUT" && err.message === "--height needs a whole number of px from 100 to 10000.");
  }
});

test("--site leaves an options goal out", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-screens-"));
  try {
    await fs.copyFile(plainPage, path.join(cwd, "a.html"));
    await fs.mkdir(path.join(cwd, "options"), { recursive: true });
    await fs.writeFile(path.join(cwd, "options", "one.html"), "<p>1</p>");
    const browser = {
      newContext: async () => {
        throw new Error("the browser was used");
      },
      close: async () => {},
    };
    // An options goal is not a screen, whether its glob matches files or none.
    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Goals", "", "- Piece: Home", "  - Target: ./a.html", "- Piece: Options", "  - Target: ./options/*.html", "- Piece: Drafts", "  - Target: ./drafts/*.html", ""].join("\n"));
    await assert.rejects(
      () => checkDesign({ target: path.join(cwd, "a.html"), site: true, widths: [1000], cwd, browser }),
      (err) => err.code === "SCREENS_INPUT",
    );
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the text report counts declared", () => {
  const areas = [{ area: "ui", title: "UI", rules: 20, measured: 10 }];
  const findings = [
    { ruleId: "UR3", name: "One focal point leads the first view", area: "ui", level: "declared", width: 1400, message: "Declared move UC9 (x). Measured: y.", evidence: ["No block leads."] },
    { ruleId: "UR2", name: "Empty space", area: "ui", level: "hint", width: 1400, message: "Even.", evidence: [] },
  ];
  const out = formatReport({ findings, areas, measures: [], hasLazuliMd: true });
  assert.ok(out.includes("Lazuli design check: 0 fail, 1 hint, 0 pass, 1 declared (rules)"), out);
  assert.ok(out.includes("UI: 0 fail, 1 hint, 0 pass, 1 declared"), out);
  const lines = out.split("\n");
  assert.ok(lines.findIndex((l) => l.startsWith("  hint")) < lines.findIndex((l) => l.startsWith("  declared")), out);
});

test("check-design with UC1 followed on bleed-word reports CR7 and CR8 declared", { skip: noBrowser, timeout: 180000 }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-declared-uc1-"));
  try {
    await fs.copyFile(fileURLToPath(new URL("./fixtures/extreme/bleed-word.html", import.meta.url)), path.join(cwd, "word.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      ["## Goals", "", "- Piece: Opening", "  - Target: ./word.html", "", "## Decisions", "", "- Decision: The year runs off the edge", "  - Piece: Opening", "  - Rule: UC1 followed", ""].join("\n"),
    );
    const result = await checkDesign({ target: path.join(cwd, "word.html"), widths: [1440], cwd, browser: await sharedBrowser(), areas: ["content"] });
    const breaks = result.measures.find((m) => m.width === 1440).extreme.cases;
    for (const [id, kind] of [["CR7", "growth"], ["CR8", "long-text"]]) {
      const f = result.findings.find((x) => x.ruleId === id);
      assert.equal(f?.level, "declared", JSON.stringify(result.findings));
      assert.equal(f.message, "Declared move UC1 (The year runs off the edge). Measured: the elements that break are the ones that already bleed at rest: h1.word.");
      const clippedX = breaks[kind].breaks.clippedX;
      assert.ok(clippedX > 0, JSON.stringify(breaks[kind].breaks));
      assert.ok(f.evidence[0].includes(`things break at 1440 px: ${Math.round(clippedX)} px of text runs past the clipped right edge. `), f.evidence[0]);
      assert.ok(!f.evidence[0].includes("scrolls sideways"), f.evidence[0]);
      assert.equal(f.evidence[1], 'h1.word "2026": runs past the right edge (bleeds at rest)');
    }
    assert.deepEqual(result.declarations.map((d) => d.ruleId).sort(), ["CR7", "CR8"]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-design with UC1 followed on a word that scrolls the page sideways keeps CR7 and CR8 hints: no text bleeds there", { skip: noBrowser, timeout: 180000 }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-declared-uc1-scroll-"));
  try {
    await fs.copyFile(fileURLToPath(new URL("./fixtures/extreme/bleed-word-scroll.html", import.meta.url)), path.join(cwd, "word.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      ["## Goals", "", "- Piece: Opening", "  - Target: ./word.html", "", "## Decisions", "", "- Decision: The year runs off the edge", "  - Piece: Opening", "  - Rule: UC1 followed", ""].join("\n"),
    );
    const result = await checkDesign({ target: path.join(cwd, "word.html"), widths: [1440], cwd, browser: await sharedBrowser(), areas: ["content"] });
    for (const id of ["CR7", "CR8"]) {
      const f = result.findings.find((x) => x.ruleId === id);
      assert.equal(f?.level, "hint", JSON.stringify(result.findings));
      assert.equal(f.evidence[0], "UC1 is declared for Opening, but here the page scrolls sideways at rest, and a text past the edge of a scrolling page is not a bleed, so the move is not on this page at this width.");
    }
    assert.deepEqual(result.declarations, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// UC1 followed for Opening on a synthetic page in tests/fixtures/pages; extra goals and breaks lines are appended.
async function uc1Run(fixture, tmp, { goals = [], breaks = [] } = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), tmp));
  await fs.copyFile(fileURLToPath(new URL(`./fixtures/pages/${fixture}`, import.meta.url)), path.join(cwd, "page.html"));
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    ["## Goals", "", "- Piece: Opening", "  - Target: ./page.html", ...goals, "", "## Decisions", "", "- Decision: The price runs off the edge", "  - Piece: Opening", "  - Rule: UC1 followed", "", ...(breaks.length ? ["## Breaks", "", ...breaks, ""] : [])].join("\n"),
  );
  try {
    return await checkDesign({ target: path.join(cwd, "page.html"), widths: [1440], cwd, browser: await sharedBrowser(), areas: ["content", "ui"] });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("with UC1 followed on bleed-decorative, CR7 stays a hint naming the paragraph as not bleeding at rest", { skip: noBrowser, timeout: 180000 }, async () => {
  const result = await uc1Run("bleed-decorative.html", "lazuli-uc1-decorative-");
  const f = result.findings.find((x) => x.ruleId === "CR7");
  assert.equal(f?.level, "hint", JSON.stringify(result.findings));
  assert.equal(f.evidence[0], "UC1 is declared for Opening, but here 1 of 1 elements that break do not bleed at rest: p.lede, so it reads as the move's excess, not the move.");
  assert.deepEqual(result.declarations, []);
});

test("with UC1 followed on no-bleed, CR7 says no text crosses the edge at rest", { skip: noBrowser, timeout: 180000 }, async () => {
  const result = await uc1Run("no-bleed.html", "lazuli-uc1-none-");
  const f = result.findings.find((x) => x.ruleId === "CR7");
  assert.equal(f?.level, "hint", JSON.stringify(result.findings));
  assert.equal(f.evidence[0], "UC1 is declared for Opening, but here no text crosses the edge of the view at rest, so the move is not on this page at this width.");
});

test("a UC1 break on a page where the move is not there is listed as read and not on this page", { skip: noBrowser, timeout: 180000 }, async () => {
  const brk = ["- Rule: UC1", "  - Piece: Opening", "  - Effect: The names shout", "  - Check: The reviewer reads the names", "  - Status: trying"];
  const result = await uc1Run("no-bleed.html", "lazuli-uc1-none-break-", { breaks: brk });
  assert.deepEqual(result.unappliedBreaks, [{ rule: "UC1", piece: "Opening", reason: "the move was read and is not on this page" }]);
});

test("a UC1 break on another piece is not relabeled as read and not held", { skip: noBrowser, timeout: 240000 }, async () => {
  const brk = (piece) => [`- Rule: UC1`, `  - Piece: ${piece}`, "  - Effect: The price shouts", "  - Check: The reviewer reads the price", "  - Status: trying"];
  // Two goals on the page; the move is read for Opening only (the decision), so the break on Footer was not read.
  const other = await uc1Run("bleed-decorative.html", "lazuli-uc1-other-", { goals: ["", "- Piece: Footer", "  - Target: ./page.html"], breaks: brk("Footer") });
  assert.deepEqual(other.unappliedBreaks, [{ rule: "UC1", piece: "Footer", reason: "not measured by check-design" }]);
  const same = await uc1Run("bleed-decorative.html", "lazuli-uc1-same-", { goals: ["", "- Piece: Footer", "  - Target: ./page.html"], breaks: brk("Opening") });
  assert.deepEqual(same.unappliedBreaks, [{ rule: "UC1", piece: "Opening", reason: "the move was read and did not hold on this page" }]);
});

test("a UC9 break whose pair does not hold is listed unapplied as read and not held", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-uc9-break-"));
  try {
    await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/tension-flat.html", import.meta.url)), path.join(cwd, "flat.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      ["## Goals", "", "- Piece: Hero", "  - Target: ./flat.html", "", "## Breaks", "", "- Rule: UC9", "  - Piece: Hero", "  - Effect: Two blocks fight", "  - Check: The reviewer sees the pair", "  - Status: trying", ""].join("\n"),
    );
    const result = await checkDesign({ target: path.join(cwd, "flat.html"), widths: [1400], cwd, browser: await sharedBrowser(), areas: ["ui"] });
    assert.equal(result.findings.find((f) => f.ruleId === "UR3")?.level, "hint", JSON.stringify(result.findings));
    assert.deepEqual(result.unappliedBreaks, [{ rule: "UC9", piece: "Hero", reason: "the move was read and did not hold on this page" }]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-design with UC9 followed on tension-pair reports UR3 declared and lists the declaration", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-declared-"));
  try {
    await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/tension-pair.html", import.meta.url)), path.join(cwd, "pair.html"));
    await fs.writeFile(
      path.join(cwd, "LAZULI.md"),
      ["## Goals", "", "- Piece: Hero", "  - Target: ./pair.html", "", "## Decisions", "", "- Decision: Photo and title fight on purpose", "  - Piece: Hero", '  - Rule: UC9 followed', ""].join("\n"),
    );
    const result = await checkDesign({ target: path.join(cwd, "pair.html"), widths: [1400], cwd, browser: await sharedBrowser(), areas: ["ui"] });
    const ur3 = result.findings.find((f) => f.ruleId === "UR3");
    assert.equal(ur3.level, "declared");
    assert.ok(ur3.message.startsWith("Declared move UC9 (Photo and title fight on purpose). Measured: the two largest blocks, img.lead and img.rival"), ur3.message);
    assert.ok(ur3.evidence[0].startsWith("No block leads the first view"), ur3.evidence[0]);
    assert.deepEqual(result.declarations, [{ ruleId: "UR3", move: "UC9", piece: "Hero", width: 1400, by: "decision", text: "Photo and title fight on purpose" }]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// ---- one first-view reading of an option (check-design and render-options) ----

// A temp copy of tests/fixtures/options-read: render-options writes options.json, thumbs/ and sheet-*.png
// into the folder it reads, so nothing lands under tests/. It needs 6 option files, so pair.html gets five copies.
const optionsReadDir = fileURLToPath(new URL("./fixtures/options-read/", import.meta.url));
const optionsReadCopies = [];
async function optionsReadCopy() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli options read "));
  optionsReadCopies.push(cwd);
  await fs.cp(optionsReadDir, cwd, { recursive: true });
  for (let i = 1; i <= 5; i++) await fs.copyFile(path.join(cwd, "opts", "pair.html"), path.join(cwd, "opts", `fill-${i}.html`));
  return cwd;
}
after(async () => {
  for (const dir of optionsReadCopies) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

let bothReadings;
async function readBoth() {
  bothReadings ??= (async () => {
    const cwd = await optionsReadCopy();
    const browser = await sharedBrowser();
    const check = await checkDesign({ target: path.join(cwd, "opts", "pair.html"), widths: [390], height: 844, cwd, browser, areas: ["ui"] });
    const rules = (await loadKit({ dirs: [KIT_RULES_DIR] })).rules;
    const sheet = await renderOptions({ folder: "opts", widths: [390], height: 844, cwd, browser, rules });
    return { check, option: sheet.options.find((o) => o.file === "pair.html") };
  })();
  return bothReadings;
}

test("check-design reads an option file by its data-block marks when an options goal covers it", { skip: noBrowser }, async () => {
  const { check, option } = await readBoth();
  const focal = check.measures[0].layout.focal;
  assert.equal(focal.selector, "div.one", JSON.stringify(focal));
  assert.equal(focal.selector, option.measures["390"].focal.selector);
  assert.equal(focal.pairLead, 18);
  assert.equal(focal.pairLead, option.measures["390"].focal.pairLead);
  const ur3 = check.findings.find((f) => f.ruleId === "UR3");
  assert.equal(ur3.level, option.findings.find((f) => f.ruleId === "UR3").level);
  assert.ok(
    check.measures[0].layout.notes.includes('Read as an option (covered by the options goal "Options read"): its data-block marks are the blocks, as render-options reads them.'),
    JSON.stringify(check.measures[0].layout.notes),
  );
});

test("check-design and render-options give the same UR3 level and UC9 detail on the fixture option", { skip: noBrowser }, async () => {
  const { check, option } = await readBoth();
  const here = check.findings.find((f) => f.ruleId === "UR3");
  const there = option.findings.find((f) => f.ruleId === "UR3");
  assert.equal(here.level, "declared");
  assert.equal(there.level, "declared");
  assert.equal(here.moves.UC9.detail, there.moves.UC9.detail);
  assert.equal(here.moves.UC9.detail, "the two largest blocks, div.one and h1.two, lead the rest at 18x the third (cutoff 2x); 20 px apart");
});

test("a covered file with no marks is read as a finished page with no options note", { skip: noBrowser }, async () => {
  const cwd = await optionsReadCopy();
  const plain = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-plain-"));
  optionsReadCopies.push(plain);
  const page = fileURLToPath(new URL("./fixtures/pages/tension-pair.html", import.meta.url));
  await fs.copyFile(page, path.join(cwd, "opts", "plain.html"));
  await fs.copyFile(page, path.join(plain, "plain.html"));
  const browser = await sharedBrowser();
  const covered = await checkDesign({ target: path.join(cwd, "opts", "plain.html"), widths: [1400], cwd, browser, areas: ["ui"] });
  const alone = await checkDesign({ target: path.join(plain, "plain.html"), widths: [1400], cwd: plain, browser, areas: ["ui"] });
  assert.deepEqual(covered.goals.map((g) => g.piece), ["Options read"]);
  assert.deepEqual(covered.measures[0].layout, alone.measures[0].layout);
  // The rhythm reading is the same; only hasGoal, optionsOnly and its note differ, since one run has an options goal and the other none.
  const { hasGoal, optionsOnly, notes, ...reading } = covered.measures[0].rhythm;
  assert.equal(hasGoal, true);
  assert.equal(optionsOnly, true);
  assert.deepEqual(notes.filter((n) => !n.startsWith("The goals of this page cover a folder of options")), alone.measures[0].rhythm.notes);
  assert.deepEqual(reading, (({ hasGoal: h, optionsOnly: o, notes: n, ...rest }) => rest)(alone.measures[0].rhythm));
  assert.ok(!covered.measures[0].layout.notes.some((n) => n.startsWith("Read as an option")), JSON.stringify(covered.measures[0].layout.notes));
});

test("a file covered by a page goal and an options goal is read as an option", { skip: noBrowser }, async () => {
  const cwd = await optionsReadCopy();
  const md = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
  await fs.writeFile(path.join(cwd, "LAZULI.md"), md.replace("## Goals\n", "## Goals\n\n- Piece: Pair page\n  - Target: ./opts/pair.html\n"));
  const result = await checkDesign({ target: path.join(cwd, "opts", "pair.html"), widths: [390], height: 844, cwd, browser: await sharedBrowser(), areas: ["ui"] });
  assert.deepEqual(result.goals.map((g) => g.piece).sort(), ["Options read", "Pair page"]);
  const { focal, notes } = result.measures[0].layout;
  assert.equal(focal.selector, "div.one", JSON.stringify(focal));
  assert.ok(notes.includes('Read as an option (covered by the options goal "Options read"): its data-block marks are the blocks, as render-options reads them.'), JSON.stringify(notes));
  assert.equal(result.findings.find((f) => f.ruleId === "UR3").level, "declared");
});

test("a covered file whose only marks are hidden is read as a finished page and says so", { skip: noBrowser }, async () => {
  const cwd = await optionsReadCopy();
  const html = [
    "<!doctype html><html><head><meta charset=\"utf-8\"><title>Hidden marks</title>",
    "<style>html, body { margin: 0; height: 100%; overflow: hidden; } .gone { display: none; } h1 { font-size: 40px; margin: 0; }</style></head>",
    "<body><div class=\"gone\" data-block=\"image\">Hidden block</div><h1>Visible heading</h1><p>One line of copy.</p></body></html>",
  ].join("\n");
  await fs.writeFile(path.join(cwd, "opts", "hidden.html"), html);
  const result = await checkDesign({ target: path.join(cwd, "opts", "hidden.html"), widths: [390], height: 844, cwd, browser: await sharedBrowser(), areas: ["ui"] });
  const { focal, notes } = result.measures[0].layout;
  assert.equal(focal.selector, "h1", JSON.stringify(focal));
  assert.ok(notes.includes("This file is covered by an options goal, but none of its data-block marks is in the first view, so it was read as a finished page."), JSON.stringify(notes));
  assert.ok(!notes.some((n) => n.startsWith("Read as an option") || n.startsWith("This page has data-block marks")), JSON.stringify(notes));
});

// The history of fingerprints: only a run with record: true writes it (the CLI passes it), the project file
// always, the person's history unless it is off. UV1 compares with other projects, UV2 with the project's pages.
test("check-design records fingerprints with record: true, UV1 and UV2 read them, and set-history off keeps only the project file", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-history-"));
  const other = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-history-"));
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-home-"));
  try {
    const clean = await fs.readFile(fileURLToPath(new URL("./fixtures/variety/clean.html", import.meta.url)), "utf8");
    for (const [dir, name] of [[cwd, "a.html"], [cwd, "b.html"], [other, "index.html"]]) await fs.writeFile(path.join(dir, name), clean);
    const only = MEASURERS.filter((m) => ["variety", "type", "color"].includes(m.name));
    const browser = await sharedBrowser();
    const check = (dir, name, more = {}) => checkDesign({ target: path.join(dir, name), widths: [1440], areas: ["ui"], cwd: dir, browser, measurers: only, home, ...more });
    const projectFile = path.join(cwd, ".lazuli", "fingerprints.jsonl");
    const historyFile = path.join(home, "history.jsonl");
    const lines = async (file) => (await fs.readFile(file, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    const finding = (result, id) => result.findings.find((f) => f.ruleId === id);

    // Without record nothing is written.
    const quiet = await check(cwd, "a.html");
    assert.deepEqual(quiet.measures[0].variety.fingerprint.sequence, ["hero:split", "proof:default", "cta:quiet"]);
    await assert.rejects(fs.access(projectFile));
    await assert.rejects(fs.access(historyFile));

    const first = await check(cwd, "a.html", { record: true });
    assert.equal(finding(first, "UV1"), undefined);
    assert.equal(finding(first, "UV2").level, "pass");
    assert.deepEqual((await lines(projectFile)).map((l) => l.page), ["a.html"]);
    const person = await lines(historyFile);
    assert.equal(person.length, 1);
    assert.deepEqual(Object.keys(person[0]).sort(), ["at", "fingerprint", "project"]);
    assert.ok(!(await fs.readFile(historyFile, "utf8")).includes(path.basename(cwd)));

    // Another page of the project with the same sequence: UV2 names it; the project's own entry is not compared.
    const second = await check(cwd, "b.html", { record: true });
    assert.equal(finding(second, "UV2").level, "hint");
    assert.equal(finding(second, "UV2").message, "a.html shares this page's sequence of section layouts. (hypothesis H18, ui)");
    assert.equal(finding(second, "UV1"), undefined);
    assert.equal((await lines(historyFile)).length, 1);

    // Another project with the same page: UV1 names the first project by date and distance.
    const third = await check(other, "index.html", { record: true });
    const uv1 = finding(third, "UV1");
    assert.equal(uv1.level, "hint");
    assert.equal(uv1.message, `This page is close to a recent project: the project checked on ${person[0].at.slice(0, 10)} is at distance 0 (cutoff 0.35), the only other project in the history. (hypothesis H16, H17, ui)`);
    assert.equal((await lines(historyFile)).length, 2);

    // set-history off: the project file is still written (a.html's new line replaces its old one), the person's
    // history stays as it was.
    const off = spawnSync(process.execPath, [fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url)), "set-history", "off"], { encoding: "utf8", env: { ...process.env, LAZULI_HOME: home } });
    assert.equal(off.status, 0, off.stderr);
    const before = await fs.readFile(historyFile, "utf8");
    await check(cwd, "a.html", { record: true });
    assert.deepEqual((await lines(projectFile)).map((l) => l.page), ["b.html", "a.html"]);
    assert.equal(await fs.readFile(historyFile, "utf8"), before);
  } finally {
    for (const dir of [cwd, other, home]) await fs.rm(dir, { recursive: true, force: true });
  }
});

// A history written before the salt: the project's unsalted entry is still its own (UV1 does not compare the page
// with it), and recording the page replaces it with one salted entry.
test("check-design reads an unsalted history entry as this project and records it salted", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-history-"));
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-home-"));
  try {
    const clean = await fs.readFile(fileURLToPath(new URL("./fixtures/variety/clean.html", import.meta.url)), "utf8");
    await fs.writeFile(path.join(cwd, "a.html"), clean);
    const only = MEASURERS.filter((m) => ["variety", "type", "color"].includes(m.name));
    const browser = await sharedBrowser();
    const salt = "0f".repeat(32);
    await fs.writeFile(path.join(home, "settings.json"), JSON.stringify({ salt }));
    const quiet = await checkDesign({ target: path.join(cwd, "a.html"), widths: [1440], areas: ["ui"], cwd, browser, measurers: only, home });
    const old = { fingerprint: quiet.measures[0].variety.fingerprint, project: projectHash(cwd), at: "2026-01-01T00:00:00.000Z" };
    const historyFile = path.join(home, "history.jsonl");
    await fs.writeFile(historyFile, JSON.stringify(old) + "\n");
    const result = await checkDesign({ target: path.join(cwd, "a.html"), widths: [1440], areas: ["ui"], cwd, browser, measurers: only, home, record: true });
    assert.equal(result.findings.find((f) => f.ruleId === "UV1"), undefined);
    assert.deepEqual(result.measures[0].variety.recent, []);
    const lines = (await fs.readFile(historyFile, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((l) => l.project), [createHash("sha256").update(salt + canonicalFolder(cwd)).digest("hex")]);
  } finally {
    for (const dir of [cwd, home]) await fs.rm(dir, { recursive: true, force: true });
  }
});

// A web page is somebody's page only when a goal names it: a URL checked for a look at it (a reference, a
// competitor) stays out of both files, and says so; the same URL as the Target of a goal is recorded.
test("check-design records a URL only when it is the Target of a goal", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-history-"));
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-home-"));
  const clean = await fs.readFile(fileURLToPath(new URL("./fixtures/variety/clean.html", import.meta.url)), "utf8");
  const server = http.createServer((req, res) => res.writeHead(200, { "content-type": "text/html" }).end(clean));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/page`;
    const only = MEASURERS.filter((m) => ["variety", "type", "color"].includes(m.name));
    const browser = await sharedBrowser();
    const check = () => checkDesign({ target: url, widths: [1440], areas: ["ui"], cwd, browser, measurers: only, home, record: true });
    const projectFile = path.join(cwd, ".lazuli", "fingerprints.jsonl");

    const loose = await check();
    await assert.rejects(fs.access(projectFile));
    await assert.rejects(fs.access(path.join(home, "history.jsonl")));
    assert.ok(loose.measures[0].variety.notes.includes(`${url} is not a local file nor the Target of a goal in LAZULI.md, so its fingerprint was not recorded.`), JSON.stringify(loose.measures[0].variety.notes));

    await fs.writeFile(path.join(cwd, "LAZULI.md"), ["## Goals", "", "- Piece: Home", `  - Target: ${url}`, ""].join("\n"));
    await check();
    const lines = (await fs.readFile(projectFile, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((l) => l.page), [url]);
    await fs.access(path.join(home, "history.jsonl"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const dir of [cwd, home]) await fs.rm(dir, { recursive: true, force: true });
  }
});
