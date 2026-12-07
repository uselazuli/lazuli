import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MEASURERS, measureIds, measurersFor, needsThreshold } from "../src/measure/registry.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

test("measureIds lists the v0.1 ids, the type ids, the accessibility ids, style.value, the layout ids, the rhythm ids, the symbol ids, the piece ids, the content, terms and extreme ids, the chart ids and the variety ids", () => {
  assert.deepEqual([...measureIds()].sort(), [
    "a11y.alt", "a11y.decorative-images", "a11y.focus-obscured", "a11y.focus-visible", "a11y.generic-links", "a11y.headings", "a11y.image-treatment", "a11y.lang", "a11y.names",
    "a11y.reflow", "a11y.target-size", "a11y.text-spacing", "a11y.title",
    "chart.baseline", "chart.categories", "chart.cvd", "chart.direct-labels", "chart.label-size",
    "coherence.same-component", "coherence.variants",
    "color.area", "color.brand", "color.contrast", "color.text-chroma",
    "content.errors", "content.generic-labels", "content.label-case", "content.label-length",
    "extreme.empty", "extreme.growth", "extreme.long-text", "extreme.many", "extreme.one",
    "forms.autocomplete", "forms.errors", "forms.field-count", "forms.input-mode", "forms.labels", "forms.required",
    "layout.empty-space", "layout.focal-point", "layout.grid", "layout.scale-contrast", "layout.sideways",
    "motion.banding", "motion.easing", "motion.flashes", "motion.layout-shift", "motion.long-frames", "motion.micro-duration",
    "motion.moving", "motion.properties", "motion.reduced", "motion.sameness", "motion.settle", "motion.transition-duration",
    "piece.fit", "piece.fonts", "piece.palette", "piece.symbol",
    "rhythm.climax", "rhythm.map", "rhythm.pace",
    "states.active", "states.disabled", "states.hover", "states.invalid",
    "style.value",
    "symbol.contrast", "symbol.detail", "symbol.silhouette", "symbol.stroke",
    "terms.same-target", "terms.spelling",
    "type.body-size", "type.fallback", "type.families", "type.heading-rag", "type.hierarchy",
    "type.line-height", "type.line-length", "type.scale",
    "variety.fingerprint", "variety.frozen", "variety.markers",
    "weight.order",
  ]);
});

test("measurersFor only returns what rules use", () => {
  const rules = [{ id: "RV2", measure: "color.contrast" }, { id: "PA1" }];
  assert.deepEqual(measurersFor(rules).map((m) => m.name), ["color"]);
  assert.deepEqual(
    measurersFor([{ id: "PA11", measure: "weight.order" }, { id: "RV2", measure: "color.contrast" }]).map((m) => m.name),
    ["color", "weight"],
  );
});

test("every measurer has scope page, site or asset, coherence and terms are the site ones, and an asset one has a kind", () => {
  for (const m of MEASURERS) assert.ok(["page", "site", "asset"].includes(m.scope), m.name);
  for (const m of MEASURERS.filter((x) => x.scope === "asset")) assert.ok(m.kind === "symbol" || m.kind === "piece", m.name);
  assert.deepEqual(MEASURERS.filter((m) => m.scope === "site").map((m) => m.name), ["coherence", "terms"]);
});

test("ctx.once runs its function one time across widths", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-once-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    let calls = 0;
    const stub = {
      name: "probe",
      scope: "page",
      ids: ["probe.x"],
      run: async (page, ctx) => ({ value: await ctx.once("k", async () => (calls += 1, 42)) }),
      evaluators: {},
    };
    const result = await checkDesign({ target, widths: [1000, 500], cwd, browser: await sharedBrowser(), measurers: [stub], allMeasurers: true });
    assert.equal(calls, 1);
    assert.deepEqual(result.measures.map((m) => m.probe.value), [42, 42]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-design runs only the measurers the selected rules use", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-only-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    let ran = 0;
    const other = { name: "other", scope: "page", ids: ["other.x"], run: async () => ((ran += 1), {}), evaluators: {} };
    const result = await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [...MEASURERS, other], areas: ["color"] });
    assert.equal(ran, 0);
    assert.ok(!("other" in result.measures[0]));
    assert.ok(result.measures[0].color);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("needsThreshold is per id: thresholdIds when declared, else every id", () => {
  const list = [
    { name: "type", ids: ["type.line-length", "type.fallback"], thresholdIds: ["type.line-length"] },
    { name: "plain", ids: ["plain.a"] },
  ];
  assert.equal(needsThreshold("type.line-length", list), true);
  assert.equal(needsThreshold("type.fallback", list), false);
  assert.equal(needsThreshold("plain.a", list), true);
  assert.equal(needsThreshold("color.contrast"), true);
  assert.equal(needsThreshold("weight.order"), false);
});

