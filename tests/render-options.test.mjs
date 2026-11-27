import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { optionLabel, renderOptions } from "../src/commands/render-options.mjs";
import { openTarget } from "../src/browser.mjs";
import { measureLayout } from "../src/measure/layout.mjs";
import { evaluate } from "../src/report/evaluate.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";

const fixtures = fileURLToPath(new URL("./fixtures/options/", import.meta.url));
const flatPage = fileURLToPath(new URL("./fixtures/pages/layout-flat.html", import.meta.url));
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/layout.yaml", import.meta.url), "utf8"));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Generated thumbs, sheets and options.json never land under tests/: every run renders a temp copy,
// in a folder whose name has a space (Windows paths with spaces).
const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});
async function copyOf(name) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli options "));
  made.push(dir);
  await fs.cp(path.join(fixtures, name), dir, { recursive: true });
  return dir;
}

let rendered;
async function renderSix() {
  if (!rendered) {
    const folder = await copyOf("six");
    rendered = await renderOptions({ folder, browser: await sharedBrowser(), rules: stubs });
  }
  return rendered;
}

test("six options give six measured entries and one sheet per width", { skip: noBrowser }, async () => {
  const r = await renderSix();
  assert.deepEqual(r.widths, [1440]);
  assert.equal(r.options.length, 6);
  assert.deepEqual(r.options.map((o) => o.file), [...r.options.map((o) => o.file)].sort());
  for (const o of r.options) {
    assert.ok(o.measures["1440"], o.file);
    assert.ok(Array.isArray(o.findings), o.file);
    const thumb = path.join(r.folder, "thumbs", `${path.basename(o.file, ".html")}-1440.png`);
    assert.deepEqual((await fs.readFile(thumb)).subarray(0, 8), PNG, thumb);
  }
  assert.deepEqual(Object.keys(r.sheets), ["1440"]);
  assert.equal(r.sheets["1440"], path.join(r.folder, "sheet-1440.png"));
  assert.deepEqual((await fs.readFile(r.sheets["1440"])).subarray(0, 8), PNG);
  const json = JSON.parse(await fs.readFile(r.jsonPath, "utf8"));
  assert.equal(json.options.length, 6);
  assert.equal(r.jsonPath, path.join(r.folder, "options.json"));
});

test("options that fit the render width carry no crop note, even one that bleeds on purpose", { skip: noBrowser }, async () => {
  const r = await renderSix();
  for (const o of r.options) assert.deepEqual(o.notes ?? {}, {}, o.file);
});

const template = fileURLToPath(new URL("../skills/lazuli-ui-composition/references/option-template.html", import.meta.url));

test("the shipped template at 1440 reads its blocks with no crop note; at 390 the sheet and options.json say it is a crop", { skip: noBrowser }, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli template options "));
  made.push(folder);
  for (let i = 1; i <= 6; i++) await fs.copyFile(template, path.join(folder, `option-${i}.html`));
  const r = await renderOptions({ folder, widths: [1440, 390], browser: await sharedBrowser(), rules: stubs });
  const note = "The option is wider than 390 px; this view is a crop and its bleeds are not meaningful.";
  for (const o of r.options) {
    const kinds = o.measures["1440"].blocks.map((b) => b.selector);
    for (const kind of ["title", "text", "image", "action", "figure"]) {
      assert.ok(kinds.some((s) => s.includes(`[data-block="${kind}"]`)), `${o.file} lacks ${kind}: ${kinds.join(", ")}`);
    }
    assert.equal(o.notes?.["1440"], undefined, o.file);
    assert.equal(o.notes?.["390"], note, o.file);
  }
  const json = JSON.parse(await fs.readFile(r.jsonPath, "utf8"));
  assert.equal(json.options[0].notes["390"], note);
});

test("the sheet label names fails and breaks too, not only hints", () => {
  const layout = { textRatio: 1, areaRatio: 1, emptyShare: 0.5, emptySpread: 0.1, focal: null };
  const f = (ruleId, level) => ({ ruleId, level });
  assert.equal(optionLabel(layout, [f("LR3", "fail"), f("UR2", "hint"), f("UR1", "pass")])[1], "fails LR3; hints UR2");
  assert.equal(optionLabel(layout, [f("LR3", "fail")])[1], "fails LR3");
  assert.equal(optionLabel(layout, [f("UR1", "pass")])[1], "no hints");
  assert.equal(optionLabel(layout, [], "Crop note.").at(-1), "Crop note.");
});

