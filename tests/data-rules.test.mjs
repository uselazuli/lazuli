import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { parse } from "yaml";
import { privateStrings, privateHits, PRIVATE_SKIP } from "./helpers/private.mjs";
import { makeFinding } from "../src/report/finding.mjs";
import { applyBreaks } from "../src/project/match.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const hypText = await readFile(fileURLToPath(new URL("../rules/data/HYPOTHESES.md", import.meta.url)), "utf8").catch(() => "");
const hypotheses = parseHypotheses(hypText);
const rules = kit.rules.filter((r) => r.area === "data");
const dc = rules.filter((r) => r.id.startsWith("DC"));
const dd = rules.filter((r) => r.id.startsWith("DD"));
const FIELDS = ["rule", "why", "test", "example", "counterexample"];
const stubRules = parse(await readFile(fileURLToPath(new URL("../scripts/stub-rules/chart.yaml", import.meta.url)), "utf8"));

test("data loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "data");
  assert.ok(area, "data area");
  assert.deepEqual(area.prefixes, ["DC", "DD", "DR"]);
  assert.equal(area.title, "Data");
  assert.equal(area.order, 90);
  assert.deepEqual(area.skills, ["lazuli-data-charts-and-dashboards"]);
  assert.ok(dc.length >= 8, `${dc.length} DC rules`);
  assert.ok(dd.length >= 6, `${dd.length} DD rules`);
  assert.deepEqual(dc.map((r) => r.id), ["DC1", "DC2", "DC3", "DC4", "DC5", "DC6", "DC7", "DC8"]);
  assert.deepEqual(dd.map((r) => r.id), ["DD1", "DD2", "DD3", "DD4", "DD5", "DD6"]);
  for (const r of [...dc, ...dd]) {
    assert.equal(r.moment, "create", r.id);
    assert.equal(r.skill, "lazuli-data-charts-and-dashboards", r.id);
    assert.equal(r.measure, undefined, r.id);
    assert.equal(r.threshold, undefined, r.id);
  }
});

test("every DC and DD rule says who checks it", () => {
  assert.ok(dc.length + dd.length > 0, "no DC or DD rules");
  for (const r of [...dc, ...dd]) assert.match(r.test, /check-design|reviewer|first look/, r.id);
});

test("no DC or DD rule states a size, count or distance", () => {
  assert.ok(dc.length + dd.length > 0, "no DC or DD rules");
  for (const r of [...dc, ...dd]) {
    for (const k of FIELDS) assert.ok(!/\d+\s*(px|colors?|%)|delta e/i.test(r[k]), `${r.id}.${k}: ${r[k]}`);
  }
});

// Each DC rule a DR rule checks names it in its test text.
test("the DC test texts point to their DR ids", () => {
  const pointers = { DC1: ["DR6"], DC3: ["DR1"], DC4: ["DR3"], DC5: ["DR4", "DR5"], DC6: ["DR3", "DR5"], DC8: ["DR2"] };
  for (const [id, drs] of Object.entries(pointers)) {
    const r = rules.find((x) => x.id === id);
    assert.ok(r, id);
    for (const dr of drs) assert.match(r.test, new RegExp(`\\b${dr}\\b`), `${id} test lacks ${dr}: ${r.test}`);
  }
  for (const r of dd) for (const k of [...FIELDS, "source"]) assert.ok(!/\bDR\d/.test(r[k]), `${r.id}.${k}`);
});

