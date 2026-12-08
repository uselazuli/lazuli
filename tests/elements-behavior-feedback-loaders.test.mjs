// The behavior of the moving feedback elements (loader, skeleton, live-dot), in a real browser: each moves only
// while its script runs it and stops on a whole cycle at or before 4.8 s (WCAG 2.2.2), runs again when shown again, and under
// reduced motion stands in its resting pose. Each page holds the element alone in the Swiss look on the synthetic
// Brand, with the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-c8-"));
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

async function open(url, { reduced = false, clock = false, javaScriptEnabled = true } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (clock) await page.clock.install();
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// What the root shows: whether the script ran, whether it is moving, and how many CSS animations run in it (a fade
// that eases a block back after a stop is a transition, not counted).
const seen = (page, id) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-element="${id}"]`);
    return { ready: el.hasAttribute("data-lz-ready"), moving: el.hasAttribute("data-moving"), running: el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation).length };
  }, id);

for (const form of ["dial", "line", "quad", "ellipsis"]) {
  test(`loader ${form}: moves while its script runs it, rests on a whole cycle by 4.8 s, and runs again when shown again`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("loader", form), { clock: true });
    try {
      const first = await seen(page, "loader");
      assert.deepEqual({ ready: first.ready, moving: first.moving }, { ready: true, moving: true });
      assert.ok(first.running > 0, "an animation runs while it moves");
      await page.clock.runFor(4801);
      assert.deepEqual(await seen(page, "loader"), { ready: true, moving: false, running: 0 }, "at rest by 4.8 s");
      await page.evaluate(() => {
        document.querySelector('[data-element="loader"]').hidden = true;
      });
      await page.evaluate(() => {
        document.querySelector('[data-element="loader"]').hidden = false;
      });
      await page.waitForFunction(() => document.querySelector('[data-element="loader"]').hasAttribute("data-moving"));
      assert.ok((await seen(page, "loader")).running > 0, "shown again, it moves again");
      // The words are the text alternative; the ellipsis points are hidden from assistive technology.
      assert.equal(await page.getByRole("status").ariaSnapshot(), "- status: Loading your repair history");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("loader under reduced motion: the script runs but nothing moves, and the dial hand stands in its resting pose", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("loader", "dial"), { reduced: true });
  try {
    assert.deepEqual(await seen(page, "loader"), { ready: true, moving: false, running: 0 });
    const hand = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="loader"] [data-part="hand"]')).rotate);
    assert.equal(hand, "45deg");
    assert.ok(await page.getByRole("status").isVisible());
  } finally {
    await context.close();
  }
});

test("loader line with JavaScript off: no endless motion, the track stands hatched", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("loader", "line"), { javaScriptEnabled: false });
  try {
    const s = await page.evaluate(() => {
      const el = document.querySelector('[data-element="loader"]');
      return { running: el.getAnimations({ subtree: true }).length, hatch: getComputedStyle(el.querySelector('[data-part="track"]')).backgroundImage };
    });
    assert.equal(s.running, 0);
    assert.match(s.hatch, /repeating-linear-gradient/);
  } finally {
    await context.close();
  }
});

for (const form of ["text", "row", "card"]) {
  test(`skeleton ${form}: a reading pass runs while its script runs it and rests by 4.8 s; its words stay in the tree`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("skeleton", form), { clock: true });
    try {
      const first = await seen(page, "skeleton");
      assert.deepEqual({ ready: first.ready, moving: first.moving }, { ready: true, moving: true });
      assert.ok(first.running > 0, "the pass runs");
      await page.clock.runFor(4801);
      assert.deepEqual(await seen(page, "skeleton"), { ready: true, moving: false, running: 0 });
      assert.equal(await page.getByRole("status").ariaSnapshot(), "- status: Loading the latest repairs");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("skeleton under reduced motion: no pass, the blocks stand", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("skeleton", "text"), { reduced: true });
  try {
    assert.deepEqual(await seen(page, "skeleton"), { ready: true, moving: false, running: 0 });
    const bars = await page.locator('[data-element="skeleton"] [data-part="bar"]').count();
    assert.ok(bars >= 3, `the blocks stand: ${bars}`);
  } finally {
    await context.close();
  }
});

test("live-dot: beats when live and rests by 4.8 s; paused stops it at once; live again beats again; each state has its own shape", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("live-dot", "inline"), { clock: true });
  try {
    const first = await seen(page, "live-dot");
    assert.deepEqual({ ready: first.ready, moving: first.moving }, { ready: true, moving: true });
    assert.ok(first.running > 0, "it beats");
    await page.clock.runFor(4801);
    assert.deepEqual(await seen(page, "live-dot"), { ready: true, moving: false, running: 0 });
    const shape = (state) =>
      page.evaluate((state) => {
        const el = document.querySelector('[data-element="live-dot"]');
        el.setAttribute("data-state", state);
        const s = getComputedStyle(el.querySelector('[data-part="dot"]'), "::after");
        return `${s.inlineSize} ${s.blockSize} ${s.backgroundImage === "none" ? "plain" : "bars"}`;
      }, state);
    const paused = await shape("paused");
    assert.equal((await seen(page, "live-dot")).moving, false);
    const off = await shape("off");
    const live = await shape("live");
    assert.equal(new Set([paused, off, live]).size, 3, `three shapes: ${paused} | ${off} | ${live}`);
    await page.waitForFunction(() => document.querySelector('[data-element="live-dot"]').hasAttribute("data-moving"));
    assert.ok((await seen(page, "live-dot")).running > 0, "live again, it beats again");
    await page.evaluate(() => document.querySelector('[data-element="live-dot"]').setAttribute("data-state", "paused"));
    await page.waitForFunction(() => !document.querySelector('[data-element="live-dot"]').hasAttribute("data-moving"));
    assert.equal(await page.getByRole("status").ariaSnapshot(), "- status: Workshop open now");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("live-dot under reduced motion: the script runs, the dot does not beat", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("live-dot", "inline"), { reduced: true });
  try {
    assert.deepEqual(await seen(page, "live-dot"), { ready: true, moving: false, running: 0 });
    assert.ok(await page.locator('[data-element="live-dot"] [data-part="dot"]').isVisible());
  } finally {
    await context.close();
  }
});

test("empty-state at 390: the mark sits above the title, on the content edge, so the text keeps the width", { skip: noBrowser }, async () => {
  const url = await pageFor("empty-state", "frame");
  for (const width of [390, 1280]) {
    const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "load" });
      const s = await page.evaluate(() => {
        const box = (p) => document.querySelector(`[data-element="empty-state"] > [data-part="${p}"]`).getBoundingClientRect();
        const mark = box("mark");
        const title = box("title");
        return { above: mark.bottom <= title.top, sameEdge: Math.abs(mark.left - title.left) < 1 };
      });
      assert.deepEqual(s, width === 390 ? { above: true, sameEdge: true } : { above: false, sameEdge: false }, `at ${width}`);
    } finally {
      await context.close();
    }
  }
});

for (const [id, form] of [["loader", "dial"], ["skeleton", "text"], ["live-dot", "inline"]]) {
  test(`${id}: at rest after 4.8 s, new words (a new step of the wait) run one more cycle`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor(id, form), { clock: true });
    try {
      await page.clock.runFor(4801);
      assert.equal((await seen(page, id)).moving, false, "at rest");
      await page.evaluate((id) => {
        document.querySelector(`[data-element="${id}"] [data-part="label"]`).textContent = "Checking the parts in stock";
      }, id);
      await page.waitForFunction((id) => document.querySelector(`[data-element="${id}"]`).hasAttribute("data-moving"), id);
      assert.ok((await seen(page, id)).running > 0, "it moves again");
      await page.clock.runFor(4801);
      assert.equal((await seen(page, id)).moving, false, "and rests again");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
