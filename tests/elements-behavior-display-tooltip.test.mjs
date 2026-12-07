// The behavior of more scripted display elements, in a real browser: the tooltip and the hover card
// (shown on keyboard focus and on hover, hoverable, Escape hides them without moving focus or pointer, WCAG 1.4.13),
// and the code block (its copy button copies the code shown; the tabs form follows the APG tabs pattern with
// automatic activation; with no script every panel shows). Each page holds the element alone in the Swiss look on
// the synthetic Brand, with the classic runtime and the element scripts, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-d3-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; extra markup (filled already) can follow it inside the same main.
async function pageFor(id, form, { extra = "" } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, script = true } = {}) {
  const context = await (await sharedBrowser()).newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: reduced ? "reduce" : "no-preference",
    javaScriptEnabled: script,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// Whether a popup part is shown: fully opaque and visible.
const shownState = (page, sel) =>
  page.evaluate((s) => {
    const cs = getComputedStyle(document.querySelector(s));
    return cs.visibility === "visible" && cs.opacity === "1" ? "shown" : cs.visibility === "hidden" && cs.opacity === "0" ? "hidden" : "moving";
  }, sel);
async function settled(page, sel, want) {
  let now = await shownState(page, sel);
  for (let i = 0; i < 30 && now !== want; i++) {
    await page.waitForTimeout(50);
    now = await shownState(page, sel);
  }
  return now;
}
const activeIs = (page, sel) => page.evaluate((s) => document.activeElement === document.querySelector(s), sel);

// The 1.4.13 contract shared by the tooltip and the hover card.
async function popupContract(id, form, trigger, popup, rootAttr) {
  const { context, page, errors } = await open(await pageFor(id, form));
  try {
    const root = page.locator(`[data-element="${id}"]`);
    const T = `[data-element="${id}"] [data-part="${trigger}"]`;
    const P = `[data-element="${id}"] [data-part="${popup}"]`;
    const described = await page.evaluate(([t, p]) => document.querySelector(t).getAttribute("aria-describedby") === document.querySelector(p).id, [T, P]);
    assert.ok(described, "the trigger is described by the popup");
    assert.equal(await shownState(page, P), "hidden", "hidden at rest");

    await page.keyboard.press("Tab");
    assert.ok(await activeIs(page, T), "Tab reaches the trigger");
    assert.equal(await settled(page, P, "shown"), "shown", "keyboard focus shows it");
    await page.keyboard.press("Escape");
    assert.equal(await settled(page, P, "hidden"), "hidden", "Escape hides it");
    assert.equal(await root.getAttribute(rootAttr), "hidden");
    assert.ok(await activeIs(page, T), "focus stays on the trigger");
    await page.locator(T).blur();
    assert.equal(await root.getAttribute(rootAttr), null, "moving focus away resets it");

    const box = await page.locator(T).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await settled(page, P, "shown"), "shown", "hover shows it");
    const pbox = await page.locator(P).boundingBox();
    await page.mouse.move(box.x + 4, box.y + box.height + 2, { steps: 3 });
    await page.mouse.move(pbox.x + pbox.width / 2, pbox.y + pbox.height / 2, { steps: 6 });
    assert.equal(await settled(page, P, "shown"), "shown", "the pointer can move onto it and it stays");
    await page.keyboard.press("Escape");
    assert.equal(await settled(page, P, "hidden"), "hidden", "Escape hides it under the pointer");
    await page.mouse.move(0, 0);
    assert.equal(await root.getAttribute(rootAttr), null, "leaving resets it");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await settled(page, P, "shown"), "shown", "the next hover shows it again");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function reducedPopup(id, form, popup) {
  const { context, page } = await open(await pageFor(id, form), { reduced: true });
  try {
    await page.keyboard.press("Tab");
    const seen = await page.evaluate((p) => {
      const el = document.querySelector(`[data-part="${p}"]`);
      const cs = getComputedStyle(el);
      return { opacity: cs.opacity, visibility: cs.visibility, translate: cs.translate, running: document.getAnimations().length };
    }, popup);
    assert.deepEqual(seen, { opacity: "1", visibility: "visible", translate: "none", running: 0 });
  } finally {
    await context.close();
  }
}

test("tooltip: shows on keyboard focus and hover, stays while the pointer is on it, Escape hides it without moving focus or pointer", { skip: noBrowser }, () =>
  popupContract("tooltip", "below", "trigger", "tip", "data-tip"),
);

test("tooltip: the tip is role=tooltip; a click or tap on the trigger toggles it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tooltip", "below"));
  try {
    const tip = '[data-element="tooltip"] [data-part="tip"]';
    assert.equal(await page.locator(tip).getAttribute("role"), "tooltip");
    await page.locator('[data-element="tooltip"] [data-part="trigger"]').click();
    await page.mouse.move(0, 0);
    assert.equal(await page.locator('[data-element="tooltip"]').getAttribute("data-tip"), "shown");
    assert.equal(await settled(page, tip, "shown"), "shown", "a click keeps it shown with the pointer away");
    await page.locator('[data-element="tooltip"] [data-part="trigger"]').click();
    await page.mouse.move(0, 0);
    await page.locator('[data-element="tooltip"] [data-part="trigger"]').blur();
    assert.equal(await settled(page, tip, "hidden"), "hidden", "a second click hides it");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tooltip under reduced motion: the tip shows at once on focus, with no rise and no transition", { skip: noBrowser }, () => reducedPopup("tooltip", "below", "tip"));

test("hover-card: shows on keyboard focus and hover, stays while the pointer is on it, Escape hides it without moving focus or pointer", { skip: noBrowser }, () =>
  popupContract("hover-card", "person", "trigger", "card", "data-card"),
);

test("hover-card under reduced motion: the card shows at once on focus, with no rise and no transition", { skip: noBrowser }, () => reducedPopup("hover-card", "person", "card"));

const code = (page, sel) => page.evaluate((s) => document.querySelector(s).textContent, sel);
// The clipboard as text, with the line ends of the code (Windows writes CRLF into the clipboard).
const clip = (page) => page.evaluate(() => navigator.clipboard.readText()).then((t) => t.replace(/\r\n/g, "\n"));

test("code-block: the copy button copies the code shown", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("code-block", "copy"));
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const shown = await code(page, '[data-element="code-block"] pre code');
    assert.ok(shown.includes("fetch("), "the code is the slot copy");
    await page.getByRole("button", { name: "Copy code", exact: true }).click();
    assert.equal(await clip(page), shown);
    assert.equal(await page.locator('[data-element="copy-button"]').getAttribute("data-state"), "copied");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("code-block: when the clipboard refuses, the code shown is selected", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("code-block", "copy"));
  try {
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("refused")) } });
      document.execCommand = () => false;
    });
    await page.getByRole("button", { name: "Copy code", exact: true }).click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('[data-element="copy-button"]').getAttribute("data-state"), "failed");
    assert.equal(await page.evaluate(() => String(getSelection())), await code(page, '[data-element="code-block"] pre code'));
  } finally {
    await context.close();
  }
});

