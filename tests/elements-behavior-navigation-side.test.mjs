// The behavior of the side-nav, toc and link in a real browser: the side-nav's groups open and close from the keyboard
// as native disclosures with their expanded state exposed, the toc follows the reading (aria-current="location" and
// its mark), and the link draws its rule on hover; each under reduced motion too. Each page holds the element alone in
// the Swiss look on the synthetic Brand, with the classic runtime and the element script when it has one.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-navigation-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; extra markup (filled already) can follow it inside the same main.
async function pageFor(id, form, { extra = "", scripts = true } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: scripts ? await itemScripts([item]) : [] });
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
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
const focused = (page) => page.evaluate(() => document.activeElement?.textContent.trim() ?? null);
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
// The largest transition duration of a node (or one of its pseudo-elements), in seconds.
const longest = (page, selector, pseudo = null) =>
  page.evaluate(([s, p]) => Math.max(...getComputedStyle(document.querySelector(s), p).transitionDuration.split(",").map((d) => parseFloat(d))), [selector, pseudo]);

// The expanded state Chromium exposes for the group summaries, by name, read from the accessibility tree.
async function expandedStates(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const out = {};
  for (const n of nodes) {
    const expanded = n.properties?.find((p) => p.name === "expanded");
    if (expanded && n.name?.value) out[n.name.value] = expanded.value.value;
  }
  await cdp.detach();
  return out;
}

test("side-nav: the groups are native disclosures that open and close from the keyboard, the page is marked current", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("side-nav", "groups"));
  try {
    const nav = page.locator('[data-element="side-nav"]');
    assert.equal(await nav.evaluate((n) => n.localName), "nav");
    assert.equal(await nav.getAttribute("aria-label"), "Service guide");
    const current = nav.locator('[aria-current="page"]');
    assert.equal(await current.count(), 1);
    assert.equal(await current.textContent(), "Wheels and tubes");
    assert.deepEqual(await expandedStates(page), { Repairs: true, Booking: true, "Your account": false });

    // Tab reaches the overview, then the first group's summary; Enter closes it and its links leave the Tab order.
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "How the guide works");
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "Repairs");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator('[data-part="group"]').first().evaluate((d) => d.open), false);
    assert.equal((await expandedStates(page)).Repairs, false);
    // At once, while the group still folds: its links are hidden the moment it closes.
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "Booking", "the closing group's links are skipped");
    // Space opens the closed group, and its first link is next at once, while it still grows.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "Brakes", "the opening group's links are reached");
    assert.equal((await expandedStates(page)).Repairs, true);
    // The closed group opens on Enter and shows its links.
    await page.locator('[data-part="group"]').last().locator("summary").focus();
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await nav.getByRole("link", { name: "Invoices" }).isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("side-nav: a group grows open with motion, and under reduced motion it opens at once", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("side-nav", "groups"), { reduced });
    try {
      const last = '[data-element="side-nav"] [data-part="group"]:not([open])';
      const duration = await longest(page, last, "::details-content");
      const chevron = await longest(page, `${last} svg`);
      if (reduced) {
        assert.equal(duration, 0, "the group opens at once");
        assert.equal(chevron, 0, "the chevron snaps");
      } else {
        assert.ok(duration > 0, "the group grows open");
        assert.ok(chevron > 0, "the chevron turns");
      }
      await page.locator(`${last} summary`).click();
      await settle(page);
      assert.equal(await page.getByRole("link", { name: "Saved bikes" }).isVisible(), true, "the opened group shows its links");
    } finally {
      await context.close();
    }
  }
});

// The page the toc reads: the five sections its links point to, the last one short so its heading never reaches
// the reading line.
const SECTIONS = [
  ["what-you-need", "What you need", 900],
  ["truing", "Truing the wheel", 700],
  ["lateral-true", "Lateral true", 900],
  ["radial-true", "Radial true", 900],
  ["tension", "Checking the tension", 120],
]
  .map(([id, title, h]) => `<section><h2 id="${id}">${title}</h2><p style="block-size: ${h}px">Text of the section.</p></section>`)
  .join("\n");
