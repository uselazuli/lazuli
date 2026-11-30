import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { writeBreak, writeDecision } from "../src/project/log.mjs";
import { parseLazuliMd } from "../src/project/lazuli-md.mjs";

const TEMPLATE = fs.readFileSync(fileURLToPath(new URL("../templates/LAZULI.md", import.meta.url)), "utf8");
const brk = { rule: "PA2", piece: "Home", effect: "The blue carries the brand.", check: "Asked three people.", status: "kept" };
const entry = (b) => `- Rule: ${b.rule}\n  - Piece: ${b.piece}\n  - Effect: ${b.effect}\n  - Check: ${b.check}\n  - Status: ${b.status}\n`;

test("writeBreak appends to the template without touching the comment", () => {
  const out = writeBreak(TEMPLATE, brk);
  assert.equal(out.replace(`\n${entry(brk)}`, ""), TEMPLATE);
  assert.ok(out.includes("<!--\n- Rule: (rule id, for example PA4)"));
  const parsed = parseLazuliMd(out);
  assert.deepEqual(parsed.breaks, [{ ...brk, target: null }]);
  // the template has no goal yet, so the piece is reported
  assert.deepEqual(parsed.problems, ['Break PA2: Piece "Home" matches no goal under ## Goals, so it never applies. If the piece is gone, set its status to superseded with record-break.']);
});

test("writeBreak updates status in place and keeps effect and check", () => {
  const first = writeBreak(TEMPLATE, { ...brk, status: "trying" });
  const out = writeBreak(first, { rule: "pa2", piece: "home", status: "reverted" });
  assert.equal(out, first.replace("Status: trying", "Status: reverted"));
  const parsed = parseLazuliMd(out);
  assert.equal(parsed.breaks.length, 1);
  assert.equal(parsed.breaks[0].effect, brk.effect);
  assert.equal(parsed.breaks[0].check, brk.check);
  assert.equal(parsed.breaks[0].status, "reverted");
});

test("writeBreak adds a field the entry does not have yet", () => {
  const text = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Status: trying\n\n## Decisions\n";
  const out = writeBreak(text, { rule: "PA2", piece: "Home", check: "Asked." });
  assert.equal(out, "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Status: trying\n  - Check: Asked.\n\n## Decisions\n");
});

test("writeBreak keeps CRLF", () => {
  const crlf = TEMPLATE.replace(/\n/g, "\r\n");
  const out = writeBreak(crlf, brk);
  assert.ok(!/(?<!\r)\n/.test(out), "a bare LF was written");
  assert.equal(out.replace(`\r\n${entry(brk).replace(/\n/g, "\r\n")}`, ""), crlf);
  const again = writeBreak(out, { rule: "PA2", piece: "Home", status: "reverted" });
  assert.ok(!/(?<!\r)\n/.test(again));
  assert.equal(parseLazuliMd(again).breaks[0].status, "reverted");
});

test("writeBreak adds a missing section at the end", () => {
  const text = "# L\n\n## Goals\n\n- Piece: Home\n  - Do: buy\n";
  const out = writeBreak(text, brk);
  assert.equal(out, `${text}\n## Breaks\n\n${entry(brk)}`);
  assert.deepEqual(parseLazuliMd(out).breaks, [{ ...brk, target: null }]);
  const noNewline = writeBreak("## Goals\n- Piece: Home", brk);
  assert.ok(noNewline.startsWith("## Goals\n- Piece: Home\n\n## Breaks\n"));
  assert.ok(!noNewline.endsWith("\n"), "the file had no final newline and still has none");
  assert.deepEqual(parseLazuliMd(noNewline).breaks, [{ ...brk, target: null }]);
});

test("writeBreak appends after the last entry and leaves other sections and a BOM alone", () => {
  const text = `\uFEFF## Breaks\r\n\r\n- Rule: PA4\r\n  - Piece: Home\r\n  - Status: kept\r\n\r\nSome note I wrote.\r\n\r\n## Decisions\r\n- Decision: x\r\n`;
  const out = writeBreak(text, brk);
  assert.ok(out.startsWith("\uFEFF## Breaks"));
  assert.ok(out.includes("  - Status: kept\r\n- Rule: PA2\r\n"), JSON.stringify(out));
  assert.ok(out.endsWith("Some note I wrote.\r\n\r\n## Decisions\r\n- Decision: x\r\n"));
  assert.equal(parseLazuliMd(out).breaks.length, 2);
});

