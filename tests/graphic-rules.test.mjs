import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const hypotheses = parseHypotheses(await readFile(fileURLToPath(new URL("../rules/graphic/HYPOTHESES.md", import.meta.url)), "utf8"));
const rules = kit.rules.filter((r) => r.area === "graphic");
const gi = rules.filter((r) => r.id.startsWith("GI"));
const gs = rules.filter((r) => r.id.startsWith("GS"));
const gd = rules.filter((r) => r.id.startsWith("GD"));

test("graphic loads through loadKit", () => {
  const area = kit.areas.find((a) => a.area === "graphic");
  assert.ok(area, "graphic area");
  assert.deepEqual(area.prefixes, ["GI", "GS", "GD", "GR"]);
  assert.equal(area.title, "Graphic design");
  assert.equal(area.order, 60);
  assert.deepEqual(area.skills, ["lazuli-graphic-identity", "lazuli-graphic-derived-pieces"]);
  assert.ok(gi.length >= 6, `${gi.length} GI rules`);
  assert.ok(gs.length >= 6, `${gs.length} GS rules`);
  assert.ok(gd.length >= 7, `${gd.length} GD rules`);
});

test("every GI, GS and GD rule says who checks it", () => {
  assert.ok(gi.length + gs.length + gd.length > 0, "no GI, GS or GD rules");
  for (const r of [...gi, ...gs, ...gd]) assert.match(r.test, /check-design|reviewer|blind look/, r.id);
});

test("GI, GS and GD rules carry no hypothesis status and no measure", () => {
  for (const r of [...gi, ...gs, ...gd]) {
    assert.notEqual(r.status, "hypothesis", r.id);
    assert.equal(r.hypothesis, undefined, r.id);
    assert.equal(r.measure, undefined, r.id);
    assert.equal(r.threshold, undefined, r.id);
    assert.equal(r.moment, "create", r.id);
    assert.ok(r.origin === "source" || r.origin === "hypothesis", `${r.id} origin ${r.origin}`);
    assert.equal(r.skill, r.id.startsWith("GD") ? "lazuli-graphic-derived-pieces" : "lazuli-graphic-identity", r.id);
  }
});

test("every graphic source rule cites an opened page", () => {
  for (const r of rules.filter((r) => r.origin === "source")) {
    assert.match(r.source, /https?:\/\/\S+/, r.id);
    assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/, r.id);
  }
});

// A rule is origin source only when its opened page states the rule's own instruction; where the page
// supports only a side clause it stays related reading in a hypothesis rule.
test("graphic origins are pinned: source only where the page states the instruction", () => {
  const source = ["GI6", "GS1", "GS2", "GS5", "GD4", "GD5", "GD6"];
  assert.deepEqual(rules.filter((r) => r.origin === "source").map((r) => r.id).sort(), [...source].sort());
  // GR4 cites 1.4.11 as related reading only: the page exempts logos, so it does not state GR4's instruction.
  for (const id of ["GI2", "GS6", "GS3", "GR4"]) {
    const r = rules.find((x) => x.id === id);
    assert.equal(r?.origin, "hypothesis", id);
    assert.ok(r.source.startsWith("Our claim"), `${id} source starts with Our claim`);
  }
});

test("no graphic rule ships a section template", () => {
  for (const r of rules) {
    for (const k of ["rule", "example", "counterexample"]) {
      const v = String(r[k]).toLowerCase();
      for (const bad of ["<div", "<section", "three cards"]) assert.ok(!v.includes(bad), `${r.id}.${k} has ${bad}`);
    }
  }
});

test("GI4 and GD1 name the Brand tokens of LAZULI.md", () => {
  for (const id of ["GI4", "GD1"]) {
    const r = rules.find((x) => x.id === id);
    assert.ok(r, id);
    assert.ok(r.rule.includes("## Brand"), `${id} names the Brand section`);
    assert.ok(r.rule.includes("LAZULI.md"), `${id} names LAZULI.md`);
    for (const label of ["Color:", "Font:", "Symbol:"]) assert.ok(r.rule.includes(label), `${id} names ${label}`);
  }
});

