import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { applyBreaks } from "../src/project/match.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const rules = kit.rules.filter((r) => r.area === "ux");
const xf = rules.filter((r) => r.id.startsWith("XF"));
const xm = rules.filter((r) => r.id.startsWith("XM"));
const xr = rules.filter((r) => r.id.startsWith("XR"));
const hypotheses = parseHypotheses(await readFile(fileURLToPath(new URL("../rules/ux/HYPOTHESES.md", import.meta.url)), "utf8"));

test("ux loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "ux");
  assert.ok(area, "ux area");
  assert.deepEqual(area.prefixes, ["XF", "XM", "XR"]);
  assert.ok(xf.length >= 7, `${xf.length} XF rules`);
  assert.ok(xm.length >= 6, `${xm.length} XM rules`);
});

test("every XF and XM rule says who checks it", () => {
  assert.ok(xf.length + xm.length > 0, "no XF or XM rules");
  for (const r of [...xf, ...xm]) assert.match(r.test, /check-design|record-task|reviewer/, r.id);
});

test("XF3 is checked by the tester's recall", () => {
  const xf3 = rules.find((r) => r.id === "XF3");
  assert.ok(xf3, "XF3");
  assert.ok(xf3.test.includes("record-task"), xf3.test);
});

test("XF and XM rules carry no hypothesis status yet", () => {
  for (const r of [...xf, ...xm]) {
    assert.notEqual(r.status, "hypothesis", r.id);
    assert.equal(r.hypothesis, undefined, r.id);
    assert.equal(r.measure, undefined, r.id);
    assert.equal(r.moment, "create", r.id);
    assert.equal(r.skill, "lazuli-ux-flows-and-forms", r.id);
  }
});

test("every ux source rule cites an opened page", () => {
  for (const r of rules.filter((r) => r.origin === "source")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/, r.id);
  }
});

test("no ux rule ships a section template", () => {
  for (const r of rules) {
    for (const k of ["rule", "example", "counterexample"]) {
      const v = String(r[k]).toLowerCase();
      for (const bad of ["<div", "<section", "three cards"]) assert.ok(!v.includes(bad), `${r.id}.${k} has ${bad}`);
    }
  }
});

test("XF5 and XM3 are WCAG norms and a declared break does not waive them", () => {
  for (const id of ["XF5", "XM3"]) {
    const r = rules.find((x) => x.id === id);
    assert.equal(r?.origin, "norm", id);
    const findings = [{ ruleId: id, level: "fail", message: `${id} failed.` }];
    const breaks = [{ rule: id, piece: "Signup form", status: "kept", effect: "Faster." }];
    const { findings: out, unapplied } = applyBreaks(findings, breaks, [{ piece: "Signup form" }], kit.rules, kit.rules.map((x) => x.id));
    assert.equal(out[0].level, "fail", id);
    assert.ok(out[0].evidence.includes("A declared break on Signup form does not waive a norm, so this stays a fail and the break was not applied."), id);
    assert.deepEqual(unapplied, [{ rule: id, piece: "Signup form", reason: "a norm is never waived" }], id);
  }
});

test("the area summary is under 200 characters and the router repeats it", async () => {
  const area = kit.areas.find((a) => a.area === "ux");
  assert.ok(area, "ux area");
  assert.equal(
    area.summary,
    "Flows that cut the steps nobody needs and keep one moment worth remembering, forms that ask little and recover from errors, checked by a simulated task with the audience profile.",
  );
  assert.ok(area.summary.length < 200, `${area.summary.length} characters`);
  const router = await readFile(fileURLToPath(new URL("../skills/lazuli/SKILL.md", import.meta.url)), "utf8");
  assert.ok(router.includes(area.summary), "router lacks the ux summary");
});

const MEASURE_IDS = ["forms.labels", "forms.autocomplete", "forms.input-mode", "forms.required", "forms.errors", "forms.field-count"];
const NO_THRESHOLD = new Set(["forms.labels", "forms.autocomplete", "forms.input-mode", "forms.required", "forms.errors"]);

