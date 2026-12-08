import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { parse } from "yaml";
import { privateStrings, privateHits, PRIVATE_SKIP } from "./helpers/private.mjs";
import { CASE_WORD_LETTERS, MIN_WORD_LETTERS, WORD } from "../src/measure/content.mjs";
import * as cases from "../src/measure/cases.mjs";
import { CASES } from "../src/measure/extreme.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";
import { extremeEvaluators } from "../src/report/evaluators/extreme.mjs";
import { applyDeclarations } from "../src/project/match.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const fileText = (rel) => readFile(fileURLToPath(new URL(rel, import.meta.url)), "utf8").catch(() => "");
const hypText = await fileText("../rules/content/HYPOTHESES.md");
const hypotheses = parseHypotheses(hypText);
const rules = kit.rules.filter((r) => r.area === "content");
const cw = rules.filter((r) => r.id.startsWith("CW"));
const cv = rules.filter((r) => r.id.startsWith("CV"));
const byId = (id) => rules.find((r) => r.id === id);
const TEXT_KEYS = ["rule", "why", "test", "example", "counterexample"];

// `%` is matched on its own, since `\b` after `%` needs a word character next.
const COUNT_RE = /\d+\s*(?:(?:words?|characters?|chars?|percent)\b|%)/i;

test("content loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "content");
  assert.ok(area, "content area");
  assert.deepEqual(area.prefixes, ["CW", "CV", "CR"]);
  assert.equal(area.title, "Content");
  assert.equal(area.order, 80);
  assert.deepEqual(area.skills, ["lazuli-content-interface-writing", "lazuli-content-voice"]);
  assert.ok(cw.length >= 8, `${cw.length} CW rules`);
  assert.ok(cv.length >= 6, `${cv.length} CV rules`);
  assert.deepEqual(cw.map((r) => r.id), ["CW1", "CW2", "CW3", "CW4", "CW5", "CW6", "CW7", "CW8"]);
  assert.deepEqual(cv.map((r) => r.id), ["CV1", "CV2", "CV3", "CV4", "CV5", "CV6"]);
  for (const r of cw) assert.equal(r.skill, "lazuli-content-interface-writing", r.id);
  for (const r of cv) assert.equal(r.skill, "lazuli-content-voice", r.id);
  for (const r of [...cw, ...cv]) {
    assert.equal(r.moment, "create", r.id);
    assert.equal(r.measure, undefined, r.id);
    assert.equal(r.threshold, undefined, r.id);
  }
});

test("every CW and CV rule says who checks it", () => {
  assert.ok(cw.length + cv.length > 0, "no CW or CV rules");
  for (const r of [...cw, ...cv]) assert.match(r.test, /check-design|reviewer|swap test/, r.id);
});

test("the count pattern catches each planted kind", () => {
  for (const s of ["keep it under 5 words", "at most 1 word", "40 characters", "20 chars", "grows 30% longer", "30 % longer", "30 percent"]) {
    assert.ok(COUNT_RE.test(s), s);
  }
  for (const s of ["one name per thing", "WCAG 2.2 2.4.6", "H5 and H6"]) assert.ok(!COUNT_RE.test(s), s);
});

test("no CW or CV rule states a count", () => {
  assert.ok(cw.length + cv.length > 0, "no CW or CV rules");
  for (const r of [...cw, ...cv]) {
    for (const k of TEXT_KEYS) assert.ok(!COUNT_RE.test(r[k]), `${r.id}.${k}: ${r[k]}`);
  }
});

test("CW1, CW3, CW4, CW5 and CV2 are hypotheses with H1, H2, H4, H3 and H10", () => {
  for (const [id, h] of [["CW1", "H1"], ["CW3", "H2"], ["CW4", "H4"], ["CW5", "H3"], ["CV2", "H10"]]) {
    const r = byId(id);
    assert.ok(r, id);
    assert.equal(r.status, "hypothesis", id);
    assert.equal(r.origin, "hypothesis", id);
    assert.equal(r.hypothesis, h, id);
    assert.ok(hypotheses.has(h), `${h} row`);
  }
});