// The state of the tabs: which tab is selected and focusable, which panel shows.
const tabsState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="code-block"]');
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const panels = [...root.querySelectorAll('[role="tabpanel"]')];
    return {
      selected: tabs.map((t) => t.getAttribute("aria-selected")),
      tabindex: tabs.map((t) => t.getAttribute("tabindex")),
      shown: panels.map((p) => !p.hidden && getComputedStyle(p).display !== "none"),
      focus: tabs.indexOf(document.activeElement),
      controls: tabs.every((t, i) => t.getAttribute("aria-controls") === panels[i].id && panels[i].getAttribute("aria-labelledby") === t.id),
    };
  });

test("code-block tabs: Right, Left, Home and End move the selection with focus; the copy button copies the active panel", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("code-block", "tabs"));
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    assert.equal(await page.locator('[data-element="code-block"] [role="tablist"]').count(), 1);
    let s = await tabsState(page);
    assert.deepEqual(s, { selected: ["true", "false"], tabindex: ["0", "-1"], shown: [true, false], focus: -1, controls: true });
    await page.keyboard.press("Tab");
    assert.equal((await tabsState(page)).focus, 0, "Tab reaches the selected tab");
    await page.keyboard.press("ArrowRight");
    s = await tabsState(page);
    assert.deepEqual(s, { selected: ["false", "true"], tabindex: ["-1", "0"], shown: [false, true], focus: 1, controls: true });
    await page.keyboard.press("ArrowRight");
    assert.equal((await tabsState(page)).focus, 0, "Right wraps to the first tab");
    await page.keyboard.press("ArrowLeft");
    assert.equal((await tabsState(page)).focus, 1, "Left wraps to the last tab");
    await page.keyboard.press("Home");
    assert.deepEqual((await tabsState(page)).selected, ["true", "false"]);
    await page.keyboard.press("End");
    s = await tabsState(page);
    assert.deepEqual(s.selected, ["false", "true"]);
    assert.equal(s.focus, 1);
    // The next stop after the tab row is the copy button in the bar, then the shown panel.
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent.includes("Copy code")), true, "Tab moves from the tab row to the copy button");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), "tabpanel", "then into the shown panel");
    assert.equal(await page.evaluate(() => document.activeElement.hidden), false);
    await page.getByRole("button", { name: "Copy code", exact: true }).click();
    const second = await code(page, '[data-element="code-block"] [role="tabpanel"]:not([hidden]) pre code');
    assert.ok(second.includes("curl"), "the second panel is the shown one");
    assert.equal(await clip(page), second);
    await page.getByRole("tab").first().click();
    assert.deepEqual((await tabsState(page)).selected, ["true", "false"], "a click selects a tab");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("code-block tabs with no script: every panel shows with its file name, and the tab row is not drawn", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("code-block", "tabs"), { script: false });
  try {
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="code-block"]');
      const visible = (el) => el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== "hidden";
      return {
        tablist: getComputedStyle(root.querySelector('[role="tablist"]')).display,
        panels: [...root.querySelectorAll('[role="tabpanel"]')].map(visible),
        captions: [...root.querySelectorAll('[data-part="caption"]')].map(visible),
      };
    });
    assert.deepEqual(seen, { tablist: "none", panels: [true, true], captions: [true, true] });
  } finally {
    await context.close();
  }
});

