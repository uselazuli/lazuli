import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const rules = kit.rules.filter((r) => r.area === "ui");
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

test("ui loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "ui");
  assert.ok(area, "ui area");
  assert.deepEqual(area.prefixes, ["UC", "UG", "US", "UR", "UV"]);
  const uc = rules.filter((r) => r.id.startsWith("UC"));
  const ug = rules.filter((r) => r.id.startsWith("UG"));
  const us = rules.filter((r) => r.id.startsWith("US"));
  assert.ok(uc.length >= 8, `${uc.length} UC rules`);
  assert.ok(ug.length >= 3, `${ug.length} UG rules`);
  assert.ok(us.length >= 11, `${us.length} US rules`);
});

const usRules = rules.filter((r) => r.id.startsWith("US"));
const STATE_WORDS = ["default", "hover", "focus", "active", "disabled", "loading", "empty", "error", "success"];

test("US rules name the nine states", () => {
  for (const w of STATE_WORDS) {
    assert.ok(usRules.some((r) => r.name.toLowerCase().includes(w)), `no US rule named for ${w}`);
  }
});

test("every US rule says who checks it", () => {
  assert.ok(usRules.length > 0, "no US rules");
  for (const r of usRules) assert.match(r.test, /check-design|staged|reviewer/, r.id);
});

test("states that need app data say the CLI cannot produce them", () => {
  const needData = usRules.filter((r) => ["loading", "empty", "error", "success"].some((w) => r.name.toLowerCase().includes(w)));
  assert.ok(needData.length >= 4, `${needData.length} rules for app-data states`);
  for (const r of needData) assert.ok(r.test.includes("the CLI cannot produce this state"), r.id);
});

test("the focus rule points to AO1", () => {
  const focus = usRules.filter((r) => r.name.toLowerCase().includes("focus"));
  assert.equal(focus.length, 1, "one US rule named for focus");
  assert.ok((focus[0].rule + focus[0].test).includes("AO1"), focus[0].id);
});

test("every move has its four parts", () => {
  assert.ok(rules.some((r) => r.id.startsWith("UC")), "no UC rules");
  for (const r of rules.filter((r) => r.id.startsWith("UC"))) {
    for (const k of ["rule", "why", "works_when", "excess_when"]) assert.ok(nonEmpty(r[k]), `${r.id}.${k}`);
  }
});

test("every source rule cites an opened page", () => {
  for (const r of rules.filter((r) => r.origin === "source")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/, r.id);
  }
});

test("no ui rule ships a section template", () => {
  assert.ok(rules.length > 0, "no ui rules");
  for (const r of rules) {
    for (const k of ["rule", "example", "counterexample"]) {
      const v = String(r[k]).toLowerCase();
      for (const bad of ["<div", "<section", "three cards"]) assert.ok(!v.includes(bad), `${r.id}.${k} has ${bad}`);
    }
  }
});

test("H1 names compare-designs", async () => {
  const text = await readFile(fileURLToPath(new URL("../rules/ui/HYPOTHESES.md", import.meta.url)), "utf8");
  const map = parseHypotheses(text);
  assert.ok(map.has("H1"));
  assert.ok(map.get("H1").principle.includes("compare-designs"));
});

const hypotheses = parseHypotheses(await readFile(fileURLToPath(new URL("../rules/ui/HYPOTHESES.md", import.meta.url)), "utf8"));
const MEASURE_IDS = [
  "layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid", "rhythm.pace", "rhythm.map", "rhythm.climax",
  "states.hover", "states.active", "states.disabled", "states.invalid", "coherence.same-component", "coherence.variants",
];
const NO_THRESHOLD = new Set(["rhythm.map", "states.hover", "states.active", "states.disabled", "states.invalid", "coherence.same-component"]);

