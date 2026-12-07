import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROCESS_EXEMPT, PROCESS_PATTERNS, PROCESS_SKIP_PREFIXES, findProcessRefs } from "../src/rules/public-text.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Every public kit path the text tests read. A missing path is skipped.
const KIT_PATHS = [
  "rules", "skills", "agents", "templates", "components", "policy", "src", "bin", "scripts", "tests", "README.md",
  "evals", ".github", ".claude-plugin", "docs", "CHANGELOG.md", ".gitignore", "package.json",
];
// Author working folders and untracked run output, never public.
const SKIP = new Set(["docs/superpowers", "evals/behavior/out"]);
const EMDASH = String.fromCharCode(0x2014);

const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

async function* walk(p) {
  if (SKIP.has(rel(p))) return;
  let stat;
  try {
    stat = await fs.stat(p);
  } catch {
    return;
  }
  if (stat.isFile()) {
    yield p;
    return;
  }
  for (const entry of await fs.readdir(p, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".lazuli") continue;
    yield* walk(path.join(p, entry.name));
  }
}

async function* kitFiles() {
  for (const r of KIT_PATHS) yield* walk(path.join(ROOT, r));
}

test("no kit file contains an em dash", async () => {
  const offenders = [];
  for await (const file of kitFiles()) {
    const text = (await fs.readFile(file)).toString("utf8");
    if (text.includes(EMDASH)) offenders.push(rel(file));
  }
  assert.deepEqual(offenders, []);
});

test("no kit file points at plans, ledgers or the internal spec", async () => {
  const offenders = [];
  for await (const file of kitFiles()) {
    const name = rel(file);
    if (PROCESS_EXEMPT.includes(name) || PROCESS_SKIP_PREFIXES.some((p) => name.startsWith(p))) continue;
    const buf = await fs.readFile(file);
    if (buf.includes(0)) continue; // binary
    for (const hit of findProcessRefs(buf.toString("utf8"))) offenders.push(`${name}:${hit.line} ${hit.name} "${hit.match}"`);
  }
  assert.deepEqual(offenders, []);
});

test("findProcessRefs finds each pattern in a sample line", () => {
  const samples = {
    "pre-flight": "see the pre-flight scan",
    "pre-flight id": "ruling pre-flight P3 says so",
    "plan letter": "as plan C says",
    "plan task": "done in Task 9",
    ledger: "written to the ledger",
    ruling: "at 1440 (ruling 8)",
    batch: "the display elements of batch D1",
    "lot letter": "Lot A holds no element",
    "spec answer": "the Brand fonts (spec 13 answer 7)",
    "spec section": "the raw radii of the CSS (spec 4.5)",
    "process folders": "under .superpowers/sdd",
    "internal spec": "the Lazuli spec, section one",
    "process wording": "the cutoff was fixed in the plan",
  };
  assert.deepEqual(Object.keys(samples).sort(), PROCESS_PATTERNS.map((p) => p.name).sort());
  for (const [name, line] of Object.entries(samples)) {
    assert.ok(findProcessRefs(line).some((h) => h.name === name && h.line === 1), `${name}: ${line}`);
  }
  for (const line of ["a controller ruling", "after the fix round", "see the final review", "Minor 1 says", "the roadmap's wording", "owner decision 2026", "the kit plan's line", "the plan's rows"]) {
    assert.ok(findProcessRefs(line).some((h) => h.name === "process wording"), line);
  }
});

test("findProcessRefs leaves kit ids and plain words alone", () => {
  for (const line of ["MR1 (hypothesis H1, motion)", "UC4", "the simulated task", "PA4", "STUB-P1", "a harbour logbook", "a design plan, not from the plan", "a lot as long", "the spec sheet", "spec-1-term", "lot 4"]) {
    assert.deepEqual(findProcessRefs(line), [], line);
  }
});