test("code-block tabs under reduced motion: a switch shows the panel at once, with no transition", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("code-block", "tabs"), { reduced: true });
  try {
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    const seen = await page.evaluate(() => ({ running: document.getAnimations().length }));
    const s = await tabsState(page);
    assert.deepEqual({ ...seen, selected: s.selected, shown: s.shown }, { running: 0, selected: ["false", "true"], shown: [false, true] });
  } finally {
    await context.close();
  }
});

// Moves the root of an element to a spot on the screen (a term at the end of a line, or at the top).
const placeRoot = (page, id, style) =>
  page.evaluate(([i, s]) => Object.assign(document.querySelector(`[data-element="${i}"]`).style, s), [id, style]);
const rectOf = (page, sel) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().toJSON(), sel);

test("tooltip near the end of the line: the tip stays on screen and its leader still drops from the trigger", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tooltip", "below"));
  try {
    await placeRoot(page, "tooltip", { position: "absolute", right: "6px", top: "300px" });
    const T = '[data-element="tooltip"] [data-part="trigger"]';
    const P = '[data-element="tooltip"] [data-part="tip"]';
    for (const how of ["focus", "hover"]) {
      if (how === "focus") await page.keyboard.press("Tab");
      else {
        await page.locator(T).blur();
        const b = await page.locator(T).boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      }
      assert.equal(await settled(page, P, "shown"), "shown", `${how} shows it`);
      const tip = await rectOf(page, P);
      const trigger = await rectOf(page, T);
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      assert.ok(tip.right <= vw, `${how}: the tip's end (${tip.right}) is inside the screen (${vw})`);
      assert.ok(tip.left >= 0, `${how}: the tip's start is inside the screen`);
      const leader = await page.evaluate((p) => {
        const el = document.querySelector(p);
        const x = parseFloat(getComputedStyle(el, "::before").backgroundPositionX);
        return el.getBoundingClientRect().left + x;
      }, P);
      assert.ok(leader >= trigger.left - 1 && leader <= trigger.right + 1, `${how}: the leader (${leader}) is under the trigger (${trigger.left} to ${trigger.right})`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tooltip above at the top of the screen: the tip turns below the trigger", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tooltip", "above"));
  try {
    await placeRoot(page, "tooltip", { position: "absolute", left: "200px", top: "2px" });
    await page.keyboard.press("Tab");
    const P = '[data-element="tooltip"] [data-part="tip"]';
    assert.equal(await settled(page, P, "shown"), "shown");
    assert.equal(await page.locator('[data-element="tooltip"]').getAttribute("data-side"), "below");
    const tip = await rectOf(page, P);
    const trigger = await rectOf(page, '[data-element="tooltip"] [data-part="trigger"]');
    assert.ok(tip.top >= trigger.bottom, `the tip (${tip.top}) is under the trigger (${trigger.bottom})`);
    const leader = await page.evaluate((p) => {
      const cs = getComputedStyle(document.querySelector(p), "::before");
      return { top: parseFloat(cs.top), height: parseFloat(cs.height) };
    }, P);
    assert.ok(leader.height > 0, "the leader has a length");
    assert.ok(leader.top < 0 && leader.top + leader.height <= 0.5, `the leader (top ${leader.top}, height ${leader.height}) lies above the tip's top edge, toward the trigger`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("hover-card near the end of the line or the foot of the screen: the card stays on screen", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("hover-card", "person"));
  try {
    const P = '[data-element="hover-card"] [data-part="card"]';
    await placeRoot(page, "hover-card", { position: "absolute", right: "6px", bottom: "6px" });
    await page.keyboard.press("Tab");
    assert.equal(await settled(page, P, "shown"), "shown");
    const card = await rectOf(page, P);
    const view = await page.evaluate(() => ({ w: document.documentElement.clientWidth, h: innerHeight }));
    assert.ok(card.right <= view.w && card.left >= 0, `the card (${card.left} to ${card.right}) is inside the width (${view.w})`);
    assert.ok(card.bottom <= view.h && card.top >= 0, `the card (${card.top} to ${card.bottom}) is inside the height (${view.h})`);
    assert.equal(await page.locator('[data-element="hover-card"]').getAttribute("data-side"), "above");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// The hover wait is behavior, not motion: under reduced motion a passing pointer still does not throw the popup up.
for (const [id, form, popup] of [
  ["tooltip", "below", "tip"],
  ["hover-card", "person", "card"],
]) {
  test(`${id} under reduced motion: hover still waits before it shows`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor(id, form), { reduced: true });
    try {
      const P = `[data-element="${id}"] [data-part="${popup}"]`;
      const b = await page.locator(`[data-element="${id}"] [data-part="trigger"]`).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(120);
      assert.equal(await shownState(page, P), "hidden", "a pointer that just arrived does not show it yet");
      assert.equal(await settled(page, P, "shown"), "shown", "a resting pointer shows it");
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "and nothing moves");
    } finally {
      await context.close();
    }
  });
}

// Escape that hides a popup is taken: a dialog behind stays open.
for (const [id, form] of [
  ["tooltip", "below"],
  ["hover-card", "person"],
]) {
  test(`${id}: Escape that hides it does not also close a dialog behind`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor(id, form));
    try {
      await page.evaluate((i) => {
        const dialog = document.createElement("dialog");
        document.querySelector("main").append(dialog);
        dialog.append(document.querySelector(`[data-element="${i}"]`));
        dialog.showModal();
        document.querySelector(`[data-element="${i}"] [data-part="trigger"]`).blur();
      }, id);
      const T = `[data-element="${id}"] [data-part="trigger"]`;
      for (let i = 0; i < 4 && !(await activeIs(page, T)); i++) await page.keyboard.press("Tab");
      assert.ok(await activeIs(page, T), "the keyboard reaches the trigger in the dialog");
      const root = page.locator(`[data-element="${id}"]`);
      await page.keyboard.press("Escape");
      assert.equal(await root.getAttribute(id === "tooltip" ? "data-tip" : "data-card"), "hidden", "the first Escape hides the popup");
      assert.equal(await page.evaluate(() => document.querySelector("dialog").open), true, "the dialog stays open");
      await page.keyboard.press("Escape");
      assert.equal(await page.evaluate(() => document.querySelector("dialog").open), false, "the next Escape closes the dialog");
    } finally {
      await context.close();
    }
  });
}