test("every layout and rhythm id has a rule", () => {
  for (const id of MEASURE_IDS) {
    const used = rules.filter((r) => r.measure === id);
    assert.equal(used.length, 1, `${id} has ${used.length} rules`);
  }
  const ur = rules.filter((r) => r.id.startsWith("UR"));
  assert.ok(ur.length >= 15, `${ur.length} UR rules`);
  for (const r of ur) {
    assert.equal(r.moment, "review", r.id);
    const n = Number(r.id.slice(2));
    assert.equal(r.skill, n <= 8 ? "lazuli-ui-layout-review" : "lazuli-ui-states-and-system", r.id);
  }
});

// The US rules name these ids; each one reads the measure its US rule describes.
test("UR9 to UR14 read the measures the US rules point to", () => {
  const byId = (id) => rules.find((r) => r.id === id);
  const expected = { UR9: "states.hover", UR10: "states.active", UR11: "states.disabled", UR12: "states.invalid", UR13: "coherence.same-component", UR14: "coherence.variants" };
  for (const [id, measure] of Object.entries(expected)) assert.equal(byId(id)?.measure, measure, id);
  assert.equal(byId("UR15")?.measure, undefined);
});

// Every rule id named in the text of any kit rule resolves to a rule of the kit. The pattern is built from the
// prefixes the areas declare, so hypothesis ids (H2) and criteria numbers (1.4.11) are never read as rule ids.
// A hex color (#DC2626) is never a rule id: the data prefixes DC and DD are also hex digits.
const TEXT_FIELDS = ["rule", "why", "source", "when_to_break", "break_effect", "test", "example", "counterexample", "works_when", "excess_when"];
const prefixes = kit.areas.flatMap((a) => a.prefixes ?? []);
const idPattern = new RegExp(`(?<!#)\\b(?:${prefixes.join("|")})\\d+\\b`, "g");
const mentionedIds = (list) => {
  const found = new Map();
  for (const r of list) {
    for (const k of TEXT_FIELDS) for (const id of String(r[k] ?? "").match(idPattern) ?? []) if (id !== r.id) found.set(id, r.id);
  }
  return found;
};

test("every rule id mentioned in a rule's text exists", () => {
  const known = new Set(kit.rules.map((r) => r.id));
  const found = mentionedIds(kit.rules);
  // Not vacuous: the US rules name the UR ids.
  for (const id of ["UR9", "UR10", "UR11", "UR12", "UR13", "UR14", "AO1", "ES2", "RV2"]) assert.ok(found.has(id), `${id} is not mentioned`);
  for (const [id, by] of found) assert.ok(known.has(id), `${by} mentions ${id}, which is not a rule`);
  // A made-up id in a rule's text is caught.
  const fake = mentionedIds([{ id: "X", rule: "See UR99." }]);
  assert.ok(fake.has("UR99") && !known.has("UR99"));
});

test("the contrast clauses of hover, focus and disabled point to RV2", () => {
  for (const id of ["US2", "US3", "US5"]) {
    const r = usRules.find((x) => x.id === id);
    assert.ok((r.rule + r.test).includes("RV2"), id);
  }
});

test("US5 credits the disabled-text exemption to WCAG 1.4.3 and marks readability as our claim", () => {
  const r = usRules.find((x) => x.id === "US5");
  assert.ok(r.rule.includes("(the norm behind RV2, WCAG 1.4.3, exempts text in disabled controls from the contrast minimum; keeping it readable is our claim)"), r.rule);
  assert.ok(!r.rule.includes("RV2 leaves"), r.rule);
  assert.ok(r.source.includes("https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html (section \"Inactive User Interface Components\""), r.source);
});

test("UR9 names the limits of forced hover", () => {
  const r = rules.find((x) => x.id === "UR9");
  assert.ok((r.rule + r.test).includes("script"), r.rule);
  assert.ok((r.rule + r.test).includes("parent"), r.rule);
});

