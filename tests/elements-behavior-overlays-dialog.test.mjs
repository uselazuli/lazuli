// The behavior of the overlays dialog, drawer, popover and menu in a real browser: how each opens and closes from the
// keyboard and the pointer (exact keys and the aria-* they leave), that the modal ones make the page inert, that
// focus goes back to the opener with no scroll jump, and what each does under reduced motion. Each page holds the
// element alone in the Swiss look on the synthetic Brand, with the classic runtime and the element script.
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
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-overlays-"));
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
const focusedPart = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-part") ?? null);
// A tall page, so a scroll jump would show.
const TALL = '<div style="block-size: 2400px" aria-hidden="true"></div>';
// Start recording the transitions of an overlay part before it opens, then read the properties that ran.
const watch = (page, part) => watchMotion(page, `[data-part="${part}"]`);
const moving = (page) => motionSeen(page);
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

test("dialog: the opener shows a modal dialog, the page is inert, Escape and the actions close it, focus returns with no scroll jump", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("dialog", "confirm", { extra: TALL }));
  try {
    const dialog = page.locator('[data-element="dialog"] > dialog');
    const opener = page.locator('[data-element="dialog"] > [data-part="opener"]');
    assert.equal(await opener.getAttribute("aria-haspopup"), "dialog");
    await page.evaluate(() => scrollTo(0, 40));
    await opener.focus();
    await page.keyboard.press("Enter");
    assert.equal(await dialog.evaluate((d) => d.open && d.matches(":modal")), true);
    assert.equal(await focused(page), "Move to Thursday", "the expected action takes focus first");
    // The page behind is inert: it cannot take focus.
    assert.equal(await page.evaluate(() => (document.querySelector('[data-part="opener"]').focus(), document.activeElement.getAttribute("data-part"))), "primary");
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await focusedPart(page), "opener");
    assert.equal(await page.evaluate(() => scrollY), 40, "no scroll jump");

    await page.keyboard.press("Space");
    assert.equal(await dialog.evaluate((d) => d.open), true);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await focused(page), "Keep Tuesday");
    await page.keyboard.press("Enter");
    await settle(page);
    assert.deepEqual(await dialog.evaluate((d) => [d.open, d.returnValue]), [false, "cancel"]);
    assert.equal(await focusedPart(page), "opener");

    await opener.click();
    await page.locator('[data-element="dialog"] [data-part="close"]').click();
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await page.evaluate(() => scrollY), 40);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("dialog: the sheet grows out of the opener, and under reduced motion it only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("dialog", "confirm"), { reduced });
    try {
      await watch(page, "dialog");
      await page.locator('[data-part="opener"]').click();
      const props = await moving(page);
      const from = await page.locator('[data-part="dialog"]').evaluate((d) => d.style.getPropertyValue("--dialog-from-x"));
      if (reduced) {
        assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"], "only the opacity changes");
      } else {
        assert.ok(props.includes("translate") && props.includes("scale") && props.includes("opacity"), props.join());
        assert.match(from, /px$/, "the script measured the opener");
      }
      await settle(page);
      assert.deepEqual(await page.locator('[data-part="dialog"]').evaluate((d) => [getComputedStyle(d).opacity, getComputedStyle(d).scale]), ["1", reduced ? "none" : "1"]);
    } finally {
      await context.close();
    }
  }
});

test("dialog with no script: the opener still opens it by its command, the actions still close it", { skip: noBrowser }, async (t) => {
  const { context, page } = await open(await pageFor("dialog", "confirm"), { scripts: false });
  try {
    const supported = await page.evaluate(() => "commandForElement" in HTMLButtonElement.prototype);
    if (!supported) {
      t.skip("this browser has no invoker commands");
      return;
    }
    await page.locator('[data-part="opener"]').click();
    assert.equal(await page.locator('[data-part="dialog"]').evaluate((d) => d.matches(":modal")), true);
    await page.locator('[data-part="primary"]').click();
    assert.deepEqual(await page.locator('[data-part="dialog"]').evaluate((d) => [d.open, d.returnValue]), [false, "confirm"]);
  } finally {
    await context.close();
  }
});