test("five or ten options throw OPTIONS_INPUT with the count and 6 to 9", async () => {
  for (const [name, n] of [["five", 5], ["ten", 10]]) {
    const folder = await copyOf(name);
    // No browser is given or needed: the count is checked before one starts.
    await assert.rejects(renderOptions({ folder }), (err) => {
      assert.equal(err.code, "OPTIONS_INPUT");
      assert.equal(err.message, `Found ${n} option files in ${folder}; show-options needs 6 to 9.`);
      return true;
    });
  }
  const missing = path.join(os.tmpdir(), "lazuli no such options folder");
  await assert.rejects(renderOptions({ folder: missing }), (err) => {
    assert.equal(err.code, "OPTIONS_INPUT");
    assert.equal(err.message, `Options folder not found: ${missing}`);
    return true;
  });
});

test("a bleeding and an overlapping block are measured, not rejected", { skip: noBrowser }, async () => {
  const r = await renderSix();
  const m = r.options.find((o) => o.file === "option-1-bleed.html").measures["1440"];
  assert.ok(m.emptyShare > 0 && m.emptyShare < 1, String(m.emptyShare));
  assert.deepEqual(m.bleeds, ["h1#big"]);
  assert.deepEqual(m.blocks.map((b) => b.selector).sort(), ["div#photo", "h1#big", "p#copy"]);
});

test("a flat option gets the hints a flat page gets", { skip: noBrowser }, async () => {
  const r = await renderSix();
  const hints = (findings) => findings.filter((f) => f.level === "hint").map((f) => f.ruleId).sort();
  const page = await openTarget(await sharedBrowser(), flatPage, 1440);
  let layout;
  try {
    layout = await measureLayout(page, { options: true });
  } finally {
    await page.context().close();
  }
  const expected = hints(evaluate(stubs, [{ width: 1440, layout }], MEASURERS));
  assert.deepEqual(expected, ["STUB-L1", "STUB-L2", "STUB-L3"]);
  assert.deepEqual(hints(r.options.find((o) => o.file === "option-2-flat.html").findings), expected);
});

test("render-options still reads the marks of an option file", { skip: noBrowser }, async () => {
  const r = await renderSix();
  const m = r.options.find((o) => o.file === "option-1-bleed.html").measures["1440"];
  assert.ok(m.blocks.every((b) => b.kind === "block"), JSON.stringify(m.blocks));
  assert.ok(!m.notes.some((n) => n.includes("data-block marks")), JSON.stringify(m.notes));
});

test("rendering 390 then 1440 keeps both widths in options.json", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const browser = await sharedBrowser();
  const first = await renderOptions({ folder, widths: [390], browser, rules: stubs });
  assert.deepEqual(first.kept, []);
  assert.deepEqual(first.dropped, []);
  const firstJson = JSON.parse(JSON.stringify(first));
  const second = await renderOptions({ folder, widths: [1440], browser, rules: stubs });
  assert.deepEqual(second.widths, [390, 1440]);
  assert.deepEqual(second.kept, [390]);
  assert.deepEqual(second.dropped, []);
  const json = JSON.parse(await fs.readFile(second.jsonPath, "utf8"));
  assert.deepEqual(json.widths, [390, 1440]);
  assert.deepEqual(Object.keys(json.sheets).sort(), ["1440", "390"]);
  for (const o of json.options) {
    assert.ok(o.measures["390"] && o.measures["1440"], o.file);
    assert.ok(o.findings.every((f) => f.width === 390 || f.width === 1440), o.file);
  }
  // The kept 390 data is the first run's, file by file; sheet and thumb names carry the width, so the 1440 run overwrote nothing.
  assert.equal(second.sheets["390"], first.sheets["390"]);
  await fs.access(first.sheets["390"]);
  assert.notEqual(second.sheets["1440"], first.sheets["390"]);
  assert.deepEqual(json.options.map((o) => o.file), firstJson.options.map((o) => o.file));
  json.options.forEach((o, i) => {
    const before = firstJson.options[i];
    assert.ok(Object.keys(before.measures["390"]).length > 0, o.file);
    assert.deepEqual(o.measures["390"], before.measures["390"], o.file);
    assert.deepEqual(o.notes["390"], before.notes["390"], o.file);
    assert.deepEqual(o.findings.filter((f) => f.width === 390), before.findings.filter((f) => f.width === 390), o.file);
  });
  for (const o of json.options) {
    await fs.access(path.join(folder, "thumbs", `${path.basename(o.file, ".html")}-390.png`));
  }
});

test("changing an option file name drops the earlier width and says so", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const browser = await sharedBrowser();
  await renderOptions({ folder, widths: [390], browser, rules: stubs });
  await fs.rename(path.join(folder, "option-6-split.html"), path.join(folder, "option-7-split.html"));
  const r = await renderOptions({ folder, widths: [1440], browser, rules: stubs });
  assert.deepEqual(r.widths, [1440]);
  assert.deepEqual(r.kept, []);
  assert.deepEqual(r.dropped, [390]);
  for (const o of r.options) assert.equal(o.measures["390"], undefined, o.file);
  assert.deepEqual(Object.keys(r.sheets), ["1440"]);
});