test("CW2 uses H5 and H6, CW7 uses H7 and H8, CW8 uses H9", () => {
  for (const [id, h] of [["CW2", ["H5", "H6"]], ["CW7", ["H7", "H8"]], ["CW8", "H9"]]) {
    const r = byId(id);
    assert.ok(r, id);
    assert.equal(r.status, "hypothesis", id);
    assert.equal(r.origin, "hypothesis", id);
    assert.deepEqual(r.hypothesis, h, id);
    for (const x of [h].flat()) assert.ok(hypotheses.has(x), `${x} row`);
  }
  const hyp = ["CW1", "CW2", "CW3", "CW4", "CW5", "CW7", "CW8", "CV2"];
  for (const r of [...cw, ...cv].filter((x) => !hyp.includes(x.id))) {
    assert.notEqual(r.status, "hypothesis", r.id);
    assert.equal(r.hypothesis, undefined, r.id);
  }
  const used = new Set(rules.flatMap((r) => [r.hypothesis ?? []].flat()));
  assert.deepEqual([...hypotheses.keys()], ["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10", "H11"]);
  for (const h of hypotheses.keys()) assert.ok(used.has(h), `${h} is used by no rule`);
});

test("the H2 and H7 rows start with the pre-measurement cutoff phrases", () => {
  assert.ok(hypotheses.get("H2")?.limit.startsWith("Cutoff: maxWords 5. "), `H2: ${hypotheses.get("H2")?.limit}`);
  assert.ok(hypotheses.get("H7")?.limit.startsWith("Cutoff: growth 1.3. "), `H7: ${hypotheses.get("H7")?.limit}`);
  for (const h of ["H2", "H7"]) {
    assert.ok(hypotheses.get(h).limit.includes("set before any page was measured"), `${h} picked before measuring`);
  }
  for (const h of ["H1", "H3", "H4", "H5", "H6", "H8", "H9", "H10"]) {
    assert.ok(!(hypotheses.get(h)?.limit ?? "").includes("Cutoff:"), `${h} has no cutoff`);
  }
  assert.ok(hypotheses.get("H1").limit.startsWith("Our claim, a hint only; no number is used as a cutoff. "), "H1 opening");
  for (const h of ["H1", "H4"]) {
    assert.ok(hypotheses.get(h).limit.includes("rule data, our claim, fixed before any page was read"), `${h} phrase list`);
  }
  for (const [h, row] of hypotheses) {
    assert.ok(row.limit.includes("How it was picked:"), `${h} says how it was picked`);
    assert.ok(row.limit.includes("Observed so far, not evidence: "), `${h} observed line`);
    assert.ok(!row.limit.includes("nothing measured yet"), `${h} gained its observations`);
  }
  assert.ok(hypText.includes("labels, messages, terms and content cases"), "header names labels, messages, terms and content cases");
});

test("CW6 is the 2.4.6 norm and says a break never waives it", () => {
  const r = byId("CW6");
  assert.equal(r.origin, "norm");
  assert.equal(r.status, undefined);
  assert.ok(r.rule.includes("Success Criterion 2.4.6 Headings and Labels (Level AA)"), r.rule);
  assert.ok(r.rule.includes("Headings and labels describe topic or purpose."), r.rule);
  assert.ok(r.source.includes("https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html"), r.source);
  assert.ok(r.test.includes("reviewer reads each heading and label"), r.test);
  assert.ok(r.test.includes("a declared break never waives it"), r.test);
  assert.ok(r.when_to_break.includes("A declared break never waives this norm."), r.when_to_break);
});

test("CW4 names XM5 and XR5 by id and 3.3.1 and 3.3.3 only as related reading", () => {
  const r = byId("CW4");
  for (const id of ["XM5", "XR5"]) assert.ok(r.test.includes(id) || r.rule.includes(id), `CW4 names ${id}`);
  for (const sc of ["3.3.1", "3.3.3"]) assert.ok(r.source.includes(sc), `CW4 source names ${sc}`);
  assert.ok(r.source.includes("Related reading"), r.source);
  const ids = new Set(kit.rules.map((x) => x.id));
  for (const r2 of [...cw, ...cv]) {
    for (const k of [...TEXT_KEYS, "source", "when_to_break"]) {
      for (const [id] of String(r2[k] ?? "").matchAll(/\b[A-Z]{2}\d{1,3}\b/g)) assert.ok(ids.has(id), `${r2.id}.${k} names ${id}`);
    }
  }
  assert.ok(byId("CW1").rule.includes("AU2") || byId("CW1").test.includes("AU2"), "CW1 names AU2");
  assert.ok(byId("CW8").rule.includes("lazuli-ui-states-and-system"), "CW8 names the ui states skill");
});