test("the area summary is under 200 characters and the router repeats it", async () => {
  const area = kit.areas.find((a) => a.area === "graphic");
  assert.ok(area, "graphic area");
  assert.equal(
    area.summary,
    "A symbol with an idea only this brand could have, read from large down to 16 px on light and dark, and derived pieces that take every color, font and symbol from the Brand tokens.",
  );
  assert.ok(area.summary.length < 200, `${area.summary.length} characters`);
  const router = await readFile(fileURLToPath(new URL("../skills/lazuli/SKILL.md", import.meta.url)), "utf8");
  assert.ok(router.includes(area.summary), "router lacks the graphic summary");
});

const gr = rules.filter((r) => r.id.startsWith("GR"));
const SYMBOL_RULES = {
  GR1: ["symbol.silhouette", { minOverlap: 0.8 }],
  GR2: ["symbol.detail", { minPartShare: 0.02 }],
  GR3: ["symbol.stroke", { minStrokePx: 1 }],
  GR4: ["symbol.contrast", { minContrast: 3 }],
};

test("every symbol id has a GR rule", () => {
  for (const [id, [measure, threshold]] of Object.entries(SYMBOL_RULES)) {
    const used = rules.filter((r) => r.measure === measure);
    assert.equal(used.length, 1, `${measure} has ${used.length} rules`);
    assert.equal(used[0].id, id, measure);
    assert.ok(used[0].threshold && typeof used[0].threshold === "object", `${id} needs a threshold`);
    assert.deepEqual(Object.keys(used[0].threshold), Object.keys(threshold), id);
  }
  assert.deepEqual(gr.map((r) => r.id), ["GR1", "GR2", "GR3", "GR4", "GR5", "GR6", "GR7", "GR8", "GR9", "GR10"]);
  for (const r of gr) {
    assert.equal(r.moment, "review", r.id);
    const n = Number(r.id.slice(2));
    assert.equal(r.skill, n <= 5 || n === 10 ? "lazuli-graphic-identity" : "lazuli-graphic-derived-pieces", r.id);
    assert.notEqual(r.origin, "norm", r.id);
  }
});

// The piece checks are exact comparisons with the declared Size and the Brand tokens: no number is a cutoff.
const PIECE_RULES = { GR6: ["piece.fit", "H6"], GR7: ["piece.palette", "H7"], GR8: ["piece.fonts", "H8"], GR9: ["piece.symbol", "H9"] };

test("every piece id has a GR rule with no threshold", () => {
  for (const [id, [measure, h]] of Object.entries(PIECE_RULES)) {
    const used = rules.filter((r) => r.measure === measure);
    assert.equal(used.length, 1, `${measure} has ${used.length} rules`);
    const r = used[0];
    assert.equal(r.id, id, measure);
    assert.equal(r.threshold, undefined, id);
    assert.equal(r.status, "hypothesis", id);
    assert.equal(r.origin, "hypothesis", id);
    assert.equal(r.hypothesis, h, id);
    assert.equal(r.moment, "review", id);
    assert.equal(r.skill, "lazuli-graphic-derived-pieces", id);
    assert.ok(r.test.includes("check-design --asset"), `${id} test: ${r.test}`);
    const row = hypotheses.get(h);
    assert.ok(row?.limit.startsWith("Our claim, a hint only; no number is used as a cutoff."), `${h}: ${row?.limit}`);
    assert.ok(!row.limit.includes("Cutoff:"), h);
  }
});

