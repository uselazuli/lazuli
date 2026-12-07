import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { sameTarget, matchGoals, applyBreaks, applyDeclarations, targetKey, entryTargetForm } from "../src/project/match.mjs";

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

// A project reached through a link (a junction on Windows; on macOS the temp folder /var is a link to
// /private/var, and a child process sees the real path as its cwd).
async function linkedSite() {
  const real = await tempSite();
  const link = `${real}-link`;
  await fs.symlink(real, link, process.platform === "win32" ? "junction" : "dir");
  // The link alone is removed, never recursively: a recursive remove would follow it into the project.
  return { real, link, done: async () => { await fs.rm(link); await fs.rm(real, { recursive: true, force: true }); } };
}

test("targetKey and sameTarget are one page through a linked path and the real path, also for a file not written yet", async () => {
  const { real, link, done } = await linkedSite();
  try {
    for (const name of ["index.html", "later/page.html"]) {
      assert.equal(targetKey(`./${name}`, link), targetKey(`./${name}`, real), name);
      assert.equal(targetKey(path.join(link, name), real), targetKey(`./${name}`, real), name);
      assert.ok(sameTarget(`./${name}`, path.join(real, name), link), name);
      assert.equal(entryTargetForm(path.join(real, name), link), name);
    }
    assert.notEqual(targetKey("./index.html", link), targetKey("./other.html", real));
  } finally {
    await done();
  }
});