const ANIMATION_LIMIT = "motion driven by requestAnimationFrame (GSAP and similar) cannot be stopped and may be read mid-frame";
test("UR9, UR10, H9 and H10 state the animation limits of the at-rest read", () => {
  for (const id of ["UR9", "UR10"]) {
    const r = rules.find((x) => x.id === id);
    assert.ok(r.rule.includes("a hover or press shown only by an animation is not seen"), id);
    assert.ok(r.rule.includes(ANIMATION_LIMIT), id);
  }
  for (const id of ["H9", "H10"]) assert.ok(hypotheses.get(id).limit.includes(ANIMATION_LIMIT), id);
  assert.ok(!hypotheses.get("H9").limit.includes("a paused animation"), "H9 observed list");
});

test("UR10 says :active is forced alone", () => {
  const r = rules.find((x) => x.id === "UR10");
  assert.ok((r.rule + r.test).includes(":active is forced alone"), r.rule + r.test);
});

test("UR13 names how components are matched and its limits", () => {
  const r = rules.find((x) => x.id === "UR13");
  const text = r.rule + " " + r.test;
  for (const phrase of ["data-component", "headings are matched by level", "no text or label", "a class alone", "fields with no name"]) assert.ok(text.includes(phrase), phrase);
});

test("UR15 says the CLI cannot produce the states it reviews", () => {
  const r = rules.find((x) => x.id === "UR15");
  assert.ok(r.test.includes("the CLI cannot produce this state"), r.test);
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H15");
});

// Rows without a cutoff carry the fixed phrase that says so, and every row of this plan lists what was observed.
test("H9 to H15 rows state their cutoff or that they have none, and what was observed", () => {
  for (const id of ["H9", "H10", "H11", "H12", "H13", "H15"]) {
    const row = hypotheses.get(id);
    assert.ok(row, id);
    assert.ok(row.limit.includes("Our claim, a hint only; no number is used as a cutoff."), id);
  }
  for (const id of ["H9", "H10", "H11", "H12", "H13", "H14", "H15"]) {
    assert.ok(hypotheses.get(id).limit.includes("Observed so far, not evidence:"), id);
    assert.ok(hypotheses.get(id).validate.startsWith("Needs pages outside the test sites"), id);
  }
  assert.ok(hypotheses.get("H14").limit.startsWith("Cutoff: maxLooks 3. How it was picked: a round starting value, our claim (one main, one secondary and one quiet look per kind), set before any page was measured; the stub used the same."));
});

test("thresholds only where the measurer needs them", () => {
  for (const id of MEASURE_IDS) {
    const r = rules.find((x) => x.measure === id);
    if (NO_THRESHOLD.has(id)) assert.equal(r.threshold, undefined, `${id} has no threshold`);
    else assert.ok(r.threshold && typeof r.threshold === "object", `${id} needs a threshold`);
  }
});

test("every numeric threshold is a ui hypothesis", () => {
  const withThreshold = rules.filter((r) => r.threshold !== undefined);
  assert.ok(withThreshold.length >= 5);
  for (const r of rules.filter((x) => x.measure || x.threshold !== undefined)) {
    assert.equal(r.status, "hypothesis", r.id);
    const ids = [r.hypothesis].flat();
    assert.ok(ids.length > 0 && ids.every((id) => hypotheses.has(id)), `${r.id} hypothesis ids`);
  }
  for (const id of hypotheses.keys()) {
    assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  }
});

// A row carries "Cutoff: key value, key value." as a fixed phrase; the test builds that phrase from the rule data
// and matches it exactly, so a number in the measured values of the row can never satisfy it.
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => {
  const ids = [rule.hypothesis].flat();
  return ids.some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));
};

test("ui numbers match HYPOTHESES.md", () => {
  for (const r of rules.filter((x) => x.threshold !== undefined)) {
    assert.ok(cutoffMatches(r, hypotheses), r.id + " cutoff " + JSON.stringify(r.threshold) + " is not the Cutoff phrase of " + r.hypothesis);
  }
});

