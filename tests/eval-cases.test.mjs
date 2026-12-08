import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const runPath = path.join(root, "evals", "behavior", "run.mjs");
const cases = JSON.parse(fs.readFileSync(path.join(root, "evals", "behavior", "cases.json"), "utf8"));
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const areaNames = kit.areas.map((a) => a.area);
const ruleArea = new Map(kit.rules.map((r) => [r.id, r.area]));
const AUDIENCES = ["designer", "developer"];
const EMDASH = String.fromCharCode(0x2014);

// run.mjs calls the model when its main guard fires. Clear PATH (Path on Windows) in this process before
// any import of it, so a broken guard finds no `claude` to run and fails instead of spending tokens.
for (const k of Object.keys(process.env)) if (/^path$/i.test(k)) delete process.env[k];
const importRun = () => import(pathToFileURL(runPath).href);

test("every case has id, area, audience, prompt and look_for, ids unique", () => {
  const ids = new Set();
  for (const c of cases) {
    for (const k of ["id", "area", "audience", "prompt", "look_for"]) {
      assert.ok(typeof c[k] === "string" && c[k].trim(), `${c.id ?? "?"} lacks ${k}`);
    }
    assert.ok(areaNames.includes(c.area) || c.area === "procedures", `${c.id}: unknown area ${c.area}`);
    assert.ok(AUDIENCES.includes(c.audience), `${c.id}: audience ${c.audience}`);
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
  }
});

test("every kit area has at least 3 cases with a designer and a developer prompt", () => {
  for (const area of areaNames) {
    const own = cases.filter((c) => c.area === area);
    assert.ok(own.length >= 3, `${area} has ${own.length} cases`);
    for (const a of AUDIENCES) assert.ok(own.some((c) => c.audience === a), `${area} has no ${a} case`);
  }
});

test("the look_for of an area case names a rule id of that area that exists", () => {
  for (const c of cases.filter((x) => x.area !== "procedures")) {
    const ids = c.look_for.match(/\b[A-Z]{2}\d{1,3}\b/g) ?? [];
    assert.ok(ids.length > 0, `${c.id} names no rule id`);
    for (const id of ids) {
      assert.ok(ruleArea.has(id), `${c.id}: ${id} is not a rule`);
      assert.equal(ruleArea.get(id), c.area, `${c.id}: ${id} belongs to ${ruleArea.get(id)}`);
    }
  }
});

test("no case prompt or look_for has an em dash", () => {
  for (const c of cases) assert.ok(!(c.prompt + c.look_for).includes(EMDASH), c.id);
});

test("selectCases picks by area and by id", async () => {
  const { selectCases } = await importRun();
  assert.deepEqual(selectCases(cases), cases);
  const color = selectCases(cases, { areas: ["color"] });
  assert.ok(color.length >= 3 && color.every((c) => c.area === "color"));
  assert.deepEqual(selectCases(cases, { ids: ["palette-trust"] }).map((c) => c.id), ["palette-trust"]);
  const both = selectCases(cases, { ids: ["break-hero"], areas: ["data"] });
  assert.ok(both.some((c) => c.id === "break-hero") && both.filter((c) => c.id !== "break-hero").every((c) => c.area === "data"));
});

test("selectCases throws on an unknown area naming the known areas", async () => {
  const { selectCases } = await importRun();
  assert.throws(() => selectCases(cases, { areas: ["sound"] }), (e) => {
    assert.ok(e.message.startsWith("No case matches: sound."), e.message);
    assert.ok(e.message.includes("Known cases: ") && e.message.includes("Known areas: "), e.message);
    for (const a of areaNames) assert.ok(e.message.includes(a), a);
    return true;
  });
  assert.throws(() => selectCases(cases, { ids: ["no-such-case"] }), /No case matches: no-such-case\./);
});

test("importing run.mjs calls no model", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "lazuli-nopath-"));
  try {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^path$/i.test(k)) delete env[k];
    env.PATH = empty;
    const code = `await import(${JSON.stringify(pathToFileURL(runPath).href)});`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env, encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});
