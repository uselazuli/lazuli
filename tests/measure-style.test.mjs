import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureStyle } from "../src/measure/style.mjs";
import { evaluate } from "../src/report/evaluate.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

const lr = (id, threshold) => ({ id, name: id, area: "project", origin: "project", measure: "style.value", threshold });

async function measure(name, rules, width = 1000) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureStyle(page, { rules });
  } finally {
    await page.context().close();
  }
}

test("forbid catches pure black written three ways", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [lr("LR1", { selector: "p", property: "color", forbid: ["#000000"] })]);
  assert.equal(r.rules.LR1.offenders.length, 3);
  assert.equal(r.rules.LR1.checked, 4);
});

test("min catches small text", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [lr("LR2", { selector: "p", property: "font-size", min: 18 })]);
  assert.equal(r.rules.LR2.offenders.length, 4);
  assert.equal(r.rules.LR2.offenders[0].value, "14px");
});

test("max catches large text", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [lr("LR2", { selector: "p", property: "font-size", max: 10 })]);
  assert.equal(r.rules.LR2.offenders.length, 4);
  const ok = await measure("style-black.html", [lr("LR2", { selector: "p", property: "font-size", max: 14 })]);
  assert.equal(ok.rules.LR2.offenders.length, 0);
});

test("a hidden element is not checked", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [lr("LR1", { selector: ".hid", property: "color", forbid: ["#000000"] })]);
  assert.equal(r.rules.LR1.checked, 0);
  assert.equal(r.rules.LR1.offenders.length, 0);
});

test("an invalid selector is a note, not a throw", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [
    lr("LR1", { selector: "p[", property: "color", forbid: ["#000000"] }),
    lr("LR2", { property: "color", forbid: ["#000000"] }),
    lr("LR3", { selector: "p", property: "color" }),
  ]);
  assert.deepEqual(Object.keys(r.rules), []);
  assert.equal(r.notes.length, 3);
  for (const n of r.notes) assert.match(n, /^LR\d: .+; rule not checked$/);
});

test("offenders listed are capped", { skip: noBrowser }, async () => {
  const r = await measure("style-many.html", [lr("LR1", { selector: "p", property: "font-size", min: 100 })]);
  assert.equal(r.rules.LR1.offenders.length, 5);
  assert.equal(r.rules.LR1.offending, 8);
  assert.ok(r.rules.LR1.offending > r.rules.LR1.offenders.length);
});

test("a value that is not a number is not compared and gets a note", { skip: noBrowser }, async () => {
  const r = await measure("style-black.html", [lr("LR1", { selector: "p", property: "line-height", min: 1.2 })]);
  assert.equal(r.rules.LR1.checked, 4);
  assert.equal(r.rules.LR1.compared, 0);
  assert.deepEqual(r.notes, ["LR1: 4 elements have a non-numeric line-height; not compared"]);
  const rule = lr("LR1", { selector: "p", property: "line-height", min: 1.2 });
  assert.deepEqual(evaluate([rule], [{ width: 1000, style: r }], MEASURERS), []);
});

test("a learned rule's source is part of the fail evidence", () => {
  const rule = { ...lr("LR1", { selector: "p", property: "color", forbid: ["#000000"] }), source: "2026-11-26: no pure black" };
  const style = { rules: { LR1: { checked: 1, compared: 1, offenders: [{ selector: "p", value: "x" }] } }, notes: [] };
  const [f] = evaluate([rule], [{ width: 1000, style }], MEASURERS);
  assert.ok(f.evidence.some((e) => e.includes("2026-11-26: no pure black")), JSON.stringify(f.evidence));
});

test("offenders are a fail for a project rule", () => {
  const rule = lr("LR1", { selector: "p", property: "color", forbid: ["#000000"] });
  const style = { rules: { LR1: { checked: 4, offenders: [{ selector: "p", value: "rgb(0, 0, 0)" }, { selector: "p.x", value: "rgb(0, 0, 0)" }] } }, notes: [] };
  const [f] = evaluate([rule], [{ width: 1000, style }], MEASURERS);
  assert.equal(f.level, "fail");
  assert.equal(f.message, "2 elements matching p have color rgb(0, 0, 0)");
  assert.deepEqual(f.evidence, ["p", "p.x"]);
});

test("a checked rule with no offender passes", () => {
  const rule = lr("LR1", { selector: "p", property: "color", forbid: ["#000000"] });
  const style = { rules: { LR1: { checked: 4, offenders: [] } }, notes: [] };
  const [f] = evaluate([rule], [{ width: 1000, style }], MEASURERS);
  assert.equal(f.level, "pass");
});

test("no match gives no finding and a note", () => {
  const rule = lr("LR1", { selector: ".nope", property: "color", forbid: ["#000000"] });
  const style = { rules: { LR1: { checked: 0, offenders: [] } }, notes: [] };
  const findings = evaluate([rule], [{ width: 1000, style }], MEASURERS);
  assert.deepEqual(findings, []);
  assert.deepEqual(style.notes, ["LR1: no visible element matches .nope"]);
});
