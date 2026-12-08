import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { distance, signatureOf } from "../src/measure/signature.mjs";
import { spawnSync } from "node:child_process";
import { COMPARE_NOTE, H1_LINE, STRUCTURE_READS, compareDesigns, compareOptions, formatCompare, formatCompareOptions } from "../src/commands/compare-designs.mjs";

const sequence = fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url));
const flat = fileURLToPath(new URL("./fixtures/pages/rhythm-flat.html", import.meta.url));

// Every run writes .lazuli/compare.json under a temp cwd whose name has a space (Windows paths with spaces).
const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});
async function tempCwd() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli compare "));
  made.push(dir);
  return dir;
}

// A browser stub that fails the test as soon as anything touches it.
const untouchable = new Proxy({}, {
  get(_, key) {
    throw new Error(`the browser was used (${String(key)})`);
  },
});

const sig = (over = {}) => ({
  sections: [
    { heightVh: 1, density: 0.2, scale: 2 },
    { heightVh: 0.5, density: 0.4, scale: 1 },
  ],
  centered: true,
  uniformGrid: false,
  textRatio: 3,
  areaRatio: 2,
  emptyShare: 0.5,
  emptySpread: 0.4,
  focal: { x: 0.5, y: 0.5 },
  ...over,
});
const part = (d, name) => d.components.find((c) => c.name === name);

test("identical signatures have distance 0", () => {
  const d = distance(sig(), sig());
  assert.equal(d.value, 0);
  assert.ok(d.components.length > 0);
  assert.ok(d.components.every((c) => c.diff === 0), JSON.stringify(d.components));
  assert.deepEqual(d.components.map((c) => c.name), ["sections", "section count", "centered", "uniformGrid", "textRatio", "areaRatio", "emptyShare", "emptySpread", "focal"]);
});

test("a missing focal on one side is 1 for that component", () => {
  assert.equal(part(distance(sig(), sig({ focal: null })), "focal").diff, 1);
  assert.equal(part(distance(sig({ focal: null }), sig({ focal: null })), "focal").diff, 0);
  // Opposite corners are the farthest two centers can be: 1.
  assert.equal(part(distance(sig({ focal: { x: 0, y: 0 } }), sig({ focal: { x: 1, y: 1 } })), "focal").diff, 1);
  // Scalars: 1 when only one is null, 0 when both are, else |a - b| / max.
  assert.equal(part(distance(sig(), sig({ textRatio: null })), "textRatio").diff, 1);
  assert.equal(part(distance(sig({ textRatio: null }), sig({ textRatio: null })), "textRatio").diff, 0);
  assert.equal(part(distance(sig({ emptyShare: 0 }), sig({ emptyShare: 0 })), "emptyShare").diff, 0);
  assert.equal(part(distance(sig({ textRatio: 2 }), sig({ textRatio: 4 })), "textRatio").diff, 0.5);
  assert.equal(part(distance(sig(), sig({ centered: false })), "centered").diff, 1);
});

test("sequences of different length are resampled, and the count component is |na - nb| / max", () => {
  const two = [
    { heightVh: 1, density: 0.2, scale: 2 },
    { heightVh: 0.5, density: 0.4, scale: 1 },
  ];
  // The 2-section sequence resampled to 4 by relative position (nearest) is a, a, b, b.
  const doubled = [two[0], two[0], two[1], two[1]];
  const d = distance(sig({ sections: two }), sig({ sections: doubled }));
  assert.equal(part(d, "sections").diff, 0);
  assert.equal(part(d, "section count").diff, 0.5);
  // One side with no sections shares nothing on both section components.
  const none = distance(sig({ sections: [] }), sig());
  assert.equal(part(none, "sections").diff, 1);
  assert.equal(part(none, "section count").diff, 1);
  assert.equal(part(distance(sig({ sections: [] }), sig({ sections: [] })), "sections").diff, 0);
  // One section against one section: no division by zero.
  const one = distance(sig({ sections: [two[0]] }), sig({ sections: [{ heightVh: 2, density: 0.2, scale: 2 }] }));
  assert.equal(part(one, "sections").diff, Math.round((0.5 / 3) * 100) / 100);
});