test("GD rules point to their GR rules in test", () => {
  const pairs = { GD1: ["GR7", "GR8", "GR9"], GD2: ["GR6"], GD6: ["GR1", "GR2", "GR3", "GR4", "GR5"] };
  for (const [gdId, grIds] of Object.entries(pairs)) {
    const r = rules.find((x) => x.id === gdId);
    for (const grId of grIds) assert.ok(new RegExp(`\\b${grId}\\b`).test(r.test), `${gdId} test lacks ${grId}: ${r.test}`);
  }
  assert.ok(rules.find((x) => x.id === "GD6").test.includes("small symbol"), "GD6 runs the symbol checks on the small symbol");
});

test("the GR7 and GR9 H rows state what is not read", () => {
  const limit = (id) => hypotheses.get(id).limit;
  for (const phrase of [
    "colors in images, canvas and filters are not read",
    "alpha is dropped, so a token used at 40 percent opacity counts as the token",
    "pseudo-element colors (::before, ::after) are not read",
    "a paint that is not a color (a url() paint server) is counted as unread in a note, never compared",
    "a shape drawn through a use whose fill comes only from a style sheet rule on the referenced symbol is read with the use's own color",
  ]) {
    assert.ok(limit("H7").includes(phrase), `H7 lacks: ${phrase}`);
  }
  assert.ok(limit("H9").includes("an inline copy of the symbol's markup is not recognized, so reference the file"), limit("H9"));
  assert.ok(
    limit("H8").includes(
      "fallbacks are counted as the type measurer counts them: a family that paints most of an element's glyphs counts (a font that did not load), one that paints only a few glyphs the main font lacks (an arrow, an accent) does not",
    ),
    limit("H8"),
  );
  assert.ok(limit("H8").includes("text that is hidden, clipped away by a box or placed off the canvas is never counted"), limit("H8"));
  assert.ok(limit("H6").includes("a spill inside a box whose overflow is hidden is not read"), limit("H6"));
  for (const id of ["H6", "H7", "H8", "H9"]) assert.ok(limit(id).includes("Observed so far, not evidence:"), id);
});

// A row carries "Cutoff: key value." as a fixed phrase; the test builds it from the rule data and matches it
// exactly, so a number among the observed values of the row can never satisfy it.
const cutoffPhrase = (threshold) => "Cutoff: " + Object.entries(threshold).map(([k, v]) => k + " " + v).join(", ") + ".";
const cutoffMatches = (rule, map) => [rule.hypothesis].flat().some((id) => map.get(id)?.limit.startsWith(cutoffPhrase(rule.threshold) + " "));

test("the symbol cutoffs are the pre-measurement values", () => {
  const wrong = { GR1: [0.7, 0.9], GR2: [0.01, 0.05], GR3: [0.5, 2], GR4: [2, 4.5] };
  for (const [id, [, threshold]] of Object.entries(SYMBOL_RULES)) {
    const r = rules.find((x) => x.id === id);
    assert.deepEqual(r.threshold, threshold, id);
    assert.ok(cutoffMatches(r, hypotheses), `${id} cutoff ${JSON.stringify(r.threshold)} is not the Cutoff phrase of ${r.hypothesis}`);
    const [key] = Object.keys(threshold);
    for (const w of wrong[id]) assert.equal(cutoffMatches({ ...r, threshold: { [key]: w } }, hypotheses), false, `${id} ${w}`);
  }
  for (const t of rules.filter((x) => x.threshold !== undefined)) assert.ok(cutoffMatches(t, hypotheses), t.id);
  const picked = {
    H1: "Cutoff: minOverlap 0.8. How it was picked: a round starting value, our claim, set before any symbol was measured",
    H2: "Cutoff: minPartShare 0.02. How it was picked: a round starting value, our claim, set before any symbol was measured",
    H3: "Cutoff: minStrokePx 1. How it was picked: one device pixel at scale 1, the wording of the kit author's internal product plan, set before any symbol was measured",
    H4: "Cutoff: minContrast 3. How it was picked: the 3:1 of WCAG 2.2 1.4.11, borrowed, our claim, set before any symbol was measured",
  };
  for (const [id, head] of Object.entries(picked)) assert.ok(hypotheses.get(id)?.limit.startsWith(head), `${id}: ${hypotheses.get(id)?.limit}`);
});

