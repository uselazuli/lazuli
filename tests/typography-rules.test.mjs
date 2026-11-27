import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const EMDASH = String.fromCharCode(0x2014);
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const rules = kit.rules.filter((r) => r.area === "typography");

test("typography loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "typography");
  assert.ok(area, "typography area");
  assert.equal(area.title, "Typography");
  assert.equal(area.order, 20);
  assert.deepEqual(area.prefixes, ["TC", "TR", "TA"]);
  assert.deepEqual(area.skills, ["lazuli-typography-choose-and-pair", "lazuli-typography-screen-review"]);
  assert.ok(rules.length >= 10, `${rules.length} rules`);
  for (const r of rules) {
    assert.ok(["TC", "TR", "TA"].includes(r.id.slice(0, 2)), r.id);
    assert.ok(r.name.trim() && r.when_to_break.trim() && r.break_effect.trim(), r.id);
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === "string") assert.ok(!v.includes(EMDASH), `${r.id}.${k} has an em dash`);
    }
  }
  const skillOf = { TC: "lazuli-typography-choose-and-pair", TR: "lazuli-typography-screen-review", TA: "lazuli-typography-screen-review" };
  const momentOf = { TC: "create", TR: "review", TA: "adapt" };
  for (const r of rules) {
    assert.equal(r.skill, skillOf[r.id.slice(0, 2)], r.id);
    assert.equal(r.moment, momentOf[r.id.slice(0, 2)], r.id);
  }
});

test("every numeric threshold is a typography hypothesis", async () => {
  const text = await readFile(fileURLToPath(new URL("../rules/typography/HYPOTHESES.md", import.meta.url)), "utf8");
  const map = parseHypotheses(text);
  const withThreshold = rules.filter((r) => r.threshold !== undefined);
  assert.ok(withThreshold.length >= 5);
  for (const r of withThreshold) {
    assert.equal(r.status, "hypothesis", r.id);
    const ids = [r.hypothesis].flat();
    assert.ok(ids.length > 0 && ids.every((id) => map.has(id)), `${r.id} hypothesis ids`);
  }
  for (const id of map.keys()) {
    assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  }
});

test("every type measure id has a rule, and thresholds only where the measurer needs them", () => {
  const ids = ["type.families", "type.fallback", "type.line-length", "type.body-size", "type.line-height", "type.scale", "type.hierarchy", "type.heading-rag"];
  const needs = new Set(["type.families", "type.line-length", "type.body-size", "type.line-height", "type.scale"]);
  for (const id of ids) {
    const used = rules.filter((r) => r.measure === id);
    assert.ok(used.length >= 1, `${id} has no rule`);
    if (needs.has(id)) assert.ok(used.every((r) => r.threshold !== undefined), `${id} needs a threshold`);
  }
});

test("typography numbers match the opened sources", () => {
  const by = new Map(rules.map((r) => [r.measure, r]));
  assert.deepEqual(by.get("type.line-length").threshold, { minChars: 45, maxChars: 90, minLines: 3 });
  assert.deepEqual(by.get("type.body-size").threshold, { minPx: 15, maxPx: 25 });
  assert.deepEqual(by.get("type.line-height").threshold, { minRatio: 1.2, maxRatio: 1.5 });
});

test("TR1 and H1 say a block under minLines times minChars is a caption, not running text", async () => {
  const text = await readFile(fileURLToPath(new URL("../rules/typography/HYPOTHESES.md", import.meta.url)), "utf8");
  const h1 = parseHypotheses(text).get("H1");
  assert.ok(h1.limit.includes("A block with fewer characters in all than minLines times minChars (135) is a caption, not running text, and is not judged."), h1.limit);
  const tr1 = rules.find((r) => r.id === "TR1");
  assert.ok(tr1.test.includes("fewer characters in all than minLines times minChars"), tr1.test);
});
