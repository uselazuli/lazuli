import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const hypText = await readFile(fileURLToPath(new URL("../rules/motion/HYPOTHESES.md", import.meta.url)), "utf8").catch(() => "");
const hypotheses = parseHypotheses(hypText);
const rules = kit.rules.filter((r) => r.area === "motion");
const mi = rules.filter((r) => r.id.startsWith("MI"));
const mt = rules.filter((r) => r.id.startsWith("MT"));

test("motion loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "motion");
  assert.ok(area, "motion area");
  assert.deepEqual(area.prefixes, ["MI", "MT", "MR"]);
  assert.equal(area.title, "Motion");
  assert.equal(area.order, 70);
  assert.deepEqual(area.skills, ["lazuli-motion-micro-and-transitions"]);
  assert.ok(mi.length >= 6, `${mi.length} MI rules`);
  assert.ok(mt.length >= 7, `${mt.length} MT rules`);
  assert.deepEqual(mi.map((r) => r.id), ["MI1", "MI2", "MI3", "MI4", "MI5", "MI6"]);
  assert.deepEqual(mt.map((r) => r.id), ["MT1", "MT2", "MT3", "MT4", "MT5", "MT6", "MT7"]);
  for (const r of [...mi, ...mt]) {
    assert.equal(r.moment, "create", r.id);
    assert.equal(r.skill, "lazuli-motion-micro-and-transitions", r.id);
    assert.equal(r.measure, undefined, r.id);
    assert.equal(r.threshold, undefined, r.id);
  }
});

test("every MI and MT rule says who checks it", () => {
  assert.ok(mi.length + mt.length > 0, "no MI or MT rules");
  for (const r of [...mi, ...mt]) assert.match(r.test, /check-design|reviewer|filmstrip/, r.id);
});

test("no MI or MT rule states a number of ms or s", () => {
  assert.ok(mi.length + mt.length > 0, "no MI or MT rules");
  for (const r of [...mi, ...mt]) {
    for (const k of ["rule", "why", "test", "example", "counterexample"]) {
      assert.ok(!/\d+(\.\d+)?\s*(ms|s)\b/.test(r[k]), `${r.id}.${k}: ${r[k]}`);
    }
  }
});

test("MI2, MT3 and MT4 are hypotheses with H1, H3 and H2", () => {
  for (const [id, h] of [["MI2", "H1"], ["MT3", "H3"], ["MT4", "H2"]]) {
    const r = rules.find((x) => x.id === id);
    assert.ok(r, id);
    assert.equal(r.status, "hypothesis", id);
    assert.equal(r.origin, "hypothesis", id);
    assert.equal(r.hypothesis, h, id);
    assert.ok(hypotheses.has(h), `${h} row`);
  }
  for (const r of [...mi, ...mt].filter((x) => !["MI2", "MT3", "MT4"].includes(x.id))) {
    assert.notEqual(r.status, "hypothesis", r.id);
    assert.equal(r.hypothesis, undefined, r.id);
  }
});

// MI2 and MT4 carry no measure and so no threshold: the cutoff phrase is checked on the H row;
// the threshold comparison comes with MR1 and MR2.
test("MI2 and MT4 cutoffs are the pre-measurement values in H1 and H2", () => {
  assert.ok(hypotheses.get("H1")?.limit.startsWith("Cutoff: maxMs 400. "), `H1: ${hypotheses.get("H1")?.limit}`);
  assert.ok(hypotheses.get("H2")?.limit.startsWith("Cutoff: maxMs 1000. "), `H2: ${hypotheses.get("H2")?.limit}`);
  const h3 = hypotheses.get("H3")?.limit ?? "";
  assert.ok(h3.startsWith("Our claim, a hint only; no number is used as a cutoff."), `H3: ${h3}`);
  assert.ok(!h3.includes("Cutoff:"), "H3 has no cutoff");
  for (const h of ["H1", "H2", "H3"]) {
    const row = hypotheses.get(h).limit;
    assert.ok(row.includes("How it was picked:"), `${h} says how it was picked`);
    assert.ok(row.includes("Observed so far, not evidence:"), `${h} observed line`);
  }
  for (const h of ["H1", "H2"]) {
    assert.ok(hypotheses.get(h).limit.includes("set before any page was measured"), `${h} picked before measuring`);
  }
  assert.ok(hypText.includes("durations, curves and recorded motion"), "header names durations, curves and recorded motion");
});

