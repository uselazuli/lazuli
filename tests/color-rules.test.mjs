import { test } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRules } from "../src/rules/load.mjs";

const EMDASH = String.fromCharCode(0x2014);

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "../rules/color");

const range = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const EXPECTED = [...range("PA", 11), ...range("RV", 9), ...range("CX", 8), ...range("ES", 8)];
const SKILLS = {
  PA: "lazuli-color-palette-by-intent",
  RV: "lazuli-color-screen-review",
  CX: "lazuli-color-context-and-culture",
  ES: "lazuli-color-states-and-signals",
};
const MOMENTS = { PA: "create", RV: "review", CX: "adapt", ES: "signal" };

test("color rules load and are complete", async () => {
  const rules = await loadRules(dir);
  assert.equal(rules.length, 36);
  const ids = rules.map((r) => r.id).sort();
  assert.deepEqual(ids, [...EXPECTED].sort());

  for (const r of rules) {
    assert.equal(r.area, "color", r.id);
    assert.equal(r.skill, SKILLS[r.id.slice(0, 2)], r.id);
    assert.equal(r.moment, MOMENTS[r.id.slice(0, 2)], r.id);
    assert.ok(r.when_to_break.trim(), `${r.id} when_to_break`);
    assert.ok(r.break_effect.trim(), `${r.id} break_effect`);
    for (const [key, value] of Object.entries(r)) {
      if (typeof value === "string") {
        assert.ok(!value.includes(EMDASH), `${r.id}.${key} has an em dash`);
      }
    }
    if (r.threshold !== undefined) {
      assert.ok(r.origin === "norm" || r.status === "hypothesis", `${r.id} threshold needs norm or hypothesis`);
    }
  }
});

test("measured rules carry the agreed measure and link", async () => {
  const byId = new Map((await loadRules(dir)).map((r) => [r.id, r]));
  const contrast = { normal: 4.5, large: 3 };
  assert.equal(byId.get("RV2").measure, "color.contrast");
  assert.deepEqual(byId.get("RV2").threshold, contrast);
  assert.equal(byId.get("RV2").origin, "norm");
  assert.equal(byId.get("RV3").measure, "color.text-chroma");
  assert.equal(byId.get("RV3").status, "hypothesis");
  assert.equal(byId.get("RV3").hypothesis, "H10");
  assert.equal(byId.get("PA4").measure, "color.area");
  assert.deepEqual(byId.get("PA4").hypothesis, ["H1", "H2"]);
  assert.deepEqual(byId.get("PA4").threshold, { minSaturation: 60, minLightness: 25, maxLightness: 75, maxPct: 25 });
  assert.deepEqual(byId.get("RV3").threshold, { maxChromaticPct: 10 });
  for (const id of ["PA11", "RV9"]) {
    assert.equal(byId.get(id).measure, "weight.order", id);
    assert.equal(byId.get(id).hypothesis, "H9", id);
    assert.equal(byId.get(id).status, "hypothesis", id);
  }
  // ES4 is about a state signal standing out; the page-level weight order does not describe it.
  assert.equal(byId.get("ES4").measure, undefined);
  assert.equal(byId.get("ES5").measure, "color.contrast");
});

test("every color.contrast rule carries normal and large thresholds", async () => {
  const rules = (await loadRules(dir)).filter((r) => r.measure === "color.contrast");
  assert.ok(rules.length >= 2);
  for (const r of rules) {
    assert.equal(typeof r.threshold?.normal, "number", `${r.id} normal`);
    assert.equal(typeof r.threshold?.large, "number", `${r.id} large`);
  }
  assert.deepEqual(
    (await loadRules(dir)).find((r) => r.id === "ES5").threshold,
    {
      normal: 4.5,
      large: 3,
      minHue: 40,
      maxHue: 70,
      minSaturation: 40,
      roles: ["alert", "status"],
      marks: ["warn", "warning", "alert", "caution", "aviso", "atencao", "cuidado"],
    },
  );
  assert.deepEqual((await loadRules(dir)).find((r) => r.id === "ES5").hypothesis_keys, ["minHue", "maxHue", "minSaturation", "marks"]);
});
