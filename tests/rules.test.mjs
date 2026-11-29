import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { validateRule, validateArea } from "../src/rules/schema.mjs";
import { loadRules } from "../src/rules/load.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const okDir = join(here, "fixtures/rules/ok");

const base = () => ({
  id: "CO1",
  name: "Short name",
  area: "color",
  moment: "review",
  skill: "color-basics",
  rule: "r",
  why: "w",
  origin: "source",
  source: "s",
  when_to_break: "b",
  break_effect: "e",
  test: "t",
  example: "x",
  counterexample: "c",
});

async function fixtureRule() {
  const { readFile } = await import("node:fs/promises");
  return YAML.parse(await readFile(join(okDir, "basic.yaml"), "utf8"));
}

test("valid rule passes", async () => {
  const res = validateRule(await fixtureRule());
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
});

test("missing when_to_break fails", () => {
  const r = base();
  delete r.when_to_break;
  const res = validateRule(r);
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("when_to_break is required"));
});

test("threshold without norm or hypothesis fails", () => {
  const res = validateRule({ ...base(), origin: "source", threshold: 0.15 });
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("threshold needs origin norm or project, or status hypothesis"));
});

test("threshold with origin norm passes", () => {
  assert.equal(validateRule({ ...base(), origin: "norm", threshold: 0.15 }).ok, true);
});

test("threshold with status hypothesis passes", () => {
  const r = { ...base(), threshold: { min: 3 }, status: "hypothesis", hypothesis: "H1" };
  assert.equal(validateRule(r).ok, true);
});

test("hypothesis status needs hypothesis id", () => {
  const res = validateRule({ ...base(), status: "hypothesis" });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("hypothesis")));
});

test("moment check (norm checks such as accessibility) is accepted", () => {
  assert.ok(validateRule({ ...base(), moment: "check" }).ok);
});

test("bad moment fails", () => {
  const res = validateRule({ ...base(), moment: "later" });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("moment")));
});

test("bad id fails", () => {
  const res = validateRule({ ...base(), id: "co1" });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("id")));
});

test("pattern errors show the regex with its backslashes", () => {
  const bs = String.fromCharCode(92);
  const id = validateRule({ ...base(), id: "co1" }).errors.find((e) => e.startsWith("id must match"));
  assert.equal(id, `id must match /^[A-Z]{2}${bs}d{1,3}$/`);
  const h = validateRule({ ...base(), hypothesis: "X1" }).errors.find((e) => e.startsWith("hypothesis must match"));
  assert.equal(h, `hypothesis must match /^H${bs}d{1,3}$/`);
});

test("hypothesis accepts one id or a non-empty array of ids", () => {
  assert.ok(validateRule({ ...base(), hypothesis: "H12" }).ok);
  assert.ok(validateRule({ ...base(), hypothesis: ["H1", "H100"] }).ok);
  assert.ok(!validateRule({ ...base(), hypothesis: [] }).ok);
  assert.ok(!validateRule({ ...base(), hypothesis: ["H1", "X2"] }).ok);
  assert.ok(!validateRule({ ...base(), hypothesis: "H1000" }).ok);
});

test("a UTF-8 BOM at the start of a rules file is ignored", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-bom-"));
  await writeFile(join(dir, "a.yaml"), String.fromCharCode(0xfeff) + YAML.stringify([base()]), "utf8");
  const rules = await loadRules(dir);
  assert.equal(rules[0].id, "CO1");
});

test("bad measure and non-object fail", () => {
  assert.equal(validateRule({ ...base(), measure: "color.nope" }).ok, false);
  assert.equal(validateRule(null).ok, false);
});

async function tmp() {
  return mkdtemp(join(tmpdir(), "lazuli-rules-"));
}

test("loadRules reads arrays and single rules recursively", async () => {
  const dir = await tmp();
  await mkdir(join(dir, "sub/deep"), { recursive: true });
  await writeFile(join(dir, "a.yaml"), YAML.stringify(base()));
  await writeFile(
    join(dir, "sub/deep/b.yaml"),
    YAML.stringify([{ ...base(), id: "CO2" }, { ...base(), id: "CO3" }]),
  );
  const rules = await loadRules(dir);
  assert.deepEqual(rules.map((r) => r.id).sort(), ["CO1", "CO2", "CO3"]);
});

test("loadRules rejects duplicate ids", async () => {
  const dir = await tmp();
  await writeFile(join(dir, "a.yaml"), YAML.stringify(base()));
  await writeFile(join(dir, "b.yaml"), YAML.stringify(base()));
  await assert.rejects(loadRules(dir), (e) => e instanceof Error && e.message.includes("CO1"));
});

