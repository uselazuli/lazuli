// The behavior of the accordion in a real browser: every item is a native disclosure whose summary holds a real
// heading, opens and closes from the keyboard with its expanded state exposed, and works with no script; the single
// form closes the other items through the name attribute alone; the mark turns into a minus as an item opens, by a
// transition with motion and at once under reduced motion. Each page holds the element alone in the Swiss look on the
// synthetic Brand.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-accordion-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

async function pageFor(id, form) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, scripts = true } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: scripts });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const openStates = (page) => page.evaluate(() => [...document.querySelectorAll('[data-element="accordion"] details')].map((d) => d.open));
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

// The expanded state Chromium exposes for each summary, in order, read from the accessibility tree.
async function expandedStates(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const out = nodes.map((n) => n.properties?.find((p) => p.name === "expanded")).filter(Boolean).map((p) => p.value.value);
  await cdp.detach();
  return out;
}

test("accordion: the element loads with three forms, the ruled one first", () => {
  const e = byId("accordion");
  assert.ok(e, "accordion loads");
  assert.deepEqual(e.forms.map((f) => f.id), ["ruled", "plain", "single"]);
  assert.equal(e.family, "navigation");
  assert.equal(e.script, false);
});

test("accordion: each item is a details whose summary holds a heading and a mark hidden from assistive tech", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("accordion", "ruled"));
  try {
    const items = await page.evaluate(() =>
      [...document.querySelectorAll('[data-element="accordion"] > *')].map((d) => ({
        tag: d.localName,
        heading: d.querySelector(":scope > summary > h3")?.textContent ?? null,
        mark: d.querySelector(":scope > summary > svg")?.getAttribute("aria-hidden") ?? null,
      })),
    );
    assert.equal(items.length, 3);
    for (const i of items) {
      assert.equal(i.tag, "details");
      assert.ok(i.heading && i.heading.length > 5, "a heading in the summary");
      assert.equal(i.mark, "true");
    }
    assert.deepEqual(await openStates(page), [true, false, false], "the first item is open at rest");
    assert.ok(await page.locator('[data-element="accordion"] details[open] [data-part="answer"]').isVisible(), "its answer is shown");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("accordion: an item opens and closes from the keyboard, and its expanded state is exposed", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("accordion", "ruled"));
  try {
    assert.deepEqual(await expandedStates(page), [true, false, false]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.localName), "summary");
    await page.keyboard.press("Enter");
    assert.deepEqual(await openStates(page), [true, true, false]);
    await page.keyboard.press(" ");
    assert.deepEqual(await openStates(page), [true, false, false]);
    await page.keyboard.press("Enter");
    assert.deepEqual(await expandedStates(page), [true, true, false]);
    // The focused row carries a visible ring.
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert.equal(ring, "solid");
  } finally {
    await context.close();
  }
});

test("accordion: with no script every item still opens, and the open answer reads", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("accordion", "plain"), { scripts: false });
  try {
    await page.locator('[data-element="accordion"] summary').nth(2).click();
    await settle(page);
    assert.deepEqual(await openStates(page), [true, false, true]);
    assert.ok(await page.locator('[data-element="accordion"] details').nth(2).locator('[data-part="answer"]').isVisible());
  } finally {
    await context.close();
  }
});

test("accordion single: opening one item closes the open one through the name attribute, with no script", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("accordion", "single"), { scripts: false });
  try {
    const names = await page.evaluate(() => [...document.querySelectorAll('[data-element="accordion"] details')].map((d) => d.getAttribute("name")));
    assert.equal(new Set(names).size, 1, "one group name");
    assert.ok(names[0], "the name is set");
    await page.locator('[data-element="accordion"] summary').nth(1).click();
    assert.deepEqual(await openStates(page), [false, true, false]);
    await page.locator('[data-element="accordion"] summary').nth(2).click();
    assert.deepEqual(await openStates(page), [false, false, true]);
  } finally {
    await context.close();
  }
});

test("accordion ruled and plain: more than one item may be open at once", { skip: noBrowser }, async () => {
  for (const form of ["ruled", "plain"]) {
    const { context, page } = await open(await pageFor("accordion", form));
    try {
      await page.locator('[data-element="accordion"] summary').nth(1).click();
      assert.deepEqual(await openStates(page), [true, true, false], form);
    } finally {
      await context.close();
    }
  }
});

// The drawn shape of the second item's mark: the box of its strokes as painted (transforms included) and the longest
// transition on the mark or its strokes.
const markOf = (page) =>
  page.evaluate(() => {
    const mark = document.querySelectorAll('[data-element="accordion"] [data-part="mark"]')[1];
    const parts = [mark, ...mark.querySelectorAll("path")];
    const rects = [...mark.querySelectorAll("path")].map((p) => p.getBoundingClientRect());
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const duration = Math.max(...parts.flatMap((el) => getComputedStyle(el).transitionDuration.split(",").map((d) => parseFloat(d))));
    return { w: right - left, h: bottom - top, duration };
  });

test("accordion: the mark is a plus closed and a level minus open, with a transition, and at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("accordion", "ruled"), { reduced });
    try {
      const before = await markOf(page);
      assert.ok(before.w > 0 && Math.abs(before.w - before.h) < 1, `reduced ${reduced}: a plus, as wide as tall: ${JSON.stringify(before)}`);
      if (reduced) assert.equal(before.duration, 0, "no transition under reduced motion");
      else assert.ok(before.duration > 0, "the mark changes by a transition");
      await page.locator('[data-element="accordion"] summary').nth(1).click();
      await settle(page);
      const after = await markOf(page);
      assert.ok(after.w > 0 && after.h < after.w / 4, `reduced ${reduced}: a level minus, wider than tall: ${JSON.stringify(after)}`);
    } finally {
      await context.close();
    }
  }
});

test("accordion plain: no rule above the group, and the ruled form stands on a heavier rule than the rules between items", { skip: noBrowser }, async () => {
  const read = async (form) => {
    const { context, page } = await open(await pageFor("accordion", form));
    try {
      return await page.evaluate(() => {
        const root = document.querySelector('[data-element="accordion"]');
        return { top: parseFloat(getComputedStyle(root).borderTopWidth), item: parseFloat(getComputedStyle(root.querySelector("details")).borderBottomWidth) };
      });
    } finally {
      await context.close();
    }
  };
  const ruled = await read("ruled");
  const plain = await read("plain");
  assert.ok(ruled.top > ruled.item && ruled.item > 0, `ruled ${JSON.stringify(ruled)}`);
  assert.deepEqual(plain, { top: 0, item: 0 });
});