for (const form of ["side", "bottom"]) {
  test(`drawer ${form}: opens modal at its edge, closes on Escape, a press on the backdrop and Done, focus returns`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("drawer", form, { extra: TALL }));
    try {
      const drawer = page.locator('[data-element="drawer"] > dialog');
      const opener = page.locator('[data-element="drawer"] > [data-part="opener"]');
      await page.evaluate(() => scrollTo(0, 30));
      await opener.focus();
      await page.keyboard.press("Enter");
      await settle(page);
      assert.equal(await drawer.evaluate((d) => d.matches(":modal")), true);
      const box = await drawer.boundingBox();
      if (form === "side") {
        assert.ok(Math.abs(box.x + box.width - 1280) < 1, `on the end edge: ${JSON.stringify(box)}`);
        assert.ok(box.height >= 799, "full height");
      } else {
        assert.ok(Math.abs(box.y + box.height - 800) < 1, `on the bottom edge: ${JSON.stringify(box)}`);
      }
      assert.ok(await drawer.evaluate((d) => d.contains(document.activeElement)), "focus is in the drawer");
      await page.keyboard.press("Escape");
      await settle(page);
      assert.equal(await drawer.evaluate((d) => d.open), false);
      assert.equal(await focusedPart(page), "opener");

      await opener.click();
      await settle(page);
      // A press on the backdrop, away from the sheet, closes it.
      await page.mouse.click(form === "side" ? 20 : 640, 20);
      await settle(page);
      assert.equal(await drawer.evaluate((d) => d.open), false, "light dismiss on the backdrop");
      assert.equal(await focusedPart(page), "opener");

      await opener.click();
      await page.locator('[data-element="drawer"] [data-part="done"]').click();
      await settle(page);
      assert.equal(await drawer.evaluate((d) => d.open), false);
      assert.equal(await page.evaluate(() => scrollY), 30, "no scroll jump");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("drawer: it slides in from its edge, and under reduced motion it only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("drawer", "side"), { reduced });
    try {
      await watch(page, "drawer");
      await page.locator('[data-part="opener"]').click();
      const props = await moving(page);
      if (reduced) assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"]);
      else assert.ok(props.includes("translate"), props.join());
    } finally {
      await context.close();
    }
  }
});

test("popover: Enter opens it under its button, aria-expanded follows, Tab goes in, Escape closes and focus returns", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("popover", "panel"));
  try {
    const opener = page.locator('[data-element="popover"] > [data-part="opener"]');
    const panel = page.locator('[data-element="popover"] > [data-part="panel"]');
    const isOpen = () => panel.evaluate((p) => p.matches(":popover-open"));
    assert.equal(await opener.getAttribute("aria-expanded"), "false");
    await opener.focus();
    await page.keyboard.press("Enter");
    assert.equal(await isOpen(), true);
    assert.equal(await opener.getAttribute("aria-expanded"), "true");
    await settle(page);
    const [b, p] = [await opener.boundingBox(), await panel.boundingBox()];
    assert.ok(p.y >= b.y + b.height - 1, `the panel hangs under the button: ${JSON.stringify({ b, p })}`);
    await page.keyboard.press("Tab");
    assert.equal(await focusedPart(page), "close");
    await page.keyboard.press("Escape");
    assert.equal(await isOpen(), false);
    assert.equal(await opener.getAttribute("aria-expanded"), "false");
    assert.equal(await focusedPart(page), "opener");

    await opener.click();
    assert.equal(await isOpen(), true);
    await page.mouse.click(1200, 700);
    assert.equal(await isOpen(), false, "a press outside closes it");
    await opener.click();
    await page.locator('[data-element="popover"] [data-part="close"]').click();
    assert.equal(await isOpen(), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("popover under reduced motion: it only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("popover", "panel"), { reduced });
    try {
      await watch(page, "panel");
      await page.locator('[data-part="opener"]').click();
      const props = await moving(page);
      if (reduced) assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"]);
      else assert.ok(props.includes("translate") || props.includes("scale"), props.join());
    } finally {
      await context.close();
    }
  }
});

