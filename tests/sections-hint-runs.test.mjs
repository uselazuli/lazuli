// The hint runs npm test leaves to scripts/visual-check.mjs --hints, read without a browser: the pages it plans (the
// layouts with hints of their own and the fixture pages) and how it judges a listed hint that never shows.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadItems } from "../scripts/look-pages.mjs";
import { ACTION_LEADS, FIXTURE_WIDTH, fixtureNeverShown, fixturePlan, hasMotion, hintPlan, judgePage, neverShown } from "../scripts/visual-check.mjs";

const { elements, pieces } = await loadItems();

test("--hints plans each section layout that lists hints of its own on Atelier and Brut, light and dark, and no element", () => {
  const plan = hintPlan({ elements, pieces });
  const hinted = pieces.flatMap((p) => p.layouts.filter((l) => l.expected?.hint?.length).map((l) => `${p.id} ${l.id}`));
  assert.ok(hinted.length > 0, "some layout lists hints of its own");
  assert.deepEqual([...new Set(plan.map((s) => `${s.item.id} ${s.layout}`))], hinted);
  for (const key of hinted) {
    const pages = plan.filter((s) => `${s.item.id} ${s.layout}` === key).map((s) => `${s.look} ${s.scheme}`);
    assert.deepEqual(pages, ["Atelier light", "Atelier dark", "Brut light", "Brut dark"], key);
  }
  assert.ok(plan.every((s) => s.item.kind !== "element" && s.motion === false));
});

