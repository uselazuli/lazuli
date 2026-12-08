// The behavior of the overlays context-menu, command-palette and lightbox in a real browser: how each opens and
// closes from the keyboard and the pointer (exact keys and the aria-* or data-state they leave), that focus goes back
// to where it came from, that popups stay on screen, what each does with no script, and under reduced motion. Each
// page holds the element alone in the Swiss look on the synthetic Brand, with the classic runtime and the element
// script.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-overlays-2-"));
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

async function open(url, { reduced = false, scripts = true, init = null, viewport = { width: 1280, height: 800 } } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: scripts });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const focused = (page) => page.evaluate(() => document.activeElement?.textContent.trim() ?? null);
const focusedPart = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-part") ?? null);
const TALL = '<div style="block-size: 2400px" aria-hidden="true"></div>';
const BEFORE = '<button type="button" id="before">Before</button>';
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
const inView = (box) => box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 800;

// --- context-menu ---------------------------------------------------------------------------------------

test("context-menu: Shift+F10 and the ContextMenu key open the menu on its first item, the APG keys move, Escape and Tab close, focus returns", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("context-menu", "item", { extra: TALL }));
  try {
    const root = page.locator('[data-element="context-menu"]');
    const target = page.locator('[data-element="context-menu"] [data-part="target"]');
    const menu = page.locator('[data-element="context-menu"] [data-part="menu"]');
    const isOpen = () => menu.evaluate((m) => m.matches(":popover-open"));
    assert.equal(await menu.getAttribute("role"), "menu");
    assert.equal(await target.getAttribute("aria-keyshortcuts"), "Shift+F10");
    assert.equal(await page.locator('[data-part="hint"]').isVisible(), true, "the hint is shown with the script");
    assert.deepEqual(await menu.evaluate((m) => [...m.querySelectorAll('[role="menuitem"]')].map((i) => i.tabIndex)), [-1, -1, -1, -1]);
    await page.evaluate(() => scrollTo(0, 30));
    await target.focus();
    await page.keyboard.press("Shift+F10");
    assert.equal(await isOpen(), true);
    assert.equal(await root.getAttribute("data-state"), "open");
    assert.equal(await focused(page), "Open booking");
    await page.keyboard.press("ArrowUp");
    assert.equal(await focused(page), "Cancel booking", "Arrow Up wraps to the last");
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Open booking", "Arrow Down wraps to the first");
    await page.keyboard.press("End");
    assert.equal(await focused(page), "Cancel booking");
    await page.keyboard.press("Home");
    assert.equal(await focused(page), "Open booking");
    await page.keyboard.press("c");
    assert.equal(await focused(page), "Copy booking link");
    await page.keyboard.press("c");
    assert.equal(await focused(page), "Cancel booking");
    await page.keyboard.press("m");
    assert.equal(await focused(page), "Message the mechanic");
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await isOpen(), false);
    assert.equal(await root.getAttribute("data-state"), "closed");
    assert.equal(await focusedPart(page), "target");
    assert.equal(await page.evaluate(() => scrollY), 30, "no scroll jump");

    await page.keyboard.press("ContextMenu");
    assert.equal(await isOpen(), true, "the ContextMenu key opens it");
    assert.equal(await focused(page), "Open booking");
    // Opened from the keyboard, it hangs from the row.
    const [t, m] = [await target.boundingBox(), await menu.boundingBox()];
    assert.ok(m.y >= t.y && m.y <= t.y + t.height + 12, `from the row: ${JSON.stringify({ t, m })}`);
    await page.keyboard.press("Tab");
    await settle(page);
    assert.equal(await isOpen(), false, "Tab closes it");

    await target.focus();
    await page.keyboard.press("Shift+F10");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await isOpen(), false, "choosing an item closes it");
    assert.equal(await focusedPart(page), "target");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: a right-click opens it at the pointer, a press outside closes it, near the corner it stays in the view", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("context-menu", "item"));
  try {
    const target = page.locator('[data-part="target"]');
    const menu = page.locator('[data-part="menu"]');
    const t = await target.boundingBox();
    await page.mouse.click(t.x + 40, t.y + 20, { button: "right" });
    assert.equal(await menu.evaluate((m) => m.matches(":popover-open")), true);
    await settle(page);
    const m = await menu.boundingBox();
    assert.ok(Math.abs(m.x - (t.x + 40)) <= 2 && Math.abs(m.y - (t.y + 20)) <= 2, `at the pointer: ${JSON.stringify({ t, m })}`);
    assert.equal(await focused(page), "Open booking");
    await page.mouse.click(1200, 760);
    await settle(page);
    assert.equal(await menu.evaluate((m) => m.matches(":popover-open")), false);

    // The row placed at the bottom end corner: the menu flips to open left of and above the pointer.
    await page.evaluate(() => Object.assign(document.querySelector('[data-element="context-menu"]').style, { position: "fixed", insetBlockEnd: "8px", insetInlineEnd: "8px" }));
    const c = await target.boundingBox();
    const x = c.x + c.width - 6;
    const y = c.y + c.height - 6;
    await page.mouse.click(x, y, { button: "right" });
    await settle(page);
    const f = await menu.boundingBox();
    assert.ok(inView(f), `inside the view: ${JSON.stringify(f)}`);
    assert.ok(f.x + f.width <= x + 2 && f.y + f.height <= y + 2, `flipped toward the view: ${JSON.stringify({ x, y, f })}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: the more button opens the same menu (aria-expanded), and with no script it still does", { skip: noBrowser }, async () => {
  {
    const { context, page, errors } = await open(await pageFor("context-menu", "item"));
    try {
      const more = page.locator('[data-part="more"]');
      assert.equal(await more.getAttribute("aria-haspopup"), "menu");
      assert.equal(await more.getAttribute("aria-controls"), await page.locator('[data-part="menu"]').getAttribute("id"));
      assert.equal(await more.getAttribute("aria-expanded"), "false");
      await more.focus();
      await page.keyboard.press("Enter");
      assert.equal(await more.getAttribute("aria-expanded"), "true");
      assert.equal(await focused(page), "Open booking");
      await page.keyboard.press("Escape");
      await settle(page);
      assert.equal(await more.getAttribute("aria-expanded"), "false");
      assert.equal(await focusedPart(page), "more", "focus goes back to the button that opened it");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("context-menu", "item", { scripts: false }), { scripts: false });
    try {
      assert.equal(await page.locator('[data-part="hint"]').isVisible(), false, "the hint is only true with the script");
      await page.locator('[data-part="more"]').click();
      assert.equal(await page.locator('[data-part="menu"]').evaluate((m) => m.matches(":popover-open")), true);
    } finally {
      await context.close();
    }
  }
});

test("context-menu: opened from the keys or the more button it follows its row when the page scrolls; opened at the pointer a scroll closes it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("context-menu", "item", { extra: TALL }));
  try {
    const target = page.locator('[data-part="target"]');
    const more = page.locator('[data-part="more"]');
    const menu = page.locator('[data-part="menu"]');
    const isOpen = () => menu.evaluate((m) => m.matches(":popover-open"));
    const scrollBy = async (y) => {
      await page.evaluate((y) => new Promise((done) => {
        addEventListener("scroll", () => requestAnimationFrame(() => done()), { once: true });
        scrollBy(0, y);
      }), y);
    };
    // The gap between the anchor's bottom and the menu's top, before and after a scroll.
    const gap = async (anchor) => (await menu.boundingBox()).y - ((await anchor.boundingBox()).y + (await anchor.boundingBox()).height);

    await target.focus();
    await page.keyboard.press("Shift+F10");
    await settle(page);
    const g1 = await gap(target);
    await scrollBy(60);
    assert.equal(await isOpen(), true, "a scroll keeps the keyboard menu open");
    assert.ok(Math.abs((await gap(target)) - g1) <= 1, `the menu moved with the row: ${g1} then ${await gap(target)}`);
    assert.equal(await focused(page), "Open booking", "focus stays in the menu");
    await page.keyboard.press("Escape");
    await settle(page);

    await more.focus();
    await page.keyboard.press("Enter");
    await settle(page);
    const g2 = await gap(more);
    await scrollBy(-40);
    assert.equal(await isOpen(), true, "a scroll keeps the more button's menu open");
    assert.ok(Math.abs((await gap(more)) - g2) <= 1, `the menu moved with the more button: ${g2} then ${await gap(more)}`);
    await page.keyboard.press("Escape");
    await settle(page);

    const t = await target.boundingBox();
    await page.mouse.click(t.x + 40, t.y + 20, { button: "right" });
    await settle(page);
    assert.equal(await isOpen(), true);
    await scrollBy(30);
    await settle(page);
    assert.equal(await isOpen(), false, "a scroll closes the menu opened at the pointer");
    assert.equal(await focusedPart(page), "target", "focus goes back to the row");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: with no fine pointer (touch) the right-click hint stays hidden, and the more button still opens the menu", { skip: noBrowser }, async () => {
  const init = () => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/pointer:\s*fine/.test(q) ? { ...real(q), matches: false, media: q } : real(q));
  };
  const { context, page, errors } = await open(await pageFor("context-menu", "item"), { init });
  try {
    assert.equal(await page.locator('[data-part="hint"]').isVisible(), false, "the hint is false on touch");
    assert.equal(await page.locator('[data-part="target"]').getAttribute("aria-describedby"), null);
    await page.locator('[data-part="more"]').click();
    assert.equal(await page.locator('[data-part="menu"]').evaluate((m) => m.matches(":popover-open")), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: the page's scroll and resize are only listened to while the menu is open", { skip: noBrowser }, async () => {
  const init = () => {
    const live = (window.__live = { scroll: 0, resize: 0 });
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    const seen = new Set();
    window.addEventListener = (type, fn, opts) => {
      if (type in live && !seen.has(fn)) (seen.add(fn), live[type]++);
      return add(type, fn, opts);
    };
    window.removeEventListener = (type, fn, opts) => {
      if (type in live && seen.has(fn)) (seen.delete(fn), live[type]--);
      return remove(type, fn, opts);
    };
  };
  const { context, page, errors } = await open(await pageFor("context-menu", "item"), { init });
  try {
    // The listeners come and go with beforetoggle, as the menu opens or closes; the count is read a frame later.
    const live = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r({ ...window.__live }))));
    assert.deepEqual(await live(), { scroll: 0, resize: 0 }, "closed: nothing listens to the page");
    await page.locator('[data-part="more"]').click();
    const opened = await live();
    assert.ok(opened.scroll > 0 && opened.resize > 0, `open: it follows the page (${JSON.stringify(opened)})`);
    await page.keyboard.press("Escape");
    await settle(page);
    assert.deepEqual(await live(), { scroll: 0, resize: 0 }, "closed again: the listeners are gone");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: the right-click hint follows a fine pointer that comes or goes after load", { skip: noBrowser }, async () => {
  const init = () => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      if (!/pointer:\s*fine/.test(q)) return real(q);
      const mq = { matches: false, media: q, onchange: null, addEventListener: (t, fn) => (window.__fine = fn), removeEventListener() {}, addListener: (fn) => (window.__fine = fn), removeListener() {} };
      window.__mq = mq;
      return mq;
    };
  };
  const { context, page, errors } = await open(await pageFor("context-menu", "item"), { init });
  try {
    const hint = page.locator('[data-part="hint"]');
    const target = page.locator('[data-part="target"]');
    assert.equal(await hint.isVisible(), false);
    const flip = (matches) => page.evaluate((m) => ((window.__mq.matches = m), window.__fine?.({ matches: m, media: window.__mq.media })), matches);
    await flip(true);
    assert.equal(await hint.isVisible(), true, "a mouse comes: the hint shows");
    assert.equal(await target.getAttribute("aria-describedby"), await hint.getAttribute("id"));
    await flip(false);
    assert.equal(await hint.isVisible(), false, "the mouse goes: the hint hides again");
    assert.equal(await target.getAttribute("aria-describedby"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: opened at the pointer and closed, then opened by the page's own code, it sits under the more button", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("context-menu", "item"));
  try {
    const target = page.locator('[data-part="target"]');
    const menu = page.locator('[data-part="menu"]');
    const t = await target.boundingBox();
    await page.mouse.click(t.x + 40, t.y + 20, { button: "right" });
    await page.keyboard.press("Escape");
    await settle(page);
    await menu.evaluate((m) => m.showPopover());
    // The first frame it shows in.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    const more = await page.locator('[data-part="more"]').boundingBox();
    const m = await menu.boundingBox();
    assert.ok(m.y >= more.y + more.height, `under the more button, not at the old pointer: ${JSON.stringify({ more, m })}`);
    assert.ok(Math.abs(m.x + m.width - (more.x + more.width)) <= 2, `ending at the button's end edge: ${JSON.stringify({ more, m })}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("context-menu: the menu grows from the pointer, and under reduced motion it only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("context-menu", "item"), { reduced });
    try {
      await page.locator('[data-part="target"]').focus();
      await watchMotion(page, '[data-part="menu"]');
      await page.keyboard.press("Shift+F10");
      const props = await motionSeen(page);
      if (reduced) assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"]);
      else assert.ok(props.includes("scale") && props.includes("opacity"), props.join());
      await settle(page);
      assert.equal(await page.locator('[data-part="menu"]').evaluate((m) => getComputedStyle(m).opacity), "1");
    } finally {
      await context.close();
    }
  }
});