test("writeBreak ignores an entry that sits inside a comment", () => {
  const text = "## Breaks\n\n<!--\n- Rule: PA2\n  - Piece: Home\n  - Status: trying\n-->\n";
  const out = writeBreak(text, brk);
  assert.ok(out.startsWith(text));
  assert.equal(parseLazuliMd(out).breaks.length, 1);
});

test("writeBreak edits a hand-written entry (bold names, flat fields) and keeps its other lines", () => {
  const text = "## Breaks\n\n- **Rule:** PA2\n- **Piece:** Home\n- **Status:** trying <!-- remember -->\n- Effect: old\n";
  const out = writeBreak(text, { rule: "PA2", piece: "Home", status: "kept", effect: "new" });
  assert.equal(out, "## Breaks\n\n- **Rule:** PA2\n- **Piece:** Home\n- **Status:** kept <!-- remember -->\n- Effect: new\n");
});

test("writeBreak refuses bad input without changing anything", () => {
  assert.throws(() => writeBreak(TEMPLATE, { ...brk, status: "maybe" }), /Status must be trying, kept, reverted or superseded/);
  assert.throws(() => writeBreak(TEMPLATE, { rule: "PA2", piece: "Home", status: "kept" }), /new break needs an effect and a check/);
  assert.throws(() => writeBreak(TEMPLATE, { ...brk, effect: "a <!-- b" }), /cannot contain/);
  assert.equal(writeBreak(TEMPLATE, { ...brk, effect: "line one\nline two" }).includes("Effect: line one line two\n"), true);
});

test("writeDecision appends and replaces by decision and piece", () => {
  const d = { decision: "Use a single blue", piece: "Home", goal: "feel calm", rule: "PA4 followed", measure: "one hue" };
  const first = writeDecision(TEMPLATE, d);
  assert.equal(first.replace(`\n- Decision: ${d.decision}\n  - Piece: Home\n  - Goal: feel calm\n  - Rule: PA4 followed\n  - Measure: one hue\n`, ""), TEMPLATE);
  assert.deepEqual(parseLazuliMd(first).decisions.map((x) => [x.decision, x.piece, x.goal, x.rule, x.action, x.measure]), [["Use a single blue", "Home", "feel calm", "PA4", "followed", "one hue"]]);
  const second = writeDecision(first, { decision: "use a SINGLE blue", piece: "home", measure: "two hues" });
  assert.equal(second, first.replace("Measure: one hue", "Measure: two hues"));
  const third = writeDecision(second, { ...d, piece: "Pricing" });
  assert.equal(parseLazuliMd(third).decisions.length, 2);
  assert.throws(() => writeDecision(TEMPLATE, { decision: "x", piece: "Home" }), /new decision needs/);
});

test("round trip: what writeBreak writes parseLazuliMd reads", () => {
  const out = writeBreak(writeBreak(TEMPLATE, brk), { ...brk, rule: "PA5", piece: "Pricing", status: "trying" });
  assert.deepEqual(parseLazuliMd(out).breaks.map((b) => [b.rule, b.piece, b.status]), [["PA2", "Home", "kept"], ["PA5", "Pricing", "trying"]]);
});

test("writeBreak writes at the indent of the entries already there", () => {
  const text = "## Breaks\n\n  - Rule: PA4\n    - Piece: Home\n    - Status: kept\n\n## Decisions\n";
  const out = writeBreak(text, brk);
  assert.equal(out, "## Breaks\n\n  - Rule: PA4\n    - Piece: Home\n    - Status: kept\n  - Rule: PA2\n    - Piece: Home\n    - Effect: The blue carries the brand.\n    - Check: Asked three people.\n    - Status: kept\n\n## Decisions\n");
  assert.deepEqual(parseLazuliMd(out).breaks.map((b) => b.rule), ["PA4", "PA2"]);
});

test("writeBreak reads a loose list: fields after a blank line belong to the entry", () => {
  const text = "## Breaks\n\n- Rule: PA4\n\n  - Piece: Home\n  - Status: trying\n\n- Rule: PA5\n\n  - Piece: Home\n  - Status: kept\n";
  const added = writeBreak(text, brk);
  assert.equal(added, text + entry(brk));
  const updated = writeBreak(text, { rule: "PA4", piece: "Home", status: "kept", check: "Asked." });
  assert.equal(updated, "## Breaks\n\n- Rule: PA4\n\n  - Piece: Home\n  - Status: kept\n  - Check: Asked.\n\n- Rule: PA5\n\n  - Piece: Home\n  - Status: kept\n");
  assert.deepEqual(parseLazuliMd(updated).breaks.map((b) => [b.rule, b.status, b.check]), [["PA4", "kept", "Asked."], ["PA5", "kept", ""]]);
});