test("GR4 is a hypothesis even though it cites 1.4.11", () => {
  const r = rules.find((x) => x.id === "GR4");
  assert.ok(r, "GR4");
  assert.equal(r.status, "hypothesis");
  assert.equal(r.hypothesis, "H4");
  assert.notEqual(r.origin, "norm");
  assert.ok(r.source.includes("https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html"), r.source);
  assert.match(r.source, /opened \d{4}-\d{2}-\d{2}/);
  assert.ok(r.source.includes("applying its 3:1 to a symbol's edge on a background is our claim"), r.source);
  assert.ok(r.rule.includes("the accessibility area's"), r.rule);
});

test("GR5 is a blind look and the CLI never says a symbol is recognizable", () => {
  const r = rules.find((x) => x.id === "GR5");
  assert.ok(r, "GR5");
  assert.equal(r.measure, undefined);
  assert.equal(r.threshold, undefined);
  assert.equal(r.hypothesis, "H5");
  assert.ok(r.test.includes("blind look"), r.test);
  assert.ok(r.test.includes("the CLI never says a symbol is recognizable"), r.test);
  assert.ok(r.test.includes("sees only sheet.png, the blind copy of symbol-sheet.png"), r.test);
  assert.ok(r.test.includes("labeled by its size only"), r.test);
  for (const size of ["16", "32"]) assert.ok(r.test.includes(`${size} px`) || r.test.includes(`${size} and`), `${size} in ${r.test}`);
  assert.ok(r.test.includes("did not draw the symbol"), r.test);
  // Reported in words only in v1.0: no record command, not counted by the effect gate.
  assert.ok(r.test.includes("in words"), r.test);
  assert.ok(!/record-\w+/.test(r.test), r.test);
});

const TEXT_FIELDS = ["rule", "why", "source", "when_to_break", "break_effect", "test", "example", "counterexample", "works_when", "excess_when"];
const prefixes = kit.areas.flatMap((a) => a.prefixes ?? []);
// A hex color (#DC2626) is never a rule id: the data prefixes DC and DD are also hex digits.
const idPattern = new RegExp(`(?<!#)\\b(?:${prefixes.join("|")})\\d+\\b`, "g");

test("every rule id mentioned in graphic rule text exists", () => {
  const known = new Set(kit.rules.map((r) => r.id));
  const found = new Map();
  for (const r of rules) for (const k of TEXT_FIELDS) for (const id of String(r[k] ?? "").match(idPattern) ?? []) if (id !== r.id) found.set(id, r.id);
  for (const id of ["GR1", "GR2", "GR3", "GR4", "GR5", "GR6", "GR7", "GR8", "GR9"]) assert.ok(found.has(id), `${id} is not mentioned`);
  for (const [id, by] of found) assert.ok(known.has(id), `${by} mentions ${id}, which is not a rule`);
});

test("each GS rule points to its GR rules in its test", () => {
  const pairs = { GS1: ["GR1", "GR5"], GS2: ["GR2"], GS3: ["GR3"], GS4: ["GR1"], GS5: ["GR4"] };
  for (const [gsId, grIds] of Object.entries(pairs)) {
    const r = rules.find((x) => x.id === gsId);
    for (const grId of grIds) assert.ok(new RegExp(`\\b${grId}\\b`).test(r.test), `${gsId} test: ${r.test}`);
  }
});