test("a project sub-folder that is a link keeps its files inside the project: the relative form and an options glob", async () => {
  const cwd = await tempSite();
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-match-out-"));
  const dist = path.join(cwd, "dist");
  await fs.writeFile(path.join(outside, "a.html"), "<p>a</p>");
  await fs.symlink(outside, dist, process.platform === "win32" ? "junction" : "dir");
  try {
    assert.equal(entryTargetForm("./dist/a.html", cwd), "dist/a.html");
    assert.equal(entryTargetForm(path.join(dist, "a.html"), cwd), "dist/a.html");
    const md = { goals: [{ piece: "Options", target: "dist/*.html", understand: "a", feel: "b", do: "c" }] };
    assert.deepEqual(matchGoals(md, "./dist/a.html", cwd).map((g) => g.piece), ["Options"]);
  } finally {
    // The link alone, never recursively: a recursive remove would follow it out of the project.
    await fs.rm(dist);
    await fs.rm(cwd, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});

// macOS: the cwd is the real path (/private/tmp/proj) and the target is written through the link (/tmp/proj/...).
test("a target written through a link to the project, with the cwd at the real path, keeps its relative form and glob", async () => {
  const { real, link, done } = await linkedSite();
  try {
    await fs.mkdir(path.join(real, "dist"));
    await fs.writeFile(path.join(real, "dist", "a.html"), "<p>a</p>");
    for (const name of ["index.html", "dist/a.html", "dist/later.html"]) {
      assert.equal(entryTargetForm(path.join(link, name), real), name);
    }
    const md = { goals: [{ piece: "Options", target: "dist/*.html", understand: "a", feel: "b", do: "c" }] };
    assert.deepEqual(matchGoals(md, path.join(link, "dist", "a.html"), real).map((g) => g.piece), ["Options"]);
  } finally {
    await done();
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

test("a glob goal matches a file in the folder and not one outside it", async () => {
  const cwd = await tempSite();
  try {
    await fs.mkdir(path.join(cwd, "options", "sub"), { recursive: true });
    for (const f of ["options/a.html", "options/b.html", "options/sub/c.html"]) await fs.writeFile(path.join(cwd, f), "<p>x</p>");
    const md = {
      goals: [
        { piece: "Options", target: "./options/*.html" },
        { piece: "A", target: "./options/a.html" },
        { piece: "None", target: "./drafts/*.html" },
      ],
    };
    const pieces = (t) => matchGoals(md, t, cwd).map((g) => g.piece);
    assert.deepEqual(pieces("./options/a.html"), ["Options", "A"]);
    assert.deepEqual(pieces(path.join(cwd, "options", "b.html")), ["Options"]);
    assert.deepEqual(pieces(pathToFileURL(path.join(cwd, "options", "b.html")).href), ["Options"]);
    assert.deepEqual(pieces("./index.html"), []);
    assert.deepEqual(pieces("./options/sub/c.html"), []);
    assert.deepEqual(pieces("./options/a.htm"), []);
    if (process.platform === "win32") assert.deepEqual(pieces("./OPTIONS/B.HTML"), ["Options"]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("a glob never matches a URL", () => {
  const md = { goals: [{ piece: "Options", target: "./options/*.html" }, { piece: "Web", target: "https://x.com/options/*" }] };
  assert.deepEqual(matchGoals(md, "https://x.com/options/a.html", "."), []);
  assert.deepEqual(matchGoals(md, "http://localhost:3000/options/a.html", "."), []);
});

test("a break with Target applies to that file only and is not listed unapplied on another file", async () => {
  const cwd = await tempSite();
  try {
    await fs.mkdir(path.join(cwd, "options"), { recursive: true });
    for (const f of ["options/a.html", "options/b.html"]) await fs.writeFile(path.join(cwd, f), "<p>x</p>");
    const options = { piece: "Options", target: "./options/*.html" };
    const pa11 = { ruleId: "PA11", area: "color", level: "hint", width: 1440, message: "The background stands out.", evidence: [] };
    const scoped = brk({ rule: "PA11", piece: "Options", status: "trying", target: "options/a.html" });
    const onA = applyBreaks([pa11], [scoped], [options], rules, known, path.join(cwd, "options", "a.html"), cwd);
    assert.equal(onA.findings[0].level, "break");
    assert.deepEqual(onA.unapplied, []);
    const onB = applyBreaks([pa11], [scoped], [options], rules, known, "./options/b.html", cwd);
    assert.equal(onB.findings[0].level, "hint");
    assert.deepEqual(onB.applied, []);
    assert.deepEqual(onB.unapplied, []);
    // A break with no Target on the folder goal applies to every option.
    const folder = brk({ rule: "PA11", piece: "Options", status: "trying" });
    assert.equal(applyBreaks([pa11], [folder], [options], rules, known, "./options/b.html", cwd).findings[0].level, "break");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// ---- declared moves (UC9 read through UR3) ----
const ur3Rules = [
  { id: "UR3", origin: "hypothesis", status: "hypothesis", measure: "layout.focal-point", declared_by: ["UC9"] },
  { id: "UC9", origin: "hypothesis", moment: "create" },
];
const PAIR_DETAIL = "the two largest blocks, img.lead and img.rival, lead the rest at 22.4x the third (cutoff 2x); they overlap by 100 px";
const FLAT_DETAIL = "the two largest blocks, img.one and img.two, lead the rest at 1.03x the third (cutoff 2x); 80 px apart";
const ur3Hint = (holds, detail) => ({
  ruleId: "UR3",
  area: "ui",
  level: "hint",
  width: 1400,
  message: "No block leads the first view: the largest is 1.12x the next (cutoff 2x). (hypothesis H4, ui)",
  evidence: ["img.lead: 1.12x the next largest block, center at 30% across and 39% down"],
  moves: { UC9: { holds, detail } },
});
const pageGoal = { piece: "Hero", target: "https://x.com/" };
const decision = (over = {}) => ({ decision: "Photo and title fight on purpose", piece: "Hero", goal: "", rule: "UC9", action: "followed", measure: "", target: null, ...over });
const md = (over = {}) => ({ goals: [pageGoal], breaks: [], decisions: [decision()], ...over });

test("UR3 with UC9 followed on tension-pair becomes declared and keeps the hint message as evidence", () => {
  const f = ur3Hint(true, PAIR_DETAIL);
  const { findings, applied } = applyDeclarations([f], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(findings[0].level, "declared");
  assert.equal(findings[0].message, `Declared move UC9 (Photo and title fight on purpose). Measured: ${PAIR_DETAIL}.`);
  assert.deepEqual(findings[0].evidence, [f.message, ...f.evidence]);
  assert.deepEqual(applied, [{ ruleId: "UR3", move: "UC9", piece: "Hero", width: 1400, by: "decision", text: "Photo and title fight on purpose" }]);
});

test("UR3 with UC9 followed on tension-flat stays a hint and says the move reads as excess", () => {
  const f = ur3Hint(false, FLAT_DETAIL);
  const { findings, applied } = applyDeclarations([f], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(findings[0].level, "hint");
  assert.equal(findings[0].message, f.message);
  assert.deepEqual(findings[0].evidence, [`UC9 is declared for Hero, but here ${FLAT_DETAIL}, so it reads as the move's excess, not the move.`, ...f.evidence]);
  assert.deepEqual(applied, []);
});

test("UR3 with no declaration is unchanged", () => {
  const f = ur3Hint(true, PAIR_DETAIL);
  for (const m of [md({ decisions: [] }), md({ decisions: [decision({ action: "accepted" })] }), md({ decisions: [decision({ piece: "Footer" })] }), null]) {
    const { findings, applied } = applyDeclarations([f], m, [pageGoal], ur3Rules, "https://x.com/", ".");
    assert.deepEqual(findings, [f]);
    assert.deepEqual(applied, []);
  }
});

test("a live break on the move declares it with its effect; a reverted one does not", () => {
  const f = ur3Hint(true, PAIR_DETAIL);
  const live = { rule: "UC9", piece: "Hero", effect: "two claims fight", check: "the sheet", status: "trying", target: null };
  const on = applyDeclarations([f], md({ decisions: [], breaks: [live] }), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(on.findings[0].level, "declared");
  assert.equal(on.findings[0].message, `Declared move UC9 (two claims fight). Measured: ${PAIR_DETAIL}.`);
  assert.equal(on.applied[0].by, "break");
  const off = applyDeclarations([f], md({ decisions: [], breaks: [{ ...live, status: "reverted" }] }), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(off.findings[0].level, "hint");
});

test("applyDeclarations lists notHeld with its piece", () => {
  const held = applyDeclarations([ur3Hint(true, PAIR_DETAIL)], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.deepEqual(held.notHeld, []);
  const flat = applyDeclarations([ur3Hint(false, FLAT_DETAIL)], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.deepEqual(flat.notHeld, [{ ruleId: "UR3", move: "UC9", piece: "Hero", width: 1400 }]);
  // A move with no reading was not read, so it is not listed.
  const unread = applyDeclarations([{ ...ur3Hint(true, PAIR_DETAIL), moves: undefined }], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.deepEqual(unread.notHeld, []);
  // A move read as absent did not hold: it is listed, and the hint says the move is not on the page.
  const absent = applyDeclarations([{ ...ur3Hint(false, "no pair here"), moves: { UC9: { holds: false, absent: true, detail: "no pair here" } } }], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.deepEqual(absent.notHeld, [{ ruleId: "UR3", move: "UC9", piece: "Hero", width: 1400, absent: true }]);
  assert.equal(absent.findings[0].evidence[0], "UC9 is declared for Hero, but here no pair here, so the move is not on this page at this width.");
});

test("a declared move the measure did not read keeps the hint and says it was not measured there", () => {
  const f = { ...ur3Hint(true, PAIR_DETAIL), moves: undefined };
  const { findings } = applyDeclarations([f], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(findings[0].level, "hint");
  assert.equal(findings[0].evidence[0], "UC9 is declared for Hero, but the move was not measured here.");
});

test("a decision with Target on another file declares nothing", async () => {
  const cwd = await tempSite();
  try {
    await fs.mkdir(path.join(cwd, "options"), { recursive: true });
    for (const f of ["options/a.html", "options/b.html"]) await fs.writeFile(path.join(cwd, f), "<p>x</p>");
    const options = { piece: "Options", target: "./options/*.html" };
    const scoped = md({ goals: [options], decisions: [decision({ piece: "Options", target: "options/a.html" })] });
    const f = ur3Hint(true, PAIR_DETAIL);
    assert.equal(applyDeclarations([f], scoped, [options], ur3Rules, "./options/b.html", cwd).findings[0].level, "hint");
    assert.deepEqual(applyDeclarations([f], scoped, [options], ur3Rules, "./options/b.html", cwd).findings[0].evidence, f.evidence);
    assert.equal(applyDeclarations([f], scoped, [options], ur3Rules, path.join(cwd, "options", "a.html"), cwd).findings[0].level, "declared");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("UC9 followed on a first view of only two blocks stays a hint with the excess line", () => {
  const detail = "the first view has only two blocks, img.lead and img.rival, so no third block shows the pair leading; they overlap by 100 px";
  const f = ur3Hint(false, detail);
  const { findings, applied } = applyDeclarations([f], md(), [pageGoal], ur3Rules, "https://x.com/", ".");
  assert.equal(findings[0].level, "hint");
  assert.equal(findings[0].evidence[0], `UC9 is declared for Hero, but here ${detail}, so it reads as the move's excess, not the move.`);
  assert.deepEqual(applied, []);
});

test("a superseded break is not applied and not listed unapplied", () => {
  const { findings, applied, unapplied } = run([hint], [brk({ status: "superseded" })]);
  assert.equal(findings[0].level, "hint");
  assert.equal(applied.length, 0);
  assert.deepEqual(unapplied, []);
  // not listed even with an unknown rule id
  assert.deepEqual(run([hint], [brk({ rule: "PA44", status: "superseded" })]).unapplied, []);
});