test("every content source rule cites an opened page", () => {
  for (const r of rules.filter((x) => x.origin === "source" || x.origin === "norm")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/, r.id);
  }
  for (const r of rules.filter((x) => x.origin === "hypothesis")) {
    assert.ok(r.source.startsWith("Our claim"), `${r.id} source starts with Our claim`);
  }
});

// The clauses the opened pages do not say are marked in the rule itself.
test("CV4 and CV5 mark their own claims in the rule text", () => {
  assert.ok(byId("CV4").rule.includes("Plainer and calmer for errors, money and loss; warmer for success and empty states (our claim)."), byId("CV4").rule);
  assert.ok(byId("CV5").rule.includes("of LAZULI.md (reading that section is our claim)"), byId("CV5").rule);
  assert.ok(byId("CV5").rule.includes("no design jargon either (our claim)."), byId("CV5").rule);
});

test("CV2 names the swap test and the CLI never says copy has a voice", () => {
  const r = byId("CV2");
  assert.ok(r.rule.includes("competitor"), r.rule);
  assert.ok(r.test.includes("swap test"), r.test);
  assert.ok(r.test.includes("the CLI never says copy has a voice"), r.test);
  assert.ok(hypotheses.get("H10").limit.includes("the CLI never says copy has a voice"), "H10");
});

test("no content rule or skill file holds U+2014", async () => {
  const dash = String.fromCharCode(0x2014);
  for (const rel of [
    "../rules/content/_area.yaml",
    "../rules/content/writing.yaml",
    "../rules/content/voice.yaml",
    "../rules/content/review.yaml",
    "../rules/content/HYPOTHESES.md",
    "../skills/lazuli-content-interface-writing/SKILL.md",
    "../skills/lazuli-content-voice/SKILL.md",
    "../templates/LAZULI.md",
  ]) {
    const text = await fileText(rel);
    assert.ok(text.length > 0, `${rel} is empty or missing`);
    assert.ok(!text.includes(dash), rel);
  }
});

test("examples and counterexamples are interface text, not markup", () => {
  for (const r of [...cw, ...cv]) {
    for (const k of ["example", "counterexample"]) assert.ok(!/<[a-z]/i.test(r[k]), `${r.id}.${k}`);
  }
});

test("the area summary is under 200 characters and the router repeats it", async () => {
  const area = kit.areas.find((a) => a.area === "content");
  assert.ok(area, "content area");
  assert.equal(
    area.summary,
    "Interface text and voice: generic or long labels, error message parts, one term per thing across screens, and what breaks with longer, Portuguese, empty, single and hundreds of items.",
  );
  assert.ok(area.summary.length < 200, `${area.summary.length} characters`);
  const router = await fileText("../skills/lazuli/SKILL.md");
  assert.ok(router.includes(area.summary), "router lacks the content summary");
  assert.ok(router.includes("`## Language`, `## Voice`, `## Mode`"), "router LAZULI.md list names Voice after Language");
});

test("the template has a Voice section and parsing it raises no problem", async () => {
  const text = await fileText("../templates/LAZULI.md");
  const voice = text.indexOf("\n## Voice\n");
  assert.ok(voice > text.indexOf("\n## Language\n"), "Voice after Language");
  assert.ok(voice < text.indexOf("\n## Mode\n"), "Voice before Mode");
  assert.ok(
    text.includes(
      'Three traits of how the product speaks, each as "this, not that", with one sample sentence each. Words you always use and words you avoid. How the tone changes in errors, empty states and success.',
    ),
  );
  const parsed = await readLazuliMd(fileURLToPath(new URL("../templates/", import.meta.url)));
  assert.ok(parsed, "template parsed");
  assert.deepEqual(parsed.problems, []);
});

// The review rules that check-design reads.
const cr = rules.filter((r) => r.id.startsWith("CR"));
const CONTENT_IDS = MEASURERS.filter((m) => ["content", "terms", "extreme"].includes(m.name)).flatMap((m) => m.ids);
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));
const byMeasure = (id) => cr.find((r) => r.measure === id);
// The two phrase lists, written here and not read from the stub.
const BUTTON_PHRASES = ["submit", "send", "ok", "okay", "go", "click", "click here", "button", "enviar", "submeter", "ir", "clique", "clique aqui", "botão"];
const ERROR_PHRASES = [
  "error", "invalid", "invalid value", "invalid input", "something went wrong", "an error occurred", "oops", "try again",
  "erro", "inválido", "invalido", "valor inválido", "campo inválido", "algo deu errado", "ocorreu um erro", "tente novamente", "ops",
];