const atEnd = (page) => page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2);
const currentToc = (page) => page.evaluate(() => [...document.querySelectorAll('[data-element="toc"] [aria-current]')].map((a) => [a.textContent, a.getAttribute("aria-current")]));
const waitCurrent = (page, name) =>
  page.waitForFunction((n) => document.querySelector('[data-element="toc"] [aria-current="location"]')?.textContent === n, name, { timeout: 5000 });
// The mark's box against the current link's box, in page pixels.
const markMatches = (page) =>
  page.evaluate(() => {
    const mark = document.querySelector('[data-element="toc"] [data-part="mark"]').getBoundingClientRect();
    const link = document.querySelector('[data-element="toc"] [aria-current="location"]').getBoundingClientRect();
    return Math.abs(mark.top - link.top) < 2 && Math.abs(mark.height - link.height) < 2;
  });

test("toc: follows the reading with aria-current=location and its mark, and a link chosen from the keyboard becomes current", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("toc", "rail", { extra: SECTIONS }));
  try {
    const nav = page.locator('[data-element="toc"]');
    assert.equal(await nav.evaluate((n) => n.localName), "nav");
    assert.equal(await page.getByRole("navigation", { name: "On this page" }).count(), 1);
    // At the top, before any section is read, the first one is current.
    await waitCurrent(page, "What you need");
    assert.deepEqual(await currentToc(page), [["What you need", "location"]]);
    await settle(page);
    assert.equal(await markMatches(page), true, "the mark sits on the current link");

    await page.evaluate(() => scrollTo(0, document.getElementById("lateral-true").getBoundingClientRect().top + scrollY - 100));
    await waitCurrent(page, "Lateral true");
    assert.deepEqual(await currentToc(page), [["Lateral true", "location"]], "one current link, a nested one");
    await settle(page);
    assert.equal(await markMatches(page), true, "the mark slid to the nested link");

    // Scrolled down with the wheel step by step: at the end of the page the last section is current, though its
    // heading never reaches the reading line; a little back up, the section before it is current again.
    await page.mouse.move(900, 400);
    for (let i = 0; i < 80 && !(await atEnd(page)); i++) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(30);
    }
    assert.equal(await atEnd(page), true);
    await waitCurrent(page, "Checking the tension");
    await page.mouse.wheel(0, -120);
    await waitCurrent(page, "Radial true");

    // From the keyboard: back to the top, Tab to the second link and follow it.
    await page.evaluate(() => scrollTo(0, 0));
    await waitCurrent(page, "What you need");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "Truing the wheel");
    await page.keyboard.press("Enter");
    await waitCurrent(page, "Truing the wheel");
    assert.deepEqual(await currentToc(page), [["Truing the wheel", "location"]]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toc: the mark slides with motion, and under reduced motion it jumps while the reading is still followed", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("toc", "rail", { extra: SECTIONS }), { reduced });
    try {
      await waitCurrent(page, "What you need");
      const mark = '[data-element="toc"] [data-part="mark"]';
      const duration = await longest(page, mark);
      if (reduced) assert.equal(duration, 0, "the mark jumps");
      else assert.ok(duration > 0, "the mark slides");
      await watchMotion(page, mark);
      await page.evaluate(() => scrollTo(0, document.getElementById("radial-true").getBoundingClientRect().top + scrollY - 100));
      await waitCurrent(page, "Radial true");
      if (!reduced) assert.ok((await motionSeen(page)).length > 0, "the mark is moving");
      await settle(page);
      assert.equal(await markMatches(page), true);
    } finally {
      await context.close();
    }
  }
});

