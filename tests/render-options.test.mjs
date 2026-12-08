import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { parse } from "yaml";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { droppedLine, optionLabel, renderOptions, screensNote } from "../src/commands/render-options.mjs";
import { openTarget } from "../src/browser.mjs";
import { measureLayout } from "../src/measure/layout.mjs";
import { distance, storedSignature } from "../src/measure/signature.mjs";
import { compareOptions, signatureAt } from "../src/commands/compare-designs.mjs";
import { measureReference } from "../src/commands/measure-reference.mjs";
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
  assert.equal(r.droppedReason, "files");
  assert.equal(droppedLine(r, 390), "Option files changed since the last run; the earlier measures at 390 px were dropped.");
  for (const o of r.options) assert.equal(o.measures["390"], undefined, o.file);
  assert.deepEqual(Object.keys(r.sheets), ["1440"]);
});

const pngSize = async (file) => {
  const b = await fs.readFile(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
};

// One option of the six grows to 3000 px so a taller thumbnail has something to show.
async function copyWithTallOption() {
  const folder = await copyOf("six");
  const file = path.join(folder, "option-1-bleed.html");
  const html = await fs.readFile(file, "utf8");
  await fs.writeFile(file, html.replace("</body>", '<div style="height:3000px"></div></body>'));
  return folder;
}

test("render-options --height 844 --screens 2 writes thumbnails 1688 px tall at device scale 1, or the page height when shorter", { skip: noBrowser }, async () => {
  const folder = await copyWithTallOption();
  const r = await renderOptions({ folder, widths: [390], height: 844, screens: 2, browser: await sharedBrowser(), rules: stubs });
  assert.equal(r.height, 844);
  assert.equal(r.screens, 2);
  const tall = await pngSize(path.join(folder, "thumbs", "option-1-bleed-390.png"));
  assert.deepEqual(tall, { width: 390, height: 1688 });
  const short = await pngSize(path.join(folder, "thumbs", "option-2-flat-390.png"));
  assert.equal(short.width, 390);
  assert.ok(short.height <= 1688, String(short.height));
  const json = JSON.parse(await fs.readFile(r.jsonPath, "utf8"));
  assert.equal(json.height, 844);
  assert.equal(json.screens, 2);
});

test("with --screens 1 the thumbnail is the viewport at the given height and the label has no screens line", { skip: noBrowser }, async () => {
  const folder = await copyWithTallOption();
  const r = await renderOptions({ folder, widths: [390], height: 844, browser: await sharedBrowser(), rules: stubs });
  assert.equal(r.screens, 1);
  assert.deepEqual(await pngSize(path.join(folder, "thumbs", "option-1-bleed-390.png")), { width: 390, height: 844 });
  assert.equal(screensNote(1, 844), null);
});

test("a screens label names the screens and says the measures read the first view", () => {
  assert.equal(screensNote(3, 844), "thumbnail shows 3 screens of 844 px; measures read the first view");
  const layout = { textRatio: 1, areaRatio: 1, emptyShare: 0.5, emptySpread: 0.1, focal: null };
  assert.equal(optionLabel(layout, [], null, screensNote(3, 844)).at(-1), "thumbnail shows 3 screens of 844 px; measures read the first view");
});

test("--screens taller than 10000 px throws OPTIONS_INPUT and a bad height throws HEIGHT_INPUT, before any browser starts", async () => {
  const folder = await copyOf("six");
  await assert.rejects(renderOptions({ folder, height: 844, screens: 12 }), (err) => {
    assert.equal(err.code, "OPTIONS_INPUT");
    assert.equal(err.message, "--screens 12 at 844 px is taller than 10000 px.");
    return true;
  });
  await assert.rejects(renderOptions({ folder, height: 50 }), (err) => err.code === "HEIGHT_INPUT");
});

test("an options.json from 1.0.1 (no height) read at another height drops the earlier width and says so", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const browser = await sharedBrowser();
  await renderOptions({ folder, widths: [390], browser, rules: stubs });
  const jsonPath = path.join(folder, "options.json");
  const old = JSON.parse(await fs.readFile(jsonPath, "utf8"));
  delete old.height;
  delete old.screens;
  await fs.writeFile(jsonPath, JSON.stringify(old));
  const sameHeight = await renderOptions({ folder, widths: [1440], browser, rules: stubs });
  assert.deepEqual(sameHeight.kept, [390]);
  const again = JSON.parse(JSON.stringify(old));
  await fs.writeFile(jsonPath, JSON.stringify(again));
  const other = await renderOptions({ folder, widths: [1440], height: 844, browser, rules: stubs });
  assert.deepEqual(other.kept, []);
  assert.deepEqual(other.dropped, [390]);
  assert.deepEqual(other.widths, [1440]);
  // Only the height changed: the line says so, not that the option files changed.
  assert.equal(other.droppedReason, "height");
  assert.equal(droppedLine(other, 390), "The earlier measures at 390 px were read at 900 px, not 844 px; they were dropped.");
});

