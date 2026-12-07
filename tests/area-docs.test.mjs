import { test } from "node:test";
import assert from "node:assert/strict";
import { access, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { privateStrings, privateHits, PRIVATE_SKIP } from "./helpers/private.mjs";
import { mdText, mdCell, renderAreaPage, renderReadmeAreas, writeAreaDocs } from "../scripts/gen-area-docs.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const read = async (...p) => (await readFile(join(root, ...p), "utf8")).replace(/\r\n/g, "\n");
const page = (area) => read("docs", "areas", `${area}.md`);

// The part of a page from one rule heading to the next heading.
function ruleBlock(text, id) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`#### ${id} `));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("#"));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

test("every kit area has a notes file and a page", async () => {
  assert.equal(kit.areas.length, 9);
  for (const { area } of kit.areas) {
    await access(join(root, "docs", "areas", "notes", `${area}.md`));
    await access(join(root, "docs", "areas", `${area}.md`));
  }
  await access(join(root, "docs", "areas", "README.md"));
});

test("docs are in sync with rule data", async () => {
  const { stale, missingNotes } = await writeAreaDocs({ root, check: true });
  assert.deepEqual(missingNotes, []);
  assert.deepEqual(stale, []);
});

test("a page lists every rule of its area once", async () => {
  for (const { area } of kit.areas) {
    const text = await page(area);
    const headings = text.split("\n").filter((l) => l.startsWith("#### "));
    const own = kit.rules.filter((r) => r.area === area);
    assert.equal(headings.length, own.length, area);
    for (const r of own) assert.equal(headings.filter((h) => h.startsWith(`#### ${r.id} `)).length, 1, r.id);
  }
});

test("a page shows every field of each rule, works and excess when present", async () => {
  for (const { area } of kit.areas) {
    const text = await page(area);
    for (const r of kit.rules.filter((x) => x.area === area)) {
      const block = ruleBlock(text, r.id);
      assert.ok(block, r.id);
      assert.ok(block.includes(mdText(r.rule)), `${r.id} rule`);
      const fields = [["Why", r.why], ["Source", r.source], ["When to break", r.when_to_break], ["Effect of the break", r.break_effect], ["Test", r.test], ["Example", r.example], ["Counterexample", r.counterexample], ["Works when", r.works_when], ["Excess when", r.excess_when]];
      for (const [label, value] of fields) {
        if (value === undefined) assert.ok(!block.includes(`- ${label}:`), `${r.id} ${label}`);
        else assert.ok(block.includes(`- ${label}: ${mdText(value)}`), `${r.id} ${label}`);
      }
      assert.ok(block.includes("- Origin: "), `${r.id} Origin`);
      assert.ok(block.includes("- Checked by: "), `${r.id} Checked by`);
    }
  }
});

test("Origin reads Hypothesis with the ids for a rule with status hypothesis", async () => {
  const r = kit.rules.find((x) => x.status === "hypothesis" && x.origin === "source");
  assert.ok(r, "a source rule with status hypothesis");
  const ids = Array.isArray(r.hypothesis) ? r.hypothesis : [r.hypothesis];
  assert.ok(ruleBlock(await page(r.area), r.id).includes(`- Origin: Hypothesis ${ids.join(", ")}`), r.id);
  const norm = kit.rules.find((x) => x.origin === "norm" && x.status !== "hypothesis");
  assert.ok(ruleBlock(await page(norm.area), norm.id).includes("- Origin: Norm"), norm.id);
});

test("a norm with hypothesis ids names them, and their threshold part is never the norm's cutoff (ES5)", async () => {
  const block = ruleBlock(await page("color"), "ES5");
  assert.ok(block.includes("- Origin: Norm, with hypothesis H21"), block);
  const line = block.split("\n").find((l) => l.startsWith("- Checked by: "));
  assert.equal(line, "- Checked by: check-design, `color.contrast`, cutoff `normal 4.5, large 3`, hypothesis H21 `minHue 40, maxHue 70, minSaturation 40`, list `roles`: alert, status, list `marks`: warn, warning, alert, caution, aviso, atencao, cuidado");
  const cutoff = line.match(/cutoff `([^`]*)`/)[1];
  for (const k of ["minHue", "maxHue", "minSaturation"]) assert.ok(!cutoff.includes(k), k);
});

test("a norm with hypothesis ids and a threshold must split it with hypothesis_keys", () => {
  const args = sampleArgs([sample({ origin: "norm", measure: "color.contrast", threshold: { normal: 4.5, minHue: 40 }, hypothesis: "H1" })]);
  assert.throws(() => renderAreaPage(args), /PA1: .*hypothesis_keys/);
});

test("Checked by names the measure and cutoff of a measured rule", async () => {
  const numeric = (t) => typeof t === "number" || Object.values(t).every((v) => typeof v === "number");
  const r = kit.rules.find((x) => x.measure && x.threshold !== undefined && numeric(x.threshold));
  assert.ok(r, "a measured rule with a numeric threshold");
  const cutoff = typeof r.threshold === "number" ? `${r.threshold}` : Object.entries(r.threshold).map(([k, v]) => `${k} ${v}`).join(", ");
  assert.ok(ruleBlock(await page(r.area), r.id).includes(`- Checked by: check-design, \`${r.measure}\`, cutoff \`${cutoff}\``), r.id);
  const judged = kit.rules.find((x) => !x.measure);
  assert.ok(ruleBlock(await page(judged.area), judged.id).includes("- Checked by: your agent or a reviewer"), judged.id);
});

