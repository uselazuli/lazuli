// The kinetic text below the first view, as on a page that holds several of them: the split reveal keeps its heading's
// box shown while its words wait, the word swap that is scrolled away mid-swap rests at once on its sentence (and a
// print dialog before its first view does not spend its play), and the rule over each scroll reveal step draws in to
// its rest value, so it reads as an entrance of its own beside the rise.
// Each page holds the element alone under a tall spacer in the Swiss look, with the classic runtime and its script.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-kinetic-text-together-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form, under a spacer taller than the view, and a spacer after it so it can be
// scrolled out of view again.
async function pageFor(id, form) {
  const item = byId(id);
  let html = await barePage({ item, form, look: await presetLook("Swiss"), theme: "light", rel: "./", scripts: await itemScripts([item]) });
  html = html.replace('<main class="fixture-family">', '<main class="fixture-family">\n<div style="block-size: 150vh"></div>');
  html = html.replace("</main>", '<div style="block-size: 300vh"></div>\n</main>');
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const ROOT = (id) => `[data-element="${id}"]`;
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
const scrollTo = (page, id) => page.locator(ROOT(id)).evaluate((el) => el.scrollIntoView({ block: "center" }));
const visible = (page, sel) =>
  page.locator(sel).evaluate((el) => {
    const box = el.getBoundingClientRect();
    return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
  });

const SPLIT = "Every bike leaves the stand quieter, cleaner and safer than it came in.";
const SWAP = "Same-week repairs for the bike you ride every day";

test("split-reveal below the first view: the heading's box stays shown while its words wait, then they rise in", { skip: noBrowser }, async () => {
  for (const form of ["lines", "words"]) {
    const { context, page, errors } = await open(await pageFor("split-reveal", form));
    try {
      const text = `${ROOT("split-reveal")} > [data-part="text"]`;
      assert.equal(await visible(page, ROOT("split-reveal")), true, `${form}: the root is shown at load`);
      assert.equal(await page.locator(text).evaluate((el) => getComputedStyle(el).opacity), "0", `${form}: the words wait below the view`);
      assert.equal(await page.getByRole("heading", { name: SPLIT, exact: true }).count(), 1);
      await scrollTo(page, "split-reveal");
      await page.waitForFunction((sel) => document.querySelector(sel).querySelector(".lz-word"), ROOT("split-reveal"));
      await settle(page);
      await page.waitForFunction((sel) => !document.querySelector(sel).querySelector(".lz-word"), ROOT("split-reveal"));
      assert.equal(await visible(page, text), true, `${form}: the words are shown once they have entered`);
      assert.equal(await page.locator(text).evaluate((el) => el.childNodes.length), 1, `${form}: plain text again`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("word-swap scrolled out of view mid-swap rests at once on its sentence", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("word-swap", "rise"));
  try {
    await scrollTo(page, "word-swap");
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "swapping", ROOT("word-swap"));
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("word-swap"), { timeout: 1000 });
    const word = page.locator(`${ROOT("word-swap")} > [data-part="word"]`);
    assert.equal(await word.evaluate((el) => el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE), true, "plain resting words");
    assert.equal(await page.locator(ROOT("word-swap")).evaluate((el) => el.innerText.replace(/\s+/g, " ").trim()), SWAP);
    // Back in view it does not start over: it played once.
    await scrollTo(page, "word-swap");
    await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    assert.equal(await page.locator(ROOT("word-swap")).getAttribute("data-state"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("word-swap: a print dialog before the first view does not spend the play", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("word-swap", "rise"));
  try {
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    await scrollTo(page, "word-swap");
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "swapping", ROOT("word-swap"), { timeout: 2000 });
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("word-swap"), { timeout: 8000 });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("scroll-reveal: the rule over each step draws in to its rest value, beside the rise of the step", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("scroll-reveal", "rise"));
  try {
    await page.evaluate(() => {
      window.__ends = [];
      const tick = () => {
        for (const a of document.getAnimations()) {
          const frames = a.effect.getKeyframes();
          const key = `${a.effect.pseudoElement ?? "item"} ${frames.at(-1).transform}`;
          if (!window.__ends.includes(key)) window.__ends.push(key);
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    await scrollTo(page, "scroll-reveal");
    await page.waitForFunction(() => window.__ends.some((k) => k.startsWith("::before")));
    const ends = await page.evaluate(() => window.__ends.sort());
    assert.deepEqual(ends, ["::before none", "item none"]);
    await settle(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