test("every content id has a CR rule", () => {
  assert.equal(CONTENT_IDS.length, 11);
  assert.deepEqual(cr.map((r) => r.id), Array.from({ length: 14 }, (_, i) => `CR${i + 1}`));
  const expected = [
    "content.generic-labels", "content.label-length", "content.label-case", "content.errors", "terms.same-target", "terms.spelling",
    "extreme.growth", "extreme.long-text", "extreme.empty", "extreme.one", "extreme.many",
  ];
  assert.deepEqual(cr.slice(0, 11).map((r) => r.measure), expected);
  assert.deepEqual(CONTENT_IDS.filter((id) => !byMeasure(id)), []);
  assert.equal(byId("CR12").measure, undefined);
  for (const r of cr) {
    assert.equal(r.moment, "review", r.id);
    assert.equal(r.skill, ["CR12", "CR13", "CR14"].includes(r.id) ? "lazuli-content-voice" : "lazuli-content-interface-writing", r.id);
    // CR13 rests on two opened sources, not on a hypothesis.
    if (r.id === "CR13") continue;
    assert.equal(r.status, "hypothesis", r.id);
    assert.equal(r.origin, "hypothesis", r.id);
  }
  for (const id of ["CR5", "CR6"]) assert.ok(byId(id).test.includes("runs only when check-design gets two or more screens (--site or several targets)"), id);
  for (const id of ["CR7", "CR8", "CR9", "CR10", "CR11"]) {
    const t = byId(id).test;
    assert.ok(t.includes("The cases run on a script-free copy of the page and report only what the case adds"), id);
    // The walk's limits and the overlap limits are named.
    for (const phrase of [
      "a box under a clipping parent that is not its containing block",
      "content below an app shell's scroll area",
      "inline elements moved by position relative or negative margins inside one block are never compared for overlap",
      "each line box is clamped to its computed line-height, so texts of two blocks that touch only through tight leading are not reported",
      "a visible layer behind the text can form overlap pairs",
    ]) assert.ok(t.includes(phrase), `${id} test lacks: ${phrase}`);
    // CR7 and CR8 read decorative text for the UC1 count at rest; the list cases never read it.
    const hidden = id === "CR7" || id === "CR8" ? "text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest" : "text hidden from assistive technology (aria-hidden) is neither changed nor read";
    assert.ok(t.includes(hidden), `${id} test lacks: ${hidden}`);
    assert.ok(!t.includes("text hidden from assistive technology or a layer behind the text can form overlap pairs"), `${id} keeps the old aria-hidden limit`);
  }
  // The same limits in the H rows.
  for (const h of ["H7", "H8", "H9"]) {
    const limit = hypotheses.get(h).limit;
    assert.ok(limit.includes(h === "H9" ? "text hidden from assistive technology (aria-hidden) is neither changed nor read" : "text hidden from assistive technology (aria-hidden) is never changed, and is read only for the UC1 count at rest"), `${h} aria-hidden`);
    assert.ok(limit.includes("each line box is clamped to its computed line-height"), `${h} line-height`);
  }
  const h8 = hypotheses.get("H8").limit;
  assert.ok(h8.includes("absolutely positioned labels that receive long text overlap every neighbour they reach, and those pairs are true by definition"), "H8 absolute labels");
  assert.ok(h8.includes("text in a fixed or sticky box can form pairs with the text that moves under it"), "H8 fixed or sticky");
  assert.ok(hypotheses.get("H9").limit.includes("list items are block-level: a child whose computed display is inline, inline-block, inline-flex or inline-grid is never an item"), "H9 block-level items");
  for (const id of ["CR9", "CR10", "CR11"]) assert.ok(byId(id).test.includes("list items are block-level"), `${id} block-level items`);
  // Only inline spans are left out: flex and grid items are blockified (split-words-flex.html measures 1 list).
  for (const t of [hypotheses.get("H9").limit, ...["CR9", "CR10", "CR11"].map((id) => byId(id).test)]) {
    assert.ok(t.includes("the inline word or letter spans of a heading are never a list (a flex or grid heading's word spans are blockified and can still be read as a list)"), t);
  }
  // A slow page may leave the list cases unchecked.
  for (const id of ["CR9", "CR10", "CR11"]) assert.ok(byId(id).test.includes("A slow page may leave the list cases unchecked"), id);
  assert.deepEqual(CASES, ["growth", "long-text", "empty", "one", "many"]);
});