test("a changed cutoff in rule data fails the numbers check", () => {
  const h4 = rules.find((r) => r.measure === "layout.focal-point");
  // H4 keeps the value set before any real page was measured (the stub value), as H3 does.
  assert.deepEqual(h4.threshold, { minDominance: 2 });
  assert.ok(cutoffMatches(h4, hypotheses));
  for (const wrong of [1.5, 1.6, 1, 15, 1.52]) {
    assert.equal(cutoffMatches({ ...h4, threshold: { minDominance: wrong } }, hypotheses), false, String(wrong));
  }
  const pace = rules.find((r) => r.measure === "rhythm.pace");
  assert.equal(cutoffMatches({ ...pace, threshold: { ...pace.threshold, minHeightRatio: 1.55 } }, hypotheses), false);
});

test("the variants cutoff is the pre-measurement 3", () => {
  const r = rules.find((x) => x.measure === "coherence.variants");
  assert.deepEqual(r.threshold, { maxLooks: 3 });
  assert.ok(cutoffMatches(r, hypotheses));
  for (const wrong of [2, 4, 5]) assert.equal(cutoffMatches({ ...r, threshold: { maxLooks: wrong } }, hypotheses), false, String(wrong));
});

test("source rules mark as our claim the why clauses their opened page does not say", () => {
  const byId = (id) => rules.find((r) => r.id === id);
  const claim = (r) => r.source.slice(r.source.lastIndexOf(":"));
  assert.match(claim(byId("UC8")), /the dense parts feel lighter and the page has a pulse/);
  assert.match(claim(byId("UG1")), /structure and its character/);
  assert.match(claim(byId("UG3")), /only works when the rest keeps the grid/);
  assert.match(claim(byId("UG3")), /from data points to any element of a page/);
  // The page's own word for what a break draws attention to.
  assert.ok(byId("UG3").source.includes("outliers") && !byId("UG3").source.includes("what matters"), byId("UG3").source);
});

test("the distance from default rule points at compare-designs and H1", () => {
  const r = rules.find((x) => x.hypothesis === "H1");
  assert.ok(r, "no rule with H1");
  assert.equal(r.measure, undefined);
  assert.equal(r.status, "hypothesis");
  assert.match(r.rule + r.test, /compare-designs/);
});

test("the grid hint is UG2 and not a second rule", () => {
  const g = rules.filter((r) => r.measure === "layout.grid");
  assert.deepEqual(g.map((r) => r.id), ["UG2"]);
});

test("the option template has no em dash and uses data-block", async () => {
  const text = await readFile(fileURLToPath(new URL("../skills/lazuli-ui-composition/references/option-template.html", import.meta.url)), "utf8");
  assert.ok(!text.includes(String.fromCharCode(0x2014)), "em dash");
  assert.match(text, /data-block="title"/);
  for (const kind of ["title", "text", "image", "action", "figure", "space"]) assert.ok(text.includes(kind), kind);
  assert.match(text, /width:\s*1440px/);
  assert.match(text, /height:\s*900px/);
});