test("DC6 and DC7 are norms naming 1.4.1 and 1.1.1 at level A", () => {
  for (const [id, sc, name] of [["DC6", "1.4.1", "Use of Color"], ["DC7", "1.1.1", "Non-text Content"]]) {
    const r = rules.find((x) => x.id === id);
    assert.ok(r, id);
    assert.equal(r.origin, "norm", id);
    assert.notEqual(r.status, "hypothesis", id);
    assert.ok(r.rule.includes(`WCAG 2.2 ${sc} ${name} (level A)`), `${id} rule names ${sc}`);
    assert.ok(r.source.includes(sc), `${id} source names ${sc}`);
    assert.ok(r.when_to_break.startsWith(`No break waives ${sc}.`), `${id} is never waived`);
  }
  const dc6 = rules.find((x) => x.id === "DC6");
  assert.ok(dc6.rule.includes("Color is not used as the only visual means of conveying information"));
  assert.ok(dc6.rule.includes("a difference in lightness with a contrast ratio of at least 3:1 between the colors"), "DC6 lightness cue at 3:1");
  assert.ok(dc6.source.includes("contrast ratio of 3:1 or greater"), "DC6 cites the 3:1 note of Understanding 1.4.1");
  assert.ok(rules.find((x) => x.id === "DC7").rule.includes("(our claim)"), "the table clause of DC7 is our claim");
  assert.ok(rules.find((x) => x.id === "DC7").rule.includes("as a table"), "DC7 names the table");
});

test("DC8 is a hypothesis with H1", () => {
  const r = rules.find((x) => x.id === "DC8");
  assert.ok(r, "DC8");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.origin, "hypothesis");
  assert.equal(r.hypothesis, "H1");
  assert.ok(hypotheses.has("H1"), "H1 row");
  for (const x of [...dc, ...dd].filter((x) => x.id !== "DC8")) {
    assert.notEqual(x.status, "hypothesis", x.id);
    assert.equal(x.hypothesis, undefined, x.id);
  }
});

test("the H1 cutoff is the pre-measurement 12", () => {
  const row = hypotheses.get("H1")?.limit ?? "";
  assert.ok(row.startsWith("Cutoff: minLabelPx 12. "), `H1: ${row}`);
  assert.ok(row.includes("How it was picked:"), "H1 says how it was picked");
  assert.ok(row.includes("set before any chart was measured"), "H1 picked before measuring");
  assert.ok(row.includes("Observed so far, not evidence (local fixtures only): rainbow.html"), "H1 observed line");
  assert.ok(row.includes("canvas text is not read"), "H1 limit on canvas");
  assert.ok(hypText.includes("charts and dashboards"), "header names charts and dashboards");
  assert.ok(hypText.includes("before any chart was measured"), "header says before any chart was measured");
});

test("every data source rule cites an opened page", () => {
  for (const r of rules.filter((r) => r.origin === "source" || r.origin === "norm")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened 20\d\d-\d\d-\d\d/, r.id);
  }
  for (const r of rules.filter((r) => r.origin === "hypothesis")) {
    assert.ok(r.source.startsWith("Our claim"), `${r.id} source starts with Our claim`);
  }
});

test("DC5 and DD5 name their skills, not other areas' ids", () => {
  const dc5 = rules.find((x) => x.id === "DC5");
  const dd5 = rules.find((x) => x.id === "DD5");
  assert.ok(dc5.rule.includes("lazuli-color-states-and-signals"), "DC5 names the color skill");
  assert.ok(dd5.rule.includes("lazuli-ui-states-and-system"), "DD5 names the ui states skill");
  for (const r of [dc5, dd5]) {
    for (const k of [...FIELDS, "source"]) assert.ok(!/\b(ES|US)\d/.test(r[k]), `${r.id}.${k}`);
  }
});

test("no data rule ships a section template", () => {
  for (const r of rules) {
    for (const k of ["rule", "example", "counterexample"]) {
      const v = String(r[k]).toLowerCase();
      for (const bad of ["<div", "<section", "three cards"]) assert.ok(!v.includes(bad), `${r.id}.${k} has ${bad}`);
    }
  }
});

test("the area summary is under 200 characters and the router repeats it", async () => {
  const area = kit.areas.find((a) => a.area === "data");
  assert.ok(area, "data area");
  assert.equal(
    area.summary,
    "Charts and dashboards whose message shows at first look: bars from zero, readable labels, series named at the data, few colors, and colors that stay apart for color vision deficiencies.",
  );
  assert.ok(area.summary.length < 200, `${area.summary.length} characters`);
  const router = await readFile(fileURLToPath(new URL("../skills/lazuli/SKILL.md", import.meta.url)), "utf8");
  assert.ok(router.includes(area.summary), "router lacks the data summary");
});