test("loadRules rejects invalid rule naming file and error", async () => {
  const dir = await tmp();
  const r = base();
  delete r.when_to_break;
  await writeFile(join(dir, "bad.yaml"), YAML.stringify(r));
  await assert.rejects(
    loadRules(dir),
    (e) => e.message.includes("bad.yaml") && e.message.includes("when_to_break is required"),
  );
});

test("loadRules accepts BOM and CRLF", async () => {
  const dir = await tmp();
  const text = "\uFEFF" + YAML.stringify(base()).replace(/\n/g, "\r\n");
  await writeFile(join(dir, "bom.yaml"), text);
  const rules = await loadRules(dir);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].id, "CO1");
});

test("bad fixture fails validation", async () => {
  await assert.rejects(loadRules(join(here, "fixtures/rules/bad")), /when_to_break is required/);
});

test("name is required", () => {
  const r = base();
  delete r.name;
  const res = validateRule(r);
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("name is required"));
});

test("name over 60 characters fails", () => {
  const res = validateRule({ ...base(), name: "x".repeat(61) });
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("name must be at most 60 characters"));
});

test("whitespace-only text fails", () => {
  const res = validateRule({ ...base(), why: "   " });
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("why must be a non-empty string"));
});

test("works_when and excess_when must be non-empty text when present", () => {
  assert.equal(validateRule({ ...base(), works_when: "w", excess_when: "x" }).ok, true);
  for (const key of ["works_when", "excess_when"]) {
    for (const bad of ["", "  ", 3, null]) {
      const res = validateRule({ ...base(), [key]: bad });
      assert.equal(res.ok, false, `${key}=${JSON.stringify(bad)}`);
      assert.ok(res.errors.includes(`${key} must be a non-empty string`), res.errors.join("; "));
    }
  }
});

test("hypothesis_keys names threshold keys of a rule with hypothesis ids", () => {
  const norm = { ...base(), origin: "norm", measure: "color.contrast", threshold: { normal: 4.5, minHue: 40 }, hypothesis: "H1" };
  assert.equal(validateRule({ ...norm, hypothesis_keys: ["minHue"] }).ok, true);
  for (const [bad, msg] of [
    [{ ...norm, hypothesis_keys: [] }, "hypothesis_keys must be a non-empty list of threshold keys"],
    [{ ...norm, hypothesis_keys: ["maxHue"] }, "hypothesis_keys must be a non-empty list of threshold keys"],
    [{ ...norm, threshold: 3, hypothesis_keys: ["minHue"] }, "hypothesis_keys must be a non-empty list of threshold keys"],
    [{ ...norm, hypothesis: undefined, hypothesis_keys: ["minHue"] }, "hypothesis_keys needs a hypothesis id"],
  ]) {
    const res = validateRule(bad);
    assert.equal(res.ok, false, JSON.stringify(bad.hypothesis_keys));
    assert.ok(res.errors.includes(msg), res.errors.join("; "));
  }
});

const areaOk = () => ({
  area: "color",
  title: "Color",
  summary: "One sentence.",
  order: 10,
  prefixes: ["PA", "RV"],
  skills: [],
});

test("validateArea accepts the color manifest", async () => {
  const { readFile } = await import("node:fs/promises");
  const manifest = YAML.parse(await readFile(join(here, "../rules/color/_area.yaml"), "utf8"));
  const res = validateArea(manifest, "color");
  assert.deepEqual(res.errors, []);
  assert.equal(res.ok, true);
});

test("validateArea rejects prefix X1", () => {
  const res = validateArea({ ...areaOk(), prefixes: ["X1"] }, "color");
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("prefixes")));
});

test("validateArea rejects area different from folder", () => {
  const res = validateArea(areaOk(), "typography");
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes("area must equal the folder name typography"));
});

test("validateArea rejects missing order", () => {
  const m = areaOk();
  delete m.order;
  const res = validateArea(m, "color");
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("order")));
});

test("loadRules reads .yml files", async () => {
  const dir = await tmp();
  await writeFile(join(dir, "x.yml"), YAML.stringify(base()));
  const rules = await loadRules(dir);
  assert.equal(rules.length, 1);
});

test("loadRules skips _area.yaml", async () => {
  const dir = await tmp();
  await writeFile(join(dir, "a.yaml"), YAML.stringify(base()));
  await writeFile(join(dir, "_area.yaml"), YAML.stringify(areaOk()));
  const rules = await loadRules(dir);
  assert.equal(rules.length, 1);
});