test("--hints fails a listed layout hint that shows on none of its pages, and a width-scoped one that shows only elsewhere", () => {
  const layout = { id: "inline", expected: { hint: [{ rule: "UR2", reason: "r" }, { rule: "UG2", reason: "r", widths: [768] }] } };
  const item = { id: "newsletter", layouts: [{ id: "default" }, layout] };
  const step = (look) => ({ item, layout: "inline", look, scheme: "light" });
  const hint = (ruleId, width) => ({ ruleId, width, level: "hint" });
  assert.deepEqual(neverShown([{ step: step("Atelier"), findings: [hint("UR2", 390)] }, { step: step("Brut"), findings: [hint("UG2", 768)] }]), []);
  const rows = neverShown([{ step: step("Atelier"), findings: [hint("UG2", 1440), { ruleId: "UR2", width: 390, level: "pass" }] }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ok, false);
  assert.deepEqual(rows[0].detail, ["listed hint UR2 shows on none of these pages", "listed hint UG2 at 768 shows on none of these pages"]);
});

test("--hints plans the light, dark and pt-BR fixture page of each section that has them, with motion where the section moves", () => {
  const plan = fixturePlan({ elements, pieces }, (f) => !f.startsWith("about."));
  assert.deepEqual([...new Set(plan.map((s) => s.item.id))], pieces.map((p) => p.id).filter((id) => id !== "about"));
  for (const p of pieces.filter((x) => x.id !== "about")) {
    assert.deepEqual(plan.filter((s) => s.item === p && !s.variantPage).map((s) => s.fixture), [`${p.id}.html`, `${p.id}.dark.html`, `${p.id}.pt.html`], p.id);
  }
  assert.ok(plan.every((s) => s.motion === hasMotion(s.item)));
  assert.ok(plan.some((s) => s.motion) && plan.some((s) => !s.motion), "some sections move and some do not");
});

test("--hints plans the light and dark page of each break variant, read for which listed hints show, since a section's hints apply to its variant pages too", () => {
  const plan = fixturePlan({ elements, pieces });
  const withVariants = pieces.filter((p) => p.variants.length > 0);
  assert.ok(withVariants.length > 0, "some section has a break variant");
  for (const p of withVariants) {
    const pages = plan.filter((s) => s.item === p && s.variantPage);
    assert.deepEqual(pages.map((s) => `${s.fixture} ${s.scheme}`), p.variants.flatMap((v) => [`${p.id}--${v.id}.html light`, `${p.id}--${v.id}.dark.html dark`]), p.id);
  }
  // The testimonial default never scrolls, so a listed hint of a taller page shows only on the punch variant's page.
  const punch = plan.filter((s) => s.item.id === "testimonial" && s.variantPage);
  const item = { ...punch[0].item, expected: { hint: [...punch[0].item.expected.hint, { rule: "UR5", reason: "r", widths: [1440] }] } };
  const hint = (ruleId, width) => ({ ruleId, width, level: "hint" });
  const others = item.expected.hint.filter((h) => h.rule !== "UR5").map((h) => hint(h.rule, h.widths?.[0] ?? 1440));
  const base = { step: { item, fixture: "testimonial.html", look: "fixture", scheme: "light" }, findings: others };
  assert.deepEqual(fixtureNeverShown([base, { step: { ...punch[0], item }, findings: [hint("UR5", 1440)] }]), []);
  assert.equal(fixtureNeverShown([base]).length, 1);
});

test("--hints fails a listed section hint that shows on none of its fixture pages at any of its widths", () => {
  const item = { id: "faq", expected: { hint: [{ rule: "UR2", reason: "r" }, { rule: "UG2", reason: "r", widths: [768, 390] }] } };
  const step = (fixture) => ({ item, fixture, look: "fixture", scheme: "light" });
  const hint = (ruleId, width) => ({ ruleId, width, level: "hint" });
  assert.deepEqual(fixtureNeverShown([{ step: step("faq.html"), findings: [hint("UR2", 768)] }, { step: step("faq.pt.html"), findings: [hint("UG2", 390)] }]), []);
  const rows = fixtureNeverShown([
    { step: step("faq.html"), findings: [hint("UG2", 1440), { ruleId: "UR2", width: 390, level: "pass" }] },
    { step: { item, layout: "default", look: "Brut", scheme: "dark" }, findings: [hint("UG2", 768), hint("UR2", 768)] },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ok, false);
  assert.deepEqual(rows[0].detail, ["listed hint UR2 shows on none of these pages", "listed hint UG2 at 768 or 390 shows on none of these pages"]);
});

test("npm test reads the fixture pages at 1440, one of the widths --hints reads them at", () => {
  assert.equal(FIXTURE_WIDTH, 1440);
});

test("the sections whose action weight --hints reads under every preset are loaded sections", () => {
  for (const id of ACTION_LEADS) assert.ok(pieces.some((p) => p.id === id), id);
});

test("--hints reads a break variant page only for which listed hints show: a hint it alone shows is neither failed on it nor counted missing", () => {
  const item = { id: "faq", expected: { hint: [{ rule: "UR5", reason: "r" }] }, layouts: [{ id: "default" }] };
  const hint = (ruleId, width) => ({ ruleId, width, level: "hint" });
  const result = (findings) => ({ findings, uncheckedNorms: [], measures: [1440, 768, 390].map((width) => ({ width, extreme: {}, errors: {} })) });
  const page = { item, fixture: "faq.html", look: "fixture", scheme: "light" };
  const variant = { item, fixture: "faq--faq-loud.html", look: "fixture", scheme: "light", variantPage: true };
  const onVariant = result([hint("UR5", 1440), hint("UR2", 768)]);
  // The variant page gives no row, even with a hint the section does not list (components-check judges it).
  assert.equal(judgePage(variant, onVariant), null);
  // The same findings on the default page fail it for the unlisted hint.
  const row = judgePage(page, onVariant);
  assert.equal(row.ok, false);
  assert.deepEqual(row.detail, ["unlisted hint UR2 at 768"]);
  // The listed UR5 shows only on the variant page, so it is shown.
  assert.deepEqual(fixtureNeverShown([{ step: page, findings: [] }, { step: variant, findings: onVariant.findings }]), []);
  assert.equal(fixtureNeverShown([{ step: page, findings: [] }]).length, 1);
});