test("the data skill scaffold cites DC1 and its rules file", async () => {
  const text = (await readFile(fileURLToPath(new URL("../skills/lazuli-data-charts-and-dashboards/SKILL.md", import.meta.url)), "utf8")).replace(/\r\n/g, "\n");
  assert.match(text, /^---\nname: lazuli-data-charts-and-dashboards\ndescription: "Use when /);
  assert.ok(text.includes("DC1") && text.includes("../lazuli/rules/data/charts.yaml"));
});

test("charts and color blindness of charts route to data, not to the color signals skill", async () => {
  const color = (await readFile(fileURLToPath(new URL("../skills/lazuli-color-states-and-signals/SKILL.md", import.meta.url)), "utf8")).replace(/\r\n/g, "\n");
  const desc = color.match(/^description:\s*(.+)$/m)[1];
  for (const w of ["chart", "legend", "heatmap"]) assert.ok(!desc.includes(w), `color description still names ${w}`);
  const router = await readFile(fileURLToPath(new URL("../skills/lazuli/SKILL.md", import.meta.url)), "utf8");
  const line = router.split(/\r?\n/).find((l) => l.startsWith("- **Color**"));
  assert.ok(line && !line.includes("charts"), line);
});

// ---- the DR review rules, H2 to H5 ----
const dr = rules.filter((r) => r.id.startsWith("DR"));
const byId = (id) => rules.find((r) => r.id === id);
const CHART_MEASURES = ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.categories", "chart.cvd"];

test("every chart id has a DR rule", () => {
  assert.deepEqual(dr.map((r) => r.id), ["DR1", "DR2", "DR3", "DR4", "DR5", "DR6"]);
  for (const r of dr) {
    assert.equal(r.moment, "review", r.id);
    assert.equal(r.skill, "lazuli-data-charts-and-dashboards", r.id);
  }
  for (const m of CHART_MEASURES) assert.equal(dr.filter((r) => r.measure === m).length, 1, m);
  assert.deepEqual(dr.filter((r) => r.measure).map((r) => [r.id, r.measure]), [
    ["DR1", "chart.baseline"], ["DR2", "chart.label-size"], ["DR3", "chart.direct-labels"], ["DR4", "chart.categories"], ["DR5", "chart.cvd"],
  ]);
  assert.equal(byId("DR6").measure, undefined);
});

// A row carries "Cutoff: key value, key value." as a fixed phrase, built from the rule data (as in ui-rules).
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));

test("the data cutoffs are the pre-measurement values", () => {
  const expected = {
    DR2: { minLabelPx: 12 },
    DR4: { maxCategories: 6, minSaturation: 60, minLightness: 25, maxLightness: 75 },
    DR5: { minDeltaE: 10, minSaturation: 60, minLightness: 25, maxLightness: 75 },
  };
  for (const [id, t] of Object.entries(expected)) {
    assert.deepEqual(byId(id)?.threshold, t, id);
    assert.ok(cutoffMatches(byId(id), hypotheses), `${id} cutoff is not the Cutoff phrase of ${byId(id).hypothesis}`);
  }
  assert.equal(byId("DR1").threshold, undefined);
  assert.equal(byId("DR3").threshold, undefined);
  const wrong = { DR2: [["minLabelPx", 11], ["minLabelPx", 14]], DR4: [["maxCategories", 5], ["maxCategories", 8], ["minSaturation", 50]], DR5: [["minDeltaE", 5], ["minDeltaE", 15], ["minDeltaE", 20], ["minSaturation", 50]] };
  for (const [id, list] of Object.entries(wrong)) {
    const r = byId(id);
    for (const [k, v] of list) assert.equal(cutoffMatches({ ...r, threshold: { ...r.threshold, [k]: v } }, hypotheses), false, `${id} ${k} ${v}`);
  }
  // The stub rules carry the same values (scripts/stub-rules/chart.yaml says a test checks it).
  for (const m of ["chart.label-size", "chart.categories", "chart.cvd"]) {
    const stub = stubRules.find((s) => s.measure === m);
    assert.deepEqual(stub.threshold, dr.find((r) => r.measure === m).threshold, m);
  }
});