test("value is the equal-weight mean of the components, rounded to 2 decimals", () => {
  const d = distance(sig(), sig({ centered: false, focal: null, uniformGrid: true }));
  assert.equal(d.value, Math.round((3 / 9) * 100) / 100);
});

test("signatureOf reads centered only from sections with edges, and normalizes non-finite values to null", () => {
  const layout = {
    textRatio: 3,
    areaRatio: undefined,
    emptyShare: 0.5,
    emptySpread: -Infinity,
    focal: { selector: "h1", dominance: 2, x: 0.4, y: 0.3 },
    uniformGrid: false,
    sections: [
      { selector: "a", left: 100, right: 100, centered: true },
      { selector: "b", left: null, right: null, centered: false },
    ],
  };
  const rhythm = { sections: [{ selector: "a", heightVh: 1, density: 0.25, scale: null, top: 0, height: 900 }] };
  const s = signatureOf(layout, rhythm);
  assert.deepEqual(s, {
    sections: [{ heightVh: 1, density: 0.25, scale: null }],
    centered: true,
    uniformGrid: false,
    textRatio: 3,
    areaRatio: null,
    emptyShare: 0.5,
    emptySpread: null,
    focal: { x: 0.4, y: 0.3 },
  });
  const off = signatureOf({ ...layout, sections: [...layout.sections, { selector: "c", left: 0, right: 300, centered: false }] }, rhythm);
  assert.equal(off.centered, false);
  const edgeless = signatureOf({ ...layout, sections: [layout.sections[1]] }, rhythm);
  assert.equal(edgeless.centered, false);
  assert.equal(signatureOf({ ...layout, focal: null }, rhythm).focal, null);
});

test("the same target as baseline exits 2 before a browser starts", async () => {
  const cwd = await tempCwd();
  await fs.copyFile(sequence, path.join(cwd, "page one.html"));
  const target = path.join(cwd, "page one.html");
  // Written two ways, the same file: a relative path from cwd and the absolute path.
  await assert.rejects(compareDesigns({ target: "page one.html", baseline: target, cwd, browser: untouchable }), (err) => {
    assert.equal(err.code, "COMPARE_INPUT");
    assert.equal(err.message, "The baseline is the same page as the target; compare against a page made without the kit for the same brief.");
    return true;
  });
});

test("a missing baseline file exits 2", async () => {
  const cwd = await tempCwd();
  const missing = path.join(cwd, "no such baseline.html");
  await assert.rejects(compareDesigns({ target: sequence, baseline: missing, cwd, browser: untouchable }), (err) => {
    assert.equal(err.code, "FILE_NOT_FOUND");
    assert.equal(err.message, `File not found: ${missing}`);
    return true;
  });
  await assert.rejects(compareDesigns({ target: sequence, cwd, browser: untouchable }), (err) => err.code === "COMPARE_INPUT");
});

test("differs most in lists only parts with a difference above 0", () => {
  const c = (name, diff) => ({ name, diff, a: 1, b: 1 });
  const r = { target: "t.html", baseline: "b.html", value: 0.1, path: "compare.json",
    widths: [{ width: 1440, value: 0.1, components: [c("scale", 0), c("empty", 0.3), c("focal", 0), c("grid", 0)] }] };
  const line = formatCompare(r).split("\n").find((l) => l.startsWith("At 1440 px"));
  assert.equal(line, "At 1440 px: 0.1; differs most in empty 0.3 (target 1, baseline 1)");
});