test("measurer names are unique and never a reserved measure key", () => {
  const names = MEASURERS.map((m) => m.name);
  assert.equal(new Set(names).size, names.length);
  for (const n of names) assert.ok(!["width", "errors"].includes(n), n);
});

test("pages opened through ctx.openPage are closed when check-design ends", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-open-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const pages = [];
    const stub = {
      name: "opener",
      scope: "page",
      ids: ["opener.x"],
      run: async (page, ctx) => (pages.push(await ctx.openPage({ width: 600 })), {}),
      evaluators: {},
    };
    await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [stub], allMeasurers: true });
    assert.equal(pages.length, 1);
    assert.equal(pages[0].isClosed(), true);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("type measurer is registered with its eight ids", () => {
  const m = MEASURERS.find((x) => x.name === "type");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, [
    "type.families", "type.fallback", "type.line-length", "type.body-size",
    "type.line-height", "type.scale", "type.hierarchy", "type.heading-rag",
  ]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("type.line-length"), true);
  assert.equal(needsThreshold("type.fallback"), false);
  assert.equal(needsThreshold("type.hierarchy"), false);
});

test("layout measurer is registered with its five ids, threshold on four", () => {
  const m = MEASURERS.find((x) => x.name === "layout");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid", "layout.sideways"]);
  assert.deepEqual(m.thresholdIds, ["layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("layout.grid"), true);
  assert.equal(needsThreshold("layout.sideways"), false);
  assert.equal(needsThreshold("layout.focal-point"), true);
});

test("rhythm measurer is registered with its three ids, threshold on two", () => {
  const m = MEASURERS.find((x) => x.name === "rhythm");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["rhythm.pace", "rhythm.map", "rhythm.climax"]);
  assert.deepEqual(m.thresholdIds, ["rhythm.pace", "rhythm.climax"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("rhythm.map"), false);
  assert.equal(needsThreshold("rhythm.climax"), true);
});

test("states measurer is registered with its four ids and no threshold", () => {
  const m = MEASURERS.find((x) => x.name === "states");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["states.hover", "states.active", "states.disabled", "states.invalid"]);
  assert.deepEqual(m.thresholdIds, []);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of m.ids) assert.equal(needsThreshold(id), false, id);
});

test("forms measurer is registered with its six ids, threshold on field-count", () => {
  const m = MEASURERS.find((x) => x.name === "forms");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["forms.labels", "forms.autocomplete", "forms.input-mode", "forms.required", "forms.errors", "forms.field-count"]);
  assert.deepEqual(m.thresholdIds, ["forms.field-count"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of m.ids.filter((x) => x !== "forms.field-count")) assert.equal(needsThreshold(id), false, id);
  assert.equal(needsThreshold("forms.field-count"), true);
});

test("chart measurer is registered with its five ids, three with a threshold, scope page", () => {
  const m = MEASURERS.find((x) => x.name === "chart");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.categories", "chart.cvd"]);
  assert.deepEqual(m.thresholdIds, ["chart.label-size", "chart.categories", "chart.cvd"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of ["chart.baseline", "chart.direct-labels"]) assert.equal(needsThreshold(id), false, id);
  assert.equal(needsThreshold("chart.cvd"), true);
  // Registry order: chart is the page measurer right before motion.
  const names = MEASURERS.map((x) => x.name);
  assert.equal(names.indexOf("chart"), names.indexOf("motion") - 1);
});

test("page measurers after forms run in the merged order: chart, motion, content, extreme", () => {
  // Chart sits right before motion, content and extreme after it.
  const page = MEASURERS.filter((x) => x.scope === "page").map((x) => x.name);
  assert.deepEqual(page.slice(page.indexOf("forms")), ["forms", "chart", "motion", "content", "extreme"]);
});

test("motion measurer is registered with its twelve ids, nine with a threshold, scope page", () => {
  const m = MEASURERS.find((x) => x.name === "motion");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, [
    "motion.micro-duration", "motion.transition-duration", "motion.easing", "motion.properties", "motion.sameness", "motion.reduced",
    "motion.long-frames", "motion.layout-shift", "motion.settle", "motion.banding", "motion.flashes", "motion.moving",
  ]);
  assert.deepEqual(m.thresholdIds, [
    "motion.micro-duration", "motion.transition-duration", "motion.sameness", "motion.long-frames", "motion.layout-shift",
    "motion.settle", "motion.banding", "motion.flashes", "motion.moving",
  ]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of ["motion.easing", "motion.properties", "motion.reduced"]) assert.equal(needsThreshold(id), false, id);
  assert.equal(needsThreshold("motion.long-frames"), true);
});

