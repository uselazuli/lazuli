// The behavior of tabs, breadcrumb, pagination and stepper in a real browser: the keys of the WAI-ARIA tabs pattern
// (automatic activation) and the aria-* they leave, the sliding plate under reduced motion, the panels with no
// script, and the current item of the three link lists. Each page holds the element alone in the Swiss look on the
// synthetic Brand, with the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-navigation-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

async function pageFor(id, form, { scripts = true, edit = (h) => h } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: scripts ? await itemScripts([item]) : [] });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, edit(html));
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, js = true, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const tabState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="tabs"]');
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    return {
      selected: tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"),
      focused: tabs.indexOf(document.activeElement),
      tabindex: tabs.map((t) => t.tabIndex),
      shown: [...root.querySelectorAll('[role="tabpanel"]')].map((p) => !p.hidden),
    };
  });
const settle = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
  });
// The plate's box against the selected tab's box, in whole pixels.
// The plate is placed by a ResizeObserver, whose callbacks run in a frame's rendering step, after that frame's
// requestAnimationFrame callbacks and before its paint. The load event can come before the first frame on a slow
// machine, so the reading waits for the second frame's callbacks: by then the first frame, the one a person sees
// first, has been placed.
const plateUnderSelected = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    const root = document.querySelector('[data-element="tabs"]');
    const plate = root.querySelector('[data-part="plate"]').getBoundingClientRect();
    const tab = root.querySelector('[role="tab"][aria-selected="true"]').getBoundingClientRect();
    return Math.abs(plate.left - tab.left) < 1 && Math.abs(plate.width - tab.width) < 1;
  });

for (const form of ["underline", "pill", "sliding-indicator"]) {
  test(`tabs ${form}: Tab reaches the selected tab, the arrows select and wrap, Home and End, Tab goes on to the panel`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("tabs", form));
    try {
      assert.equal(await page.getByRole("tablist", { name: "About the brake service", exact: true }).count(), 1);
      assert.deepEqual(await tabState(page), { selected: 0, focused: -1, tabindex: [0, -1, -1], shown: [true, false, false] });
      await page.keyboard.press("Tab");
      assert.equal((await tabState(page)).focused, 0);
      await page.keyboard.press("ArrowRight");
      assert.deepEqual(await tabState(page), { selected: 1, focused: 1, tabindex: [-1, 0, -1], shown: [false, true, false] });
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      assert.equal((await tabState(page)).selected, 0, "Arrow Right wraps to the first tab");
      await page.keyboard.press("ArrowLeft");
      assert.equal((await tabState(page)).selected, 2, "Arrow Left wraps to the last tab");
      await page.keyboard.press("Home");
      assert.equal((await tabState(page)).selected, 0);
      await page.keyboard.press("End");
      assert.deepEqual(await tabState(page), { selected: 2, focused: 2, tabindex: [-1, -1, 0], shown: [false, false, true] });
      await page.keyboard.press("ArrowDown");
      assert.equal((await tabState(page)).selected, 2, "Arrow Down does nothing in a horizontal row");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), "tabpanel");
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-labelledby")), "brake-tab-before");
      await page.getByRole("tab", { name: "Price", exact: true }).click();
      assert.equal((await tabState(page)).selected, 1, "a click selects");
      if (form === "sliding-indicator") {
        await settle(page);
        assert.equal(await plateUnderSelected(page), true, "the plate ends under the selected tab");
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("tabs vertical: Up and Down select and wrap, Left and Right do nothing, the list says it is vertical", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tabs", "vertical"));
  try {
    assert.equal(await page.locator('[role="tablist"]').getAttribute("aria-orientation"), "vertical");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    assert.deepEqual(await tabState(page), { selected: 1, focused: 1, tabindex: [-1, 0, -1], shown: [false, true, false] });
    await page.keyboard.press("ArrowRight");
    assert.equal((await tabState(page)).selected, 1);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    assert.equal((await tabState(page)).selected, 2, "Arrow Up wraps to the last tab");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tabs: the arrows and a click pass over a tab with aria-disabled", { skip: noBrowser }, async () => {
  const url = await pageFor("tabs", "underline", { edit: (h) => h.replace('aria-controls="brake-panel-price"', 'aria-controls="brake-panel-price" aria-disabled="true"') });
  const { context, page } = await open(url);
  try {
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    assert.equal((await tabState(page)).selected, 2, "Arrow Right skips the disabled tab");
    await page.getByRole("tab", { name: "Price", exact: true }).click({ force: true });
    assert.equal((await tabState(page)).selected, 2, "a click on the disabled tab selects nothing");
  } finally {
    await context.close();
  }
});

test("tabs sliding-indicator under reduced motion: the plate is under the choice at once and only opacity changes", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tabs", "sliding-indicator"), { reduced: true });
  try {
    await page.evaluate(() => {
      window.animated = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        window.animated.push(...(Array.isArray(frames) ? frames.flatMap(Object.keys) : Object.keys(frames)));
        return animate.call(this, frames, options);
      };
    });
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await plateUnderSelected(page), true);
    const animated = (await page.evaluate(() => window.animated)).filter((p) => !["offset", "easing", "composite"].includes(p));
    assert.ok(animated.length > 0, "the move ran an animation");
    assert.deepEqual([...new Set(animated)], ["opacity"], "the move ran as a fade, nothing travels");
  } finally {
    await context.close();
  }
});

