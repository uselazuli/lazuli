// An expected hint scoped to widths: it covers a reading only at the widths it names, and a listed hint that never
// shows at one of its widths is stale. The browser part checks two synthetic pages: a 62ch column that narrows to 28ch on a phone, short only
// at 390 and a 22ch column that is short at every width.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDesign } from "../src/commands/check-design.mjs";
import { CHECK_WIDTHS, listedHint, unlistedHints, unshownHints } from "../src/components/load.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const FIX = fileURLToPath(new URL("./fixtures/expected-widths/", import.meta.url));
const hint = (ruleId, width) => ({ ruleId, width, level: "hint" });
const everywhere = { rule: "TR1", reason: "a reason" };
const phone = { rule: "TR1", reason: "a reason", widths: [390] };

test("the kit checks 1440, 768 and 390", () => {
  assert.deepEqual(CHECK_WIDTHS, [1440, 768, 390]);
});

test("a hint with no widths covers its rule at every width; a scoped one only at its widths", () => {
  for (const w of CHECK_WIDTHS) assert.equal(listedHint([everywhere], hint("TR1", w)), true, w);
  assert.equal(listedHint([phone], hint("TR1", 390)), true);
  assert.equal(listedHint([phone], hint("TR1", 1440)), false);
  assert.equal(listedHint([phone], hint("TR1", 768)), false);
  assert.equal(listedHint([phone], hint("TR2", 390)), false);
  const findings = [hint("TR1", 1440), hint("TR1", 390), { ruleId: "TR1", width: 768, level: "pass" }];
  assert.deepEqual(unlistedHints(findings, [phone]), [hint("TR1", 1440)]);
  assert.deepEqual(unlistedHints(findings, [everywhere]), []);
});

test("a scoped hint is stale unless it shows at one of its widths", () => {
  assert.deepEqual(unshownHints([phone], [hint("TR1", 1440)]), [phone]);
  assert.deepEqual(unshownHints([phone], [hint("TR1", 390)]), []);
  assert.deepEqual(unshownHints([everywhere], [hint("TR1", 1440)]), []);
  assert.deepEqual(unshownHints([phone], [{ ruleId: "TR1", width: 390, level: "pass" }]), [phone]);
});

const tr1 = async (file) => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-expected-widths-"));
  const r = await checkDesign({ target: join(FIX, file), cwd: FIX, widths: [1440, 390], browser: await sharedBrowser(), areas: ["typography"], sheets: false, out: join(dir, "report.json") });
  return r.findings.filter((f) => f.ruleId === "TR1");
};

test("a TR1 hint scoped to 390 hides the reading at 390 and not at 1440", { skip: noBrowser, timeout: 300000 }, async () => {
  const column = await tr1("column.html");
  assert.deepEqual(column.filter((f) => f.level === "hint").map((f) => f.width), [390], "the column narrowed to 28ch on a phone is short only at 390");
  assert.deepEqual(unlistedHints(column, [phone]), []);
  assert.deepEqual(unshownHints([phone], column), []);
  assert.deepEqual(unlistedHints(column, [{ ...phone, widths: [1440] }]).map((f) => f.width), [390]);

  const narrow = await tr1("narrow.html");
  assert.deepEqual(narrow.filter((f) => f.level === "hint").map((f) => f.width), [1440, 390], "the 22ch column is short at every width");
  assert.deepEqual(unlistedHints(narrow, [phone]).map((f) => f.width), [1440]);
  assert.deepEqual(unlistedHints(narrow, [everywhere]), []);
});