test("code-block with no script: the copy button that could not copy is not drawn, nor the tab bar", { skip: noBrowser }, async () => {
  for (const form of ["copy", "tabs"]) {
    const { context, page } = await open(await pageFor("code-block", form), { script: false });
    try {
      const seen = await page.evaluate(() => {
        const root = document.querySelector('[data-element="code-block"]');
        return {
          copy: getComputedStyle(root.querySelector('[data-element="copy-button"]')).display,
          bar: root.querySelector('[data-part="bar"]').getBoundingClientRect().height > 0,
          code: root.querySelector("pre code").getBoundingClientRect().height > 0,
        };
      });
      assert.deepEqual(seen, { copy: "none", bar: form === "copy", code: true }, form);
    } finally {
      await context.close();
    }
  }
});

test("code-block tabs: each panel names its language over its code", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("code-block", "tabs"));
  try {
    const lang = () => page.locator('[data-element="code-block"] [role="tabpanel"]:not([hidden]) [data-part="lang"]');
    assert.equal(await lang().textContent(), "JavaScript");
    assert.ok(await lang().isVisible());
    await page.getByRole("tab").nth(1).click();
    assert.equal(await lang().textContent(), "Shell");
  } finally {
    await context.close();
  }
});

test("list-item link: the supporting line can be selected by dragging over it, inside a list", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("list-item", "link"));
  try {
    await page.evaluate(() => {
      const row = document.querySelector('[data-element="list-item"]');
      // A list in the flow fills its column (the fixture's column sizes to its content, so the list says so).
      const ul = document.createElement("ul");
      ul.style.inlineSize = "100%";
      const li = document.createElement("li");
      row.replaceWith(ul);
      li.append(row);
      ul.append(li);
    });
    const d = await page.locator('[data-element="list-item"] [data-part="detail"]').boundingBox();
    await page.mouse.move(d.x + 2, d.y + d.height / 2);
    await page.mouse.down();
    await page.mouse.move(d.x + d.width * 0.6, d.y + d.height / 2, { steps: 8 });
    await page.mouse.up();
    const picked = await page.evaluate(() => String(getSelection()));
    assert.ok(picked.length > 5, `a drag selects text (${JSON.stringify(picked)})`);
    const detail = await page.locator('[data-element="list-item"] [data-part="detail"]').textContent();
    assert.ok(detail.startsWith(picked.trim().slice(0, 5)), "from the supporting line");
    assert.equal(page.url().endsWith("#pick-up"), false, "and the drag did not follow the link");
  } finally {
    await context.close();
  }
});

