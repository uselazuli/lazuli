import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = join(root, "docs", "blind-test");
const lf = (s) => s.replace(/\r\n/g, "\n");
const read = async (...p) => lf(await readFile(join(dir, ...p), "utf8"));
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const kitAreas = new Set(kit.areas.map((a) => a.area));

const briefNames = (await readdir(join(dir, "briefs"))).filter((n) => n.endsWith(".md")).sort();
const briefs = await Promise.all(briefNames.map(async (name) => ({ name, text: await read("briefs", name) })));

// A brief file holds a neutral ## Brief section, handed verbatim to every arm, and a
// ## Protocol notes section that no arm ever sees.
function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.indexOf(heading);
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n");
}

function note(text, name) {
  const notes = section(text, "## Protocol notes") ?? "";
  const m = new RegExp(`^- ${name}: (.+)$`, "m").exec(notes);
  return m ? m[1].trim() : null;
}

function briefAreas(text) {
  const v = note(text, "Areas");
  return v ? v.split(",").map((s) => s.trim()) : null;
}

// Each piece of the brief: a ### heading and its bullet lines.
function pieces(brief) {
  const out = [];
  for (const line of brief.split("\n")) {
    const h = /^### (.+)$/.exec(line);
    if (h) out.push({ name: h[1].trim(), lines: [] });
    else if (out.length && /^- /.test(line)) out.at(-1).lines.push(line.slice(2));
  }
  return out;
}

const field = (piece, label) => piece.lines.find((l) => l.startsWith(label + ": "))?.slice(label.length + 2).trim() ?? "";
const UNDERSTAND = "What people should understand";
const FEEL = "What people should feel";
const DO = "What people should be able to do";

function unknownAreas(names) {
  return names.filter((n) => !kitAreas.has(n));
}