test("a page compared with itself through a copy is 0", { skip: noBrowser }, async () => {
  const cwd = await tempCwd();
  const copy = path.join(cwd, "copy of sequence.html");
  await fs.copyFile(sequence, copy);
  const r = await compareDesigns({ target: sequence, baseline: "copy of sequence.html", cwd, browser: await sharedBrowser() });
  assert.equal(r.value, 0);
  assert.deepEqual(r.widths.map((w) => w.width), [1440, 390]);
  for (const w of r.widths) {
    assert.equal(w.value, 0);
    assert.ok(w.components.every((c) => c.diff === 0), JSON.stringify(w.components));
  }
  assert.equal(r.path, path.join(cwd, ".lazuli", "compare.json"));
  const json = JSON.parse(await fs.readFile(r.path, "utf8"));
  assert.equal(json.value, 0);
  assert.equal(r.note, COMPARE_NOTE);
  assert.equal(json.note, COMPARE_NOTE);
  // Identical structures are said to match; no "differs most in" list of zero diffs.
  const text = formatCompare(r);
  assert.match(text, /At 1440 px: 0; the structures match\./);
  assert.match(text, /At 390 px: 0; the structures match\./);
  assert.ok(!text.includes("differs most"), text);
  assert.ok(text.includes(COMPARE_NOTE), text);
});

test("rhythm-flat against rhythm-sequence is above 0 and names sections among the components", { skip: noBrowser }, async () => {
  const cwd = await tempCwd();
  const r = await compareDesigns({ target: flat, baseline: sequence, widths: [1440], cwd, browser: await sharedBrowser() });
  assert.ok(r.value > 0 && r.value <= 1, String(r.value));
  const w = r.widths[0];
  assert.equal(w.width, 1440);
  // Four equal sections against five of different heights.
  assert.equal(part(w, "section count").diff, Math.round((1 / 5) * 100) / 100);
  assert.ok(part(w, "sections").diff > 0, JSON.stringify(part(w, "sections")));
  const text = formatCompare(r);
  assert.match(text, /At 1440 px: \d/);
  assert.match(text, /sections/);
  assert.ok(text.includes('Structure distance from default: '), text);
  assert.ok(text.includes('This is hypothesis H1 (ui): it is not yet validated that this structure distance tracks what people call "looks different".'), text);
  assert.ok(text.includes("not a verdict"), text);
  assert.ok(text.includes(COMPARE_NOTE), text);
  assert.ok(!/\b(pass|fail)\b/i.test(text), text);
  assert.ok(!/verdict/i.test(text.replace(COMPARE_NOTE, "")), text);
  assert.equal(r.note, COMPARE_NOTE);
  assert.ok(COMPARE_NOTE.includes("hypothesis H1") || COMPARE_NOTE.includes("Hypothesis H1"));
  assert.ok(COMPARE_NOTE.includes('"different enough"'));
});

test("compare-designs --json carries the note next to the number", { skip: noBrowser }, async () => {
  const cwd = await tempCwd();
  const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [bin, "compare-designs", flat, "--baseline", sequence, "--width", "390", "--json"], { encoding: "utf8", cwd, timeout: 90000 });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(typeof out.value, "number");
  assert.equal(out.note, COMPARE_NOTE);
  assert.equal(JSON.parse(await fs.readFile(path.join(cwd, ".lazuli", "compare.json"), "utf8")).note, COMPARE_NOTE);
});

// Three synthetic options copied into a temp folder, with a baseline page outside it.
async function optionsFolder() {
  const cwd = await tempCwd();
  const folder = path.join(cwd, "three options");
  await fs.mkdir(folder);
  const src = fileURLToPath(new URL("./fixtures/options/six/", import.meta.url));
  for (const f of ["option-1-bleed.html", "option-2-flat.html", "option-3-side.html"]) await fs.copyFile(path.join(src, f), path.join(folder, f));
  return { cwd, folder };
}

test("compare-designs --options places three fixture options low to high against a baseline", { skip: noBrowser }, async () => {
  const { cwd, folder } = await optionsFolder();
  const r = await compareOptions({ folder, baseline: sequence, widths: [1440], cwd, browser: await sharedBrowser() });
  assert.deepEqual(r.options.map((o) => o.file), ["option-1-bleed.html", "option-2-flat.html", "option-3-side.html"]);
  assert.equal(r.order.length, 3);
  const values = r.order.map((f) => r.options.find((o) => o.file === f).value);
  assert.deepEqual(values, [...values].sort((a, b) => a - b));
  for (const o of r.options) {
    assert.equal(typeof o.value, "number");
    assert.deepEqual(o.widths.map((w) => w.width), [1440]);
  }
  assert.equal(r.note, COMPARE_NOTE);
  assert.equal(r.path, path.join(cwd, ".lazuli", "compare.json"));
  const text = formatCompareOptions(r);
  assert.ok(text.includes("Structure distance, low to high: "), text);
  assert.ok(text.includes(STRUCTURE_READS), text);
  assert.ok(text.indexOf("option-1-bleed.html") < text.indexOf("option-2-flat.html"), "file order first");
});

