// The behavior of the table's plain and sticky forms and of the filter list in a real browser: the plain table only
// shows (no button, no status, no note, with the script loaded or not), the sticky heads sort by keyboard while they
// are pinned over rows that scrolled under them, and the filter list narrows by what a person types (case and accents
// folded), says how many in a polite status, clears on Escape, and shows the whole list with no script. Each page
// holds the element alone in the Swiss look on the synthetic Brand, with the classic runtime and the element script,
// as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-filter-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

async function pageFor(id, form, { scripts = true, edit = (h) => h, theme = "light" } = {}) {
  const item = byId(id);
  assert.ok(item, `the element ${id} loads`);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme, rel: "./", scripts: scripts ? await itemScripts([item]) : [] });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, edit(html));
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, js = true, width = 1280, height = 800 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const amounts = (page) => page.evaluate(() => [...document.querySelectorAll('[data-element="table"] tbody tr')].map((r) => r.cells[3].dataset.value));

test("table plain: a table that only shows, with or without its script", { skip: noBrowser }, async () => {
  for (const js of [true, false]) {
    const { context, page, errors } = await open(await pageFor("table", "plain", { scripts: js }), { js });
    try {
      assert.equal(await page.getByRole("table", { name: "Repairs booked this month", exact: true }).count(), 1, "the caption names the table");
      assert.equal(await page.getByRole("region", { name: "Repairs booked this month", exact: true }).count(), 1);
      assert.equal(await page.locator('[data-element="table"] button').count(), 0, "no sort control");
      assert.equal(await page.locator('[data-element="table"] [role="status"]').count(), 0, "no status line");
      assert.equal(await page.locator("thead th[aria-sort], thead th[data-sort]").count(), 0, "no head claims an order");
      assert.doesNotMatch(await page.locator("caption").textContent(), /Column heads are buttons/);
      await page.locator("thead th").nth(3).click();
      assert.deepEqual(await amounts(page), ["140", "65", "48", "30", "35", "15"], "the rows keep the markup's order");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("table sticky-header: the pinned heads sort by keyboard over rows scrolled under them", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("table", "sticky-header"));
  try {
    const region = page.getByRole("region", { name: /^Repairs booked this month/ });
    await region.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const pinned = () =>
      page.evaluate(() => {
        const box = document.querySelector('[data-part="scroll"]');
        const button = document.querySelector("thead th:nth-child(4) > button");
        const b = button.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { scrolled: box.scrollTop > 0, gap: Math.abs(document.querySelector("thead th").getBoundingClientRect().top - box.getBoundingClientRect().top), onTop: button.contains(hit) };
      });
    let p = await pinned();
    assert.ok(p.scrolled, "the rows scrolled under the heads");
    assert.ok(p.gap < 1, `the heads are pinned at the top of the box (${p.gap}px off)`);
    assert.ok(p.onTop, "the pinned head button is on top of the rows under it");
    await page.getByRole("button", { name: "Price", exact: true }).focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await amounts(page), ["15", "30", "35", "48", "65", "140"]);
    assert.equal(await page.locator("thead th:nth-child(4)").getAttribute("aria-sort"), "ascending");
    await page.keyboard.press(" ");
    assert.deepEqual(await amounts(page), ["140", "65", "48", "35", "30", "15"]);
    assert.equal(await page.locator("thead th:nth-child(4)").getAttribute("aria-sort"), "descending");
    await page.waitForFunction(() => !document.querySelector('[data-element="table"]').hasAttribute("data-moving"));
    p = await pinned();
    assert.ok(p.gap < 1 && p.onTop, "the heads stay pinned and on top after the sort");
    assert.equal(await page.locator('[data-element="table"] [role="status"]').textContent(), "Sorted by Price, descending");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const shown = (page) => page.evaluate(() => [...document.querySelectorAll('[data-element="filter-list"] [data-part="list"] > li')].filter((li) => li.checkVisibility()).map((li) => li.querySelector('[data-part="name"]').textContent));
const ALL = ["Brake pads, disc", "Brake pads, rim", "Brake cable", "Chain, 12-speed", "Inner tube, 700c", "Tubeless sealant", "Café racer bar tape", "Saddle, touring"];

test("filter list with no script: the whole list and a true count, no field that cannot work", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("filter-list", "list", { scripts: false }), { js: false });
  try {
    assert.deepEqual(await shown(page), ALL);
    assert.equal(await page.getByRole("searchbox").count(), 0, "the field shows only once the script can filter");
    assert.equal((await page.locator('[data-part="count"]').textContent()).trim(), "All 8 parts");
  } finally {
    await context.close();
  }
});

test("filter list: typing narrows by the visible text, case and accents folded, and the status says how many; Escape clears", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("filter-list", "list"));
  try {
    const field = page.getByRole("searchbox", { name: "Filter parts", exact: true });
    assert.equal(await field.count(), 1, "a real input with a visible label");
    assert.equal(await field.getAttribute("aria-controls"), await page.locator('[data-part="list"]').getAttribute("id"));
    const status = page.locator('[data-element="filter-list"] [role="status"]');
    assert.equal(await status.count(), 1);
    assert.equal(await status.textContent(), "", "nothing is announced before typing");
    // The browser's clear button: a rule of the page's CSS that selects this field's cancel-button pseudo-element and sets
    // appearance to none (a computed style of that pseudo-element reads "none" with or without the rule).
    const cleared = await field.evaluate((el) => {
      const PSEUDO = "::-webkit-search-cancel-button";
      const rules = (list) => [...list].flatMap((r) => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
      return [...document.styleSheets].flatMap((s) => rules(s.cssRules)).some(
        (r) =>
          r instanceof CSSStyleRule &&
          r.style.getPropertyValue("appearance") === "none" &&
          r.selectorText.split(",").map((s) => s.trim()).some((s) => s.endsWith(PSEUDO) && el.matches(s.slice(0, -PSEUDO.length))),
      );
    });
    assert.ok(cleared, "a rule sets the field's clear button to appearance none");
    assert.deepEqual(await shown(page), ALL);
    await field.click();
    await page.keyboard.type("BRAKE");
    assert.deepEqual(await shown(page), ["Brake pads, disc", "Brake pads, rim", "Brake cable"]);
    assert.equal((await page.locator('[data-part="count"]').textContent()).trim(), "3 of 8 parts");
    await page.waitForFunction(() => document.querySelector('[data-element="filter-list"] [role="status"]').textContent === "3 of 8 parts");
    // Each word must be somewhere in the item, in any order.
    await field.fill("disc pads");
    assert.deepEqual(await shown(page), ["Brake pads, disc"]);
    // Accents fold both ways.
    await field.fill("cafe");
    assert.deepEqual(await shown(page), ["Café racer bar tape"]);
    await field.fill("RACÉR");
    assert.deepEqual(await shown(page), ["Café racer bar tape"]);
    // The detail is visible text too.
    await field.fill("$48");
    assert.deepEqual(await shown(page), ["Chain, 12-speed"]);
    await field.fill("headset");
    assert.deepEqual(await shown(page), []);
    assert.equal(await page.locator('[data-element="filter-list"]').getAttribute("data-state"), "empty");
    assert.ok(await page.getByText("No part matches. Clear the field to see every part.").first().isVisible(), "the empty line shows");
    await page.waitForFunction(() => document.querySelector('[data-element="filter-list"] [role="status"]').textContent === "No part matches. Clear the field to see every part.");
    await field.focus();
    await page.keyboard.press("Escape");
    assert.equal(await field.inputValue(), "");
    assert.deepEqual(await shown(page), ALL);
    assert.equal(await page.locator('[data-element="filter-list"]').getAttribute("data-state"), null);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-part")), "input", "focus stays in the field");
    assert.equal((await page.locator('[data-part="count"]').textContent()).trim(), "All 8 parts");
    await page.waitForFunction(() => document.querySelector('[data-element="filter-list"] [role="status"]').textContent === "All 8 parts");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("filter list: the matched words are marked where the browser can, and the count reads the item total", { skip: noBrowser }, async (t) => {
  const { context, page } = await open(await pageFor("filter-list", "list"));
  try {
    const field = page.getByRole("searchbox", { name: "Filter parts", exact: true });
    await field.fill("tube");
    assert.deepEqual(await shown(page), ["Inner tube, 700c", "Tubeless sealant"]);
    const marked = await page.evaluate(() => {
      if (typeof Highlight !== "function" || !CSS.highlights) return null;
      return [...(CSS.highlights.get("lz-filter") ?? [])].map((r) => r.toString());
    });
    if (marked === null) {
      t.skip("this browser has no CSS highlight API");
      return;
    }
    assert.deepEqual(marked.sort(), ["Tube", "tube"]);
    await field.fill("");
    assert.deepEqual(await page.evaluate(() => [...(CSS.highlights.get("lz-filter") ?? [])].length), 0, "no mark with an empty field");
  } finally {
    await context.close();
  }
});

// Records the properties each element.animate call moves.
const recordAnimate = (page) =>
  page.evaluate(() => {
    window.animated = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      window.animated.push(...(Array.isArray(frames) ? frames.flatMap(Object.keys) : Object.keys(frames)));
      return animate.call(this, frames, options);
    };
  });

test("filter list: items that come back fade in, and with reduced motion they land at once", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("filter-list", "list"), { reduced });
    try {
      const field = page.getByRole("searchbox", { name: "Filter parts", exact: true });
      await field.fill("chain");
      assert.deepEqual(await shown(page), ["Chain, 12-speed"], "the list narrowed");
      await recordAnimate(page);
      await field.fill("");
      assert.deepEqual(await shown(page), ALL, "every item is back");
      const moved = [...new Set((await page.evaluate(() => window.animated)).filter((p) => !["offset", "easing", "composite"].includes(p)))].sort();
      assert.deepEqual(moved, reduced ? [] : ["opacity"], reduced ? "reduced" : "motion");
      const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="list"] > li:last-child')).opacity);
      if (reduced) assert.equal(opacity, "1", "a returning item is whole at once");
    } finally {
      await context.close();
    }
  }
});