test("there are six briefs, each with a Brief section and Protocol notes in that order", () => {
  assert.equal(briefs.length, 6, briefNames.join(", "));
  for (const { name, text } of briefs) {
    const heads = text.split("\n").filter((l) => /^## /.test(l));
    assert.deepEqual(heads, ["## Brief", "## Protocol notes"], name);
  }
});

test("every brief says what each piece must make people understand, feel and do", () => {
  for (const { name, text } of briefs) {
    const brief = section(text, "## Brief");
    for (const h of ["### Product", "### Audience", "### Language"]) assert.ok(brief.split("\n").includes(h), `${name}: ${h}`);
    const ps = pieces(brief).filter((p) => p.lines.length > 0);
    assert.ok(ps.length > 0, `${name}: pieces`);
    for (const p of ps) for (const label of [UNDERSTAND, FEEL, DO]) assert.ok(field(p, label) !== "", `${name}: ${p.name} ${label}`);
  }
});

test("the Brief section carries no kit schema, kit name, mode or areas", () => {
  const schema = /^\s*(?:[-*+]\s+)?(?:\*\*|__|\*|_)?(Piece|Target|Understand|Feel|Do|Rhythm|Size|Mode|Rule|Decision)(?:\*\*|__|\*|_)?\s*:/im;
  for (const { name, text } of briefs) {
    const brief = section(text, "## Brief");
    assert.equal(brief.match(schema), null, `${name}: schema field`);
    assert.equal(brief.match(/lazuli|<!--|\bdirector\b|\bdelegate\b|\bareas?\b/i), null, `${name}: kit word`);
    assert.ok(!/^#{1,6} (Goals|Mode|Breaks|Decisions|Idea)\b/im.test(brief), `${name}: kit heading`);
    assert.ok(text.indexOf("## Brief") < text.indexOf("## Protocol notes"), name);
    assert.equal(text.slice(0, text.indexOf("## Brief")).match(/lazuli|<!--|areas?:/i), null, `${name}: nothing kit-specific above the brief`);
  }
});

test("protocol notes run the first round in delegate mode", () => {
  for (const { name, text } of briefs) assert.equal(note(text, "Mode"), "delegate", name);
});

test("brief areas are kit areas", () => {
  for (const { name, text } of briefs) {
    const areas = briefAreas(text);
    assert.ok(areas && areas.length > 0, `${name}: protocol notes name areas`);
    assert.deepEqual(unknownAreas(areas), [], name);
  }
  assert.deepEqual(unknownAreas(["ui", "layout"]), ["layout"]);
});

test("the briefs cover ux, ui and graphic", () => {
  const all = new Set(briefs.flatMap(({ text }) => briefAreas(text) ?? []));
  for (const a of ["ux", "ui", "graphic"]) assert.ok(all.has(a), a);
});

test("the brand symbol brief gives a canvas for each piece", () => {
  const brief = briefs.find(({ text }) => (briefAreas(text) ?? []).includes("graphic") && !(briefAreas(text) ?? []).includes("ui"));
  assert.ok(brief, "a graphic-only brief");
  const ps = pieces(section(brief.text, "## Brief")).filter((p) => field(p, UNDERSTAND));
  assert.ok(ps.length >= 3, "symbol, favicon set and sharing image");
  for (const p of ps) assert.ok(/\d+ by \d+ pixels/.test(field(p, "Canvas")), `${p.name}: canvas`);
});

test("briefs name no target", () => {
  for (const { name, text } of briefs) {
    assert.ok(!/^\s*-?\s*Target:/im.test(text), name);
    assert.ok(!/https?:\/\//i.test(text), `${name}: no address`);
  }
});

const SECTIONS = [
  "## What this measures",
  "## Arms",
  "## Inputs",
  "## Outputs",
  "## Two panels, kept apart",
  "## Criteria before the run",
  "## Publishing",
  "## Not set here",
];

test("the protocol sections come in order and name four arms, both modes, two panels and losses", async () => {
  const text = await read("README.md");
  const found = text.split("\n").filter((l) => /^## /.test(l));
  assert.deepEqual(found, SECTIONS);
  for (const phrase of [
    "four arms",
    "delegate mode",
    "director mode",
    "on neither panel",
    "nobody sits on both panels",
    "neither judges nor codes",
    "including each brief and panel where Lazuli lost or tied",
    "every run is judged",
    "no run is picked",
    "reshuffled for each brief",
    "randomised for each rater and each brief",
    "no preference, decide",
    "outside the authors of the kit",
    "same blinding and order rules",
    "never shown to any arm",
    "through its own commands",
    "Arms receive only the `## Brief` section",
    "the title line is not handed over",
    "what the director round is compared against is fixed in CRITERIA.md before the run",
    "hosted as recorded in CRITERIA.md",
    "The authors of the kit never act as anonymizer, key holder or arm operator",
    "publishes a hash of the sealed key",
    "the key is checked against that hash",
    "derived from the seed by the randomisation procedure recorded in CRITERIA.md",
    "set up as recorded in CRITERIA.md",
    "A failed run is recorded and judged as failed, and it is never run again",
  ]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

test("the criteria template sets no number", async () => {
  const text = await read("CRITERIA.md");
  assert.equal(text.match(/\d/), null);
  for (const field of [
    "Frozen on:",
    "Commit:",
    "Model and version:",
    "Request sentence:",
    "Competing kits:",
    "Runs per arm and brief:",
    "Designer panel size:",
    "Public panel size:",
    "What counts as a win, designer panel:",
    "What counts as a win, public panel:",
    "Ties:",
    "Exclusions:",
    "How a loss is reported:",
    "Kit versions:",
    "Director script:",
    "Director script author:",
    "First look questions:",
    "First look exposure time:",
    "First look width:",
    "Coding rules:",
    "Designer scale:",
    "Presentation order seed:",
    "How runs are aggregated:",
    "Director round comparison:",
    "Hosting for usability judging:",
    "Randomisation procedure:",
    "Arm setup:",
  ]) {
    const line = text.split("\n").find((l) => l.includes(field));
    assert.ok(line && line.trimEnd().endsWith("(to be set before the run)"), field);
  }
  // The key exists only once the outputs do, so its hash is the one line added after the freeze.
  const key = text.split("\n").find((l) => l.includes("Key hash:"));
  assert.ok(key && key.trimEnd().endsWith("(to be set before scoring)"), "Key hash:");
  assert.ok(text.includes("Key hash is the only line added after"), "Key hash exception named");
});

test("the protocol names what raters see and what is removed before they see it", async () => {
  const body = section(await read("README.md"), "## Outputs");
  assert.ok(body, "## Outputs");
  for (const phrase of ["screenshots", "1440, 768 and 390", "the page itself"]) assert.ok(body.includes(phrase), phrase);
  for (const removed of ["comments", "break log", "decision log", "LAZULI.md", "check-design reports", "explanations"]) assert.ok(body.includes(removed), removed);
});

test("the protocol states no size or budget", async () => {
  for (const name of ["README.md", "CRITERIA.md"]) {
    const text = await read(name);
    assert.equal(text.match(/\d+\s*(people|participants|designers|respondents|%|percent)/i), null, name);
    assert.equal(text.match(/[$€£]|R\$|\b(USD|BRL|EUR)\b/), null, name);
  }
});

test("the README links the protocol", async () => {
  const readme = lf(await readFile(join(root, "README.md"), "utf8"));
  const lines = readme.split("\n");
  const start = lines.indexOf("## Status");
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  assert.ok(lines.slice(start, end).join("\n").includes("](docs/blind-test/README.md)"));
});

test("the public text walk covers docs/blind-test", async () => {
  const src = await readFile(join(root, "tests", "kit-text.test.mjs"), "utf8");
  const list = /const KIT_PATHS = \[([\s\S]*?)\];/.exec(src)?.[1] ?? "";
  assert.ok(/"docs"/.test(list), "docs is walked");
  assert.ok(!/"docs\/blind-test"/.test(/const SKIP = new Set\(\[([\s\S]*?)\]\)/.exec(src)?.[1] ?? ""), "docs/blind-test is not skipped");
});