test("toc: taken off the page, it lets go of its scroll listener", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("toc", "rail", { extra: SECTIONS }));
  try {
    await waitCurrent(page, "What you need");
    const removed = await page.evaluate(async () => {
      let count = 0;
      const own = window.removeEventListener;
      window.removeEventListener = function (type, ...rest) {
        if (type === "scroll") count += 1;
        return own.call(this, type, ...rest);
      };
      document.querySelector('[data-element="toc"]').remove();
      scrollTo(0, 400);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return count;
    });
    assert.equal(removed, 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toc: a long introduction claims nothing until a heading is in view, and a malformed link is skipped", { skip: noBrowser }, async () => {
  const intro = `<p style="block-size: 1600px">An introduction longer than the view.</p>`;
  const bad = `<a href="#%E0%A4%A">A malformed link</a>`;
  const url = await pageFor("toc", "rail", { extra: `${intro}\n${SECTIONS}` });
  const { context, page, errors } = await open(url);
  try {
    await page.evaluate((b) => {
      // A second toc holding a malformed fragment, run through the element script again.
      const second = document.querySelector('[data-element="toc"]').cloneNode(true);
      second.removeAttribute("data-lz-ready");
      second.querySelector("[data-part=mark]")?.remove();
      for (const a of second.querySelectorAll("[aria-current]")) a.removeAttribute("aria-current");
      second.querySelector("li").insertAdjacentHTML("afterbegin", b);
      document.querySelector("main").prepend(second);
    }, bad);
    await page.addScriptTag({ path: fileURLToPath(new URL("../components/elements/toc/toc.js", import.meta.url)) });
    await page.waitForTimeout(300);
    assert.deepEqual(await currentToc(page), [], "nothing is current over the introduction");
    assert.equal(await page.locator('[data-element="toc"] [data-part="mark"][data-on]').count(), 0);
    await page.evaluate(() => scrollTo(0, document.getElementById("what-you-need").getBoundingClientRect().top + scrollY - 400));
    await page.waitForFunction(() => document.querySelectorAll('[data-element="toc"] [aria-current="location"]').length === 2, null, { timeout: 5000 });
    assert.equal(await page.locator('[data-element="toc"] [aria-current="location"]').first().textContent(), "What you need");
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(() => document.querySelectorAll('[data-element="toc"] [aria-current]').length === 0, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toc with no script: a plain list of links on the rail, no mark and no current claim", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("toc", "rail", { extra: SECTIONS, scripts: false }), { scripts: false });
  try {
    assert.equal(await page.locator('[data-element="toc"] [data-part="mark"]').count(), 0);
    assert.deepEqual(await currentToc(page), []);
    assert.equal(await page.locator('[data-element="toc"] a').count(), 5);
    assert.equal(await page.getByRole("link", { name: "Radial true" }).isVisible(), true);
  } finally {
    await context.close();
  }
});

test("link: the thick rule draws in on hover and stays when pressed; under reduced motion it appears at once", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("link", "underline"), { reduced });
    try {
      const link = page.locator('[data-element="link"]');
      assert.equal(await link.evaluate((a) => a.localName), "a");
      const drawn = () => link.evaluate((a) => getComputedStyle(a).backgroundSize.split(",")[0].trim().split(" ")[0]);
      assert.equal(await drawn(), "0%", "at rest only the thin rule shows");
      assert.notEqual(await link.evaluate((a) => getComputedStyle(a).backgroundImage), "none");
      const duration = await longest(page, '[data-element="link"]');
      if (reduced) assert.equal(duration, 0, "the rule appears at once");
      else assert.ok(duration > 0, "the rule draws in");
      await link.hover();
      await settle(page);
      assert.equal(await drawn(), "100%", "hover draws the thick rule");
      await page.mouse.down();
      assert.equal(await drawn(), "100%", "pressed keeps it");
      await page.mouse.up();
      // Focus from the keyboard shows the action ring: off the link and back with the keys.
      await page.mouse.move(0, 0);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-element")), "link");
      assert.notEqual(await link.evaluate((a) => getComputedStyle(a).outlineStyle), "none");
    } finally {
      await context.close();
    }
  }
});
