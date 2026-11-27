import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sameTarget, matchGoals, applyBreaks, targetKey } from "../src/project/match.mjs";

async function tempSite() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-match-"));
  await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
  return cwd;
}

test("sameTarget matches relative, absolute and file URL forms", async () => {
  const cwd = await tempSite();
  try {
    const abs = path.join(cwd, "index.html");
    const forms = ["./index.html", "index.html", abs, pathToFileURL(abs).href];
    for (const a of forms) {
      for (const b of forms) {
        assert.equal(sameTarget(a, b, cwd), true, `${a} vs ${b}`);
      }
    }
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("sameTarget matches a Windows drive path with either slash and an encoded file URL", () => {
  assert.equal(sameTarget(String.raw`C:\My Site\a.html`, "file:///C:/My%20Site/a.html", "."), true);
  assert.equal(sameTarget("C:/My Site/a.html", "file:///C:/My%20Site/a.html", "."), true);
});

test("sameTarget ignores a trailing slash and hash", () => {
  assert.equal(sameTarget("https://x.com", "https://x.com/#top", "."), true);
  assert.equal(sameTarget("https://x.com/a/", "https://x.com/a", "."), true);
  assert.equal(sameTarget("HTTPS://X.com/a", "https://x.com/a", "."), true);
  assert.equal(sameTarget("x.com/a/", "https://x.com/a", "."), true);
});

test("different pages do not match", () => {
  assert.equal(sameTarget("https://x.com/a", "https://x.com/b", "."), false);
  assert.equal(sameTarget("https://x.com/?p=1", "https://x.com/?p=2", "."), false);
  assert.equal(sameTarget("https://x.com/a", "https://y.com/a", "."), false);
});

test("matchGoals returns only goals whose Target is this page", () => {
  const md = {
    goals: [
      { piece: "Home", target: "https://x.com/" },
      { piece: "Pricing", target: "https://x.com/pricing" },
      { piece: "Loose", target: null },
    ],
  };
  assert.deepEqual(matchGoals(md, "https://x.com", ".").map((g) => g.piece), ["Home"]);
  assert.deepEqual(matchGoals(null, "https://x.com", "."), []);
});

const goal = { piece: "Home", target: "https://x.com/" };
const brk = (over = {}) => ({ rule: "PA4", piece: "home", effect: "The blue carries the brand.", check: "Ask three people.", status: "kept", ...over });
const hint = { ruleId: "PA4", area: "color", level: "hint", width: 1440, message: "Large saturated area.", evidence: ["#2a46ae 40%"] };
const rules = [
  { id: "PA4", origin: "source", measure: "color.x" },
  { id: "PA11", origin: "source", measure: "color.y" },
  { id: "RV2", origin: "norm", measure: "color.z" },
];

test("a kept break turns a hint into a break finding", () => {
  const { findings, applied } = applyBreaks([hint], [brk()], [goal], rules);
  assert.equal(findings[0].level, "break");
  assert.equal(findings[0].message, "Declared break (kept): The blue carries the brand. Check: Ask three people.");
  assert.deepEqual(findings[0].evidence, ["Large saturated area.", "#2a46ae 40%"]);
  assert.equal(applied.length, 1);
  assert.equal(hint.level, "hint");
});

test("empty effect or check parts are skipped in the break message", () => {
  const { findings } = applyBreaks([hint], [brk({ effect: "", check: "" })], [goal], rules);
  assert.equal(findings[0].message, "Declared break (kept):");
  const { findings: f2 } = applyBreaks([hint], [brk({ check: "" })], [goal], rules);
  assert.equal(f2[0].message, "Declared break (kept): The blue carries the brand.");
});

test("a trying break applies too", () => {
  const { findings } = applyBreaks([hint], [brk({ status: "trying" })], [goal], rules);
  assert.equal(findings[0].level, "break");
  assert.match(findings[0].message, /^Declared break \(trying\):/);
});

test("a break on a norm never waives it", () => {
  const fail = { ruleId: "RV2", area: "color", level: "fail", width: 1440, message: "Contrast.", evidence: ["a"] };
  const { findings, applied } = applyBreaks([fail], [brk({ rule: "RV2" })], [goal], rules);
  assert.equal(findings[0].level, "fail");
  assert.equal(findings[0].message, "Contrast.");
  assert.deepEqual(findings[0].evidence, ["a", "A declared break on home does not waive a norm, so this stays a fail and the break was not applied."]);
  assert.equal(applied.length, 0);
});

test("a reverted break, one without status, or one for another piece is ignored", () => {
  for (const b of [brk({ status: "reverted" }), brk({ status: null }), brk({ piece: "Pricing" })]) {
    const { findings, applied } = applyBreaks([hint], [b], [goal], rules);
    assert.equal(findings[0].level, "hint");
    assert.equal(applied.length, 0);
  }
});

test("a break does not touch pass findings or other rules", () => {
  const pass = { ...hint, level: "pass", message: "ok", evidence: [] };
  const other = { ...hint, ruleId: "PA11" };
  const { findings } = applyBreaks([pass, other], [brk()], [goal], rules);
  assert.deepEqual(findings.map((f) => f.level), ["pass", "hint"]);
});

test("with no matched goal no break applies", () => {
  const { findings } = applyBreaks([hint], [brk()], [], rules);
  assert.equal(findings[0].level, "hint");
});

const known = new Set(["PA4", "PA11", "RV2"]);
const run = (findings, breaks, goals = [goal]) => applyBreaks(findings, breaks, goals, rules, known);

test("a typo rule id is listed as unknown", () => {
  const { unapplied } = run([hint], [brk({ rule: "PA44" })]);
  assert.deepEqual(unapplied, [{ rule: "PA44", piece: "home", reason: "unknown rule id" }]);
  // unknown wins even when the piece is not a goal of this page
  assert.deepEqual(run([hint], [brk({ rule: "PA44", piece: "Pricing" })]).unapplied.map((u) => u.reason), ["unknown rule id"]);
});

test("a reverted break on a goal of this page is listed", () => {
  assert.deepEqual(run([hint], [brk({ status: "reverted" })]).unapplied, [{ rule: "PA4", piece: "home", reason: "status is reverted" }]);
  assert.deepEqual(run([hint], [brk({ status: null })]).unapplied.map((u) => u.reason), ["no status"]);
});

test("a break on a norm is listed with its reason", () => {
  const fail = { ruleId: "RV2", area: "color", level: "fail", width: 1440, message: "Contrast.", evidence: [] };
  assert.deepEqual(run([fail], [brk({ rule: "RV2" })]).unapplied, [{ rule: "RV2", piece: "home", reason: "a norm is never waived" }]);
  assert.deepEqual(run([], [brk({ rule: "RV2" })]).unapplied.map((u) => u.reason), ["a norm is never waived"]);
});

test("a break with no matching finding is listed", () => {
  const pass = { ...hint, level: "pass", message: "ok", evidence: [] };
  assert.deepEqual(run([pass], [brk()]).unapplied, [{ rule: "PA4", piece: "home", reason: "no fail or hint for this rule on this page" }]);
  assert.deepEqual(run([hint], [brk({ rule: "PA11" })]).unapplied.map((u) => u.reason), ["no fail or hint for this rule on this page"]);
});

test("a break for another page is not listed, nor is an applied one", () => {
  assert.deepEqual(run([hint], [brk({ piece: "Pricing" })]).unapplied, []);
  assert.deepEqual(run([hint], [brk()]).unapplied, []);
  assert.deepEqual(run([hint], [brk({ status: "reverted", piece: "Pricing" })]).unapplied, []);
});

test("without knownIds nothing is called unknown", () => {
  assert.deepEqual(applyBreaks([hint], [brk({ rule: "PA44" })], [goal], rules).unapplied.map((u) => u.reason), ["no fail or hint for this rule on this page"]);
});

test("targetKey is one key for relative, absolute and file URL forms", async () => {
  const cwd = await tempSite();
  try {
    const abs = path.join(cwd, "index.html");
    const keys = ["./index.html", "index.html", abs, pathToFileURL(abs).href].map((t) => targetKey(t, cwd));
    assert.equal(new Set(keys).size, 1);
    assert.match(keys[0], /^index-html-[0-9a-f]{10}$/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("targetKey differs for two pages", async () => {
  const cwd = await tempSite();
  try {
    await fs.writeFile(path.join(cwd, "other.html"), "<p>y</p>");
    assert.notEqual(targetKey("index.html", cwd), targetKey("other.html", cwd));
    assert.notEqual(targetKey("https://example.com/a/page", cwd), targetKey("https://example.com/b/page", cwd));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("targetKey of https://example.com/ starts with example-com-", () => {
  assert.match(targetKey("https://example.com/", process.cwd()), /^example-com-[0-9a-f]{10}$/);
  assert.equal(targetKey("https://example.com/", process.cwd()), targetKey("https://example.com", process.cwd()));
});

test("targetKey base is at most 40 characters", () => {
  const key = targetKey(`https://example.com/${"A_b".repeat(30)}`, process.cwd());
  assert.match(key, /^[a-z0-9-]{1,40}-[0-9a-f]{10}$/);
});

test("a break on a rule with no measure says check-design does not measure it", () => {
  const judged = [{ id: "PA4", origin: "source", measure: "color.x" }, { id: "PA9", origin: "source" }];
  const r = applyBreaks([hint], [brk({ rule: "PA9" })], [goal], judged, new Set(["PA4", "PA9"]));
  assert.deepEqual(r.unapplied, [{ rule: "PA9", piece: "home", reason: "not measured by check-design" }]);
  const m = applyBreaks([], [brk({ rule: "PA4" })], [goal], judged, new Set(["PA4", "PA9"]));
  assert.deepEqual(m.unapplied.map((u) => u.reason), ["no fail or hint for this rule on this page"]);
});