test("a phrase list threshold renders as a list, never as a cutoff (CR1)", async () => {
  const r = kit.rules.find((x) => x.id === "CR1");
  const line = ruleBlock(await page("content"), "CR1").split("\n").find((l) => l.startsWith("- Checked by: "));
  assert.equal(line, `- Checked by: check-design, \`${r.measure}\`, list \`phrases\`: ${r.threshold.phrases.join(", ")}`);
  assert.ok(!line.includes("cutoff"), line);
});

test("mdText escapes a tag outside backticks and keeps it inside", () => {
  assert.equal(mdText("<img src=x>"), "&lt;img src=x&gt;");
  assert.equal(mdText("`<img>`"), "`<img>`");
  assert.equal(mdText("a <b> and `<c>`"), "a &lt;b&gt; and `<c>`");
});

test("mdCell escapes pipes", () => {
  assert.equal(mdCell("a | b"), "a \\| b");
  assert.equal(mdCell("x\ny | <z>"), "x y \\| &lt;z&gt;");
});

const sample = (over = {}) => ({
  id: "PA1", name: "Sample rule", area: "color", moment: "create", skill: "lazuli-color-palette-by-intent",
  rule: "First line\nsecond line", why: "w", origin: "source", source: "s", when_to_break: "b", break_effect: "e",
  test: "t", example: "x", counterexample: "c", ...over,
});
const sampleArgs = (rules) => ({
  area: { area: "color", title: "Color", summary: "Sum." },
  rules,
  hypotheses: new Map(),
  skills: [{ name: "lazuli-color-palette-by-intent", description: "Use when." }],
  notes: "How it runs.",
});

test("a folded rule renders on one line", () => {
  const text = renderAreaPage(sampleArgs([sample()]));
  assert.ok(text.split("\n").includes("First line second line"), text);
  assert.ok(!text.includes("\r"));
});

test("two renders are identical", async () => {
  const a = renderAreaPage(sampleArgs([sample(), sample({ id: "RV1", moment: "review" })]));
  const b = renderAreaPage(sampleArgs([sample(), sample({ id: "RV1", moment: "review" })]));
  assert.equal(a, b);
  const first = await writeAreaDocs({ root, check: true });
  const second = await writeAreaDocs({ root, check: true });
  assert.deepEqual(first, second);
});

test("CRLF on disk still counts as in sync", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lz-areadocs-"));
  try {
    for (const p of ["rules", "skills", "docs/areas", "README.md"]) await cp(join(root, p), join(dir, p), { recursive: true });
    const files = ["README.md", "docs/areas/README.md", ...kit.areas.flatMap(({ area }) => [`docs/areas/${area}.md`, `docs/areas/notes/${area}.md`])];
    for (const f of files) {
      const text = (await readFile(join(dir, f), "utf8")).replace(/\r\n/g, "\n");
      await writeFile(join(dir, f), text.replace(/\n/g, "\r\n"));
    }
    const { stale, missingNotes } = await writeAreaDocs({ root: dir, check: true });
    assert.deepEqual(missingNotes, []);
    assert.deepEqual(stale, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a missing notes file is reported", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lz-areadocs-"));
  try {
    for (const p of ["rules", "skills", "docs/areas", "README.md"]) await cp(join(root, p), join(dir, p), { recursive: true });
    await rm(join(dir, "docs", "areas", "notes", "color.md"));
    const { missingNotes } = await writeAreaDocs({ root: dir, check: true });
    assert.deepEqual(missingNotes, ["docs/areas/notes/color.md"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the README has one Areas block and no per-area section", async () => {
  const text = await read("README.md");
  assert.equal(text.split("\n").filter((l) => l === "## Areas").length, 1);
  assert.equal(text.split("<!-- areas:start -->").length, 2);
  assert.equal(text.split("<!-- areas:end -->").length, 2);
  for (const { title } of kit.areas) assert.ok(!text.split("\n").includes(`## ${title}`), title);
});

test("the README areas block lists every area", async () => {
  const text = await read("README.md");
  const block = text.slice(text.indexOf("<!-- areas:start -->") + "<!-- areas:start -->".length, text.indexOf("<!-- areas:end -->"));
  assert.equal(block.trim(), renderReadmeAreas(kit.areas).trim());
  for (const { area } of kit.areas) assert.ok(block.includes(`(docs/areas/${area}.md)`), area);
});

test("the index lists every area in order", async () => {
  const text = await read("docs", "areas", "README.md");
  const rows = text.split("\n").filter((l) => /^\| \[/.test(l));
  assert.deepEqual(rows.map((l) => l.match(/\]\(([a-z-]+)\.md\)/)[1]), kit.areas.map((a) => a.area));
});

test("area docs carry no date and name no private string", async (t) => {
  const texts = [await read("docs", "areas", "README.md")];
  for (const { area } of kit.areas) texts.push(await page(area));
  for (const text of texts) assert.ok(!/\b20\d\d-\d\d-\d\d\b/.test(text.split("## How it runs")[0]), "a date in a generated part");
  await t.test("no private string", async (st) => {
    const strings = await privateStrings();
    if (strings.length === 0) return st.skip(PRIVATE_SKIP);
    for (const { area } of kit.areas) texts.push(await read("docs", "areas", "notes", `${area}.md`));
    for (const text of texts) assert.deepEqual(privateHits(text, strings), []);
  });
});
