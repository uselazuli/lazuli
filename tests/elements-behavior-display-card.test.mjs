// The behavior of the scripted display elements (the card), in a real browser: the flip form's keyboard path (exact
// keys, the data-state and inert it leaves and the turn button's name on each side), the plain card's selectable text, the expand form's native disclosure, the
// spotlight and tilt forms fed by lazuliMotion.pointer (off on coarse pointers), each under reduced motion, and the
// flip form with JavaScript off. Each page holds the element alone in the Swiss look on the synthetic Brand, with
// the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-display-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form.
async function pageFor(id, form) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, js = true, touch = false } = {}) {
  const options = { viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js };
  if (touch) Object.assign(options, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
  const context = await (await sharedBrowser()).newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const faces = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-element="card"]');
    const face = (part) => {
      const f = el.querySelector(`[data-part="${part}"]`);
      return { inert: f.inert, hidden: f.getAttribute("aria-hidden") };
    };
    return { state: el.getAttribute("data-state"), front: face("front"), back: face("back") };
  });

// The turn button's accessible name, as the accessibility tree gives it.
const turnName = async (page) => {
  for (const name of ["See what is included", "Back to the summary"]) {
    if ((await page.getByRole("button", { name, exact: true }).count()) === 1) return name;
  }
  return null;
};

test("card flip: Enter and Space turn the card (data-state), the button's name is true on each side, the hidden face is inert, the back is reachable by Tab", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("card", "flip"));
  try {
    const turn = page.locator('[data-part="turn"]');
    assert.equal(await turn.isVisible(), true, "the turn button shows once the script runs");
    assert.deepEqual(await faces(page), { state: "front", front: { inert: false, hidden: null }, back: { inert: true, hidden: "true" } });
    assert.equal(await turnName(page), "See what is included", "on the front the button names what the back holds");
    assert.equal(await turn.getAttribute("aria-pressed"), null, "no pressed state: the name itself says where the button leads");
    await turn.focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await faces(page), { state: "back", front: { inert: true, hidden: "true" }, back: { inert: false, hidden: null } });
    assert.equal(await turnName(page), "Back to the summary", "on the back the button names the way back");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "turn", "focus stays on the turn button");
    // The back holds a link: Shift+Tab from the button (after the faces in the order) reaches it.
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.closest('[data-part="back"]') !== null), true, "the back's link takes focus");
    await turn.focus();
    await page.keyboard.press("Space");
    assert.deepEqual(await faces(page), { state: "front", front: { inert: false, hidden: null }, back: { inert: true, hidden: "true" } });
    assert.equal(await turnName(page), "See what is included");
    await turn.click();
    assert.equal((await faces(page)).state, "back");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("card flip under reduced motion: the card still turns, by an opacity change only, never a rotation", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "flip"), { reduced: true });
  try {
    await page.locator('[data-part="turn"]').click();
    const seen = await page.evaluate(() => {
      const el = document.querySelector('[data-element="card"]');
      const faces = el.querySelector('[data-part="faces"]');
      const back = el.querySelector('[data-part="back"]');
      const front = el.querySelector('[data-part="front"]');
      return {
        state: el.getAttribute("data-state"),
        turned: getComputedStyle(faces).transform,
        backTurned: getComputedStyle(back).transform,
        fades: getComputedStyle(back).transitionProperty.includes("opacity"),
        backDelay: parseFloat(getComputedStyle(back).transitionDelay),
        frontDelay: parseFloat(getComputedStyle(front).transitionDelay),
        frontOpacity: getComputedStyle(front).opacity,
      };
    });
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="back"]')).opacity);
    assert.deepEqual(seen.state, "back");
    assert.equal(seen.turned, "none");
    assert.equal(seen.backTurned, "none");
    assert.equal(seen.fades, true, "the faces change by opacity");
    assert.equal(seen.frontDelay, 0, "the leaving face fades out at once");
    assert.ok(seen.backDelay > 0, `the face coming in waits for the leaving one: delay ${seen.backDelay}s`);
    assert.equal(after, "1", "the back ends shown");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="front"]')).opacity), "0");
  } finally {
    await context.close();
  }
});

test("card flip with JavaScript off: both faces show in turn and the turn button stays hidden", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "flip"), { js: false });
  try {
    assert.equal(await page.locator('[data-part="turn"]').isVisible(), false);
    assert.equal(await page.locator('[data-part="front"]').isVisible(), true);
    assert.equal(await page.locator('[data-part="back"]').isVisible(), true);
    const [front, back] = await Promise.all(["front", "back"].map((p) => page.locator(`[data-part="${p}"]`).boundingBox()));
    assert.ok(back.y >= front.y + front.height - 1, "the back follows the front, never on top of it");
  } finally {
    await context.close();
  }
});

