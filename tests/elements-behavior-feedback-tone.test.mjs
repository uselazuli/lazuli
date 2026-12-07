// The feedback family, more behavior: the tone each mark shows is also said in a word for a screen reader, the
// banner is a region landmark, a narrow toast puts its action under the message, and the indeterminate ring is a
// dashed track with an ellipsis. Each page holds the element alone in the Swiss look on the synthetic Brand, with
// the classic runtime and the element script, as visual-check builds it (helpers as in elements-behavior.test.mjs).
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-c7-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

async function pageFor(id, form, { extra = "" } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// The tone word is hidden from sight but stays in the accessibility tree: rendered, never visibility hidden, one pixel.
const hiddenWord = (page, root) =>
  page.evaluate((sel) => {
    const el = document.querySelector(`${sel} [data-part="tone-label"]`);
    const cs = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return { text: el.textContent, display: cs.display !== "none", visibility: cs.visibility, small: box.width <= 1 && box.height <= 1 };
  }, root);

test("callout: the note reads its tone word first, the word hidden from sight, and its title once", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("callout", "margin"));
  try {
    const note = page.getByRole("note");
    assert.equal(await note.count(), 1);
    const read = await note.ariaSnapshot();
    assert.match(read, /Note: Saturday drop-off is at the side door/);
    assert.equal(read.split("Saturday drop-off is at the side door").length - 1, 1, `the title is read once: ${read}`);
    assert.deepEqual(await hiddenWord(page, '[data-element="callout"]'), { text: "Note:", display: true, visibility: "visible", small: true });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toast: the accessible text of a toast starts with its tone word, hidden from sight", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("toast", "stack"));
  try {
    const region = page.getByRole("region", { name: "Notifications", exact: true });
    assert.equal(await region.count(), 1);
    assert.match(await region.ariaSnapshot(), /Done: Your booking moved to Thursday at 10:00\./);
    assert.deepEqual(await hiddenWord(page, '[data-element="toast"]'), { text: "Done:", display: true, visibility: "visible", small: true });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("top-banner: a region landmark named by its label, its message read with the tone word first", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("top-banner", "strip"));
  try {
    const region = page.getByRole("region", { name: "Workshop notice", exact: true });
    assert.equal(await region.count(), 1);
    assert.equal(await page.getByRole("complementary").count(), 0);
    assert.match(await region.ariaSnapshot(), /Note: The workshop is closed from 23 to 27 December/);
    assert.deepEqual(await hiddenWord(page, '[data-element="top-banner"]'), { text: "Note:", display: true, visibility: "visible", small: true });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toast: below 22em the action goes under the message and the dismiss stays at the top end; wide, one row", { skip: noBrowser }, async () => {
  const boxes = async (width) => {
    const { context, page } = await open(await pageFor("toast", "stack"), { width });
    try {
      return await page.evaluate(() => {
        const box = (sel) => document.querySelector(`[data-part="toast"] ${sel}`).getBoundingClientRect();
        const toast = document.querySelector('[data-part="toast"]').getBoundingClientRect();
        const [message, action, close] = ['[data-part="message"]', '[data-part="action"]', '[data-part="close"]'].map(box);
        return { toast, message, action, close, em: parseFloat(getComputedStyle(document.querySelector('[data-part="stack"]')).fontSize) };
      });
    } finally {
      await context.close();
    }
  };
  const narrow = await boxes(390);
  assert.ok(narrow.toast.width < 22 * narrow.em, `the toast is narrow (${narrow.toast.width}px)`);
  assert.ok(narrow.action.top >= narrow.message.bottom - 1, "the action sits under the message");
  assert.ok(Math.abs(narrow.action.left - narrow.message.left) <= 1, "the action lines up with the message");
  assert.ok(narrow.close.top < narrow.message.bottom && narrow.close.right > narrow.message.right, "the dismiss stays at the top end");
  assert.ok(narrow.message.width > narrow.toast.width * 0.6, `the message keeps most of the width (${narrow.message.width} of ${narrow.toast.width})`);
  const wide = await boxes(1280);
  assert.ok(wide.action.left >= wide.message.right - 1 && wide.action.top < wide.message.bottom, "wide, the action is beside the message");
});

test("progress ring turning indeterminate with motion on: the dashes stand at once, nothing slides into them", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("progress", "ring"));
  try {
    await page.waitForTimeout(50);
    const running = await page.evaluate(async () => {
      const root = document.querySelector('[data-element="progress"]');
      await Promise.all(root.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
      root.querySelector('[data-part="track"]').removeAttribute("aria-valuenow");
      root.setAttribute("data-state", "indeterminate");
      getComputedStyle(root.querySelector('[data-part="ring-fill"]')).strokeDasharray;
      return root.querySelector('[data-part="ring-fill"]').getAnimations().length;
    });
    assert.equal(running, 0);
  } finally {
    await context.close();
  }
});

test("progress ring, indeterminate: a dashed track of the hatching tint and an ellipsis in the middle, no value shown", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("progress", "ring"), { reduced: true });
  try {
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="progress"]');
      const track = root.querySelector('[data-part="track"]');
      track.removeAttribute("aria-valuenow");
      root.setAttribute("data-state", "indeterminate");
      const fill = getComputedStyle(root.querySelector('[data-part="ring-fill"]'));
      return {
        fill: fill.display !== "none",
        dashes: fill.strokeDasharray,
        middle: getComputedStyle(track, "::after").content,
        value: getComputedStyle(root.querySelector('[data-part="value"]')).display,
      };
    });
    assert.equal(seen.fill, true);
    assert.match(seen.dashes, /^0\.025(px)?,? 0\.025(px)?$/);
    assert.match(seen.middle, /…/);
    assert.equal(seen.value, "none");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