test("STRUCTURE_READS says what the distance reads and what it does not", () => {
  assert.equal(STRUCTURE_READS, "It reads layout structure only: sections (height, density, scale), section count, centering, uniform grid, text and area scale, empty space and the focal point. It does not read color, typefaces, images or texture, so it does not rank how different the options look.");
  const r = { baseline: "b.html", widths: [1440], path: "compare.json", note: COMPARE_NOTE, options: [{ file: "a.html", value: 0.4, widths: [] }], order: ["a.html"] };
  const lines = formatCompareOptions(r).split("\n");
  assert.ok(lines.indexOf(STRUCTURE_READS) > lines.findIndex((l) => l.startsWith("a.html: ")), "after the per-option lines");
});

test("a single compare says structure distance and carries STRUCTURE_READS", () => {
  const w = { width: 1440, value: 0.3, components: [{ name: "centered", a: true, b: false, diff: 1 }] };
  const text = formatCompare({ target: "t.html", baseline: "b.html", widths: [w], value: 0.3, path: "compare.json" });
  assert.ok(text.includes("Structure distance from default: 0.3"), text);
  assert.ok(text.includes(STRUCTURE_READS), text);
});

test("the text names the H1 caveat", () => {
  const r = { baseline: "b.html", widths: [1440], path: "compare.json", note: COMPARE_NOTE,
    options: [{ file: "a.html", value: 0.4, widths: [] }, { file: "b2.html", value: 0.1, widths: [] }], order: ["b2.html", "a.html"] };
  const text = formatCompareOptions(r);
  assert.ok(text.includes(H1_LINE));
  assert.ok(text.includes(COMPARE_NOTE));
  assert.ok(text.includes("Structure distance, low to high: b2.html 0.1, a.html 0.4"), text);
});

test("a folder with no html file exits 2 with a message, and a baseline inside the folder is left out", async () => {
  const cwd = await tempCwd();
  const empty = path.join(cwd, "empty");
  await fs.mkdir(empty);
  await assert.rejects(compareOptions({ folder: empty, baseline: sequence, cwd, browser: untouchable }), (err) => err.code === "COMPARE_INPUT" && err.message === `No .html option file in ${empty}.`);
  const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [bin, "compare-designs", "--options", empty, "--baseline", sequence], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("No .html option file"));
});

test("--options reads one width, 1440, by default, and takes a height", { skip: noBrowser }, async () => {
  const { cwd, folder } = await optionsFolder();
  const r = await compareOptions({ folder, baseline: sequence, cwd, height: 844, browser: await sharedBrowser() });
  assert.deepEqual(r.widths, [1440]);
  assert.equal(r.height, 844);
  assert.ok(r.options.every((o) => o.widths.length === 1 && o.widths[0].width === 1440));
  await assert.rejects(compareOptions({ folder, baseline: sequence, cwd, height: 50, browser: untouchable }), (err) => err.code === "HEIGHT_INPUT");
});

test("compare-designs --height without --options exits 2", () => {
  const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [bin, "compare-designs", flat, "--baseline", sequence, "--height", "844"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("--height goes with --options"));
});

test("no kit text says near to far", async () => {
  const { execFileSync } = await import("node:child_process");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const files = execFileSync("git", ["ls-files", "src", "bin", "skills", "docs/areas", "README.md", "templates", "rules"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const hits = [];
  for (const f of files) if (/near to far|near-to-far/i.test(await fs.readFile(path.join(root, f), "utf8"))) hits.push(f);
  assert.deepEqual(hits, []);
});