test("findProcessRefs finds a lowercase phrase wrapped across two comment lines", () => {
  const text = "        // One block container (task 5 fix\n        // round 1, ruling 1; tight leading).";
  const hits = findProcessRefs(text);
  assert.ok(hits.some((h) => h.name === "plan task" && h.match === "task 5" && h.line === 1), JSON.stringify(hits));
  assert.ok(hits.some((h) => h.name === "process wording" && h.match === "fix // round" && h.line === 1), JSON.stringify(hits));
  assert.ok(findProcessRefs("it was set in\nthe plan").some((h) => h.name === "process wording" && h.line === 1));
  assert.ok(findProcessRefs("left out (spec 13\n// answer 8).").some((h) => h.name === "spec answer" && h.line === 1));
  assert.ok(findProcessRefs("// Spec\n// 4.3, the presets").some((h) => h.name === "spec section" && h.line === 1));
  assert.ok(findProcessRefs("side by side. Lot\n// A holds").some((h) => h.name === "lot letter" && h.line === 1));
  assert.deepEqual(findProcessRefs("a fix\n\nround table"), [], "a blank line ends a phrase");
});

test("findProcessRefs reports the line of each match", () => {
  assert.deepEqual(findProcessRefs("clean\nsee plan B\nclean"), [{ name: "plan letter", match: "plan B", line: 2 }]);
});

test("the pattern module matches none of its own patterns and the exempt list is pinned", async () => {
  const own = await fs.readFile(path.join(ROOT, "src/rules/public-text.mjs"), "utf8");
  assert.deepEqual(findProcessRefs(own), []);
  assert.deepEqual(PROCESS_EXEMPT, ["src/rules/public-text.mjs", "tests/kit-text.test.mjs"]);
  assert.deepEqual(PROCESS_SKIP_PREFIXES, ["scripts/release/", "tests/release-"]);
});

test("the kit paths cover every public top-level folder and file", () => {
  for (const p of ["rules", "skills", "components", "policy", "src", "scripts", "tests", "evals", "docs", ".github", ".claude-plugin", "README.md", "CHANGELOG.md", ".gitignore", "package.json"]) {
    assert.ok(KIT_PATHS.includes(p), p);
  }
});

test("the walk reaches the area docs and their notes", async () => {
  const names = [];
  for await (const file of kitFiles()) names.push(rel(file));
  assert.ok(names.includes("docs/areas/README.md"), "docs/areas/README.md");
  assert.ok(names.some((n) => n.startsWith("docs/areas/notes/")), "docs/areas/notes");
});

// The kit measures what it can; the effect on people is left to a separate reviewer or a test with people, and
// the Check of a break is the check planned when the break is logged, not one already done.
const LEAVES_EFFECT = "measures what it can on the rendered screen and leaves the effect itself to a separate reviewer or a test with people";
// Read over every kit file outside tests/, skill descriptions and bodies included.
const OVERSTATEMENTS = [
  /\bchecked after\b/i,
  /\bkit checks (it|that hypothesis|the effect)\b/i,
  /\bhow (it was|you) checked\b/i,
  /\b(checks|verifies|proves|confirms|validates) (the|its|that|an?) (effect|hypothesis)\b/i,
];

test("the plugin listing and the router say the kit leaves the effect to people", async () => {
  const plugin = JSON.parse(await fs.readFile(path.join(ROOT, ".claude-plugin", "plugin.json"), "utf8"));
  assert.ok(plugin.description.includes(LEAVES_EFFECT), plugin.description);
  const router = (await fs.readFile(path.join(ROOT, "skills", "lazuli", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
  const thesis = router.split("\n").find((l) => l.startsWith("Lazuli is a design kit"));
  assert.ok(thesis && thesis.includes(LEAVES_EFFECT), thesis);
  for (const text of [plugin.description, thesis]) assert.ok(text.includes("planned when the break is logged"), text);
});

test("no kit file says the kit checks the effect or that a break was checked after", async () => {
  const offenders = [];
  for await (const file of kitFiles()) {
    const name = rel(file);
    if (name.startsWith("tests/")) continue; // tests name these phrases to forbid them
    const buf = await fs.readFile(file);
    if (buf.includes(0)) continue;
    const lines = buf.toString("utf8").split("\n");
    lines.forEach((line, i) => {
      for (const re of OVERSTATEMENTS) if (re.test(line)) offenders.push(`${name}:${i + 1} ${re}`);
    });
  }
  assert.deepEqual(offenders, []);
});