test("a kept width keeps the screens it was rendered with", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const browser = await sharedBrowser();
  await renderOptions({ folder, widths: [390], screens: 2, browser, rules: stubs });
  const second = await renderOptions({ folder, widths: [1440], browser, rules: stubs });
  assert.deepEqual(second.kept, [390]);
  assert.deepEqual(second.screensAt, { 390: 2, 1440: 1 });
  const json = JSON.parse(await fs.readFile(second.jsonPath, "utf8"));
  assert.deepEqual(json.screensAt, { 390: 2, 1440: 1 });
});

test("render-options --baseline inside the options folder is not counted as an option", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const baseline = path.join(folder, "baseline.html");
  await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url)), baseline);
  const r = await renderOptions({ folder, browser: await sharedBrowser(), rules: stubs, baseline });
  assert.equal(r.options.length, 6);
  assert.ok(r.options.every((o) => o.file !== "baseline.html"), r.options.map((o) => o.file).join(", "));
});

test("a kept sheet that is missing on disk is dropped from sheets and named", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const browser = await sharedBrowser();
  const first = await renderOptions({ folder, widths: [390], browser, rules: stubs });
  await fs.rm(first.sheets["390"]);
  const second = await renderOptions({ folder, widths: [1440], browser, rules: stubs });
  assert.deepEqual(second.kept, [390]);
  assert.deepEqual(second.missingSheets, [390]);
  assert.deepEqual(Object.keys(second.sheets), ["1440"]);
});

test("render-options shows a folder break on the sheet line as breaks PA11", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli options project "));
  made.push(cwd);
  await fs.cp(path.join(fixtures, "six"), path.join(cwd, "options"), { recursive: true });
  // STUB-L1 stands in for PA11 so a layout finding carries a kit id a break can name.
  const rules = stubs.map((r) => (r.id === "STUB-L1" ? { ...r, id: "PA11" } : r));
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    [
      "## Goals",
      "",
      "- Piece: Options",
      "  - Target: ./options/*.html",
      "",
      "## Breaks",
      "",
      "- Rule: PA11",
      "  - Piece: Options",
      "  - Effect: one flat scale on purpose",
      "  - Check: the sheet",
      "  - Status: trying",
      "- Rule: STUB-L2",
      "  - Piece: Options",
      "  - Target: ./options/option-2-flat.html",
      "  - Effect: even space on purpose",
      "  - Check: the sheet",
      "  - Status: trying",
      "",
    ].join("\n"),
  );
  const r = await renderOptions({ folder: "options", cwd, browser: await sharedBrowser(), rules });
  const flat = r.options.find((o) => o.file === "option-2-flat.html");
  assert.equal(optionLabel(flat.measures["1440"], flat.findings)[1], "breaks PA11, STUB-L2; hints STUB-L3");
  for (const o of r.options.filter((x) => x !== flat)) {
    assert.ok(!o.findings.some((f) => f.ruleId === "STUB-L2" && f.level === "break"), o.file);
    assert.ok(!o.findings.some((f) => f.ruleId === "PA11" && f.level === "hint"), o.file);
  }
});

test("the sheet label names declared rules", () => {
  const layout = { textRatio: 1, areaRatio: 1, emptyShare: 0.5, emptySpread: 0.1, focal: null };
  const f = (ruleId, level) => ({ ruleId, level });
  assert.equal(optionLabel(layout, [f("UR3", "declared"), f("UR2", "hint")])[1], "declared UR3; hints UR2");
});