test("every forms id has an XR rule", () => {
  for (const id of MEASURE_IDS) {
    const used = rules.filter((r) => r.measure === id);
    assert.equal(used.length, 1, `${id} has ${used.length} rules`);
    const r = used[0];
    if (NO_THRESHOLD.has(id)) assert.equal(r.threshold, undefined, `${id} has no threshold`);
    else assert.ok(r.threshold && typeof r.threshold === "object", `${id} needs a threshold`);
  }
  const expected = { XR1: "forms.labels", XR2: "forms.autocomplete", XR3: "forms.input-mode", XR4: "forms.required", XR5: "forms.errors", XR6: "forms.field-count" };
  for (const [id, measure] of Object.entries(expected)) assert.equal(rules.find((r) => r.id === id)?.measure, measure, id);
  assert.deepEqual(xr.map((r) => r.id), ["XR1", "XR2", "XR3", "XR4", "XR5", "XR6", "XR7"]);
  for (const r of xr) {
    assert.equal(r.moment, "review", r.id);
    assert.equal(r.skill, r.id === "XR7" ? "lazuli-ux-task-test" : "lazuli-ux-flows-and-forms", r.id);
    // Detection is a guess, so no XR rule is a norm (a norm is a fail that a break never waives).
    assert.notEqual(r.origin, "norm", r.id);
  }
});

// A row carries "Cutoff: key value." as a fixed phrase; the test builds it from the rule data and matches it
// exactly, so a number among the observed values of the row can never satisfy it.
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));

test("the field count cutoff is the pre-measurement 6", () => {
  const r = rules.find((x) => x.measure === "forms.field-count");
  assert.deepEqual(r.threshold, { maxFields: 6 });
  assert.ok(cutoffMatches(r, hypotheses));
  for (const wrong of [5, 7, 8]) assert.equal(cutoffMatches({ ...r, threshold: { maxFields: wrong } }, hypotheses), false, String(wrong));
  for (const t of rules.filter((x) => x.threshold !== undefined)) assert.ok(cutoffMatches(t, hypotheses), t.id);
  assert.ok(
    hypotheses.get("H6").limit.startsWith(
      "Cutoff: maxFields 6. How it was picked: a round starting value, our claim, set before any form was measured; the stub used the same.",
    ),
    hypotheses.get("H6").limit,
  );
});

const TEXT_FIELDS = ["rule", "why", "source", "when_to_break", "break_effect", "test", "example", "counterexample", "works_when", "excess_when"];
const prefixes = kit.areas.flatMap((a) => a.prefixes ?? []);
// A hex color (#DC2626) is never a rule id: the data prefixes DC and DD are also hex digits.
const idPattern = new RegExp(`(?<!#)\\b(?:${prefixes.join("|")})\\d+\\b`, "g");

test("every rule id mentioned in ux rule text exists", () => {
  const known = new Set(kit.rules.map((r) => r.id));
  const found = new Map();
  for (const r of rules) for (const k of TEXT_FIELDS) for (const id of String(r[k] ?? "").match(idPattern) ?? []) if (id !== r.id) found.set(id, r.id);
  for (const id of ["XR1", "XR2", "XR3", "XR4", "XR5", "XR6", "AR1"]) assert.ok(found.has(id), `${id} is not mentioned`);
  for (const [id, by] of found) assert.ok(known.has(id), `${by} mentions ${id}, which is not a rule`);
});

test("each XM rule points to its XR rule in its test", () => {
  const pairs = { XM1: "XR1", XM2: "XR3", XM3: "XR2", XM4: "XR4", XM5: "XR5", XM6: "XR6" };
  for (const [xmId, xrId] of Object.entries(pairs)) {
    const r = rules.find((x) => x.id === xmId);
    assert.ok(new RegExp(`\\b${xrId}\\b`).test(r.test), `${xmId} test: ${r.test}`);
  }
});

test("XR7 says the CLI never acts on the page", () => {
  const r = rules.find((x) => x.id === "XR7");
  assert.ok(r, "XR7");
  assert.equal(r.measure, undefined);
  assert.equal(r.threshold, undefined);
  assert.ok(r.test.includes("record-task"), r.test);
  assert.ok(r.test.includes("the CLI never acts on the page"), r.test);
});

