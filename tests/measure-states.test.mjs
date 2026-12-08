import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { measureStates, STATE_PROPS, FREEZE_ID, bounded } from "../src/measure/states.mjs";
import { statesEvaluators } from "../src/report/evaluators/states.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub rules (not kit data): the states evaluators take no threshold.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/states.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const IDS = ["states.hover", "states.active", "states.disabled", "states.invalid"];
const composition = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");
const look = await fs.readFile(new URL("../src/measure/in-page/look.js", import.meta.url), "utf8");

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function onFixture(name, fn, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await fn(page);
  } finally {
    await page.context().close();
  }
}

const findings = (r) => Object.fromEntries(IDS.map((id) => [id, statesEvaluators[id](stub(id), { width: 1400, states: r })]));

// Self looks of every control, read with the components reader as the measurer reads them.
const controlLooks = (page) =>
  page.evaluate(
    `(${composition})(${JSON.stringify({ read: "components", props: STATE_PROPS, keepPinned: true })}, ${look}).components.map((c) => [c.selector, c.look])`,
  );

test("STATE_PROPS reads individual transforms, weight, fill and stroke (E5)", () => {
  for (const p of ["translate", "scale", "rotate", "transform", "font-weight", "fill", "stroke", "background-image", "box-shadow", "opacity"]) {
    assert.ok(STATE_PROPS.includes(p), p);
  }
});

test("states-controls: forced hover and pressed, disabled and invalid against their peers", { skip: noBrowser }, async () => {
  const r = await onFixture("states-controls.html", (page) => measureStates(page));

  // Eleven buttons (two disabled), one link, three fields; the buttons in a closed menu and a collapsed
  // parent are never counted.
  assert.equal(r.controls, 15, JSON.stringify(r));
  const all = JSON.stringify(r);
  assert.ok(!all.includes("inmenu") && !all.includes("tucked"), all);

  // Nine distinct looks among the enabled buttons and links (#grow-two shares the first .grow look).
  assert.equal(r.looks, 9);
  assert.equal(r.hover.checked, 9);
  // Changed: .go (300 ms transition, read without waiting), the link's ::after, the icon child, scale only.
  // .pulse runs an endless animation and has no hover rule: read at rest (animations off), it reads as unchanged.
  const HOVER_SAME = ['the "Stop" button (button.dead)', 'the "Scripted" button (button.scripted)', 'the "Inside" button (button.inner)', 'the "Big" button (button.big)', 'the "Pulse" button (button.pulse)'];
  assert.deepEqual(r.hover.unchanged, HOVER_SAME);
  assert.equal(r.active.checked, 9);
  assert.deepEqual(r.active.unchanged, [
    'the "Stop" button (button.dead)', 'the "Read more" link (a.more)', 'the "* Save" button (button.iconbtn)', 'the "Scripted" button (button.scripted)',
    'the "Inside" button (button.inner)', 'the "Grow" button (button.grow)', 'the "Big" button (button.big)', 'the "Pulse" button (button.pulse)',
  ]);

  assert.equal(r.disabled.checked, 2);
  assert.deepEqual(r.disabled.alike, [{ control: 'the "Stop" button (button#off-dead)', like: 'the "Stop" button (button.dead)' }]);
  assert.equal(r.invalid.checked, 2);
  assert.deepEqual(r.invalid.alike, [{ control: "the phone field (input#phone)", like: "the email field (input#email)" }]);

  assert.deepEqual(r.present, { disabled: 2, invalid: 2, busy: 0, alert: 0, status: 0, progressbar: 0 });
  assert.ok(r.notes.includes("State markers in this render: disabled 2, invalid 2"), JSON.stringify(r.notes));
  // The descendant cut counts only the controls read with parts (.big), not #grow-two (E3).
  assert.ok(r.notes.includes("Descendants were read on the first 20 of 25 for 1 control."), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.includes("descendant elements")), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("Pressed states were read with :active forced alone; a style written for :hover:active is not seen."), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("Hover and pressed states could not be read")), JSON.stringify(r.notes));

  const f = findings(r);
  assert.equal(f["states.hover"].level, "hint");
  assert.ok(f["states.hover"].message.includes("5 of 9 control looks show no change under :hover on the element, its ::before, ::after or its children."), f["states.hover"].message);
  assert.deepEqual(f["states.hover"].evidence, HOVER_SAME);
  assert.equal(f["states.active"].level, "hint");
  assert.ok(f["states.active"].message.includes("8 of 9 control looks show no change when pressed (:active) on the element, its ::before, ::after or its children."), f["states.active"].message);
  assert.deepEqual(f["states.active"].evidence, [...r.active.unchanged.slice(0, 5), "and 3 more"]);
  assert.equal(f["states.disabled"].level, "hint");
  assert.ok(f["states.disabled"].message.includes("1 disabled control looks exactly like an enabled one."), f["states.disabled"].message);
  assert.deepEqual(f["states.disabled"].evidence, ['the "Stop" button (button#off-dead) looks like the "Stop" button (button.dead)']);
  assert.equal(f["states.invalid"].level, "hint");
  assert.ok(f["states.invalid"].message.includes("1 field marked aria-invalid looks exactly like a valid one."), f["states.invalid"].message);
  assert.deepEqual(f["states.invalid"].evidence, ["the phone field (input#phone) looks like the email field (input#email)"]);
});