test("render-options labels declared UR3", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli options declared "));
  made.push(cwd);
  await fs.cp(path.join(fixtures, "six"), path.join(cwd, "options"), { recursive: true });
  await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/tension-pair.html", import.meta.url)), path.join(cwd, "options", "option-7-pair.html"));
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    ["## Goals", "", "- Piece: Options", "  - Target: ./options/*.html", "", "## Decisions", "", "- Decision: Two protagonists", "  - Piece: Options", "  - Rule: UC9 followed", ""].join("\n"),
  );
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const rules = (await loadKit({ dirs: [KIT_RULES_DIR] })).rules;
  const r = await renderOptions({ folder: "options", cwd, browser: await sharedBrowser(), rules });
  const pair = r.options.find((o) => o.file === "option-7-pair.html");
  assert.ok(optionLabel(pair.measures["1440"], pair.findings)[1].includes("declared UR3"), optionLabel(pair.measures["1440"], pair.findings)[1]);
  // An option where the pair does not lead keeps its UR3 hint, with the line that the move reads as excess.
  const flat = r.options.find((o) => o.file === "option-2-flat.html");
  const ur3 = flat.findings.find((f) => f.ruleId === "UR3");
  assert.equal(ur3.level, "hint");
  assert.ok(ur3.evidence[0].startsWith("UC9 is declared for Options, but here"), ur3.evidence[0]);
});

test("render-options --baseline adds the distance line", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const baseline = fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url));
  const r = await renderOptions({ folder, browser: await sharedBrowser(), rules: stubs, baseline });
  assert.equal(r.options.length, 6);
  for (const o of r.options) {
    const line = o.distances?.["1440"];
    assert.match(line, /^structure distance \d(\.\d+)? from rhythm-sequence\.html \(H1\)$/, o.file);
  }
});

test("a label without a baseline has no distance line", () => {
  const layout = { textRatio: 2, areaRatio: 2, emptyShare: 0.5, emptySpread: 0.2, focal: null };
  assert.ok(!optionLabel(layout, [], null, null).some((l) => l.startsWith("structure distance ")));
  assert.ok(optionLabel(layout, [], null, null, "structure distance 0.4 from b.html (H1)").includes("structure distance 0.4 from b.html (H1)"));
});

test("render-options --baseline with --height 844 reads the distance at 844", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const baseline = fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url));
  const r = await renderOptions({ folder, browser: await sharedBrowser(), rules: stubs, baseline, height: 844 });
  assert.equal(r.baselineHeight, 844);
  assert.ok(r.options.every((o) => typeof o.distances["1440"] === "string"));
});

test("the sheet label names the UR3 pair", () => {
  const layout = { textRatio: 1, areaRatio: 1, emptyShare: 0.5, emptySpread: 0.1, focal: null };
  const detail = "the two largest blocks, div.one and h1.two, lead the rest at 18x the third (cutoff 2x); 20 px apart";
  const ur3 = { ruleId: "UR3", level: "declared", moves: { UC9: { holds: true, detail } } };
  const lines = optionLabel(layout, [ur3, { ruleId: "UR2", level: "hint" }], "crop note");
  assert.deepEqual(lines.slice(1, 4), ["declared UR3; hints UR2", `UR3 pair: ${detail}`, "crop note"]);
  // Without a UC9 reading there is no pair line.
  assert.ok(!optionLabel(layout, [{ ruleId: "UR3", level: "hint" }]).some((l) => l.startsWith("UR3 pair:")));
});

