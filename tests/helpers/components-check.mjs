// Every real piece on its fixture host pages, one share of the pieces per test file so the files run side by side:
// the default passes check-design at 1440 in light, dark and pt-BR, and each break variant is declared and measured
// at 1440, 768 and 390, then shown to really break its rules on a copy of the fixture with the break reverted. The
// default pages at 768 and 390, and whether each listed hint shows on some page at some width, are read by
// scripts/visual-check.mjs --hints.
import "./home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDesign } from "../../src/commands/check-design.mjs";
import { KIT_RULES_DIR, loadKit } from "../../src/rules/load.mjs";
import { listedHint, loadPieces, unlistedHints, unshownHints } from "../../src/components/load.mjs";
import { readLazuliMd } from "../../src/project/lazuli-md.mjs";
import { FIXTURE_WIDTH, areasFor } from "../../scripts/visual-check.mjs";
import { noBrowser, sharedBrowser } from "./browser.mjs";

const FIX = fileURLToPath(new URL("../fixtures/components/", import.meta.url));
const WIDTHS = [1440, 768, 390];
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const byId = new Map(kit.rules.map((r) => [r.id, r]));
const ALL_AREAS = kit.areas.map((a) => a.area);
const { pieces, problems } = await loadPieces({ rules: kit.rules });
const md = await readLazuliMd(FIX);

const at = (findings, level) => findings.filter((f) => f.level === level).map((f) => `${f.ruleId} at ${f.width}: ${f.message}`);

function assertLongTextMeasured(r, page, widths) {
  assert.deepEqual(r.measures.map((m) => m.width), widths, page);
  for (const m of r.measures) {
    assert.ok(m.extreme && !m.errors.extreme, `${page}: the long text cases (CR7, CR8) did not run at ${m.width}`);
  }
}

const goalOf = (file) => md.goals.find((g) => g.target === `./${file}`);

// A first-view rule that is not a rule of the piece may be listed with this reason (a fixture page holds the band
// alone, so the rule judges a mid-page band as a page opening). Whether it hints depends on how much of the band the
// first view holds, which moves with the length of the copy and the width, so such a hint may show on one page or
// width and not on another; visual-check --hints reads that it shows on at least one.
// "an" before a piece name read with a vowel sound first (announcement, auth), "a" before the others.
const article = (id) => (/^[aeiou]/.test(id) ? "an" : "a");
const firstViewReason = (piece, id) => `${id} is not ${article(piece.id)} ${piece.id} rule; it reads the first view of a fixture page that holds only this band`;
const isFirstViewHint = (piece, h) => !piece.rules.includes(h.rule) && h.reason === firstViewReason(piece, h.rule);

// MR6 times the frames on the machine that runs the check and under its load (its test text says a reading depends
// on both), so its hint on a fixture page says how busy the runner was, not how the piece is built: a hosted macOS
// runner with three cores and two test files at once gave one frame over 150 ms on 3 of the default pages. It is
// left out of the listed-hints comparison here; its reading is tested on its own pages in measure-motion.
const MACHINE_READINGS = new Set(["MR6"]);
const unlisted = (r, hints) => [...new Set(unlistedHints(r.findings, hints).map((f) => f.ruleId))].filter((id) => !MACHINE_READINGS.has(id)).sort();