test("states: an endless pulse with no hover or pressed rule reads unchanged on every run", { skip: noBrowser }, async () => {
  const runs = [];
  // A fresh page each run: the pulsing control is the first and only one read.
  for (let i = 0; i < 6; i += 1) runs.push(await onFixture("states-pulse.html", (page) => measureStates(page)));
  for (const r of runs) {
    assert.equal(r.hover.checked, 1, JSON.stringify(r));
    assert.deepEqual(r.hover.unchanged, ['the "Get started" button (button.pulse)']);
    assert.deepEqual(r.active.unchanged, ['the "Get started" button (button.pulse)']);
    assert.equal(findings(r)["states.hover"].level, "hint");
  }
  for (const r of runs.slice(1)) assert.deepEqual(r, runs[0]);
});

test("states: controls that share a class are told apart by their name, and a same-name pair by its place", { skip: noBrowser }, async () => {
  const r = await onFixture("states-names.html", (page) => measureStates(page));
  assert.deepEqual(r.hover.unchanged, [
    'the "Start" button (button.cta)',
    'the "Pricing" button (button.cta)',
    'the "Contact" button (button.cta)',
    'the "Buy" button (button.twin, number 1 of 2)',
    'the "Buy" button (button.twin, number 2 of 2)',
    "an unlabeled button (button.icon)",
  ]);
  const evidence = findings(r)["states.hover"].evidence;
  assert.equal(new Set(evidence).size, evidence.length, JSON.stringify(evidence));
});

test("states: data-component on a control keeps it in the hover, pressed and disabled checks", { skip: noBrowser }, async () => {
  const r = await onFixture("states-component.html", (page) => measureStates(page));
  assert.equal(r.controls, 3, JSON.stringify(r));
  assert.equal(r.looks, 2);
  assert.equal(r.hover.checked, 2);
  // "Go" (data-component="cta") has a :hover rule, so only "Back" is unchanged.
  assert.deepEqual(r.hover.unchanged, ['the "Back" button (button.plain)']);
  assert.equal(r.disabled.checked, 1);
  assert.deepEqual(r.disabled.alike, [{ control: 'the "Pay" button (button.plain)', like: 'the "Back" button (button.plain)' }]);
});

test("states: the page is left as it was", { skip: noBrowser }, async () => {
  await onFixture("states-controls.html", async (page) => {
    // .pulse animates on its own, so its look is left out of the comparison.
    const still = async () => (await controlLooks(page)).filter(([sel]) => sel !== "button.pulse");
    const before = await still();
    await measureStates(page);
    // Read at once, with no wait: a forced state cleared after the freeze is gone would show mid-transition.
    const after = await still();
    assert.deepEqual(after, before);
    assert.equal(await page.evaluate((id) => document.getElementById(id), FREEZE_ID), null);
    assert.equal(await page.evaluate(() => document.querySelectorAll("style").length), 1);
    assert.equal(await page.evaluate(() => document.querySelector("#off-go").disabled), true);
    assert.equal(await page.evaluate(() => document.querySelector(".scripted").classList.contains("is-hover")), false);
  });
});

test("states: buttons inside a forwards fade-in from opacity 0 are counted and the page is left as it was", { skip: noBrowser }, async () => {
  await onFixture("states-fade.html", async (page) => {
    const before = await controlLooks(page);
    const r = await measureStates(page);
    assert.equal(r.controls, 3, JSON.stringify(r));
    assert.equal(r.hover.checked, 3);
    assert.deepEqual(r.hover.unchanged, ['the "Plain" button (button.plain)']);
    assert.deepEqual(await controlLooks(page), before);
    assert.equal(await page.evaluate((id) => document.getElementById(id), FREEZE_ID), null);
  });
});