test("content measurer is registered with its four ids, three with a threshold, scope page", () => {
  const m = MEASURERS.find((x) => x.name === "content");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["content.generic-labels", "content.label-length", "content.label-case", "content.errors"]);
  assert.deepEqual(m.thresholdIds, ["content.generic-labels", "content.label-length", "content.errors"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("content.label-case"), false);
  assert.equal(needsThreshold("content.label-length"), true);
});

test("terms measurer is registered with its two ids, none with a threshold, scope site", () => {
  const m = MEASURERS.find((x) => x.name === "terms");
  assert.ok(m);
  assert.equal(m.scope, "site");
  assert.deepEqual(m.ids, ["terms.same-target", "terms.spelling"]);
  assert.deepEqual(m.thresholdIds, []);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("terms.same-target"), false);
  assert.equal(needsThreshold("terms.spelling"), false);
});

test("extreme measurer is registered with its five ids, one with a threshold, scope page", () => {
  const m = MEASURERS.find((x) => x.name === "extreme");
  assert.ok(m);
  assert.equal(m.scope, "page");
  assert.deepEqual(m.ids, ["extreme.growth", "extreme.long-text", "extreme.empty", "extreme.one", "extreme.many"]);
  assert.deepEqual(m.thresholdIds, ["extreme.growth"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("extreme.growth"), true);
  for (const id of ["extreme.long-text", "extreme.empty", "extreme.one", "extreme.many"]) assert.equal(needsThreshold(id), false, id);
});

test("checkDesign passes ctx.rules filtered to the measurer ids",{ skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-rules-"));
  try {
    const target = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    let seen = null;
    const stub = {
      name: "probe",
      scope: "page",
      ids: ["color.contrast"],
      run: async (page, ctx) => ((seen = ctx.rules.map((r) => r.measure)), {}),
      evaluators: {},
    };
    // The color area has rules with other measure ids (color.area, weight.order) and rules with none.
    await checkDesign({ target, widths: [1000], cwd, browser: await sharedBrowser(), measurers: [stub], allMeasurers: true, areas: ["color"] });
    assert.ok(seen.length >= 1);
    assert.ok(seen.every((id) => id === "color.contrast"), JSON.stringify(seen));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("coherence measurer is registered with its two ids, threshold on variants", () => {
  const m = MEASURERS.find((x) => x.name === "coherence");
  assert.ok(m);
  assert.equal(m.scope, "site");
  assert.deepEqual(m.ids, ["coherence.same-component", "coherence.variants"]);
  assert.deepEqual(m.thresholdIds, ["coherence.variants"]);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  assert.equal(needsThreshold("coherence.same-component"), false);
  assert.equal(needsThreshold("coherence.variants"), true);
});

test("symbol measurer is registered with its four ids, threshold on all four, scope asset", () => {
  const m = MEASURERS.find((x) => x.name === "symbol");
  assert.ok(m);
  assert.equal(m.scope, "asset");
  assert.equal(m.kind, "symbol");
  assert.deepEqual(m.ids, ["symbol.silhouette", "symbol.detail", "symbol.stroke", "symbol.contrast"]);
  assert.deepEqual(m.thresholdIds, m.ids);
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of m.ids) assert.equal(needsThreshold(id), true, id);
});

test("piece measurer is registered with its four ids, no threshold, scope asset, with finish", () => {
  const m = MEASURERS.find((x) => x.name === "piece");
  assert.ok(m);
  assert.equal(m.scope, "asset");
  assert.equal(m.kind, "piece");
  assert.deepEqual(m.ids, ["piece.fit", "piece.palette", "piece.fonts", "piece.symbol"]);
  assert.deepEqual(m.thresholdIds, []);
  assert.equal(typeof m.finish, "function");
  assert.deepEqual(Object.keys(m.evaluators).sort(), [...m.ids].sort());
  for (const id of m.ids) assert.equal(needsThreshold(id), false, id);
});