// --- command-palette ------------------------------------------------------------------------------------

test("command-palette: Ctrl+K (Cmd+K on Apple systems) opens the dialog on the combobox, the first match is active, typing filters, arrows wrap, Enter opens the option, focus returns", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("command-palette", "list", { extra: BEFORE }));
  try {
    const dialog = page.locator('[data-element="command-palette"] dialog');
    const input = page.locator('[data-element="command-palette"] [data-part="input"]');
    const listbox = page.locator('[data-element="command-palette"] [role="listbox"]');
    const active = () => page.evaluate(() => {
      const input = document.querySelector('[data-element="command-palette"] [data-part="input"]');
      const el = document.getElementById(input.getAttribute("aria-activedescendant") ?? "");
      return el ? [el.querySelector('[data-part="option-text"]').textContent, el.getAttribute("aria-selected")] : null;
    });
    const shown = () => page.evaluate(() => [...document.querySelectorAll('[data-element="command-palette"] [role="option"]')].filter((o) => !o.closest("[hidden]")).map((o) => o.querySelector('[data-part="option-text"]').textContent));
    assert.equal(await page.locator('[data-element="command-palette"] [data-part="shortcut"]').isVisible(), true, "the keycaps show with the script");
    await page.locator("#before").focus();
    // Control on other systems, Meta on macOS, where only Cmd+K is the shortcut.
    await page.keyboard.press("ControlOrMeta+k");
    assert.equal(await dialog.evaluate((d) => d.open && d.matches(":modal")), true);
    assert.equal(await focusedPart(page), "input");
    assert.equal(await input.getAttribute("role"), "combobox");
    assert.equal(await input.getAttribute("aria-expanded"), "true");
    assert.equal(await input.getAttribute("aria-autocomplete"), "list");
    assert.equal(await input.getAttribute("aria-controls"), await listbox.getAttribute("id"));
    assert.deepEqual(await active(), ["Booking 2041, tune-up", "true"]);
    assert.equal((await shown()).length, 6);

    await page.keyboard.press("ArrowUp");
    assert.deepEqual(await active(), ["Message the workshop", "true"], "Arrow Up wraps to the last");
    await page.keyboard.press("ArrowDown");
    assert.deepEqual(await active(), ["Booking 2041, tune-up", "true"], "Arrow Down wraps to the first");

    await page.keyboard.type("brake");
    assert.deepEqual(await shown(), ["Booking 2038, brake service"]);
    assert.deepEqual(await active(), ["Booking 2038, brake service", "true"]);
    assert.equal(await page.locator('[role="option"]:not([hidden]) mark[data-part="match"]').first().textContent(), "brake");
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('[data-element="command-palette"] [role="group"]')].filter((g) => !g.hidden).length), 1, "groups with no match are hidden");

    // The count is said a moment after the last key.
    const status = page.locator('[data-element="command-palette"] [data-part="status"]');
    await page.waitForFunction(() => document.querySelector('[data-element="command-palette"] [data-part="status"]').textContent === "Matches: 1", null, { timeout: 3000 });
    assert.equal(await status.textContent(), "Matches: 1");

    await page.keyboard.type("zzz");
    assert.deepEqual(await shown(), []);
    assert.equal(await page.locator('[data-part="empty"]').isVisible(), true);
    assert.equal(await status.textContent(), "Nothing matches. Try a booking number, like 2041.", "no match is said at once");
    assert.equal(await listbox.evaluate((l) => getComputedStyle(l).paddingBlockStart), "0px", "an empty list keeps no room above the empty words");
    assert.equal(await input.getAttribute("aria-activedescendant"), null);

    // Escape clears the query first, then closes.
    await page.keyboard.press("Escape");
    assert.equal(await input.inputValue(), "");
    assert.equal(await dialog.evaluate((d) => d.open), true);
    assert.equal((await shown()).length, 6);
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), "before", "focus goes back to where it was");

    await page.keyboard.press("Meta+k");
    assert.equal(await dialog.evaluate((d) => d.open), true, "Cmd+K opens it too");
    await page.keyboard.type("hours");
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await page.evaluate(() => location.hash), "#opening-hours", "Enter opens the active option");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("command-palette: the trigger opens it, a click on an option opens it, the shortcut turns off with aria-keyshortcuts", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("command-palette", "list"));
  try {
    const dialog = page.locator('[data-element="command-palette"] dialog');
    const trigger = page.locator('[data-part="trigger"]');
    assert.equal(await trigger.getAttribute("aria-haspopup"), "dialog");
    assert.equal(await trigger.getAttribute("aria-keyshortcuts"), "Control+K Meta+K");
    await trigger.click();
    assert.equal(await dialog.evaluate((d) => d.open), true);
    await page.locator('[role="option"]', { hasText: "Price list" }).click();
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await page.evaluate(() => location.hash), "#price-list");
    assert.equal(await focusedPart(page), "trigger");

    await page.evaluate(() => document.querySelector('[data-part="trigger"]').removeAttribute("aria-keyshortcuts"));
    await page.keyboard.press("ControlOrMeta+k");
    assert.equal(await dialog.evaluate((d) => d.open), false, "no shortcut once the attribute is gone");
    await page.evaluate(() => document.querySelector('[data-part="trigger"]').setAttribute("aria-keyshortcuts", "Control+K Meta+K"));
    await page.keyboard.press("ControlOrMeta+k");
    assert.equal(await dialog.evaluate((d) => d.open), true, "back on with the attribute");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("command-palette: on Apple systems only Cmd+K opens it (Control+K stays the field's), and the K is read from its key place on a non-Latin layout", { skip: noBrowser }, async () => {
  const init = () => {
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "macOS" }), configurable: true });
    Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel", configurable: true });
  };
  const { context, page, errors } = await open(await pageFor("command-palette", "list"), { init });
  try {
    const dialog = page.locator('[data-element="command-palette"] dialog');
    assert.equal(await page.locator('[data-part="shortcut"] [data-part="key"]').first().textContent(), "Cmd");
    await page.keyboard.press("Control+k");
    assert.equal(await dialog.evaluate((d) => d.open), false, "Control+K is not the shortcut on Apple systems");
    await page.keyboard.press("Meta+k");
    assert.equal(await dialog.evaluate((d) => d.open), true);
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    // A Cyrillic layout: the key in the K place types another letter.
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "\u043b", code: "KeyK", metaKey: true, bubbles: true, cancelable: true })));
    assert.equal(await dialog.evaluate((d) => d.open), true, "the K place opens it on a non-Latin layout");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("command-palette: the sheet grows from the trigger, under reduced motion it only fades; with no script the keycaps are hidden and the options are links", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("command-palette", "list"), { reduced });
    try {
      await watchMotion(page, '[data-part="dialog"]');
      await page.locator('[data-part="trigger"]').click();
      const props = await motionSeen(page);
      if (reduced) assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"]);
      else assert.ok(props.includes("translate") && props.includes("scale") && props.includes("opacity"), props.join());
      await settle(page);
      assert.equal(await page.locator('[data-part="dialog"]').evaluate((d) => getComputedStyle(d).opacity), "1");
    } finally {
      await context.close();
    }
  }
  const { context, page } = await open(await pageFor("command-palette", "list", { scripts: false }), { scripts: false });
  try {
    assert.equal(await page.locator('[data-part="shortcut"]').isVisible(), false, "the shortcut is only true with the script");
    assert.equal(await page.locator('[data-part="trigger"]').isVisible(), true);
    assert.equal(await page.locator('[data-part="dialog"] a[href="#booking-2041"]').count(), 1);
  } finally {
    await context.close();
  }
});