test("states: an endless script pulse (element.animate) with no hover or pressed style reads unchanged on every run", { skip: noBrowser }, async () => {
  const runs = [];
  for (let i = 0; i < 6; i += 1) {
    runs.push(
      await onFixture("states-waapi.html", async (page) => {
        const r = await measureStates(page);
        // The pulse runs again afterwards.
        assert.deepEqual(await page.evaluate(() => document.getAnimations().map((a) => a.playState)), ["running"]);
        return r;
      }),
    );
  }
  for (const r of runs) {
    assert.deepEqual(r.hover.unchanged, ['the "Get started" button (button.pulse)'], JSON.stringify(r));
    assert.deepEqual(r.active.unchanged, ['the "Get started" button (button.pulse)']);
  }
  for (const r of runs.slice(1)) assert.deepEqual(r, runs[0]);
});

test("states: a hover that only starts an animation reads the same on every run and leaves nothing running", { skip: noBrowser }, async () => {
  const runs = [];
  for (let i = 0; i < 6; i += 1) {
    runs.push(
      await onFixture("states-hoveranim.html", async (page) => {
        const r = await measureStates(page);
        assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
        return r;
      }),
    );
  }
  assert.deepEqual(runs[0].hover.unchanged, ['the "Ring" button (button.ring)']);
  for (const r of runs.slice(1)) assert.deepEqual(r, runs[0]);
});

test("states: a finite entrance animation is left at its end frame", { skip: noBrowser }, async () => {
  await onFixture("states-entrance.html", async (page) => {
    const before = await controlLooks(page);
    const r = await measureStates(page);
    assert.deepEqual(r.hover.unchanged, []);
    assert.deepEqual(await controlLooks(page), before);
  });
});

test("states: a control whose read fails is left out with a note, the rest is read and the page restored", { skip: noBrowser }, async () => {
  await onFixture("states-trap.html", async (page) => {
    const r = await measureStates(page);
    assert.equal(r.looks, 2);
    assert.equal(r.hover.checked, 1);
    assert.deepEqual(r.hover.unchanged, []);
    assert.ok(r.notes.includes('Hover and pressed states could not be read on 1 control (a DevTools call failed or took longer than 5 s): the "Trap" button (button.trap).'), JSON.stringify(r.notes));
    assert.equal(await page.evaluate((id) => document.getElementById(id), FREEZE_ID), null);
  });
});

test("bounded rejects a call that takes too long and passes a quick one through", async () => {
  assert.equal(await bounded(Promise.resolve(7), 50, "quick"), 7);
  await assert.rejects(bounded(new Promise(() => {}), 20, "DOM.stuck"), /DOM\.stuck took longer than 20 ms/);
});

test("states: two runs give the same report", { skip: noBrowser }, async () => {
  const [a, b] = await onFixture("states-controls.html", async (page) => [await measureStates(page), await measureStates(page)]);
  assert.deepEqual(a, b);
});

test("states-none: no control gives no finding and a note", { skip: noBrowser }, async () => {
  const r = await onFixture("states-none.html", (page) => measureStates(page));
  assert.equal(r.controls, 0);
  assert.equal(r.looks, 0);
  const f = findings(r);
  for (const id of IDS) assert.equal(f[id], null, id);
  assert.ok(r.notes.includes("No visible control, link or field to read states on."), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("State markers")), JSON.stringify(r.notes));
});

test("states evaluators: pass wording, and null with nothing compared", () => {
  const empty = { hover: { checked: 0, unchanged: [] }, active: { checked: 0, unchanged: [] }, disabled: { checked: 0, alike: [] }, invalid: { checked: 0, alike: [] } };
  for (const id of IDS) assert.equal(statesEvaluators[id](stub(id), { width: 390, states: empty }), null, id);
  for (const id of IDS) assert.equal(statesEvaluators[id](stub(id), { width: 390 }), null, id);
  const good = { hover: { checked: 3, unchanged: [] }, active: { checked: 3, unchanged: [] }, disabled: { checked: 2, alike: [] }, invalid: { checked: 1, alike: [] } };
  const f = Object.fromEntries(IDS.map((id) => [id, statesEvaluators[id](stub(id), { width: 390, states: good })]));
  assert.equal(f["states.hover"].level, "pass");
  assert.ok(f["states.hover"].message.includes("All 3 control looks change under :hover."));
  assert.equal(f["states.active"].level, "pass");
  assert.ok(f["states.active"].message.includes("All 3 control looks change when pressed (:active)."));
  assert.equal(f["states.disabled"].level, "pass");
  assert.ok(f["states.disabled"].message.includes("2 disabled controls checked; none looks exactly like an enabled one."));
  assert.equal(f["states.invalid"].level, "pass");
  assert.ok(f["states.invalid"].message.includes("1 field marked aria-invalid checked; none looks exactly like a valid one."));
  const many = { ...good, disabled: { checked: 3, alike: [{ control: "a", like: "b" }, { control: "c", like: "d" }] } };
  assert.ok(statesEvaluators["states.disabled"](stub("states.disabled"), { width: 390, states: many }).message.includes("2 disabled controls look exactly like an enabled one."));
});