test("every motion source rule cites an opened page", () => {
  for (const r of rules.filter((r) => r.origin === "source" || r.origin === "norm")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/, r.id);
  }
  for (const r of [...mi, ...mt].filter((r) => r.origin === "hypothesis")) {
    assert.ok(r.source.startsWith("Our claim"), `${r.id} source starts with Our claim`);
  }
});

test("MI and MT origins are pinned", () => {
  const mimt = [...mi, ...mt];
  assert.deepEqual(mimt.filter((r) => r.origin === "source").map((r) => r.id).sort(), ["MI4", "MT5", "MT6"]);
  assert.deepEqual(mimt.filter((r) => r.origin === "norm").map((r) => r.id), ["MT7"]);
});

test("MT7 states 2.2.2 and 2.3.1 with their conditions", () => {
  const r = rules.find((x) => x.id === "MT7");
  for (const phrase of ["2.2.2", "2.3.1", "three times", "five seconds", "starts automatically", "in parallel with other content", "pause, stop or hide", "general flash and red flash thresholds"]) {
    assert.ok(r.rule.includes(phrase), `MT7 rule lacks ${phrase}`);
  }
  assert.ok(!r.rule.includes("2.3.3"), "2.3.3 is AAA and not part of MT7");
});

test("MT2 names the same fade for everything", () => {
  const r = rules.find((x) => x.id === "MT2");
  assert.ok(r, "MT2");
  assert.ok(r.rule.includes("everything appears with the same fade"), r.rule);
});

test("MI3 names the ui states skill", () => {
  assert.ok(rules.find((x) => x.id === "MI3").rule.includes("lazuli-ui-states-and-system"));
});

test("no motion rule ships a section template", () => {
  for (const r of rules) {
    for (const k of ["rule", "example", "counterexample"]) {
      const v = String(r[k]).toLowerCase();
      for (const bad of ["<div", "<section", "three cards"]) assert.ok(!v.includes(bad), `${r.id}.${k} has ${bad}`);
    }
  }
});

test("the area summary is under 200 characters and the router repeats it", async () => {
  const area = kit.areas.find((a) => a.area === "motion");
  assert.ok(area, "motion area");
  assert.equal(
    area.summary,
    "Microinteractions and transitions recorded frame by frame: durations, curves, jumps, long frames, bands, flashes, time to settle and reduced motion, measured, never described.",
  );
  assert.ok(area.summary.length < 200, `${area.summary.length} characters`);
  const router = await readFile(fileURLToPath(new URL("../skills/lazuli/SKILL.md", import.meta.url)), "utf8");
  assert.ok(router.includes(area.summary), "router lacks the motion summary");
});

// The MR rules read the twelve motion measures.
const mr = rules.filter((r) => r.id.startsWith("MR"));
const MOTION_IDS = [
  "motion.micro-duration", "motion.transition-duration", "motion.easing", "motion.properties", "motion.sameness", "motion.reduced",
  "motion.long-frames", "motion.layout-shift", "motion.settle", "motion.banding", "motion.flashes", "motion.moving",
];
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));
const byMeasure = (id) => mr.find((r) => r.measure === id);

test("every motion id has an MR rule", () => {
  assert.deepEqual(mr.map((r) => r.id), Array.from({ length: 13 }, (_, i) => `MR${i + 1}`));
  assert.deepEqual(MOTION_IDS.filter((id) => !byMeasure(id)), []);
  for (const r of mr) {
    assert.equal(r.moment, "review", r.id);
    assert.equal(r.skill, "lazuli-motion-micro-and-transitions", r.id);
  }
  assert.equal(rules.find((r) => r.id === "MR11").measure, undefined);
});