test("card plain: the body and the foot stand above the stretched link, so their text can be selected", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "plain"));
  try {
    for (const part of ["body", "meta"]) {
      const target = page.locator(`[data-element="card"] > [data-part="${part}"]`);
      const box = await target.boundingBox();
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute("data-part"), [box.x + box.width / 2, box.y + box.height / 2]);
      assert.equal(hit, part, `${part}: the pointer reaches the text, not the link over the sheet`);
      await page.mouse.move(box.x + 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
      const picked = await page.evaluate(() => getSelection().toString());
      assert.ok(picked.length > 5, `${part}: a drag selects its text (got "${picked}")`);
      await page.evaluate(() => getSelection().removeAllRanges());
    }
    // The title and the rest of the sheet still lead to the card's page.
    const card = await page.locator('[data-element="card"]').boundingBox();
    const corner = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute("data-part"), [card.x + 6, card.y + 6]);
    assert.equal(corner, "link");
  } finally {
    await context.close();
  }
});

test("card expand: Enter and Space on the summary open and close the details, and the detail is then reachable", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("card", "expand"));
  try {
    const summary = page.locator('[data-part="toggle"]');
    const isOpen = () => page.evaluate(() => document.querySelector('[data-part="more"]').open);
    assert.equal(await isOpen(), false);
    await summary.focus();
    await page.keyboard.press("Enter");
    assert.equal(await isOpen(), true);
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[data-part="detail"]').isVisible(), true);
    await page.keyboard.press("Space");
    assert.equal(await isOpen(), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("card expand under reduced motion: the detail opens at once, with no growing", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "expand"), { reduced: true });
  try {
    await page.locator('[data-part="toggle"]').click();
    const seen = await page.evaluate(() => {
      const el = document.querySelector('[data-element="card"]');
      return { open: el.querySelector('[data-part="more"]').open, running: el.getAnimations({ subtree: true }).length, height: el.querySelector('[data-part="detail"]').getBoundingClientRect().height };
    });
    assert.equal(seen.open, true);
    assert.equal(seen.running, 0);
    assert.ok(seen.height > 0, "the detail is open at full height at once");
  } finally {
    await context.close();
  }
});

// The card's pointer position and its computed transform, after the mouse moves to (fx, fy) of its box.
async function pointAt(page, fx, fy) {
  const box = await page.locator('[data-element="card"]').boundingBox();
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 });
  await page.waitForTimeout(450);
  return page.evaluate(() => {
    const el = document.querySelector('[data-element="card"]');
    return { px: el.style.getPropertyValue("--lz-px"), py: el.style.getPropertyValue("--lz-py"), transform: getComputedStyle(el).transform };
  });
}

test("card spotlight: the pointer feeds --lz-px and --lz-py, cleared when it leaves; the card never turns", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("card", "spotlight"));
  try {
    const seen = await pointAt(page, 0.25, 0.75);
    assert.equal(seen.px, "0.250");
    assert.equal(seen.py, "0.750");
    assert.equal(seen.transform, "none");
    await page.mouse.move(1, 1);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.querySelector('[data-element="card"]').style.getPropertyValue("--lz-px")), "");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("card tilt: the card leans toward the pointer by at most 3.5 degrees a side, visibly, flat again when it leaves", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("card", "tilt"));
  try {
    const seen = await pointAt(page, 0.97, 0.03);
    assert.notEqual(seen.transform, "none");
    const m = new Function(`return [${seen.transform.replace(/^matrix3d\(|\)$/g, "")}]`)();
    // rotateY tips m13 (sin of the turn about Y): at the corner close to sin(3.5deg), about 0.061, never past it.
    const sin = (deg) => Math.sin((deg * Math.PI) / 180);
    assert.ok(Math.abs(m[8]) > sin(2.5) && Math.abs(m[8]) <= sin(3.5) + 0.001, `turn about Y: ${m[8]}`);
    await page.mouse.move(1, 1);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="card"]')).transform), "none");
  } finally {
    await context.close();
  }
});

test("card spotlight and tilt under reduced motion: no pointer position is written and the card stays flat", { skip: noBrowser }, async () => {
  for (const form of ["spotlight", "tilt"]) {
    const { context, page } = await open(await pageFor("card", form), { reduced: true });
    try {
      const ready = await page.evaluate(() => document.querySelector('[data-element="card"]').hasAttribute("data-lz-ready"));
      assert.equal(ready, true, `${form}: the script ran`);
      const seen = await pointAt(page, 0.9, 0.1);
      assert.deepEqual(seen, { px: "", py: "", transform: "none" }, form);
    } finally {
      await context.close();
    }
  }
});

test("card spotlight and tilt on a coarse pointer: off, the card stays flat with its resting light", { skip: noBrowser }, async (t) => {
  for (const form of ["spotlight", "tilt"]) {
    const { context, page } = await open(await pageFor("card", form), { touch: true });
    try {
      const coarse = await page.evaluate(() => !matchMedia("(hover: hover) and (pointer: fine)").matches);
      if (!coarse) {
        t.skip("this browser does not report a coarse pointer for a touch context");
        return;
      }
      const box = await page.locator('[data-element="card"]').boundingBox();
      await page.touchscreen.tap(box.x + box.width * 0.9, box.y + 4);
      await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.1);
      const seen = await page.evaluate(() => {
        const el = document.querySelector('[data-element="card"]');
        return { px: el.style.getPropertyValue("--lz-px"), transform: getComputedStyle(el).transform, ready: el.hasAttribute("data-lz-ready") };
      });
      assert.deepEqual(seen, { px: "", transform: "none", ready: true }, form);
    } finally {
      await context.close();
    }
  }
});
