import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";

// Offline stand-in for skill routing: scores each skill description against a
// prompt with TF-IDF cosine similarity. It cannot predict what a real model
// does, but it catches descriptions that collide or say nothing useful.
const root = fileURLToPath(new URL("..", import.meta.url));
const skillsDir = path.join(root, "skills");
const routingDir = fileURLToPath(new URL("./routing/", import.meta.url));
const caseFiles = fs.readdirSync(routingDir).filter((f) => f.endsWith(".json")).sort();
const cases = caseFiles.flatMap((f) => JSON.parse(fs.readFileSync(path.join(routingDir, f), "utf8")));
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });

const STOP = new Set(
  ("a an and are as at be by do does for from has have how i in is it its my of on or our so that the their " +
    "them there these this to up use used using we what when where which who why will with without you your " +
    "can not no if into than then too very should must more most one all any each other some such only own " +
    "out about over also but was were been being am me us they he she his her").split(" "),
);

function tokens(text) {
  return (text.toLowerCase().match(/[a-z][a-z0-9-]*/g) ?? [])
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .filter((w) => w.length > 1 && !STOP.has(w));
}

function description(file) {
  const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const d = m && m[1].match(/^description:\s*(.+)$/m);
  assert.ok(d, `no description in ${file}`);
  return d[1];
}

const skills = fs
  .readdirSync(skillsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => ({ name: e.name, tokens: tokens(description(path.join(skillsDir, e.name, "SKILL.md"))) }));

const df = new Map();
for (const s of skills) for (const t of new Set(s.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
const idf = (t) => Math.log((skills.length + 1) / ((df.get(t) ?? 0) + 1)) + 1;

function vector(toks) {
  const v = new Map();
  for (const t of toks) v.set(t, (v.get(t) ?? 0) + 1);
  for (const [t, c] of v) v.set(t, c * idf(t));
  return v;
}
function cosine(a, b) {
  let dot = 0;
  for (const [t, w] of a) dot += w * (b.get(t) ?? 0);
  const norm = (v) => Math.sqrt([...v.values()].reduce((s, w) => s + w * w, 0));
  const d = norm(a) * norm(b);
  return d === 0 ? 0 : dot / d;
}
for (const s of skills) s.vec = vector(s.tokens);

function rank(prompt) {
  const pv = vector(tokens(prompt));
  return skills.map((s) => ({ name: s.name, score: cosine(pv, s.vec) })).sort((x, y) => y.score - x.score);
}

test("every area with skills has a case file with at least 3 positive cases per skill, and there are at least 4 negatives", () => {
  assert.ok(caseFiles.includes("none.json"), "tests/routing/none.json holds the negatives");
  for (const area of kit.areas) {
    assert.ok(caseFiles.includes(`${area.area}.json`), `tests/routing/${area.area}.json is missing`);
    const own = JSON.parse(fs.readFileSync(path.join(routingDir, `${area.area}.json`), "utf8"));
    for (const name of area.skills) {
      const n = own.filter((c) => c.expect === name).length;
      assert.ok(n >= 3, `${name} has ${n} positive cases`);
    }
    for (const c of own) assert.ok(area.skills.includes(c.expect), `${area.area}.json expects ${c.expect}, not a skill of the area`);
  }
  for (const f of caseFiles) {
    if (f === "none.json") continue;
    assert.ok(kit.areas.some((a) => `${a.area}.json` === f), `${f} does not match an area`);
  }
  for (const c of cases) {
    assert.ok(c.expect === null || skills.some((s) => s.name === c.expect), `unknown skill ${c.expect}`);
  }
  const none = JSON.parse(fs.readFileSync(path.join(routingDir, "none.json"), "utf8"));
  assert.ok(none.length >= 4);
  assert.ok(none.every((c) => c.expect === null));
});

test("every positive routing case says its audience", () => {
  for (const c of cases.filter((x) => x.expect !== null)) {
    assert.ok(["designer", "developer"].includes(c.audience), `"${c.prompt}" has audience ${c.audience}`);
  }
});

test("every area has a designer and a developer positive", () => {
  for (const area of kit.areas) {
    const own = JSON.parse(fs.readFileSync(path.join(routingDir, `${area.area}.json`), "utf8"));
    for (const a of ["designer", "developer"]) assert.ok(own.some((c) => c.audience === a), `${area.area} has no ${a} positive`);
  }
});

test("top-1 skill matches the expected one for at least 90% of positive prompts", () => {
  const positives = cases.filter((c) => c.expect !== null);
  const misses = [];
  for (const c of positives) {
    const top = rank(c.prompt)[0];
    if (top.name !== c.expect) misses.push(`"${c.prompt}" expected ${c.expect}, got ${top.name} (${top.score.toFixed(3)})`);
  }
  const accuracy = (positives.length - misses.length) / positives.length;
  console.log(`routing accuracy: ${positives.length - misses.length}/${positives.length} = ${(accuracy * 100).toFixed(1)}%`);
  assert.ok(accuracy >= 0.9, `accuracy ${(accuracy * 100).toFixed(1)}%. Misses:\n${misses.join("\n")}`);
});

test("negative prompts stay under 0.1 similarity to every skill", () => {
  for (const c of cases.filter((c) => c.expect === null)) {
    const top = rank(c.prompt)[0];
    assert.ok(top.score < 0.1, `"${c.prompt}" scored ${top.score.toFixed(3)} against ${top.name}`);
  }
});