test("the motion cutoffs are the pre-measurement values", () => {
  const expected = {
    "motion.micro-duration": [{ maxMs: 400 }, "H1", [300, 500]],
    "motion.transition-duration": [{ maxMs: 1000 }, "H2", [800, 1200]],
    "motion.sameness": [{ minEntrances: 3 }, "H5", [2, 4]],
    "motion.long-frames": [{ maxFrameMs: 100 }, "H6", [50, 150]],
    "motion.layout-shift": [{ maxShift: 0.1 }, "H7", [0.05, 0.25]],
    "motion.settle": [{ maxSettleMs: 1000 }, "H8", [500, 2000]],
    "motion.banding": [{ maxBandPx: 32 }, "H9", [16, 64]],
  };
  for (const [id, [threshold, h, wrong]] of Object.entries(expected)) {
    const r = byMeasure(id);
    assert.deepEqual(r.threshold, threshold, id);
    assert.equal(r.hypothesis, h, id);
    assert.equal(r.status, "hypothesis", id);
    assert.ok(cutoffMatches(r, hypotheses), `${r.id} cutoff ${JSON.stringify(r.threshold)} is not the Cutoff phrase of ${h}`);
    const [key] = Object.keys(threshold);
    for (const w of wrong) assert.equal(cutoffMatches({ ...r, threshold: { [key]: w } }, hypotheses), false, `${id} ${w}`);
  }
  for (const id of ["motion.easing", "motion.properties", "motion.reduced"]) assert.equal(byMeasure(id).threshold, undefined, id);
  for (const h of ["H3", "H4", "H10"]) {
    const row = hypotheses.get(h)?.limit ?? "";
    assert.ok(row.startsWith("Our claim, a hint only; no number is used as a cutoff."), `${h}: ${row}`);
    assert.ok(!row.includes("Cutoff:"), `${h} has no cutoff`);
  }
});

test("the stub thresholds equal the kit thresholds", async () => {
  const stubs = parse(await readFile(fileURLToPath(new URL("../scripts/stub-rules/motion.yaml", import.meta.url)), "utf8"));
  assert.equal(stubs.length, 12);
  for (const s of stubs) assert.deepEqual(byMeasure(s.measure)?.threshold, s.threshold, s.measure);
});

test("MR12 and MR13 are norms naming 2.3.1 and 2.2.2 with maxFlashes 3 and maxMovingMs 5000", () => {
  const mr12 = rules.find((r) => r.id === "MR12");
  const mr13 = rules.find((r) => r.id === "MR13");
  assert.equal(mr12.measure, "motion.flashes");
  assert.equal(mr13.measure, "motion.moving");
  assert.deepEqual(mr12.threshold, { maxFlashes: 3, minLumaChange: 0.1, maxDarkLuma: 0.8, minAreaShare: 0.25, fieldWidth: 341, fieldHeight: 256, redRatio: 0.8, redChange: 0.2 });
  assert.deepEqual(mr13.threshold, { maxMovingMs: 5000 });
  for (const [r, sc, name] of [[mr12, "2.3.1", "Three Flashes or Below Threshold"], [mr13, "2.2.2", "Pause, Stop, Hide"]]) {
    assert.equal(r.origin, "norm", r.id);
    assert.equal(r.status, undefined, r.id);
    assert.equal(r.hypothesis, undefined, r.id);
    assert.ok(r.rule.includes(`Success Criterion ${sc} ${name} (Level A)`), r.id);
    assert.ok(r.source.includes(`Success Criterion ${sc}, Level A`), r.id);
    assert.match(r.source, /opened 2026-11-26/, r.id);
    assert.ok(r.when_to_break.includes("A declared break never waives this norm."), r.id);
  }
  // What MR12 does and does not see, by the names of the constants it rests on.
  for (const phrase of [
    "cells of CELL_PX frame px",
    "a cell mean can cancel a fine balanced pattern",
    "frames during the scripted scroll and for SCROLL_SETTLE_MS after it are not read for flashes",
    "(a wipe) is split across frames and may be undercounted",
    "content of period P that moves exactly P/2 per frame can read as flashing",
    "movement of more than MAX_SHIFT_PX frame px between two captured frames, and zoom or rotation, are not recognized as movement",
    "a hint to check the frames by eye with the filmstrip, never a fail and never a pass; only flashes in place fail",
    "PIXEL_NOISE", "FRAME_SCALE", "MAX_FRAMES",
    "Only the first view is read: a flash lower down the page, or shown only after a scroll, is not seen.",
  ]) assert.ok(mr12.test.includes(phrase), `MR12 test lacks: ${phrase}`);
  for (const phrase of [
    "content that starts after the first 2 s of the window",
    "an auto carousel whose cycle is longer than the window allows",
    "a control whose name lacks the words",
    "content outside the first view (lower down the page, or shown only after a scroll)",
    "The settle reading (MR8) leaves these areas out and they are judged here.",
    "LOAD_WINDOW_MS", "CELL_PX", "PIXEL_NOISE", "MIN_MOVING_SECONDS", "PAUSE_WORDS",
  ]) assert.ok(mr13.test.includes(phrase), `MR13 test lacks: ${phrase}`);
});