test("the content cutoffs are the pre-measurement values", () => {
  const expected = { "content.label-length": [{ maxWords: 5 }, "H2", [4, 6]], "extreme.growth": [{ growth: 1.3 }, "H7", [1.2, 1.5]] };
  for (const [id, [threshold, h, wrong]] of Object.entries(expected)) {
    const r = byMeasure(id);
    assert.deepEqual(r.threshold, threshold, id);
    assert.equal(r.hypothesis, h, id);
    assert.ok(cutoffMatches(r, hypotheses), `${r.id} cutoff ${JSON.stringify(r.threshold)} is not the Cutoff phrase of ${h}`);
    const [key] = Object.keys(threshold);
    for (const w of wrong) assert.equal(cutoffMatches({ ...r, threshold: { [key]: w } }, hypotheses), false, `${id} ${w}`);
  }
  // Phrase lists are rule data, not cutoffs; every other CR rule has no threshold.
  assert.deepEqual(Object.keys(byMeasure("content.generic-labels").threshold), ["phrases"]);
  assert.deepEqual(Object.keys(byMeasure("content.errors").threshold), ["phrases"]);
  for (const r of cr.filter((x) => !["CR1", "CR2", "CR4", "CR7", "CR14"].includes(x.id))) assert.equal(r.threshold, undefined, r.id);
  for (const [id, h] of [["CR1", "H1"], ["CR3", "H3"], ["CR4", "H4"], ["CR5", "H5"], ["CR6", "H6"], ["CR8", "H8"], ["CR9", "H9"], ["CR10", "H9"], ["CR11", "H9"], ["CR12", "H10"], ["CR14", "H11"]]) {
    assert.equal(byId(id).hypothesis, h, id);
    assert.ok(!hypotheses.get(h).limit.includes("Cutoff:"), `${h} has no cutoff`);
  }
});

test("CR1 and CR4 phrase lists equal the stub lists", async () => {
  assert.deepEqual(byId("CR1").threshold.phrases, BUTTON_PHRASES);
  assert.deepEqual(byId("CR4").threshold.phrases, ERROR_PHRASES);
  const stubs = parse(await fileText("../scripts/stub-rules/content.yaml"));
  assert.equal(stubs.length, 11);
  assert.deepEqual(stubs.find((s) => s.measure === "content.generic-labels").threshold.phrases, BUTTON_PHRASES);
  assert.deepEqual(stubs.find((s) => s.measure === "content.errors").threshold.phrases, ERROR_PHRASES);
  for (const s of stubs) assert.deepEqual(byMeasure(s.measure)?.threshold, s.threshold, s.measure);
});

test("CR12 is judged by the swap test and the CLI never says copy has a voice", () => {
  const r = byId("CR12");
  assert.equal(r.measure, undefined);
  assert.equal(r.threshold, undefined);
  assert.equal(r.hypothesis, "H10");
  assert.equal(r.skill, "lazuli-content-voice");
  assert.ok(r.test.includes("swap test"), r.test);
  assert.ok(r.test.includes("the CLI never says copy has a voice"), r.test);
  assert.ok(r.test.includes("a fresh agent that did not write the copy reads the capture and the page text"), r.test);
});

test("CR13 loads with no measure and names its regulated-sector sentence", () => {
  const r = byId("CR13");
  assert.ok(r, "CR13");
  assert.equal(r.moment, "review");
  assert.equal(r.measure, undefined);
  assert.equal(r.threshold, undefined);
  assert.equal(r.skill, "lazuli-content-voice");
  assert.equal(r.origin, "source");
  assert.equal(r.hypothesis, undefined);
  const sentence = "In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not.";
  assert.ok(r.rule.includes(sentence), r.rule);
  // Numbers, discounts against the page's own prices, scarcity and deadlines, and health, income or result claims.
  for (const p of ["statistics", "the page's own prices", "countdown", "health, income or result claim"]) assert.ok(r.rule.includes(p), p);
  assert.ok(r.when_to_break.startsWith("Never for numbers"), r.when_to_break);
  assert.ok(r.when_to_break.includes("only when the deadline is real"), r.when_to_break);
  assert.ok(r.test.includes("one line per claim") && r.test.includes("where its source is shown on the page"), r.test);
  // Both sources were opened on the day of the task; what they do not say is our claim.
  for (const p of ["https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm", "https://www.ftc.gov/business-guidance/resources/health-products-compliance-guidance", "opened 2026-11-27", "our claim"]) {
    assert.ok(r.source.includes(p), p);
  }
});