test("every GR rule is a hypothesis with an H row that is used", () => {
  const own = new Map();
  for (const r of gr) {
    assert.equal(r.status, "hypothesis", r.id);
    const ids = [r.hypothesis].flat();
    assert.equal(ids.length, 1, r.id);
    assert.ok(hypotheses.has(ids[0]), `${r.id} hypothesis ${ids[0]}`);
    assert.ok(!own.has(ids[0]), `${ids[0]} used by ${own.get(ids[0])} and ${r.id}`);
    own.set(ids[0], r.id);
  }
  assert.deepEqual(gr.map((r) => r.id), ["GR1", "GR2", "GR3", "GR4", "GR5", "GR6", "GR7", "GR8", "GR9", "GR10"]);
  assert.deepEqual([...hypotheses.keys()], ["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10"]);
  for (const id of hypotheses.keys()) assert.ok(rules.some((r) => [r.hypothesis].flat().includes(id)), `${id} is not used by any rule`);
  for (const r of rules.filter((x) => x.measure || x.threshold !== undefined)) assert.equal(r.status, "hypothesis", r.id);
  for (const id of hypotheses.keys()) {
    const row = hypotheses.get(id);
    assert.ok(row.limit.includes("Observed so far, not evidence:"), id);
    assert.ok(row.limit.includes("How it was picked:"), id);
    assert.ok(!row.limit.includes(String.fromCharCode(0x2014)), id);
    assert.ok(!row.validate.includes(String.fromCharCode(0x2014)), id);
  }
  assert.ok(hypotheses.get("H5").limit.startsWith("Our claim, judged in words; no number is used as a cutoff."), hypotheses.get("H5").limit);
  assert.ok(hypotheses.get("H5").validate.includes("the same sheet shown to people"), hypotheses.get("H5").validate);
});

test("the H rows state size as the longer side and scale 1", () => {
  const limit = (id) => hypotheses.get(id).limit;
  for (const id of ["H1", "H2", "H3", "H4"]) {
    assert.ok(limit(id).includes("a size is the longer side of the symbol's box"), id);
    assert.ok(limit(id).includes("at device scale 1"), id);
    assert.ok(limit(id).includes("the ladder 512, 256, 128, 64, 48, 32, 24 and 16 px"), id);
    assert.ok(limit(id).includes("a symbol drawn at a scale of 2 or 3 on a phone is sharper than at scale 1"), id);
    assert.ok(limit(id).includes("a hand-hinted small raster is read as drawn"), id);
  }
  for (const id of ["H1", "H2", "H4"]) assert.ok(limit(id).includes("alpha 128 of 255"), id);
  assert.ok(limit("H2").includes("4 bits per channel") && limit("H2").includes("gradients and textures split into many buckets"), limit("H2"));
  assert.ok(limit("H3").includes("strokes are read from an SVG only"), limit("H3"));
  assert.ok(limit("H4").includes("the median edge pixel") && limit("H4").includes("white (#ffffff) and black (#000000)"), limit("H4"));
  // Observed readings of the kit's symbol are listed, never used to move a cutoff.
  assert.ok(limit("H1").includes("Observed so far, not evidence: lazuli-symbol.svg"), limit("H1"));
});

test("GR10 is a page rule: color.brand with its cutoffs carried over from H4 of data and the chart series share", () => {
  const r = rules.find((x) => x.id === "GR10");
  assert.ok(r, "GR10");
  assert.equal(r.name, "The first view shows a Brand color");
  assert.equal(r.measure, "color.brand");
  assert.deepEqual(r.threshold, { maxDeltaE: 10, minShare: 0.005, maxHueDeg: 30, minChroma: 10 });
  assert.equal(r.status, "hypothesis");
  assert.equal(r.origin, "hypothesis");
  assert.equal(r.hypothesis, "H10");
  const row = hypotheses.get("H10");
  assert.ok(row.limit.startsWith("Cutoff: maxDeltaE 10, minShare 0.005, maxHueDeg 30, minChroma 10. "), row.limit);
  assert.ok(row.limit.includes("carried over") && row.limit.includes("MIN_SERIES_SHARE") && row.limit.includes("data H4"), row.limit);
  assert.ok(r.test.includes("With no Brand Color line there is no finding"), r.test);
});