test("the categories and cvd saturation keys are those of color PA4", () => {
  const pa4 = kit.rules.find((r) => r.id === "PA4");
  assert.ok(pa4 && pa4.threshold, "PA4");
  const { maxPct, ...keys } = pa4.threshold;
  assert.equal(typeof maxPct, "number");
  for (const id of ["DR4", "DR5"]) {
    const t = byId(id).threshold;
    assert.deepEqual({ minSaturation: t.minSaturation, minLightness: t.minLightness, maxLightness: t.maxLightness }, keys, id);
  }
  // DR4's source names where the count and the definition come from (a hypothesis, not a source).
  const r = byId("DR4");
  assert.equal(r.origin, "hypothesis");
  for (const w of ["ES8", "H19", "H2"]) assert.match(r.source, new RegExp(`\\b${w}\\b`), w);
});

test("DR5 cites the model page opened and marks what it does not say", async () => {
  const header = await readFile(fileURLToPath(new URL("../src/measure/in-page/cvd.js", import.meta.url)), "utf8");
  const url = header.match(/https:\/\/www\.inf\.ufrgs\.br\/\S+?\.html/)[0];
  const r = byId("DR5");
  assert.equal(r.origin, "source");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H4");
  assert.ok(r.source.includes(url), r.source);
  assert.match(r.source, /opened 20\d\d-\d\d-\d\d/);
  // The page names no color space (the cvd.js header says so); the space is our claim.
  assert.ok(header.includes("names no color space"), "the header says the page is silent on the space");
  assert.ok(r.source.includes("linear sRGB (our claim)"), r.source);
  assert.ok(r.source.includes("severity 1.0"), r.source);
  assert.ok(r.test.includes("charts-<width>.png"), r.test);
  assert.ok(hypotheses.get("H4").limit.includes("severities below 1"), "H4 limit on severity");
});

test("DR3 borrows 1.4.1 as a hypothesis", () => {
  const r = byId("DR3");
  assert.equal(r.origin, "hypothesis");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H2");
  assert.ok(r.source.includes("1.4.1"), r.source);
  assert.ok(r.source.includes("never a norm fail"), r.source);
  const h2 = hypotheses.get("H2").limit;
  for (const w of ["LEGEND_WORD", "SWATCH_PX", "LABEL_GAP_PX", "axis texts"]) assert.ok(h2.includes(w), `H2 lacks ${w}`);
  assert.ok(h2.startsWith("Our claim, a hint only; no number is used as a cutoff. "), h2);
});

test("DR6 is judged at first look and the CLI never says a chart is clear", () => {
  const r = byId("DR6");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H5");
  assert.equal(r.threshold, undefined);
  assert.ok(r.test.includes("first look"), r.test);
  assert.ok(r.test.includes("the CLI never says a chart is clear"), r.test);
  for (const w of ["Understand:", "lazuli capture", "record-first-look", "reviewer"]) assert.ok(r.test.includes(w), `DR6 test lacks ${w}`);
  // The first look never gets the review sheet.
  assert.ok(!r.test.includes("charts-"), r.test);
});

test("every DR rule with a measure says what is not read", () => {
  for (const r of dr.filter((x) => x.measure)) {
    assert.ok(r.test.includes("Not read:"), `${r.id}: ${r.test}`);
    assert.ok(r.test.includes("clip paths other than one rect"), r.id);
    assert.ok(r.test.includes("gradient paints"), r.id);
  }
  for (const id of ["DR1", "DR2", "DR3"]) assert.ok(byId(id).test.includes("canvas chart"), id);
  assert.ok(byId("DR3").test.includes("a legend whose markup lacks the word"), "DR3 names the legend word limit");
});

// Every rule id named in the text of a data rule resolves to a kit rule. A hex color (#DC2626) is never a rule
// id: the data prefixes DC and DD are also hex digits.
const TEXT_FIELDS = ["rule", "why", "source", "when_to_break", "break_effect", "test", "example", "counterexample"];
const prefixes = kit.areas.flatMap((a) => a.prefixes ?? []);
const idPattern = new RegExp(`(?<!#)\\b(?:${prefixes.join("|")})\\d+\\b`, "g");