test("every rule id mentioned in content rule text exists", () => {
  const ids = new Set(kit.rules.map((r) => r.id));
  for (const r of rules) {
    for (const k of ["rule", "why", "test", "source", "when_to_break", "break_effect", "example", "counterexample"]) {
      for (const [id] of String(r[k] ?? "").matchAll(/\b[A-Z]{2}\d{1,3}\b/g)) assert.ok(ids.has(id), `${r.id}.${k} names ${id}`);
    }
  }
  for (const [h, row] of hypotheses) {
    for (const [id] of `${row.principle} ${row.limit}`.matchAll(/\b(?:CW|CV|CR)\d+\b/g)) assert.ok(ids.has(id), `${h} names ${id}`);
  }
});

test("every CR hypothesis has an H row that is used", async (t) => {
  const used = new Set(rules.flatMap((r) => [r.hypothesis ?? []].flat()));
  const hcr = cr.filter((r) => r.origin === "hypothesis");
  for (const r of hcr) assert.ok(hypotheses.has(r.hypothesis), `${r.id} ${r.hypothesis}`);
  for (const h of hypotheses.keys()) assert.ok(used.has(h), `${h} is used by no rule`);
  // Each H row names the CR ids that use it in its principle.
  for (const r of hcr) {
    const principle = hypotheses.get(r.hypothesis).principle;
    const named = principle.includes(r.id) || (r.hypothesis === "H9" && principle.includes("CR9 to CR11"));
    assert.ok(named, `${r.hypothesis} principle names ${r.id}: ${principle}`);
  }
  await t.test("no H row names a private string", async (st) => {
    const strings = await privateStrings();
    if (strings.length === 0) return st.skip(PRIVATE_SKIP);
    for (const [h, row] of hypotheses) assert.deepEqual(privateHits(row.limit, strings), [], `${h} names a real site`);
  });
});

test("CW and CV texts point to the CR rules that measure them", () => {
  const pointers = {
    CW1: ["CR1"], CW2: ["CR5", "CR6"], CW3: ["CR2"], CW4: ["CR4"], CW5: ["CR3"], CW7: ["CR7", "CR8"], CW8: ["CR9", "CR10", "CR11"], CV2: ["CR12"],
  };
  for (const r of [...cw, ...cv]) {
    const named = [...r.test.matchAll(/\bCR\d+\b/g)].map((m) => m[0]);
    assert.deepEqual([...new Set(named)].sort(), (pointers[r.id] ?? []).slice().sort(), r.id);
    assert.ok(!r.test.includes("once the review rules of this area are measured"), r.id);
  }
});