test("every XR rule is a hypothesis with an H row that is used", () => {
  const own = new Map();
  for (const r of xr) {
    assert.equal(r.status, "hypothesis", r.id);
    const ids = [r.hypothesis].flat();
    assert.equal(ids.length, 1, r.id);
    assert.ok(hypotheses.has(ids[0]), `${r.id} hypothesis ${ids[0]}`);
    assert.ok(!own.has(ids[0]), `${ids[0]} used by ${own.get(ids[0])} and ${r.id}`);
    own.set(ids[0], r.id);
  }
  assert.deepEqual([...hypotheses.keys()], ["H1", "H2", "H3", "H4", "H5", "H6", "H7"]);
  for (const id of hypotheses.keys()) assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  for (const r of rules.filter((x) => x.measure || x.threshold !== undefined)) assert.equal(r.status, "hypothesis", r.id);
  for (const id of ["H1", "H2", "H3", "H4", "H5"]) assert.ok(hypotheses.get(id).limit.startsWith("Our claim, a hint only; no number is used as a cutoff."), id);
  for (const id of hypotheses.keys()) {
    const row = hypotheses.get(id);
    assert.ok(row.limit.includes("Observed so far, not evidence:"), id);
    assert.ok(row.limit.includes("How it was picked:"), id);
    assert.ok(!row.limit.includes(String.fromCharCode(0x2014)), id);
  }
});

test("the H rows state the limits of the forms reading and of the walk", async () => {
  const limit = (id) => hypotheses.get(id).limit;
  // F6: the numeric words are a definition kept as written; their false readings are stated.
  assert.ok(limit("H3").includes("promo, coupon and invite codes, tracking numbers and postal codes with letters read as numeric"), limit("H3"));
  // There is no login-name purpose: a username token counts only where the words read as another purpose.
  assert.ok(limit("H2").includes('a login field named only "Username" has no purpose, so a missing autocomplete="username" is not flagged'), limit("H2"));
  assert.ok(limit("H2").includes('autocomplete="username" on it reads as missing'), limit("H2"));
  // F21: a collapsed menu at 390 px ends a walk on a real site.
  assert.ok(limit("H7").includes("at 390 px a collapsed menu button is a stop on a real site"), limit("H7"));
  assert.ok(hypotheses.get("H7").validate.includes("the same task with people from the audience"), hypotheses.get("H7").validate);
  assert.ok(limit("H5").includes("the error state is staged"), limit("H5"));
  // Controls built from ARIA roles are not fields, so the forms checks never read or count them.
  for (const id of ["H1", "H2", "H3", "H4", "H6"]) {
    assert.ok(limit(id).includes("controls built from ARIA roles (a button with role checkbox, as in Radix or shadcn, or a div with role combobox) are not fields, so this check does not read them"), id);
  }
  // The walk's guard, as the code does it, and the reading the smoke made.
  assert.ok(limit("H7").includes("every page the walk opens on a site that is not local is checked before it loads"), limit("H7"));
  assert.ok(!hypotheses.get("H7").limit.includes("later in this plan"), "H7 is current");
  // Local targets are guarded too, and embedded frames are outside the guard; the UX notes say the same.
  const readme = await readFile(fileURLToPath(new URL("../docs/areas/notes/ux.md", import.meta.url)), "utf8");
  for (const text of [limit("H7"), readme]) {
    assert.ok(text.includes("a redirect or a script navigation to any host that is not local is stopped before it loads"), "local targets are guarded");
    assert.ok(text.includes("load as the page asks, outside") && text.includes("their content may appear in the screenshots"), "frames clause");
    assert.ok(!text.includes("a local target is opened as it is") && !text.includes("A local target is opened as it is"), "old local wording gone");
  }
  assert.ok(limit("H7").includes("Observed so far, not evidence: test site A at 390 px"), limit("H7"));
});

test("XR4 says that accepting a required mark departs from GOV.UK", () => {
  const xr4 = rules.find((r) => r.id === "XR4");
  assert.ok(xr4.source.includes("never mark mandatory fields with asterisks"), xr4.source);
  assert.ok(xr4.source.includes("Accepting a required mark, an asterisk included, departs from GOV.UK, which marks only optional fields (our claim, as in XM4)."), xr4.source);
});