// An option can lean on a reference: the sheet reads compare-designs' structure distance (H1) from the signature
// measure-reference stored, and the palette overlap within GR10's maxDeltaE, from rule data.
const graphicRules = parse(await fs.readFile(new URL("../rules/graphic/review.yaml", import.meta.url), "utf8"));
const gr10 = (Array.isArray(graphicRules) ? graphicRules : graphicRules.rules).find((r) => r.id === "GR10");
// The template's own comment comes first, as in an option made from it; Leans on sits in a second comment.
const templateComment = (await fs.readFile(template, "utf8")).match(/<!--[\s\S]*?-->/)[0];
const blackOption = (comment) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>Option</title>\n${templateComment}\n<!-- ${comment} -->\n<style>html, body { margin: 0; background: #000; }</style></head>\n<body><div data-block="image" style="width: 600px; height: 400px; background: #000;"></div></body></html>\n`;
const LEAN_PREFIXES = ["Leans on", "structure distance", "palette overlap", "no page reading", "no structure reading"];

async function leaningProject() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli leaning "));
  made.push(cwd);
  const folder = path.join(cwd, "options");
  await fs.mkdir(folder);
  const comments = [
    "Option 1. UC1, UG1.\n     Leans on: Calm editorial",
    "Option 2. UC2.\n     Leans on: night photo",
    "Option 3. UC3.\n     Leans on: Loud poster",
    "Option 4. UC4.\n     Leans on: Old reading",
    "Option 5. UC5.",
    "Option 6. UC6.",
  ];
  for (const [i, c] of comments.entries()) await fs.writeFile(path.join(folder, `option-${i + 1}.html`), blackOption(c));
  const entry = (name, source, kind, key) => `- Reference: ${name}\n  - Source: ${source}\n  - Kind: ${kind}\n  - Measured: .lazuli/references/${key}.json\n`;
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    `# LAZULI.md\n\n## References\n\n${entry("Calm editorial", "https://example.com", "site", "calm-editorial")}${entry("Night photo", "moodboard/night.png", "moodboard", "night-photo")}${entry("Old reading", "https://example.org", "site", "old-reading")}`,
  );
  // The stored signature is the first option's own, so the distance is 0.
  const signature = await signatureAt(await sharedBrowser(), path.join(folder, "option-1.html"), 1440, cwd, 900);
  const refs = path.join(cwd, ".lazuli", "references");
  await fs.mkdir(refs, { recursive: true });
  const write = (key, body) => fs.writeFile(path.join(refs, `${key}.json`), JSON.stringify(body));
  await write("calm-editorial", { name: "Calm editorial", source: "https://example.com", kind: "site", height: 900, widths: { 1440: { palette: [{ hex: "#0a0a0a", share: 1 }], signature } }, notMeasured: [] });
  await write("night-photo", { name: "Night photo", source: "moodboard/night.png", kind: "moodboard", palette: [{ hex: "#ff0000", share: 1 }], aspect: 1.5, notMeasured: ["type"] });
  // A reading stored before the signature was kept.
  await write("old-reading", { name: "Old reading", source: "https://example.org", kind: "site", widths: { 1440: { emptySpace: 0.5 } }, notMeasured: [] });
  return { cwd, signature };
}

test("an option that leans on a reference gets the reference lines, from any comment; an unknown name is a note", { skip: noBrowser }, async () => {
  const { cwd } = await leaningProject();
  const r = await renderOptions({ folder: "options", cwd, browser: await sharedBrowser(), rules: [...stubs, gr10] });
  const at = (file) => r.options.find((o) => o.file === file);
  const lean = (file) => at(file).leansOn.lines["1440"];
  const d = gr10.threshold.maxDeltaE;
  assert.deepEqual(lean("option-1.html"), ["Leans on: Calm editorial", "structure distance 0 from Calm editorial (H1)", `palette overlap 100% of the first-view colors within Delta E ${d} of Calm editorial`]);
  assert.deepEqual(lean("option-2.html"), ["Leans on: Night photo", "no page reading of Night photo at 1440 px", `palette overlap 0% of the first-view colors within Delta E ${d} of Night photo`]);
  assert.deepEqual(lean("option-3.html"), ['Leans on "Loud poster", which is not under ## References.']);
  assert.deepEqual(lean("option-4.html"), ["Leans on: Old reading", "no structure reading of Old reading at 1440 px"]);
  // The lines close the sheet label.
  const o1 = at("option-1.html");
  assert.deepEqual(optionLabel(o1.measures["1440"], o1.findings, o1.notes["1440"], null, null, lean("option-1.html")).slice(-3), lean("option-1.html"));
  for (const f of ["option-5.html", "option-6.html"]) assert.equal(at(f).leansOn, null, f);
  // options.json keeps the readings, not the label text.
  const json = JSON.parse(await fs.readFile(r.jsonPath, "utf8"));
  assert.deepEqual(json.options[0].leansOn, { name: "Calm editorial", distance: { 1440: 0 }, paletteOverlap: { 1440: 100 } });
  assert.deepEqual(json.options[2].leansOn, { name: "Loud poster", distance: { 1440: null }, paletteOverlap: { 1440: null } });
  assert.equal(json.options[4].leansOn, null);
});