// Every content definition is pinned here, so an edit after a reading
// fails. NAV_REGIONS and HEADING_SCOPE of the content reader live inside the in-page source, so they are read
// from its text.
test("the content definitions and sampling limits are the fixed values", async () => {
  assert.equal(CASE_WORD_LETTERS, 4);
  assert.equal(MIN_WORD_LETTERS, 3);
  assert.equal(WORD.source, "[\\p{L}\\p{N}]+(?:[-.'][\\p{L}\\p{N}]+)*");
  assert.equal(WORD.flags, "gu");
  const NAV = "nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]";
  const HEADINGS = "h1, h2, h3, h4, h5, h6, [role=heading]";
  assert.equal(cases.NAV_REGIONS, NAV);
  assert.equal(cases.HEADING_SCOPE, HEADINGS);
  const composition = await fileText("../src/measure/in-page/composition.js");
  assert.ok(composition.includes(`const NAV_REGIONS = "${NAV}";`), "composition.js NAV_REGIONS");
  assert.ok(composition.includes(`const HEADING_SCOPE = "${HEADINGS}";`), "composition.js HEADING_SCOPE");
  assert.equal(cases.SLACK_PX, 1);
  // The edge tolerance of a bleed at rest is the composition one.
  assert.equal(cases.ALIGN_PX, 2);
  assert.ok(composition.includes(`const ALIGN_PX = ${cases.ALIGN_PX};`), "composition.js ALIGN_PX");
  assert.equal(cases.MANY_ITEMS, 300);
  assert.equal(cases.LIST_SELECTOR, "ul, ol, tbody, [role=list], [role=feed]");
  assert.equal(cases.REPEATED_MIN, 3);
  assert.equal(cases.NOT_LIST, `${NAV}, [role=menu], [role=menubar], [role=tablist], select, form`);
  assert.equal(cases.LABEL_SCOPE, "a, button, label, summary, th, [role=button], [role=tab], [role=menuitem], [role=link]");
  // Decorative subtrees, block-level list items, and the line box clamped to the
  // computed line-height for overlap (read from the in-page source text).
  assert.equal(cases.DECORATIVE, "[aria-hidden=true]");
  assert.deepEqual(cases.INLINE_ITEMS, ["inline", "inline-block", "inline-flex", "inline-grid"]);
  const extreme = await fileText("../src/measure/in-page/extreme.js");
  assert.ok(extreme.includes("if (!(lh > 0) || lh >= r.height) return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };"), "extreme.js lineBox keeps a box no taller than its line-height");
  assert.ok(extreme.includes("return { left: r.left, right: r.right, top: mid - lh / 2, bottom: mid + lh / 2 };"), "extreme.js lineBox centres the line-height on the content area");
  assert.ok(extreme.includes(".filter((el) => !el.closest(DECORATIVE))"), "extreme.js keptEls leaves out decorative subtrees");
  assert.equal(cases.LONG_LABEL, "Solicitar orçamento personalizado para minha empresa");
  assert.equal(cases.LONG_HEADING, "Informações completas sobre atendimento, prazos de entrega e condições especiais de pagamento parcelado");
  assert.equal(
    cases.LONG_TEXT,
    "A palavra pneumoultramicroscopicossilicovulcanoconiótico aparece aqui para testar a quebra de linha. Os prazos de entrega, as condições de pagamento e as informações de atendimento mudam conforme a região, a disponibilidade do estoque e a forma de envio escolhida no momento da compra.",
  );
  assert.deepEqual(cases.GROWTH_FILL, cases.LONG_TEXT.split(/\s+/));
  assert.deepEqual(
    [cases.MAX_LISTS, cases.MAX_CLONE_ELEMENTS, cases.MAX_RECTS, cases.MAX_SNAPSHOT_BYTES, cases.MAX_LISTED, cases.MAX_MEMORY_BYTES],
    [6, 50000, 5000, 10_000_000, 10, 100_000_000],
  );
  // The in-page library gets these through EXTREME_DEFS, never its own copies.
  for (const k of ["SLACK_PX", "MANY_ITEMS", "LIST_SELECTOR", "REPEATED_MIN", "NOT_LIST", "LABEL_SCOPE", "HEADING_SCOPE", "DECORATIVE", "INLINE_ITEMS", "LONG_LABEL", "LONG_HEADING", "LONG_TEXT", "GROWTH_FILL", "MAX_LISTS", "MAX_CLONE_ELEMENTS", "MAX_RECTS"]) {
    assert.deepEqual(cases.EXTREME_DEFS[k], cases[k], k);
  }
});

// ---- UC1 declared through CR7 and CR8 ----
const uc1Goal = { piece: "Opening", target: "https://x.com/" };
const uc1Md = { goals: [uc1Goal], breaks: [], decisions: [{ decision: "The year runs off the edge", piece: "Opening", goal: "", rule: "UC1", action: "followed", measure: "", target: null }] };
const word = { id: "2", selector: "h1.word", text: "2026", bleedsAtRest: true };
const note = { id: "3", selector: "p.note", text: "A short paragraph", bleedsAtRest: false };
const caseOf = (kind, breaks) => ({ width: 1440, extreme: { cases: { [kind]: { ran: true, breaks: { overflowX: 180, spills: [], cut: [], lost: [], overlaps: [], wide: [word], restBleeds: 1, ...breaks } } } } });
const declare = (id, kind, breaks) => {
  const rule = byId(id);
  const f = extremeEvaluators[rule.measure](rule, caseOf(kind, breaks));
  return { f, ...applyDeclarations([{ ...f, ruleId: rule.id }], uc1Md, [uc1Goal], kit.rules, "https://x.com/", ".") };
};

