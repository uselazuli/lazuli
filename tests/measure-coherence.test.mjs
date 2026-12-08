import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { measureCoherence, COHERENCE_PROPS } from "../src/measure/coherence.mjs";
import { coherenceEvaluators, describeSignature } from "../src/report/evaluators/coherence.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub rules (not kit data): maxLooks 3 equals the kit value fixed before any page was measured.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/coherence.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const IDS = ["coherence.same-component", "coherence.variants"];
const findings = (r) => Object.fromEntries(IDS.map((id) => [id, coherenceEvaluators[id](stub(id), { width: 1400, coherence: r })]));

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

const fixture = (name) => fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));

// Opens every screen in one browser, measures them together, closes every page.
async function onScreens(names, width = 1400) {
  const targets = names.map(fixture);
  const pages = [];
  try {
    for (const target of targets) pages.push({ target, page: await openTarget(browser, target, width) });
    return await measureCoherence(pages, { width, screens: targets, goals: [], rules: [] });
  } finally {
    for (const { page } of pages) await page.context().close();
  }
}

const PLANTED = ["coherence-home.html", "coherence-about.html", "coherence-pricing.html"];
const sharedOf = (r, sig) => r.shared.find((s) => s.signature === sig);

test("COHERENCE_PROPS is the fixed definition", () => {
  assert.deepEqual(COHERENCE_PROPS, [
    "color", "background-color", "border-color", "border-width", "border-radius",
    "font-family", "font-size", "font-weight", "text-transform", "padding", "box-shadow",
  ]);
});

test("coherence: an endless pulse on the same button reads at rest, the same on every run", { skip: noBrowser }, async () => {
  const runs = [];
  for (let i = 0; i < 5; i += 1) runs.push(await onScreens(["coherence-pulse-a.html", "coherence-pulse-b.html"]));
  for (const r of runs) {
    assert.deepEqual(r.divergent, [], JSON.stringify(r.divergent));
    const button = r.variants.find((v) => v.kind === "button");
    assert.equal(button.looks.length, 1, JSON.stringify(button));
    // The resting box-shadow, not a frame of the pulse.
    assert.equal(button.looks[0].look["self box-shadow"], "rgba(0, 170, 119, 0.7) 0px 0px 0px 0px");
  }
  for (const r of runs.slice(1)) assert.deepEqual(r, runs[0]);
  assert.equal(findings(runs[0])["coherence.same-component"].level, "pass");
});

test("coherence: a control with data-component matches by that name and still counts as a button look", { skip: noBrowser }, async () => {
  const r = await onScreens(["states-component.html", "states-component.html"]);
  const cta = sharedOf(r, "component:cta");
  assert.ok(cta, JSON.stringify(r.shared));
  assert.equal(cta.kind, "button");
  const button = r.variants.find((v) => v.kind === "button");
  // "Back" and "Go" (the disabled "Pay" is a state, not a variant).
  assert.deepEqual(button.looks.map((l) => l.label), ["Back", "Go"]);
});

test("coherence: buttons inside a forwards fade-in from opacity 0 are counted", { skip: noBrowser }, async () => {
  const r = await onScreens(["states-fade.html", "states-fade.html"]);
  const button = r.variants.find((v) => v.kind === "button");
  assert.deepEqual(button.looks.map((l) => l.label), ["Start now", "Pricing", "Plain"]);
  assert.ok(sharedOf(r, "button:start now"), JSON.stringify(r.shared));
});

test("coherence: the page is left without the at-rest style", { skip: noBrowser }, async () => {
  const target = fixture("coherence-pulse-a.html");
  const pages = [{ target, page: await openTarget(browser, target, 1400) }, { target: fixture("coherence-pulse-b.html"), page: await openTarget(browser, fixture("coherence-pulse-b.html"), 1400) }];
  try {
    const before = await pages[0].page.evaluate(() => document.querySelectorAll("style").length);
    await measureCoherence(pages, { width: 1400 });
    for (const { page } of pages) {
      assert.equal(await page.evaluate(() => document.querySelectorAll("style").length), before);
      assert.equal(await page.evaluate(() => document.getAnimations().length), 1);
    }
  } finally {
    for (const { page } of pages) await page.context().close();
  }
});