test("a measure needs a threshold unless its measurer needs none", () => {
  const res = validateRule({ ...base(), origin: "norm", measure: "color.contrast" });
  assert.ok(res.errors.includes("measure color.contrast needs a threshold"));
  assert.ok(validateRule({ ...base(), origin: "norm", measure: "color.contrast", threshold: { normal: 4.5, large: 3 } }).ok);
  const w = validateRule({ ...base(), status: "hypothesis", hypothesis: "H9", measure: "weight.order" });
  assert.ok(!w.errors.some((e) => e.includes("needs a threshold")));
});

test("origin project accepts a threshold", () => {
  assert.equal(validateRule({ ...base(), origin: "project", threshold: 0.15 }).ok, true);
});

test("ids accept three digits", () => {
  assert.equal(validateRule({ ...base(), id: "LR100" }).ok, true);
  assert.equal(validateRule({ ...base(), id: "LR1000" }).ok, false);
});

const learned = (threshold) => ({ ...base(), id: "LR1", area: "project", origin: "project", measure: "style.value", threshold });

test("a style.value threshold needs selector, property and a limit", () => {
  const ok = validateRule(learned({ selector: "p", property: "color", forbid: ["#000000"] }));
  assert.equal(ok.ok, true, ok.errors.join("; "));
  assert.equal(validateRule(learned({ selector: "p", property: "font-size", min: 16 })).ok, true);
  assert.equal(validateRule(learned({ selector: "p", property: "font-size", max: 20 })).ok, true);
  const bad = [
    [{ property: "color", forbid: ["x"] }, "threshold.selector must be text"],
    [{ selector: "p", forbid: ["x"] }, "threshold.property must be text"],
    [{ selector: "p", property: "color" }, "threshold needs forbid (a list of text), min or max (a number)"],
    [{ selector: "p", property: "color", forbid: "x" }, "threshold.forbid must be a list of text"],
    [{ selector: "p", property: "color", forbid: [3] }, "threshold.forbid must be a list of text"],
    [{ selector: "p", property: "color", min: "16" }, "threshold.min must be a number"],
    [{ selector: "p", property: "color", max: Infinity }, "threshold.max must be a number"],
    [16, "threshold must be an object for style.value"],
  ];
  for (const [t, msg] of bad) {
    const res = validateRule(learned(t));
    assert.equal(res.ok, false, JSON.stringify(t));
    assert.ok(res.errors.includes(msg), `${JSON.stringify(t)}: ${res.errors.join("; ")}`);
  }
});

test("declared_by must be a list of rule ids", () => {
  assert.equal(validateRule({ ...base(), declared_by: ["UC9"] }).ok, true);
  for (const bad of ["UC9", [], ["uc 9"], [1]]) {
    const res = validateRule({ ...base(), declared_by: bad });
    assert.equal(res.ok, false, JSON.stringify(bad));
    assert.ok(res.errors.includes("declared_by must be a non-empty list of rule ids"), res.errors.join("; "));
  }
});

test("a declared_by id that is not a create rule fails the schema", async () => {
  const { loadKit } = await import("../src/rules/load.mjs");
  const dir = await tmp();
  await mkdir(join(dir, "alpha"));
  await writeFile(join(dir, "alpha", "_area.yaml"), "area: alpha\ntitle: Alpha\nsummary: Fixture.\norder: 10\nprefixes: [AA]\nskills: []\n");
  const rule = (id, moment, extra = {}) => ({ ...base(), id, area: "alpha", moment, ...extra });
  await writeFile(join(dir, "alpha", "rules.yaml"), YAML.stringify([rule("AA1", "review", { declared_by: ["AA2", "AA9"] }), rule("AA2", "review"), rule("AA3", "create")]));
  await assert.rejects(loadKit({ dirs: [dir] }), (e) => {
    assert.match(e.message, /AA1: declared_by AA2 is not a create rule/);
    assert.match(e.message, /AA1: declared_by AA9 is not a rule of the kit/);
    return true;
  });
  await writeFile(join(dir, "alpha", "rules.yaml"), YAML.stringify([rule("AA1", "review", { declared_by: ["AA3"] }), rule("AA3", "create")]));
  const kit = await loadKit({ dirs: [dir] });
  assert.deepEqual(kit.rules.find((r) => r.id === "AA1").declared_by, ["AA3"]);
});