test("menu: the menu button keys, the menu keys (arrows wrap, Home, End, a letter, Escape, Tab) and a chosen item", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("menu", "list"));
  try {
    const button = page.locator('[data-element="menu"] > [data-part="button"]');
    const menu = page.locator('[data-element="menu"] > [data-part="menu"]');
    const expanded = () => button.getAttribute("aria-expanded");
    const isOpen = () => menu.evaluate((m) => m.matches(":popover-open"));
    assert.equal(await button.getAttribute("aria-haspopup"), "menu");
    assert.equal(await button.getAttribute("aria-controls"), await menu.getAttribute("id"));
    assert.equal(await expanded(), "false");

    await button.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await expanded(), "true");
    assert.equal(await isOpen(), true);
    assert.equal(await focused(page), "Reschedule");
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Add a note");
    await page.keyboard.press("End");
    assert.equal(await focused(page), "Cancel booking");
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Reschedule", "Arrow Down wraps");
    await page.keyboard.press("ArrowUp");
    assert.equal(await focused(page), "Cancel booking", "Arrow Up wraps");
    await page.keyboard.press("Home");
    assert.equal(await focused(page), "Reschedule");
    await page.keyboard.press("c");
    assert.equal(await focused(page), "Copy booking link", "a letter moves to the next item starting with it");
    await page.keyboard.press("c");
    assert.equal(await focused(page), "Cancel booking");
    await page.keyboard.press("Escape");
    assert.equal(await expanded(), "false");
    assert.equal(await isOpen(), false);
    assert.equal(await focusedPart(page), "button");

    await page.keyboard.press("Enter");
    assert.equal(await focused(page), "Reschedule");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowUp");
    assert.equal(await focused(page), "Cancel booking");
    await page.keyboard.press("Tab");
    assert.equal(await expanded(), "false", "leaving the menu with Tab closes it");

    await button.focus();
    await page.keyboard.press("Space");
    assert.equal(await focused(page), "Reschedule");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await isOpen(), false, "choosing an item closes the menu");
    assert.equal(await focusedPart(page), "button");

    await button.click();
    assert.equal(await isOpen(), true);
    await page.mouse.click(1200, 700);
    assert.equal(await expanded(), "false", "a press outside closes it");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("menu: it unfolds from its button, and under reduced motion it only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("menu", "list"), { reduced });
    try {
      await page.locator('[data-part="button"]').focus();
      await watch(page, "menu");
      await page.keyboard.press("ArrowDown");
      const props = await moving(page);
      if (reduced) assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"]);
      else assert.ok(props.includes("translate") || props.includes("scale"), props.join());
      await settle(page);
      const [b, m] = [await page.locator('[data-part="button"]').boundingBox(), await page.locator('[data-part="menu"]').boundingBox()];
      assert.ok(m.y >= b.y + b.height - 1, "the menu hangs under its button");
    } finally {
      await context.close();
    }
  }
});

test("menu: the items are out of the Tab order; Tab and Shift+Tab from an item close the menu and move on from the button", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("menu", "list", { extra: '<button type="button" id="after">After</button>' }));
  try {
    await page.evaluate(() => {
      const before = Object.assign(document.createElement("button"), { type: "button", id: "before", textContent: "Before" });
      document.querySelector('[data-element="menu"]').before(before);
    });
    const button = page.locator('[data-element="menu"] > [data-part="button"]');
    const isOpen = () => page.locator('[data-part="menu"]').evaluate((m) => m.matches(":popover-open"));
    assert.deepEqual(await page.$$eval('[role="menuitem"]', (items) => [...new Set(items.map((i) => i.tabIndex))]), [-1]);
    const activeId = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("data-part"));

    await button.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Reschedule");
    await page.keyboard.press("Tab");
    assert.equal(await isOpen(), false, "Tab closes the menu");
    assert.equal(await activeId(), "after", "Tab moves on past the menu, not to the next item");
    assert.equal(await button.getAttribute("aria-expanded"), "false");

    await button.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await isOpen(), false, "Shift+Tab closes the menu");
    assert.equal(await activeId(), "before", "Shift+Tab moves to the stop before the button");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("drawer bottom: the sheet hugs its content (head, body, actions), under the cap", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("drawer", "bottom"));
  try {
    await page.locator('[data-part="opener"]').click();
    await settle(page);
    const { sheet, parts, cap } = await page.evaluate(() => {
      const d = document.querySelector('[data-element="drawer"] > dialog');
      const h = (p) => d.querySelector(`[data-part="${p}"]`).getBoundingClientRect().height;
      return { sheet: d.getBoundingClientRect().height, parts: h("head") + d.querySelector('[data-part="body"]').scrollHeight + h("actions"), cap: Math.min(innerHeight * 0.85, 44 * 16) };
    });
    assert.ok(sheet < cap - 1, `under the cap: ${sheet} < ${cap}`);
    assert.ok(Math.abs(sheet - parts) <= 4, `as tall as its content: ${sheet} vs ${parts}`);
  } finally {
    await context.close();
  }
});