test("coherence: planted divergence across three screens", { skip: noBrowser }, async () => {
  const r = await onScreens(PLANTED);
  const all = JSON.stringify(r);
  assert.deepEqual(r.screens, PLANTED.map(fixture));

  // Divergent: the "Get started" button (other class list on pricing, radius 4px) and the card (padding).
  assert.deepEqual(r.divergent.map((d) => d.signature), ["button:get started", "component:card"], all);
  assert.deepEqual(r.divergent[0].diffs, [
    { property: "border-radius", values: [{ value: "8px", screens: [0, 1] }, { value: "4px", screens: [2] }] },
  ]);
  assert.deepEqual(r.divergent[1].diffs, [
    { property: "padding", values: [{ value: "24px", screens: [0] }, { value: "16px", screens: [1] }] },
  ]);

  // Shared and alike: Send (home, about), h2 (all three), the sticky header's Menu (all three, counted),
  // the search field and the nav links that are not the current page.
  assert.deepEqual(sharedOf(r, "button:send").screens.map((s) => s.screen), [0, 1]);
  assert.deepEqual(sharedOf(r, "h2").screens.map((s) => s.screen), [0, 1, 2]);
  assert.deepEqual(sharedOf(r, "button:menu").screens.map((s) => [s.screen, s.count]), [[0, 1], [1, 1], [2, 1]]);
  assert.deepEqual(sharedOf(r, "field:search:q").screens.map((s) => s.screen), [0, 1, 2]);
  assert.deepEqual(sharedOf(r, "link:home").screens.map((s) => s.screen), [1, 2]);
  assert.deepEqual(sharedOf(r, "link:about").screens.map((s) => s.screen), [0, 2]);
  assert.deepEqual(sharedOf(r, "link:pricing").screens.map((s) => s.screen), [0, 1]);
  assert.equal(sharedOf(r, "button:get started").label, "Get started");
  assert.ok(!r.divergent.some((d) => d.signature.startsWith("link:")), all);
  assert.equal(r.shared.length, 9, all);

  // The closed menu's 99px button and the disabled button's opacity never show.
  assert.ok(!all.includes("99px"), all);
  assert.ok(!all.includes("opacity"), all);
  // The unlabeled icon button (home, about) is not matched across screens.
  assert.ok(!r.shared.some((s) => s.signature === "button:"), all);
  assert.ok(r.notes.includes("2 buttons or links have no text or label and were not matched across screens."), JSON.stringify(r.notes));

  // Four button looks: .btn 8px, utility 4px, the classless Send, Menu (shared with the icon button).
  const buttons = r.variants.find((v) => v.kind === "button");
  assert.deepEqual(buttons.looks.map((l) => [l.example, l.screens, l.count]), [
    ["button.menu", [0, 1, 2], 5],
    ["button.btn", [0, 1], 2],
    ["button", [0, 1], 2],
    ["button.bg-teal-600", [2], 1],
  ]);
  const fields = r.variants.find((v) => v.kind === "field");
  assert.equal(fields.looks.length, 1);
  assert.deepEqual(fields.looks[0].screens, [0, 1, 2]);

  const f = findings(r);
  assert.equal(f["coherence.same-component"].level, "hint");
  assert.ok(f["coherence.same-component"].message.includes("2 components look different from one screen to another: the \"Get started\" button and the card component (data-component)."), f["coherence.same-component"].message);
  assert.ok(f["coherence.same-component"].evidence.some((e) => e.includes("the \"Get started\" button: border-radius 8px on")), JSON.stringify(f["coherence.same-component"].evidence));
  assert.ok(f["coherence.same-component"].evidence.includes("the \"Get started\" button: border-radius 8px on coherence-home.html and coherence-about.html; 4px on coherence-pricing.html"), JSON.stringify(f["coherence.same-component"].evidence));
  assert.ok(f["coherence.same-component"].evidence.includes("the card component (data-component): padding 24px on coherence-home.html; 16px on coherence-about.html"), JSON.stringify(f["coherence.same-component"].evidence));

  assert.equal(f["coherence.variants"].level, "hint");
  assert.ok(f["coherence.variants"].message.includes("Buttons take 4 looks across 3 screens; the cutoff is 3."), f["coherence.variants"].message);
  assert.ok(!f["coherence.variants"].message.includes("Fields"), f["coherence.variants"].message);
  assert.equal(f["coherence.variants"].evidence.length, 4, JSON.stringify(f["coherence.variants"].evidence));
  // Each look is named by the text of its first named element, never by a CSS selector.
  assert.deepEqual(buttons.looks.map((l) => l.label), ["Menu", "Get started", "Send", "Get started"]);
  const lead = f["coherence.variants"].evidence.map((e) => e.slice(0, e.indexOf(":")));
  assert.deepEqual(lead, [
    'Buttons, look 1 ("Menu", 5 elements)',
    'Buttons, look 2 ("Get started", 2 elements)',
    'Buttons, look 3 ("Send", 2 elements)',
    'Buttons, look 4 ("Get started", 1 element)',
  ]);
});