test("every rule id mentioned in data rule text exists", () => {
  const known = new Set(kit.rules.map((r) => r.id));
  const found = new Map();
  for (const r of rules) for (const k of TEXT_FIELDS) for (const id of String(r[k] ?? "").match(idPattern) ?? []) if (id !== r.id) found.set(id, r.id);
  for (const id of ["DR1", "DR2", "DR3", "DR4", "DR5", "DR6", "DC3", "DC4", "DC6", "ES8", "PA4"]) assert.ok(found.has(id), `${id} is not mentioned`);
  for (const [id, by] of found) assert.ok(known.has(id), `${by} mentions ${id}, which is not a rule`);
  assert.equal("#DC2626 and #DD1100".match(idPattern), null);
});

test("every DR hypothesis has an H row that is used", () => {
  for (const r of rules.filter((x) => x.status === "hypothesis")) {
    const ids = [r.hypothesis].flat();
    assert.ok(ids.length > 0 && ids.every((id) => hypotheses.has(id)), `${r.id} hypothesis ids`);
  }
  for (const id of hypotheses.keys()) assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  assert.deepEqual([...hypotheses.keys()], ["H1", "H2", "H3", "H4", "H5"]);
  for (const r of dr.filter((x) => x.origin === "hypothesis")) assert.equal(r.status, "hypothesis", r.id);
});

test("every data H row says how it was picked and observes local fixtures only", async (t) => {
  const OBSERVED = "Observed so far, not evidence (local fixtures only): ";
  for (const [id, row] of hypotheses) {
    assert.ok(row.limit.includes("How it was picked:"), `${id} says how it was picked`);
    assert.ok(row.limit.includes(OBSERVED), `${id} observed line`);
    assert.ok(row.limit.includes("Limits"), `${id} limits`);
  }
  // No real site is named in a data H row.
  await t.test("HYPOTHESES.md names no private string", async (st) => {
    const strings = await privateStrings();
    if (strings.length === 0) return st.skip(PRIVATE_SKIP);
    assert.deepEqual(privateHits(hypText, strings), [], "HYPOTHESES.md names a real site");
  });
  assert.ok(hypotheses.get("H3").limit.startsWith("Cutoff: maxCategories 6, minSaturation 60, minLightness 25, maxLightness 75. "));
  assert.ok(hypotheses.get("H3").limit.includes("color H19") && hypotheses.get("H3").limit.includes("color H2"));
  assert.ok(hypotheses.get("H4").limit.startsWith("Cutoff: minDeltaE 10, minSaturation 60, minLightness 25, maxLightness 75. "));
  assert.ok(hypotheses.get("H5").limit.includes("an agent's reading is not a person's"));
});

// WCAG 1.4.1 and 1.1.1 are norms: a declared break never waives them.
test("a break on DC6 or DC7 leaves the finding a fail", () => {
  const findings = ["DC6", "DC7"].map((id) => makeFinding(byId(id), 1440, "fail", `${id} failed.`));
  assert.deepEqual(findings.map((f) => f.level), ["fail", "fail"]);
  const breaks = ["DC6", "DC7"].map((rule) => ({ rule, piece: "Home", status: "kept", effect: "Colors only." }));
  const known = new Set(kit.rules.map((r) => r.id));
  const out = applyBreaks(findings, breaks, [{ piece: "Home" }], kit.rules, known);
  assert.deepEqual(out.findings.map((f) => f.level), ["fail", "fail"]);
  assert.deepEqual(out.applied, []);
  assert.deepEqual(out.unapplied.map((u) => [u.rule, u.reason]), [["DC6", "a norm is never waived"], ["DC7", "a norm is never waived"]]);
  // A break on a DR rule (not a norm) is applied, so the norm case above is not vacuous.
  const dr3 = makeFinding(byId("DR3"), 1440, "hint", "Legend only.");
  const applied = applyBreaks([dr3], [{ rule: "DR3", piece: "Home", status: "kept", effect: "Dense lines." }], [{ piece: "Home" }], kit.rules, known);
  assert.equal(applied.findings[0].level, "break");
});

test("DC6 marks its lightness inference as our claim", () => {
  assert.ok(byId("DC6").rule.includes("A smaller difference in lightness is color alone (our claim)."), byId("DC6").rule);
});