test("MR10 borrows 2.3.3 as a hypothesis", () => {
  const r = rules.find((x) => x.id === "MR10");
  assert.equal(r.measure, "motion.reduced");
  assert.equal(r.origin, "hypothesis");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H10");
  assert.ok(r.source.includes("2.3.3") && r.source.includes("Level AAA"), r.source);
  assert.ok(r.source.includes("never a norm"), r.source);
});

test("MR11 is judged from the filmstrip and the CLI never says motion has personality", () => {
  const r = rules.find((x) => x.id === "MR11");
  assert.equal(r.measure, undefined);
  assert.equal(r.threshold, undefined);
  assert.equal(r.hypothesis, "H11");
  assert.ok(r.test.includes("filmstrip"), r.test);
  assert.ok(r.test.includes("the CLI never says motion has personality"), r.test);
  assert.ok(!(hypotheses.get("H11")?.limit ?? "").includes("Cutoff:"), "H11 is judged in words");
});

test("every rule id mentioned in motion rule text exists", () => {
  const ids = new Set(kit.rules.map((r) => r.id));
  for (const r of rules) {
    for (const k of ["rule", "why", "test", "source", "when_to_break", "example", "counterexample"]) {
      for (const [id] of String(r[k] ?? "").matchAll(/\b(?:MI|MT|MR)\d+\b/g)) assert.ok(ids.has(id), `${r.id}.${k} names ${id}`);
    }
  }
  for (const [h, row] of hypotheses) {
    for (const [id] of `${row.principle} ${row.limit}`.matchAll(/\b(?:MI|MT|MR)\d+\b/g)) assert.ok(ids.has(id), `${h} names ${id}`);
  }
});

test("every MR hypothesis has an H row that is used", () => {
  const used = new Set(rules.flatMap((r) => [r.hypothesis ?? []].flat()));
  for (const r of mr.filter((x) => x.status === "hypothesis")) assert.ok(hypotheses.has(r.hypothesis), `${r.id} ${r.hypothesis}`);
  assert.deepEqual(mr.filter((x) => x.id !== "MR12" && x.id !== "MR13" && x.status !== "hypothesis").map((x) => x.id), []);
  for (const h of hypotheses.keys()) assert.ok(used.has(h), `${h} is used by no rule`);
  for (const h of ["H4", "H5", "H6", "H7", "H8", "H9", "H10", "H11"]) {
    const row = hypotheses.get(h)?.limit ?? "";
    assert.ok(row.includes("How it was picked:"), `${h} says how it was picked`);
    assert.ok(row.includes("Observed so far, not evidence:"), `${h} observed line`);
  }
  for (const [h, phrase] of [["H5", "Cutoff: minEntrances 3."], ["H6", "Cutoff: maxFrameMs 100."], ["H7", "Cutoff: maxShift 0.1."], ["H8", "Cutoff: maxSettleMs 1000."], ["H9", "Cutoff: maxBandPx 32."]]) {
    assert.ok(hypotheses.get(h).limit.startsWith(`${phrase} `), h);
  }
  assert.ok(hypotheses.get("H6").limit.includes("about six"), "H6 says how 100 ms was picked");
  assert.ok(hypotheses.get("H7").limit.includes("https://web.dev/articles/cls"), "H7 borrows web.dev");
});

test("MI and MT texts point to the MR rules that measure them", () => {
  const pointers = { MI2: ["MR1"], MI4: ["MR4"], MT2: ["MR5", "MR11"], MT3: ["MR3"], MT4: ["MR2"], MT5: ["MR7"], MT6: ["MR10"], MT7: ["MR12", "MR13"] };
  for (const r of [...mi, ...mt]) {
    const named = [...r.test.matchAll(/\bMR\d+\b/g)].map((m) => m[0]);
    assert.deepEqual([...new Set(named)].sort(), (pointers[r.id] ?? []).slice().sort(), r.id);
    assert.ok(!r.test.includes("once the review rules of this area are measured"), r.id);
  }
});