test("two screens with no common component give null and the note", { skip: noBrowser }, async () => {
  const r = await onScreens(["plain.html", "components-tailwind-a.html"]);
  assert.deepEqual(r.shared, []);
  assert.deepEqual(r.divergent, []);
  assert.ok(r.notes.includes("No component appears on two or more screens."), JSON.stringify(r.notes));
  assert.equal(findings(r)["coherence.same-component"], null);
});

test("a single screen gives null for same-component", { skip: noBrowser }, async () => {
  const r = await onScreens(["coherence-home.html"]);
  assert.deepEqual(r.shared, []);
  assert.equal(findings(r)["coherence.same-component"], null);
});

test("no button and no field gives null for variants", { skip: noBrowser }, async () => {
  const r = await onScreens(["plain.html", "plain.html"]);
  assert.deepEqual(r.variants, []);
  assert.equal(findings(r)["coherence.variants"], null);
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  const a = await onScreens(PLANTED);
  const b = await onScreens(PLANTED);
  assert.deepEqual(a, b);
});

test("passes name what was compared and only the kinds found", () => {
  const look = { "self color": "rgb(0, 0, 0)" };
  const r = {
    screens: ["a.html", "b.html"],
    shared: [{ signature: "button:go", kind: "button", label: "Go", screens: [{ screen: 0, count: 1, look }, { screen: 1, count: 1, look }] }],
    divergent: [],
    variants: [{ kind: "button", looks: [{ look, screens: [0, 1], count: 2, example: "button.go" }] }],
    notes: [],
  };
  const f = findings(r);
  assert.equal(f["coherence.same-component"].level, "pass");
  assert.ok(f["coherence.same-component"].message.includes("1 component that appears on several screens looks the same on each."), f["coherence.same-component"].message);
  assert.equal(f["coherence.variants"].level, "pass");
  assert.ok(f["coherence.variants"].message.includes("Buttons stay within 3 looks."), f["coherence.variants"].message);
  r.variants.push({ kind: "field", looks: [{ look, screens: [0], count: 1, example: "input.q" }] });
  assert.ok(findings(r)["coherence.variants"].message.includes("Buttons and fields stay within 3 looks each."));
});

test("a variant look with no named element says so in its evidence", () => {
  const look = (c) => ({ "self color": c });
  const r = {
    screens: ["a.html", "b.html"],
    shared: [],
    divergent: [],
    variants: [{ kind: "button", looks: ["red", "blue", "green", "black"].map((c, i) => ({ look: look(c), screens: [0], count: 1, example: "button.x", label: i === 3 ? "" : `B${i}` })) }],
    notes: [],
  };
  const ev = findings(r)["coherence.variants"].evidence;
  assert.ok(ev.includes("Buttons, look 4 (no text or label, 1 element): color black on a.html"), JSON.stringify(ev));
  assert.ok(ev.includes('Buttons, look 1 ("B0", 1 element): color red on a.html'), JSON.stringify(ev));
});

test("describeSignature: label first, else the signature's name with its first letter capitalized", () => {
  assert.equal(describeSignature("button:get started", "Get started"), "the \"Get started\" button");
  assert.equal(describeSignature("button:get started"), "the \"Get started\" button");
  assert.equal(describeSignature("link:read more: the guide"), "the \"Read more: the guide\" link");
  assert.equal(describeSignature("field:search:q", "q"), "the q field");
  assert.equal(describeSignature("field:email:user:email"), "the user:email field");
  assert.equal(describeSignature("h2"), "h2 headings");
  assert.equal(describeSignature("component:card"), "the card component (data-component)");
  // A control named with data-component is described by that name, not by its text.
  assert.equal(describeSignature("component:cta", "Go"), "the cta component (data-component)");
});