for (const form of ["row", "link"]) test(`list-item ${form} at a phone width: glyph, text, value (and the link's chevron) do not overlap`, { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("list-item", form));
  try {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => {
      const row = document.querySelector('[data-element="list-item"]');
      const ul = document.createElement("ul");
      ul.style.inlineSize = "100%";
      const li = document.createElement("li");
      row.replaceWith(ul);
      li.append(row);
      ul.append(li);
    });
    const R = (sel) => rectOf(page, '[data-element="list-item"] ' + sel);
    const glyph = await R('[data-element="feature-icon"]');
    const title = await R('[data-part="title"]');
    const detail = await R('[data-part="detail"]');
    const meta = await R('[data-part="meta"]');
    const chevron = form === "link" ? await R('[data-part="chevron"]') : null;
    const row = await rectOf(page, '[data-element="list-item"]');
    const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const boxes = { glyph, title, detail, meta, ...(chevron && { chevron }) };
    const names = Object.keys(boxes);
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        assert.equal(hit(boxes[names[i]], boxes[names[j]]), false, `${names[i]} and ${names[j]} do not overlap`);
      }
    }
    assert.ok(meta.width > 24, `the value has room (${meta.width}px)`);
    assert.ok(meta.top >= detail.bottom - 0.5, "the value sits under the supporting line");
    if (chevron) assert.ok(chevron.right <= row.right + 0.5 && chevron.left > title.right - 0.5, "the chevron sits at the end of the row");
    else assert.ok(meta.right <= row.right + 0.5, "the value stays inside the row");
  } finally {
    await context.close();
  }
});