test("tabs sliding-indicator with motion: the plate travels under the new tab", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tabs", "sliding-indicator"));
  try {
    assert.equal(await plateUnderSelected(page), true, "the plate starts under the selected tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("End");
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    });
    const moving = await page.evaluate(() => document.getAnimations().some((a) => /view-transition|lz-flip/.test(`${a.effect?.pseudoElement ?? ""}${a.id}`)));
    assert.ok(moving, "a flip runs");
    await settle(page);
    assert.equal(await plateUnderSelected(page), true);
  } finally {
    await context.close();
  }
});

test("tabs with no script: no tab row, every panel shows under its caption", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tabs", "underline", { scripts: false }), { js: false });
  try {
    assert.equal(await page.locator('[role="tablist"]').isVisible(), false);
    const panels = page.locator('[role="tabpanel"]');
    assert.equal(await panels.count(), 3);
    for (let i = 0; i < 3; i++) {
      assert.equal(await panels.nth(i).isVisible(), true);
      assert.equal(await panels.nth(i).locator('[data-part="caption"]').isVisible(), true);
    }
  } finally {
    await context.close();
  }
});

test("breadcrumb, pagination and stepper: the current item is marked and named", { skip: noBrowser }, async () => {
  for (const [id, form] of [["breadcrumb", "trail"], ["pagination", "numbers"], ["stepper", "rule"]]) {
    const { context, page, errors } = await open(await pageFor(id, form));
    try {
      if (id === "breadcrumb") {
        assert.equal(await page.getByRole("navigation", { name: "You are here", exact: true }).count(), 1);
        assert.equal(await page.locator('[aria-current="page"]').textContent(), "Hydraulic disc pads");
      }
      if (id === "pagination") {
        assert.equal(await page.getByRole("link", { name: "Page 5", exact: true }).getAttribute("aria-current"), "page");
        assert.equal(await page.getByRole("link", { name: "Next", exact: true }).getAttribute("href"), "#log-page-6");
      }
      if (id === "stepper") {
        assert.equal(await page.locator('[aria-current="step"]').count(), 1);
        assert.equal(await page.getByRole("link", { name: "Choose a service (done)", exact: true }).count(), 1);
        const numbers = await page.evaluate(() =>
          [...document.querySelectorAll('[data-element="stepper"] li:not([data-state="done"]) [data-part="number"]')].map((n) => getComputedStyle(n, "::before").content),
        );
        assert.deepEqual(numbers.map((c) => c.split("/")[0].trim()), ["counter(lz-step, decimal-leading-zero)", "counter(lz-step, decimal-leading-zero)"]);
      }
      // Every link is a target of 24 px or more.
      const small = await page.evaluate(() => [...document.querySelectorAll("main a")].map((a) => a.getBoundingClientRect()).filter((r) => r.width < 24 || r.height < 24).length);
      assert.equal(small, 0, `${id}: every link is at least 24 px`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("tabs: a panel is in the tab order only while it holds nothing focusable", { skip: noBrowser }, async () => {
  const url = await pageFor("tabs", "underline", { edit: (h) => h.replace(/(id="brake-panel-price"[^>]*>(?:<p[^>]*>[^<]*<\/p>)*)/, '$1<p><a href="#quote">Ask for a quote</a></p>') });
  const { context, page, errors } = await open(url);
  try {
    assert.equal(await page.locator("#brake-panel-price a").count(), 1, "the edit put a link in the price panel");
    assert.equal(await page.locator("#brake-panel-work").getAttribute("tabindex"), "0");
    assert.equal(await page.locator("#brake-panel-price").getAttribute("tabindex"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tabs on a narrow screen: the row says which end has more tabs to scroll to", { skip: noBrowser }, async () => {
  for (const form of ["underline", "sliding-indicator"]) {
    const { context, page, errors } = await open(await pageFor("tabs", form), { width: 390 });
    const more = () => page.locator('[role="tablist"]').getAttribute("data-more");
    try {
      assert.equal(await more(), "end", `${form}: the row overflows at its end`);
      await page.keyboard.press("Tab");
      await page.keyboard.press("End");
      await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      });
      assert.equal(await more(), "start", `${form}: at the end the row has more only at its start`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  const { context, page } = await open(await pageFor("tabs", "underline"));
  try {
    assert.equal(await page.locator('[role="tablist"]').getAttribute("data-more"), "", "a row that fits has no cue");
  } finally {
    await context.close();
  }
});

test("breadcrumb at 390: a long crumb that wraps keeps its separator right after its last word, and every crumb is still a 24 px target", { skip: noBrowser }, async () => {
  const long = "Hydraulic and mechanical disc brake pads for mountain and gravel bikes";
  const { context, page, errors } = await open(await pageFor("breadcrumb", "trail", { edit: (h) => h.replace(/(<li><a href="[^"]*">)[^<]*(<\/a><\/li><li>)/, `$1${long}$2`) }), { width: 390 });
  try {
    const gap = await page.evaluate(() => {
      const li = document.querySelector('[data-element="breadcrumb"] li');
      const a = li.querySelector("a");
      const lines = [...a.getClientRects()].filter((r) => r.width > 0);
      const lastLine = lines[lines.length - 1];
      const sep = getComputedStyle(li, "::after");
      // The separator's box: the end of the crumb's box when it floats there, else right after the last line.
      const range = document.createRange();
      range.selectNodeContents(a);
      const text = [...range.getClientRects()].filter((r) => r.width > 0);
      return { lines: text.length, lastEnd: text[text.length - 1].right, boxEnd: li.getBoundingClientRect().right, sepWidth: parseFloat(sep.width) + parseFloat(sep.marginLeft) + parseFloat(sep.marginRight), lastLineEnd: lastLine.right, fontSize: parseFloat(getComputedStyle(a).fontSize) };
    });
    assert.ok(gap.lines > 1, "the long crumb wraps");
    // The separator follows the last line's words: the crumb's box ends within the separator and its padding of the last word.
    assert.ok(gap.boxEnd - gap.lastEnd <= gap.sepWidth + gap.fontSize, `the separator sits after the last word (${gap.boxEnd - gap.lastEnd} px of box past it)`);
    const small = await page.evaluate(() => [...document.querySelectorAll("main a")].map((a) => a.getBoundingClientRect()).filter((r) => r.width < 24 || r.height < 24).length);
    assert.equal(small, 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("pagination first-page and last-page: the disabled end draws no underline, so it never reads as a link", { skip: noBrowser }, async () => {
  for (const [form, end] of [["first-page", "previous"], ["last-page", "next"]]) {
    const { context, page } = await open(await pageFor("pagination", form));
    try {
      const line = await page.locator(`[data-part="${end}"]`).evaluate((a) => {
        const s = getComputedStyle(a);
        return { line: s.textDecorationLine, color: s.textDecorationColor };
      });
      assert.ok(line.line === "none" || /rgba\(\d+, \d+, \d+, 0\)|transparent/.test(line.color), `${form}: no line under the disabled ${end} (${JSON.stringify(line)})`);
    } finally {
      await context.close();
    }
  }
});

test("pagination first-page and last-page: the missing end is a disabled link and the numbers start or end the run", { skip: noBrowser }, async () => {
  for (const [form, end, current, run] of [["first-page", "Previous", "Page 1", "1 2 3 … 12"], ["last-page", "Next", "Page 12", "1 … 10 11 12"]]) {
    const { context, page, errors } = await open(await pageFor("pagination", form));
    try {
      const off = page.getByRole("link", { name: end, exact: true, disabled: true });
      assert.equal(await off.count(), 1, `${form}: ${end} is a disabled link`);
      assert.equal(await off.getAttribute("href"), null);
      assert.equal(await page.getByRole("link", { name: current, exact: true }).getAttribute("aria-current"), "page");
      const text = await page.locator('[data-part="pages"]').evaluate((ol) => [...ol.children].map((li) => li.textContent.replace(/^Page /, "")).join(" "));
      assert.equal(text, run);
      const other = page.getByRole("link", { name: end === "Previous" ? "Next" : "Previous", exact: true });
      assert.equal(await other.getAttribute("href"), end === "Previous" ? "#log-page-2" : "#log-page-11");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