// Where CSS anchor positioning is missing, the script places the panel; an opener near the bottom of the view puts
// it above the opener, inside the view.
for (const [id, form, part, opener] of [["popover", "panel", "panel", "opener"], ["menu", "list", "menu", "button"]]) {
  test(`${id} without anchor positioning: the script places it above an opener near the bottom, inside the view`, { skip: noBrowser }, async () => {
    const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
    try {
      await context.addInitScript(() => {
        const supports = CSS.supports.bind(CSS);
        CSS.supports = (...a) => (String(a.join(":")).includes("anchor") ? false : supports(...a));
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(await pageFor(id, form), { waitUntil: "load" });
      await page.addStyleTag({ content: `[data-part="${part}"] { position-area: none !important; position-anchor: none !important; position-try-fallbacks: none !important; }` });
      await page.evaluate(() => Object.assign(document.querySelector("[data-element]").style, { position: "fixed", insetBlockEnd: "12px", insetInlineStart: "24px" }));
      await page.locator(`[data-part="${opener}"]`).click();
      await settle(page);
      const [b, p] = [await page.locator(`[data-part="${opener}"]`).boundingBox(), await page.locator(`[data-part="${part}"]`).boundingBox()];
      assert.ok(p.y >= 0 && p.y + p.height <= 800, `inside the view: ${JSON.stringify(p)}`);
      assert.ok(p.y + p.height <= b.y + 1, `above the opener: ${JSON.stringify({ b, p })}`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

// A phone on its side, its notch and rounded corners on the inline edges: the side sheet on the end edge (a phone
// wide enough for it) and the bottom sheet on a phone narrower than the sheet's own width.
for (const [form, width, height] of [["side", 844, 390], ["bottom", 667, 375]]) {
  test(`drawer ${form}: clears the safe-area insets of a phone on its side, its rows reaching the sheet's edge`, { skip: noBrowser }, async () => {
    const url = await pageFor("drawer", form);
    const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "load" });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, right: 47, bottom: 21, left: 47 } });
      await page.locator('[data-element="drawer"] > [data-part="opener"]').click();
      await settle(page);
      const s = await page.evaluate(() => {
        const d = document.querySelector('[data-element="drawer"] > dialog');
        const box = d.getBoundingClientRect();
        const cs = getComputedStyle(d);
        const inner = { left: box.left + parseFloat(cs.borderLeftWidth), right: box.right - parseFloat(cs.borderRightWidth) };
        const parts = ["head", "body", "actions"].map((p) => d.querySelector(`[data-part="${p}"]`).getBoundingClientRect());
        const words = [...d.querySelectorAll('[data-part="title"], [data-part="actions"] > *')].map((e) => e.getBoundingClientRect());
        return {
          rowsReachEdge: parts.every((r) => Math.abs(r.right - inner.right) < 1 && Math.abs(r.left - inner.left) < 1),
          clear: words.every((r) => r.left >= 47 - 0.5 && r.right <= innerWidth - 47 + 0.5),
        };
      });
      assert.deepEqual(s, { rowsReachEdge: true, clear: true });
    } finally {
      await context.close();
    }
  });
}