// The tests of the pieces whose place in the kit's order leaves share as the rest after division by shares.
export function checkPieces(share, shares) {
  const outDir = mkdtemp(join(tmpdir(), "lazuli-pieces-"));
  let runs = 0;
  const run = async (dir, file, areas, widths) => {
    runs += 1;
    return checkDesign({ target: join(dir, file), cwd: dir, widths, browser: await sharedBrowser(), areas, sheets: false, out: join(await outDir, `report-${runs}.json`) });
  };

  if (share === 0) {
    test("the fixture LAZULI.md and every piece load", () => {
      assert.deepEqual(problems, []);
      assert.deepEqual(md.problems, []);
      assert.ok(pieces.length > 0);
    });
  }

  for (const piece of pieces.filter((_, i) => i % shares === share)) {
    // A hint listed for every width that is no first-view hint shows on every default page at 1440; the others are
    // read at their widths by visual-check --hints.
    const required = piece.expected.hint.filter((h) => h.widths === undefined && !isFirstViewHint(piece, h));
    const areas = areasFor(piece, ALL_AREAS);

    for (const file of [`${piece.id}.html`, `${piece.id}.dark.html`, `${piece.id}.pt.html`]) {
      test(`${piece.id}: ${file} gives no fail and only the listed hints at ${FIXTURE_WIDTH}`, { skip: noBrowser, timeout: 600000 }, async () => {
        assert.ok(goalOf(file), `${file} has a goal in the fixture LAZULI.md`);
        const r = await run(FIX, file, areas, [FIXTURE_WIDTH]);
        assert.deepEqual(at(r.findings, "fail"), [], file);
        assert.deepEqual(r.uncheckedNorms, [], file);
        assert.deepEqual(unlisted(r, piece.expected.hint), [], `${file}: ${at(r.findings, "hint").join("\n")}`);
        assert.deepEqual(unshownHints(required, r.findings).map((h) => h.rule), [], `${file}: ${at(r.findings, "hint").join("\n")}`);
        assertLongTextMeasured(r, file, [FIXTURE_WIDTH]);
        for (const id of ["CR7", "CR8"]) assert.deepEqual(r.findings.filter((f) => f.ruleId === id && f.level !== "pass"), [], `${file} ${id}`);
      });
    }

    for (const v of piece.variants) {
      for (const file of [`${piece.id}--${v.id}.html`, `${piece.id}--${v.id}.dark.html`]) {
        test(`${piece.id}: ${file} declares and measures its break of ${v.breaks}, and the reverted break shows it`, { skip: noBrowser, timeout: 900000 }, async () => {
          const goal = goalOf(file);
          assert.ok(goal, `${file} has a goal in the fixture LAZULI.md`);
          const breaks = md.breaks.filter((b) => b.piece === goal.piece);
          assert.deepEqual(breaks.map((b) => ({ rule: b.rule, effect: b.effect, check: b.check, status: b.status })), [{ rule: v.breaks, effect: v.effect, check: v.check, status: "trying" }], file);

          const r = await run(FIX, file, areas, WIDTHS);
          assert.deepEqual(at(r.findings, "fail"), [], file);
          assert.deepEqual(r.uncheckedNorms, [], file);
          assertLongTextMeasured(r, file, WIDTHS);
          // A rule read by the same measure as the broken rule gives the same reading as that rule (PA11 and RV9
          // both read weight.order), so its hint is the break seen under another rule, never a new problem.
          const brokenMeasure = byId.get(v.breaks)?.measure;
          const sameReading = brokenMeasure ? kit.rules.filter((x) => x.measure === brokenMeasure && x.id !== v.breaks).map((x) => x.id) : [];
          const own = new Set([v.breaks, ...v.measured_by, ...sameReading]);
          assert.deepEqual(unlisted(r, piece.expected.hint).filter((id) => !own.has(id)), [], `${file}: ${at(r.findings, "hint").join("\n")}`);
          if (v.measured_by.length === 0) {
            assert.deepEqual(unlisted(r, piece.expected.hint), [], file);
            return;
          }

          // Every finding of a measured_by rule is at level break (or declared when that rule lists the broken move in
          // declared_by), and at least one is.
          const allowed = (id) => (id === v.breaks || !(byId.get(id).declared_by ?? []).includes(v.breaks) ? ["break"] : ["declared"]);
          const measured = r.findings.filter((f) => v.measured_by.includes(f.ruleId) && f.level !== "pass");
          for (const f of measured) {
            assert.ok(allowed(f.ruleId).includes(f.level), `${file}: ${f.ruleId} at ${f.width} is ${f.level}: ${f.message}`);
            assert.ok(f.message.includes(v.effect), `${file}: ${f.ruleId} at ${f.width} does not carry the declared effect: ${f.message}`);
          }
          assert.ok(measured.length > 0, `${file}: no rule of measured_by (${v.measured_by.join(", ")}) has a finding at any width`);
          // A same-reading hint appears only at a width where the measured rule reads the break.
          for (const f of r.findings.filter((x) => x.level === "hint" && sameReading.includes(x.ruleId) && !listedHint(piece.expected.hint, x))) {
            assert.ok(measured.some((m) => m.width === f.width && byId.get(m.ruleId).measure === byId.get(f.ruleId).measure), `${file}: ${f.ruleId} at ${f.width} hints where no measured_by rule reads the break: ${f.message}`);
          }

          // The same page with the break reverted: those findings come back at fail or hint.
          const copy = await mkdtemp(join(tmpdir(), "lazuli-revert-"));
          try {
            await cp(FIX, copy, { recursive: true });
            const text = await readFile(join(copy, "LAZULI.md"), "utf8");
            const reverted = text
              .split(/\n(?=- )/)
              .map((block) => (block.startsWith("- Rule:") && block.includes(`\n  - Piece: ${goal.piece}\n`) ? block.replace("  - Status: trying", "  - Status: reverted") : block))
              .join("\n");
            assert.notEqual(reverted, text);
            await writeFile(join(copy, "LAZULI.md"), reverted);
            // The same areas as the first run: a measured rule may take a threshold from a rule of another area
            // (CR14, in content, reads the large images at the size AP6 sets in accessibility).
            const back = await run(copy, file, areas, WIDTHS);
            for (const f of measured) {
              const same = back.findings.find((b) => b.ruleId === f.ruleId && b.width === f.width);
              assert.ok(same && (same.level === "fail" || same.level === "hint"), `${file} reverted: ${f.ruleId} at ${f.width} is ${same?.level ?? "absent"}`);
            }
          } finally {
            await rm(copy, { recursive: true, force: true });
          }
        });
      }
    }
  }

  test("clean up the reports", async () => {
    await rm(await outDir, { recursive: true, force: true });
  });
}