test("layout review names compare-designs and a baseline made without the kit", async () => {
  const text = await readFile(fileURLToPath(new URL("../skills/lazuli-ui-layout-review/SKILL.md", import.meta.url)), "utf8");
  assert.match(text, /compare-designs/);
  assert.match(text, /--baseline/);
  assert.match(text, /\.lazuli\/baseline\//);
  assert.match(text, /without (the kit|Lazuli)/i);
  assert.match(text, /H1/);
  assert.match(text, /not measured/i);
  assert.match(text, /break-a-rule/);
});

test("composition skill explains the sheet labels and break-a-rule", async () => {
  const text = await readFile(fileURLToPath(new URL("../skills/lazuli-ui-composition/SKILL.md", import.meta.url)), "utf8");
  for (const w of ["scale", "spread", "focal", "break-a-rule", "record-decision", "show-options", "Rhythm:"]) assert.ok(text.includes(w), w);
  assert.match(text, /hypothesis H3, ui/);
  assert.match(text, /never rank/i);
});

test("H8 starts with the cutoff phrase", () => {
  const ug2 = rules.find((r) => r.id === "UG2");
  assert.deepEqual(ug2.threshold, { minViewport: 768 });
  assert.ok(hypotheses.get("H8").limit.startsWith("Cutoff: minViewport 768. "), hypotheses.get("H8").limit);
  assert.ok(hypotheses.get("H8").limit.includes("the kit's default middle width"), hypotheses.get("H8").limit);
  assert.ok(cutoffMatches(ug2, hypotheses));
});

test("H7 says UR5 ignores a difference from the median below one row of the coverage grid", () => {
  assert.ok(hypotheses.get("H7").limit.includes("by more than densityStep"), hypotheses.get("H7").limit);
});

test("UR5 and UR6 read the map for the width measured: a Rhythm up to line, else the plain one, as H7 and H6 say", () => {
  const clause = "the Rhythm up to <width> line with the smallest width at or above the width measured, else the plain Rhythm line";
  for (const id of ["UR5", "UR6"]) assert.ok(rules.find((r) => r.id === id).test.includes(clause), id);
  for (const h of ["H7", "H6"]) assert.ok(hypotheses.get(h).limit.includes(clause), h);
});

const ruleById = (id) => rules.find((r) => r.id === id);

test("UC9 loads and UR3 lists it in declared_by", () => {
  const uc9 = ruleById("UC9");
  assert.ok(uc9, "UC9");
  assert.equal(uc9.name, "Two blocks in deliberate tension");
  assert.equal(uc9.moment, "create");
  assert.equal(uc9.origin, "hypothesis");
  assert.equal(uc9.skill, "lazuli-ui-composition");
  assert.equal(uc9.measure, undefined);
  for (const k of ["works_when", "excess_when", "when_to_break", "break_effect"]) assert.ok(nonEmpty(uc9[k]), k);
  assert.ok(uc9.test.includes('record-decision --rule "UC9 followed"'), uc9.test);
  assert.deepEqual(ruleById("UR3").declared_by, ["UC9"]);
});

test("H4 says the pair leads at the same cutoff", async () => {
  const text = await readFile(fileURLToPath(new URL("../rules/ui/HYPOTHESES.md", import.meta.url)), "utf8");
  const h4 = parseHypotheses(text).get("H4");
  assert.ok(h4.limit.includes("The pair of the two largest blocks (UC9) leads when the second is at least 2 times the third, the same cutoff applied to the pair."), h4.limit);
});

// The rules against sameness (UV, rules/ui/variety.yaml) and their evaluators.
const { varietyEvaluators } = await import("../src/report/evaluators/variety.mjs");
const { evaluate } = await import("../src/report/evaluate.mjs");
const { MEASURERS, measurersFor } = await import("../src/measure/registry.mjs");
const uv = (id) => rules.find((r) => r.id === id);
const run = (id, m) => evaluate([uv(id)], [{ width: 1440, ...m }], MEASURERS);

test("UV1 to UV4 load at hint level with their measures and hypothesis rows", () => {
  assert.deepEqual(rules.filter((r) => r.id.startsWith("UV")).map((r) => r.id), ["UV1", "UV2", "UV3", "UV4"]);
  const expected = {
    UV1: ["variety.fingerprint", ["H16", "H17"], { recentProjects: 5, minDistance: 0.35 }],
    UV2: ["variety.fingerprint", "H18", undefined],
    UV3: ["variety.markers", "H19", { minMarkers: 3 }],
    UV4: ["variety.frozen", "H20", undefined],
  };
  for (const [id, [measure, hypothesis, threshold]] of Object.entries(expected)) {
    const r = uv(id);
    assert.equal(r.measure, measure, id);
    assert.deepEqual(r.hypothesis, hypothesis, id);
    assert.deepEqual(r.threshold, threshold, id);
    assert.equal(r.origin, "hypothesis", id);
    assert.equal(r.status, "hypothesis", id);
    assert.equal(r.moment, "review", id);
    assert.ok(r.when_to_break.includes("break-a-rule"), id);
  }
  assert.deepEqual(Object.keys(varietyEvaluators).sort(), ["variety.fingerprint", "variety.frozen", "variety.markers"]);
  for (const id of ["H16", "H17", "H18", "H19", "H20"]) assert.ok(hypotheses.get(id)?.validate.startsWith("Needs pages outside the test sites"), id);
  for (const id of ["H18", "H20"]) assert.ok(hypotheses.get(id).limit.includes("Our claim, a hint only; no number is used as a cutoff."), id);
  assert.ok(hypotheses.get("H16").limit.includes("maxHueDeg"), "H16 names the GR10 coupling");
  for (const phrase of ["requestAnimationFrame", "canvas", "price"]) assert.ok(hypotheses.get("H19").limit.includes(phrase), phrase);
});

const recent = (distances) => distances.map((d, i) => ({ at: `2026-11-${String(20 - i).padStart(2, "0")}T10:00:00.000Z`, distance: d }));
const page = { sequence: ["hero:split", "proof:default", "cta:quiet"] };

test("UV1 hints when one of the last 5 other projects is closer than 0.35 and names it by date and distance", () => {
  const [hint] = run("UV1", { variety: { fingerprint: page, recent: recent([0.8, 0.6, 0.34, 0.9, 0.5]), pages: [] } });
  assert.equal(hint.level, "hint");
  assert.equal(hint.message, "This page is close to a recent project: the project checked on 2026-11-18 is at distance 0.34 (cutoff 0.35), among the last 5 other projects in the history. (hypothesis H16, H17, ui)");
  assert.deepEqual(hint.evidence, ["2026-11-20: distance 0.8", "2026-11-19: distance 0.6", "2026-11-18: distance 0.34", "2026-11-17: distance 0.9", "2026-11-16: distance 0.5"]);
  const [pass] = run("UV1", { variety: { fingerprint: page, recent: recent([0.8, 0.6, 0.35, 0.9, 0.5]), pages: [] } });
  assert.equal(pass.level, "pass");
  assert.equal(pass.message, "This page is at distance 0.35 or more from each of the last 5 other projects in the history; the closest was checked on 2026-11-18.");
  // Only the 5 newest other projects count: a sixth, older and identical, is left out.
  const [six] = run("UV1", { variety: { fingerprint: page, recent: recent([0.8, 0.6, 0.35, 0.9, 0.5, 0]), pages: [] } });
  assert.equal(six.level, "pass");
  // The distance prints at the resolution it is compared at: 0.3496 is under the cutoff and says so.
  const [near] = run("UV1", { variety: { fingerprint: page, recent: recent([0.8, 0.3496]), pages: [] } });
  assert.equal(near.level, "hint");
  assert.equal(near.message, "This page is close to a recent project: the project checked on 2026-11-19 is at distance 0.3496 (cutoff 0.35), among the last 2 other projects in the history. (hypothesis H16, H17, ui)");
  assert.deepEqual(near.evidence, ["2026-11-20: distance 0.8", "2026-11-19: distance 0.3496"]);
  // No other project in the history: nothing to compare.
  assert.deepEqual(run("UV1", { variety: { fingerprint: page, recent: [], pages: [] } }), []);
});

test("UV2 hints on a layout twice in a row and on a page that shares the sequence, and passes otherwise", () => {
  const [twice] = run("UV2", { variety: { fingerprint: { sequence: ["hero:split", "proof:grid", "proof:grid", "cta:quiet"] }, recent: [], pages: [] } });
  assert.equal(twice.level, "hint");
  assert.equal(twice.message, "The layout proof:grid appears twice in a row on this page. (hypothesis H18, ui)");
  const pages = [{ page: "about.html", sequence: ["hero:split"] }, { page: "pricing.html", sequence: [...page.sequence] }];
  const [shared] = run("UV2", { variety: { fingerprint: page, recent: [], pages } });
  assert.equal(shared.level, "hint");
  assert.equal(shared.message, "pricing.html shares this page's sequence of section layouts. (hypothesis H18, ui)");
  assert.deepEqual(shared.evidence, ["sequence: hero:split, proof:default, cta:quiet"]);
  const [pass] = run("UV2", { variety: { fingerprint: page, recent: [], pages: [{ page: "about.html", sequence: ["hero:split", "cta:quiet"] }] } });
  assert.equal(pass.level, "pass");
  assert.equal(pass.message, "No layout appears twice in a row, and no other checked page of this project shares this sequence.");
  // A page with no section has no sequence to compare.
  assert.deepEqual(run("UV2", { variety: { fingerprint: { sequence: [] }, recent: [], pages: [{ page: "a.html", sequence: [] }] } }), []);
});

const marker = (id) => ({ id, name: "Marker " + id, at: "." + id });

test("UV3 hints with 3 markers and passes with 2, listing the markers read", () => {
  const [hint] = run("UV3", { variety: { markers: ["pill-hero", "faded-marquee", "pricing-trio"].map(marker) } });
  assert.equal(hint.level, "hint");
  assert.equal(hint.message, "The page stacks 3 cliché markers (cutoff 3): Marker pill-hero, Marker faded-marquee, Marker pricing-trio. (hypothesis H19, ui)");
  assert.deepEqual(hint.evidence, ["Marker pill-hero: .pill-hero", "Marker faded-marquee: .faded-marquee", "Marker pricing-trio: .pricing-trio"]);
  const [pass] = run("UV3", { variety: { markers: ["pill-hero", "faded-marquee"].map(marker) } });
  assert.equal(pass.level, "pass");
  assert.equal(pass.message, "The page shows 2 cliché markers (cutoff 3): Marker pill-hero, Marker faded-marquee.");
  const [none] = run("UV3", { variety: { markers: [] } });
  assert.equal(none.message, "The page shows no cliché marker.");
});

const frozenLook = { surfaces: 3, radii: [8], oneRadius: true, hairline: true, elevation: false };
const oneFont = { families: [{ family: "Inter", glyphs: 900 }] };
const gray = { area: [{ hex: "#ffffff", pct: 80 }, { hex: "#1a1a1a", pct: 15 }, { hex: "#e5e5e5", pct: 5 }] };

test("UV4 hints only when all four traits hold, and names each", () => {
  const [hint] = run("UV4", { variety: { frozen: frozenLook }, type: oneFont, color: gray });
  assert.equal(hint.level, "hint");
  assert.equal(
    hint.message,
    "The look is frozen: every one of the 3 surfaces has the radius 8 px; every surface has a hairline border and none has a shadow; Inter is the only font rendered; every color of the first view is a neutral gray. (hypothesis H20, ui)",
  );
  const cases = [
    { variety: { frozen: { ...frozenLook, oneRadius: false, radii: [4, 8] } }, type: oneFont, color: gray },
    { variety: { frozen: { ...frozenLook, elevation: true } }, type: oneFont, color: gray },
    { variety: { frozen: { ...frozenLook, hairline: false } }, type: oneFont, color: gray },
    { variety: { frozen: frozenLook }, type: { families: [{ family: "Inter" }, { family: "Georgia" }] }, color: gray },
    { variety: { frozen: frozenLook }, type: oneFont, color: { area: [...gray.area, { hex: "#23399a", pct: 3 }] } },
    { variety: { frozen: { ...frozenLook, surfaces: 0, radii: [], oneRadius: false, hairline: false } }, type: oneFont, color: gray },
  ];
  for (const m of cases) {
    const [f] = run("UV4", m);
    assert.equal(f.level, "pass", JSON.stringify(m));
    assert.ok(f.message.startsWith("The look is not frozen:"), f.message);
  }
  const [pass] = run("UV4", cases[4]);
  assert.equal(pass.message, "The look is not frozen: not every color of the first view is a neutral gray.");
  // Without the type or the color report the traits cannot be read.
  assert.deepEqual(run("UV4", { variety: { frozen: frozenLook }, type: null, color: gray }), []);
});

test("the variety measurer brings the type and color measurers it reads", () => {
  assert.deepEqual(measurersFor([uv("UV4")]).map((m) => m.name).sort(), ["color", "type", "variety"]);
  assert.deepEqual(measurersFor([uv("UR1")]).map((m) => m.name), ["layout"]);
});