// --- lightbox -------------------------------------------------------------------------------------------

test("lightbox: a thumbnail opens the viewer on its picture, arrows move and wrap, Home and End jump, the counter follows, Escape closes and focus returns", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("lightbox", "grid", { extra: TALL }));
  try {
    const dialog = page.locator('[data-element="lightbox"] dialog');
    const thumbs = page.locator('[data-element="lightbox"] [data-part="thumb"]');
    const seen = () =>
      page.evaluate(() => {
        const root = document.querySelector('[data-element="lightbox"]');
        const img = root.querySelector('dialog [data-part="picture"]');
        return {
          alt: img.alt,
          src: img.getAttribute("src") === root.querySelectorAll('[data-part="thumb"]')[Number(root.dataset.index ?? -1)]?.getAttribute("href"),
          counter: root.querySelector('[data-part="counter"]').textContent,
          tick: [...root.querySelectorAll('[data-part="tick"]')].findIndex((t) => t.getAttribute("data-state") === "current"),
        };
      });
    assert.equal(await thumbs.count(), 3);
    for (const alt of await page.locator('[data-element="lightbox"] [data-part="thumb"] img').evaluateAll((all) => all.map((i) => i.alt))) assert.ok(alt.length > 10, "every picture has alt text");
    await page.evaluate(() => scrollTo(0, 20));
    await thumbs.nth(1).focus();
    await page.keyboard.press("Enter");
    assert.equal(await dialog.evaluate((d) => d.open && d.matches(":modal")), true);
    const alts = await page.locator('[data-element="lightbox"] [data-part="thumb"] img').evaluateAll((all) => all.map((i) => i.alt));
    assert.deepEqual(await seen(), { alt: alts[1], src: true, counter: "2 of 3", tick: 1 });
    await page.keyboard.press("ArrowRight");
    assert.deepEqual(await seen(), { alt: alts[2], src: true, counter: "3 of 3", tick: 2 });
    await page.keyboard.press("ArrowRight");
    assert.deepEqual((await seen()).counter, "1 of 3", "Arrow Right wraps");
    await page.keyboard.press("ArrowLeft");
    assert.deepEqual((await seen()).counter, "3 of 3", "Arrow Left wraps");
    await page.keyboard.press("Home");
    assert.deepEqual((await seen()).counter, "1 of 3");
    await page.keyboard.press("End");
    assert.deepEqual((await seen()).counter, "3 of 3");
    assert.equal(await page.locator('[data-element="lightbox"] [data-part="status"]').textContent(), `3 of 3: ${alts[2]}`);
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('[data-part="thumb"]')].indexOf(document.activeElement)), 2, "focus goes to the thumbnail of the picture shown last");
    assert.equal(await page.evaluate(() => scrollY), 20, "no scroll jump");

    await thumbs.nth(0).click();
    await page.locator('[data-part="next"]').click();
    assert.equal((await seen()).counter, "2 of 3");
    await page.locator('[data-part="previous"]').click();
    assert.equal((await seen()).counter, "1 of 3");
    await page.locator('[data-part="close"]').click();
    await settle(page);
    assert.equal(await dialog.evaluate((d) => d.open), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("lightbox: on a narrow tall view the words sit right under the picture, which keeps its proportions", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("lightbox", "grid"), { viewport: { width: 390, height: 844 } });
  try {
    await page.locator('[data-part="thumb"]').nth(1).click();
    await settle(page);
    const p = await page.locator('dialog [data-part="picture"]').boundingBox();
    const c = await page.locator('[data-part="viewer-caption"]').boundingBox();
    const gap = c.y - (p.y + p.height);
    assert.ok(gap >= 0 && gap <= 24, `the words follow the picture: ${JSON.stringify({ p, c })}`);
    assert.ok(Math.abs(p.width / p.height - 4 / 3) < 0.02, `the picture keeps 4:3: ${p.width}x${p.height}`);
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.width <= 390 && p.y + p.height <= 844, "the picture is inside the view");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("lightbox: the picture grows from its thumbnail and slides between pictures; under reduced motion it only fades; with no script each thumbnail links its picture", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("lightbox", "grid"), { reduced });
    try {
      await watchMotion(page, '[data-part="dialog"]');
      await page.locator('[data-part="thumb"]').first().click();
      const props = await motionSeen(page);
      await settle(page);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector('[data-element="lightbox"] dialog').open);
      await settle(page);
      await watchMotion(page, '[data-part="picture"]');
      await page.locator('[data-part="thumb"]').first().click();
      const grow = await motionSeen(page);
      assert.deepEqual(props.filter((p) => !["display", "overlay"].includes(p)), ["opacity"], "the viewer fades");
      if (reduced) assert.deepEqual(grow, ["opacity"], "the picture only fades");
      else assert.ok(grow.includes("translate") && grow.includes("scale"), `the picture grows from its thumbnail: ${grow.join()}`);
      await settle(page);
      await watchMotion(page, '[data-part="picture"]');
      await page.keyboard.press("ArrowRight");
      const swap = await motionSeen(page);
      if (reduced) assert.deepEqual(swap, ["opacity"], swap.join());
      else assert.ok(swap.includes("translate") && swap.includes("opacity"), swap.join());
      await settle(page);
      assert.equal(await page.locator('[data-part="picture"]').evaluate((i) => getComputedStyle(i).opacity), "1");
    } finally {
      await context.close();
    }
  }
  const { context, page } = await open(await pageFor("lightbox", "grid", { scripts: false }), { scripts: false });
  try {
    const pairs = await page.locator('[data-part="thumb"]').evaluateAll((all) => all.map((a) => a.getAttribute("href") === a.querySelector("img").getAttribute("src")));
    assert.deepEqual(pairs, [true, true, true]);
    assert.equal(await page.locator('[data-element="lightbox"] dialog').evaluate((d) => d.open), false);
  } finally {
    await context.close();
  }
});