test("CR7 and CR8 are declared by UC1", () => {
  for (const id of ["CR7", "CR8"]) assert.deepEqual(byId(id).declared_by, ["UC1"], id);
  for (const id of ["CR7", "CR8"]) {
    assert.ok(byId(id).test.includes("grouped by element, one line each, marked (bleeds at rest) when its box already crossed the left or right edge of the viewport in the untouched copy"), id);
    assert.ok(byId(id).test.includes("With UC1 followed or broken for the piece, the hint becomes declared only when every element that breaks already bleeds at rest"), id);
  }
});

for (const [id, kind] of [["CR7", "growth"], ["CR8", "long-text"]]) {
  test(`with UC1 followed, ${id} on bleed-word becomes declared when only the bleeding word breaks`, () => {
    const { f, findings, applied } = declare(id, kind, {});
    assert.equal(findings[0].level, "declared");
    assert.equal(findings[0].message, "Declared move UC1 (The year runs off the edge). Measured: the elements that break are the ones that already bleed at rest: h1.word.");
    assert.deepEqual(findings[0].evidence, [f.message, 'h1.word "2026": runs past the right edge (bleeds at rest)']);
    assert.deepEqual(applied, [{ ruleId: id, move: "UC1", piece: "Opening", width: 1440, by: "decision", text: "The year runs off the edge" }]);
  });

  test(`${id}: a paragraph that also breaks keeps the hint and names it`, () => {
    const { f, findings, applied } = declare(id, kind, { spills: [note] });
    assert.equal(findings[0].level, "hint");
    assert.equal(findings[0].message, f.message);
    assert.deepEqual(findings[0].evidence, [
      "UC1 is declared for Opening, but here 1 of 2 elements that break do not bleed at rest: p.note, so it reads as the move's excess, not the move.",
      'p.note "A short paragraph": spills',
      'h1.word "2026": runs past the right edge (bleeds at rest)',
    ]);
    assert.deepEqual(applied, []);
  });

  test(`${id}: an option where no text crosses the edge at rest keeps the hint and says the move is not on that page`, () => {
    const { findings, notHeld } = declare(id, kind, { wide: [], overflowX: null, spills: [note], restBleeds: 0 });
    assert.equal(findings[0].level, "hint");
    assert.equal(findings[0].evidence[0], "UC1 is declared for Opening, but here no text crosses the edge of the view at rest, so the move is not on this page at this width.");
    assert.deepEqual(notHeld, [{ ruleId: id, move: "UC1", piece: "Opening", width: 1440, absent: true }]);
  });

  test(`${id}: a page that scrolls sideways at rest says why the move is not there`, () => {
    const { findings } = declare(id, kind, { wide: [], overflowX: 200, spills: [note], restBleeds: 0, restSideways: true });
    assert.equal(findings[0].level, "hint");
    assert.equal(findings[0].evidence[0], "UC1 is declared for Opening, but here the page scrolls sideways at rest, and a text past the edge of a scrolling page is not a bleed, so the move is not on this page at this width.");
  });
}

test("CR14 names treated proof images, lists the filters as our claim and keeps its skill", async () => {
  const r = byId("CR14");
  assert.ok(r, "CR14");
  assert.equal(r.name, "Proof images keep the look of the original");
  assert.equal(r.measure, "a11y.image-treatment");
  assert.deepEqual(r.threshold, { filters: ["grayscale", "sepia", "saturate", "hue-rotate", "invert", "contrast", "brightness", "url"], blends: true });
  assert.equal(r.status, "hypothesis");
  assert.equal(r.skill, "lazuli-content-voice");
  const row = hypotheses.get("H11");
  assert.ok(row.limit.startsWith("Our claim") && row.limit.includes("the list is our claim"), row.limit);
  assert.ok(!row.limit.includes("Cutoff:"), "H11 has no cutoff");
  assert.ok(r.rule.includes("whether it is proof"), r.rule);
  const skill = await fileText("../skills/lazuli-content-voice/SKILL.md");
  assert.ok(skill.includes("CR14"), "the content skill lists CR14");
  const review = await fileText("../skills/lazuli/procedures/review-design.md");
  assert.ok(review.includes("whether each treated image is proof"), "review-design asks about proof");
});