test("options with no Leans on line get no reference lines and no leansOn", { skip: noBrowser }, async () => {
  const r = await renderSix();
  for (const o of r.options) {
    assert.equal(o.leansOn, null, o.file);
    const label = optionLabel(o.measures["1440"], o.findings, o.notes["1440"], null, null, o.leansOn?.lines?.["1440"]);
    assert.ok(!label.some((l) => LEAN_PREFIXES.some((p) => l.startsWith(p))), `${o.file}: ${label.join(" | ")}`);
  }
});

test("the palette overlap reads maxDeltaE from GR10's rule data", { skip: noBrowser }, async () => {
  const { cwd } = await leaningProject();
  const tight = { ...gr10, threshold: { ...gr10.threshold, maxDeltaE: 2 } };
  const r = await renderOptions({ folder: "options", cwd, browser: await sharedBrowser(), rules: [...stubs, tight] });
  const o = r.options.find((x) => x.file === "option-1.html");
  assert.equal(o.leansOn.lines["1440"].at(-1), "palette overlap 0% of the first-view colors within Delta E 2 of Calm editorial");
  assert.equal(o.leansOn.paletteOverlap["1440"], 0);
});

test("a sheet at another height says the reference was read at its own height", { skip: noBrowser }, async () => {
  const { cwd, signature } = await leaningProject();
  const r = await renderOptions({ folder: "options", cwd, browser: await sharedBrowser(), rules: [...stubs, gr10], height: 844 });
  const own = await signatureAt(await sharedBrowser(), path.join(cwd, "options", "option-1.html"), 1440, cwd, 844);
  const v = distance(own, storedSignature(signature)).value;
  assert.equal(r.options[0].leansOn.lines["1440"][1], `structure distance ${v} from Calm editorial (H1); Calm editorial was read 900 px tall, this sheet 844 px`);
});

test("the distance from a measured reference is compare-designs' distance for the same page", { skip: noBrowser }, async () => {
  const { cwd } = await leaningProject();
  const page = path.join(cwd, "reference.html");
  await fs.copyFile(fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url)), page);
  const browser = await sharedBrowser();
  await measureReference({ target: "reference.html", name: "Calm editorial", widths: [1440], cwd, browser });
  const r = await renderOptions({ folder: "options", cwd, browser, rules: [...stubs, gr10] });
  const c = await compareOptions({ folder: path.join(cwd, "options"), baseline: page, widths: [1440], height: 900, cwd, out: path.join(cwd, ".lazuli", "compare.json"), browser });
  const option = r.options.find((o) => o.file === "option-1.html");
  assert.equal(option.leansOn.distance["1440"], c.options.find((o) => o.file === "option-1.html").widths[0].value);
});

test("a stored signature with its nulls dropped reads them as null, never NaN", () => {
  const full = { sections: [{ heightVh: 100, density: null, scale: 2 }], centered: false, uniformGrid: false, textRatio: null, areaRatio: 2, emptyShare: 0.5, emptySpread: null, focal: null };
  const stored = { sections: [{ heightVh: 100, scale: 2 }], centered: false, uniformGrid: false, areaRatio: 2, emptyShare: 0.5 };
  assert.deepEqual(storedSignature(stored), full);
  assert.equal(distance(full, storedSignature(stored)).value, 0);
});

// The options app (render-options --wait): frames at the three widths in both schemes, the sections of each option at
// 1440, and the CLI wait flow. The CLI runs with --no-open, so no browser of the person is started.
const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));

