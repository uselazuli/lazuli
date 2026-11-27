import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const EMDASH = String.fromCharCode(0x2014);
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const rules = kit.rules.filter((r) => r.area === "accessibility");
const IDS = [
  "a11y.names", "a11y.alt", "a11y.lang", "a11y.title", "a11y.headings", "a11y.generic-links",
  "a11y.target-size", "a11y.focus-visible", "a11y.focus-obscured", "a11y.reflow", "a11y.text-spacing",
  "a11y.decorative-images", "layout.sideways",
];

test("accessibility loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "accessibility");
  assert.ok(area, "accessibility area");
  assert.equal(area.title, "Accessibility");
  assert.equal(area.order, 30);
  assert.deepEqual(area.prefixes, ["AP", "AO", "AU", "AR"]);
  assert.deepEqual(area.skills, ["lazuli-accessibility-check"]);
  assert.ok(rules.length >= 11, `${rules.length} rules`);
  for (const r of rules) {
    assert.ok(["AP", "AO", "AU", "AR"].includes(r.id.slice(0, 2)), r.id);
    assert.equal(r.moment, "check", r.id);
    assert.equal(r.skill, "lazuli-accessibility-check", r.id);
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === "string") assert.ok(!v.includes(EMDASH), `${r.id}.${k} has an em dash`);
    }
  }
});

test("every norm cites a WCAG 2.2 criterion", () => {
  const norms = rules.filter((r) => r.origin === "norm");
  assert.ok(norms.length >= 9, `${norms.length} norms`);
  for (const r of norms) {
    assert.match(r.source, /WCAG 2\.2, success criterion \d\.\d+\.\d+/, r.id);
    assert.match(r.source, /level (A|AA)\b/, `${r.id} names its level`);
  }
});

test("a norm never offers a break that waives it", () => {
  for (const r of rules.filter((x) => x.origin === "norm")) {
    assert.match(r.when_to_break, /never waives/i, `${r.id} says a break never waives it`);
  }
});

test("every a11y measure id has a rule", () => {
  for (const id of IDS) assert.ok(rules.some((r) => r.measure === id), `${id} has no rule`);
});

test("the WCAG values are the ones the page confirms", () => {
  const by = new Map(rules.map((r) => [r.measure, r]));
  assert.deepEqual(by.get("a11y.reflow").threshold, { width: 320 });
  assert.deepEqual(by.get("a11y.text-spacing").threshold, { lineHeight: 1.5, paragraphSpacing: 2, letterSpacing: 0.12, wordSpacing: 0.16 });
  assert.deepEqual(by.get("a11y.target-size").threshold, { minPx: 24 });
  const criterion = { "a11y.alt": "1.1.1", "a11y.reflow": "1.4.10", "a11y.text-spacing": "1.4.12", "a11y.title": "2.4.2", "a11y.focus-visible": "2.4.7", "a11y.focus-obscured": "2.4.11", "a11y.target-size": "2.5.8", "a11y.lang": "3.1.1", "a11y.names": "4.1.2" };
  for (const [measure, sc] of Object.entries(criterion)) {
    assert.ok(by.get(measure).source.includes(`criterion ${sc} `), `${measure} cites ${sc}`);
  }
});

test("thresholds are norms or accessibility hypotheses", async () => {
  const text = await readFile(fileURLToPath(new URL("../rules/accessibility/HYPOTHESES.md", import.meta.url)), "utf8");
  const map = parseHypotheses(text);
  const withThreshold = rules.filter((r) => r.threshold !== undefined);
  assert.ok(withThreshold.length >= 4);
  for (const r of withThreshold) {
    if (r.origin === "norm") continue;
    assert.equal(r.status, "hypothesis", r.id);
    const ids = [r.hypothesis].flat();
    assert.ok(ids.length > 0 && ids.every((id) => map.has(id)), `${r.id} hypothesis ids`);
  }
  for (const id of map.keys()) {
    assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  }
  const links = rules.find((r) => r.measure === "a11y.generic-links");
  assert.ok(links.threshold.phrases.includes("click here") && links.threshold.phrases.includes("saiba mais"));
});

test("the headings rule cites the technique page and gives hints, not failures", () => {
  const r = rules.find((x) => x.measure === "a11y.headings");
  assert.equal(r.origin, "source");
  assert.match(r.source, /https:\/\/www\.w3\.org\/WAI\/WCAG22\/Techniques\/general\/G141/);
});

// A row carries "Cutoff: key value, key value." as a fixed phrase; the test builds that phrase from the rule data
// and matches it exactly, so a number in the measured values of the row can never satisfy it.
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));

test("AP5 and AP6 load: AP5 cites the Reflow understanding page and has no threshold; H2 starts with the cutoff phrase", async () => {
  const ap5 = rules.find((r) => r.id === "AP5");
  const ap6 = rules.find((r) => r.id === "AP6");
  assert.ok(ap5 && ap6);
  assert.equal(ap5.measure, "layout.sideways");
  assert.equal(ap5.origin, "source");
  assert.equal(ap5.threshold, undefined);
  assert.ok(ap5.source.includes("https://www.w3.org/WAI/WCAG22/Understanding/reflow.html"), ap5.source);
  assert.ok(ap5.source.includes("opened 2026-11-27"), ap5.source);
  assert.ok(ap5.source.includes("our claim"), ap5.source);
  assert.equal(ap6.measure, "a11y.decorative-images");
  assert.equal(ap6.status, "hypothesis");
  assert.equal(ap6.hypothesis, "H2");
  assert.deepEqual(ap6.threshold, { minSidePx: 120 });
  const text = await readFile(fileURLToPath(new URL("../rules/accessibility/HYPOTHESES.md", import.meta.url)), "utf8");
  assert.ok(cutoffMatches(ap6, parseHypotheses(text)), `AP6 cutoff ${JSON.stringify(ap6.threshold)} is not the Cutoff phrase of H2`);
});