test("writeBreak keeps a comment that sits before the value", () => {
  const text = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Effect: <!-- x --> old\n  - Status: kept\n";
  const out = writeBreak(text, { rule: "PA2", piece: "Home", status: "kept", effect: "new" });
  assert.equal(out, "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Effect: <!-- x --> new\n  - Status: kept\n");
  assert.equal(parseLazuliMd(out).breaks[0].effect, "new");
});

test("writeBreak refuses to replace a field that has any continuation line and deletes nothing", () => {
  for (const extra of ["    wrapped on\n    two lines\n", "  my own note here\n", "  <!-- only a comment -->\n"]) {
    const text = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Check: first\n" + extra + "  - Status: trying\n";
    assert.throws(() => writeBreak(text, { rule: "PA2", piece: "Home", check: "second", status: "trying" }), /field continues on lines Lazuli cannot safely replace/);
  }
  const plain = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Status: trying\n  my own note here\n";
  assert.throws(() => writeBreak(plain, { rule: "PA2", piece: "Home", status: "kept" }), /cannot safely replace/);
  // a field without continuation lines is still replaced, even when another field has some
  const other = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Check: first\n    wrapped\n  - Status: trying\n";
  assert.ok(writeBreak(other, { rule: "PA2", piece: "Home", status: "kept" }).includes("  - Status: kept\n"));
});

test("writeBreak never places an entry inside a comment", () => {
  const text = "## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Status: kept <!-- note\n  still the note -->\n\n## Decisions\n";
  const out = writeBreak(text, brk);
  assert.ok(out.includes("still the note -->\n- Rule: PA2\n"), out);
  assert.deepEqual(parseLazuliMd(out).breaks.map((b) => b.rule), ["PA4", "PA2"]);
});

test("writeBreak refuses to replace a field whose continuation line carries a note or a comment", () => {
  const text = "## Breaks\n\n- Rule: PA2\n  - Piece: Home\n  - Status: trying\n  a note on this break <!-- keep -->\n";
  assert.throws(() => writeBreak(text, { rule: "PA2", piece: "Home", status: "kept" }), /field continues on lines Lazuli cannot safely replace/);
});

test("writeBreak adds a new entry after the notes under the previous one", () => {
  const text = "## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Status: kept\n  a note on this break\n\n## Decisions\n";
  const out = writeBreak(text, brk);
  assert.ok(out.includes("  a note on this break\n- Rule: PA2\n"), out);
  assert.deepEqual(parseLazuliMd(out).breaks.map((b) => b.rule), ["PA4", "PA2"]);
});

test("writeBreak and writeDecision keep the Audience section unchanged", () => {
  const withAudience = TEMPLATE.replace(
    "Who uses it, their age range, country, device and context of use. The simulated task walks the main task as this person.",
    "Parents of toddlers, 28 to 40, Brazil.\n\nMostly on a phone.",
  );
  const wrote = writeDecision(writeBreak(withAudience, brk), { decision: "Calm hero", piece: "Home", goal: "feel safe", rule: "PA4 followed", measure: "weight map" });
  const before = parseLazuliMd(withAudience);
  const after = parseLazuliMd(wrote);
  assert.equal(before.audience, "Parents of toddlers, 28 to 40, Brazil. Mostly on a phone.");
  assert.equal(after.audience, before.audience);
  const block = (t) => t.slice(t.indexOf("## Audience"), t.indexOf("## Brand"));
  assert.equal(block(wrote), block(withAudience));
});

test("writeBreak and writeDecision keep the Brand section unchanged", () => {
  const tokens = "- Color: ink #1a1a1a\n- Color: #23399A\n- Font: Inter\n- Symbol: brand/symbol.svg\n- Symbol: brand/symbol-small.svg (up to 32 px)\n";
  const withBrand = TEMPLATE.replace("## Platform and constraints", `${tokens}\n## Platform and constraints`);
  const wrote = writeDecision(writeBreak(withBrand, brk), { decision: "Calm hero", piece: "Home", goal: "feel safe", rule: "PA4 followed", measure: "weight map" });
  const block = (t) => t.slice(t.indexOf("## Brand"), t.indexOf("## Platform and constraints"));
  assert.ok(block(withBrand).includes(tokens));
  assert.equal(block(wrote), block(withBrand));
  assert.deepEqual(parseLazuliMd(wrote).brand, parseLazuliMd(withBrand).brand);
  assert.equal(parseLazuliMd(wrote).brand.symbols.length, 2);
});