test("with frames, every option gets a frame at 1440, 768 and 390 in light and dark and its sections at 1440", { skip: noBrowser }, async () => {
  const folder = await copyOf("six");
  const r = await renderOptions({ folder, frames: true, browser: await sharedBrowser(), rules: stubs });
  assert.deepEqual(r.widths, [1440, 768, 390]);
  const json = JSON.parse(await fs.readFile(r.jsonPath, "utf8"));
  for (const o of json.options) {
    assert.deepEqual(Object.keys(o.frames).sort(), ["1440", "390", "768"], o.file);
    for (const [w, f] of Object.entries(o.frames)) {
      for (const scheme of ["light", "dark"]) assert.deepEqual((await fs.readFile(path.join(folder, f[scheme]))).subarray(0, 8), PNG, `${o.file} ${w} ${scheme}`);
      assert.equal(f.darkSame, f.dark === f.light, o.file);
      assert.ok(Array.isArray(f.lines) && f.lines.length > 0, o.file);
      assert.equal(f.note, o.notes[w] ?? null, o.file);
    }
    assert.ok(o.sections.length > 0, o.file);
    o.sections.forEach((s, i) => {
      assert.equal(s.index, i);
      assert.equal(typeof s.selector, "string");
      assert.ok(Number.isFinite(s.top) && Number.isFinite(s.height), o.file);
    });
  }
});

test("render-options --no-open and --timeout go with --wait; a bad --timeout is refused", () => {
  // A folder that does not exist, and --no-open with --wait: were a refusal ever missed, nothing is rendered or opened.
  const six = path.join(os.tmpdir(), "lazuli no such options folder");
  const cli = (...args) => spawnSync(process.execPath, [bin, "render-options", six, ...args], { encoding: "utf8", timeout: 30000 });
  for (const [args, message] of [
    [["--no-open"], "--no-open and --timeout go with --wait."],
    [["--timeout", "5"], "--no-open and --timeout go with --wait."],
    [["--wait", "--no-open", "--timeout", "0"], "--timeout needs a number of minutes above 0, for example --timeout 30."],
    [["--wait", "--no-open", "--timeout"], "--timeout needs a number of minutes above 0, for example --timeout 30."],
    [["--wait", "--no-open", "--json"], "--json prints the measures; with --wait stdout carries the decision, so use one or the other."],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(" "));
    assert.equal(r.stderr.split("\n")[0], message);
    assert.equal(r.stdout, "");
  }
});

test("render-options --wait --no-open serves the frames, takes a decision and prints only it on stdout", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli wait "));
  made.push(cwd);
  await fs.cp(path.join(fixtures, "six"), path.join(cwd, "opts"), { recursive: true });
  await fs.writeFile(path.join(cwd, "LAZULI.md"), "# Project\n\n## Goals\n\n- Piece: Home options\n  - Target: ./opts/*.html\n");
  const child = spawn(process.execPath, [bin, "render-options", "opts", "--wait", "--no-open", "--timeout", "5"], { cwd, env: { ...process.env, LAZULI_HOME: path.join(cwd, "home") } });
  let out = "";
  let err = "";
  child.stdout.on("data", (c) => (out += c));
  child.stderr.on("data", (c) => (err += c));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  let url;
  for (let i = 0; i < 1200 && !url; i++) {
    url = err.match(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+\//)?.[0];
    if (!url) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(url, err);
  const data = await (await fetch(new URL("data.json", url))).json();
  assert.deepEqual(data.widths, [1440, 768, 390]);
  assert.equal(data.piece, "Home options");
  assert.equal((await fetch(new URL(data.options[0].frames["390"].dark, url))).status, 200);
  const files = data.options.map((o) => o.file);
  const decision = {
    version: 1,
    kind: "options",
    outcome: "pick",
    pick: files[1],
    combine: [],
    options: files.map((file) => ({ file, status: file === files[1] ? "picked" : "open", starred: false, comments: [], variation: null })),
    compared: [],
    events: [{ at: "2026-12-07T10:00:00.000Z", type: "pick", option: files[1] }],
  };
  const res = await fetch(new URL("decision", url), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(decision) });
  assert.equal(res.status, 200);
  assert.equal(await exited, 0);
  const printed = JSON.parse(out);
  assert.equal(out.trim().split("\n").length, 1);
  assert.equal(printed.pick, files[1]);
  assert.equal(printed.folder, "opts");
  const stored = (await fs.readdir(path.join(cwd, "opts"))).filter((f) => /^decision-\d{8}T\d{9}Z\.json$/.test(f));
  assert.equal(stored.length, 1);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(cwd, "opts", stored[0]), "utf8")), printed);
  assert.match(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), new RegExp(`- Decision: opts, sent [^:]+:[^:]+:[^:]+: picked ${files[1].replace(".", "\\.")}; 0 view switches\\n  - Piece: Home options\\n`));
  assert.match(err, /Page with every option: /);
});
