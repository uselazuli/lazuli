// The behavior of the navigation elements in a real browser: the mega menu of the navbar (the disclosure
// navigation pattern over a native popover), the mobile menu (a modal dialog that keeps focus inside), the skip link
// (out of sight until focused, then on screen) and back to top (scrolls and moves focus to its target). Each page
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
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-nav-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; extra markup can come before it (inside main) or after it.
async function pageFor(id, form, { before = "", extra = "" } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (before) html = html.replace('<main class="fixture-family">', `${before}\n<main class="fixture-family">`);
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, javaScriptEnabled = true, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

const focusedPart = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a?.getAttribute("data-part") ?? a?.textContent.trim() ?? null;
});

test("navbar simple: one link is the current page, every link is reachable with Tab, and nothing scrolls sideways at 390", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("navbar", "simple"), { width: 390 });
  try {
    const current = await page.locator('[data-element="navbar"] [aria-current="page"]');
    assert.equal(await current.count(), 1);
    assert.equal(await current.textContent(), "Repairs");
    assert.equal(await page.getByRole("navigation", { name: "Main" }).count(), 1);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    assert.ok(wide, "no sideways scroll at 390");
    // Tab from the top of the page walks the wordmark, every link and the action, in that order.
    const expected = await page.locator('[data-element="navbar"] a').evaluateAll((all) => all.map((a) => a.textContent.trim()));
    const walked = [];
    for (let i = 0; i < expected.length; i += 1) {
      await page.keyboard.press("Tab");
      walked.push(await page.evaluate(() => (document.activeElement.closest('[data-element="navbar"]') ? document.activeElement.textContent.trim() : null)));
    }
    assert.deepEqual(walked, expected);
    assert.equal(expected.length, 6, "wordmark, four links, action");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu: Enter opens the panel (aria-expanded true), Escape closes it and focus returns, Tab out closes it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("navbar", "mega-menu"));
  try {
    const trigger = page.locator('[data-element="navbar"] [data-part="trigger"]');
    const panel = page.locator('[data-element="navbar"] [data-part="panel"]');
    assert.equal(await page.locator('[data-element="navbar"]').getAttribute("data-lz-ready"), "");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.equal(await panel.isVisible(), false, "closed at rest");
    await trigger.focus();
    await page.keyboard.press("Enter");
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.ok(await panel.isVisible(), "open after Enter");
    assert.equal(await page.locator('[data-element="navbar"]').getAttribute("data-state"), "open");
    // The panel sits under the bar, not in the middle of the screen, once its entrance ends.
    await panel.evaluate((p) => Promise.allSettled(p.getAnimations().map((a) => a.finished)));
    const boxes = await page.evaluate(() => {
      const r = document.querySelector('[data-element="navbar"]').getBoundingClientRect();
      const p = document.querySelector('[data-element="navbar"] [data-part="panel"]').getBoundingClientRect();
      return { barBottom: r.bottom, panelTop: p.top, barLeft: r.left, panelLeft: p.left };
    });
    assert.ok(Math.abs(boxes.panelTop - boxes.barBottom) < 2, `panel top ${boxes.panelTop}, bar bottom ${boxes.barBottom}`);
    assert.ok(Math.abs(boxes.panelLeft - boxes.barLeft) < 2, `panel left ${boxes.panelLeft}, bar left ${boxes.barLeft}`);
    // Tab moves into the panel, onto its first link, and the current page inside is marked.
    await page.keyboard.press("Tab");
    assert.ok(await page.evaluate(() => document.activeElement.closest('[data-part="panel"]') !== null), "Tab enters the panel");
    assert.equal(await panel.locator('[aria-current="page"]').count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await panel.evaluate((p) => p.matches(":popover-open")), false, "Escape closes");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.equal(await focusedPart(page), "trigger", "focus returns to the button");
    // Open again, then Tab past the last link of the panel: it closes.
    await page.keyboard.press("Enter");
    const links = await panel.locator("a").count();
    for (let i = 0; i <= links; i += 1) await page.keyboard.press("Tab");
    assert.equal(await panel.evaluate((p) => p.matches(":popover-open")), false, "leaving with Tab closes");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu with JavaScript off: the button still opens the panel", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("navbar", "mega-menu"), { javaScriptEnabled: false });
  try {
    await page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    assert.ok(await page.locator('[data-element="navbar"] [data-part="panel"]').isVisible());
  } finally {
    await context.close();
  }
});

// The bar placed low in the view: a tall block above pushes it near the bottom edge.
const LOW = '<div style="block-size: 560px"></div>';
const panelBox = (page) => page.evaluate(() => {
  const bar = document.querySelector('[data-element="navbar"]').getBoundingClientRect();
  const p = document.querySelector('[data-element="navbar"] [data-part="panel"]').getBoundingClientRect();
  return { barTop: bar.top, barBottom: bar.bottom, top: p.top, bottom: p.bottom, height: innerHeight };
});

test("navbar mega-menu low in the view: the panel stays on screen (above the bar, or clamped under it)", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("navbar", "mega-menu", { before: LOW }));
  try {
    await page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    const panel = page.locator('[data-element="navbar"] [data-part="panel"]');
    await panel.evaluate((p) => Promise.allSettled(p.getAnimations().map((a) => a.finished)));
    const b = await panelBox(page);
    assert.ok(b.barBottom > b.height - 200, `bar low in the view: bottom ${b.barBottom} of ${b.height}`);
    assert.ok(b.top >= 0 && b.bottom <= b.height, `panel ${b.top} to ${b.bottom} inside 0 to ${b.height}`);
    assert.ok(Math.abs(b.bottom - b.barTop) < 2, `opens above the bar: panel bottom ${b.bottom}, bar top ${b.barTop}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu in the lower half of the view: a panel that fits under the bar stays under it", { skip: noBrowser }, async () => {
  // First the panel's height, open at the top of the page; then a spacer puts the bar where the panel fits under it
  // with a little to spare, while the room above is larger.
  const first = await open(await pageFor("navbar", "mega-menu"));
  let need;
  try {
    await first.page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    await first.page.locator('[data-element="navbar"] [data-part="panel"]').evaluate((p) => Promise.allSettled(p.getAnimations().map((a) => a.finished)));
    const b = await panelBox(first.page);
    need = { panel: b.bottom - b.top, bar: b.barBottom - b.barTop, top: b.barTop };
  } finally {
    await first.context.close();
  }
  const spacer = Math.round(800 - need.panel - need.bar - need.top - 16 - 40);
  const { context, page, errors } = await open(await pageFor("navbar", "mega-menu", { before: `<div style="block-size: ${spacer}px"></div>` }));
  try {
    await page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    await page.locator('[data-element="navbar"] [data-part="panel"]').evaluate((p) => Promise.allSettled(p.getAnimations().map((a) => a.finished)));
    const b = await panelBox(page);
    assert.ok(b.barTop > b.height - b.barBottom, `more room above (${b.barTop}) than below (${b.height - b.barBottom})`);
    assert.ok(Math.abs(b.top - b.barBottom) < 2, `under the bar: panel top ${b.top}, bar bottom ${b.barBottom}`);
    assert.ok(b.bottom <= b.height, `panel bottom ${b.bottom} inside ${b.height}`);
    assert.ok(Math.abs(b.bottom - b.top - need.panel) < 2, "the panel is not cut short");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu without anchor positioning: the script places the panel on screen, also low in the view", { skip: noBrowser }, async () => {
  const url = await pageFor("navbar", "mega-menu", { before: LOW, extra: TALL });
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
  // A browser with no anchor positioning: the support check says no and the anchored placement does not apply.
  await context.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...a) => (String(a[0]).startsWith("anchor-name") ? false : supports(...a));
    addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = '[data-part="panel"] { position-anchor: none !important; position-try-fallbacks: none !important; }';
      document.head.append(s);
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    await page.locator('[data-element="navbar"] [data-part="panel"]').evaluate((p) => Promise.allSettled(p.getAnimations().map((a) => a.finished)));
    let b = await panelBox(page);
    assert.ok(b.top >= 0 && b.bottom <= b.height, `panel ${b.top} to ${b.bottom} inside 0 to ${b.height}`);
    assert.ok(Math.abs(b.bottom - b.barTop) < 2, `opens above the bar: panel bottom ${b.bottom}, bar top ${b.barTop}`);
    // Scrolled so the bar is at the top, the panel goes back under it.
    await page.evaluate(() => scrollTo(0, document.querySelector('[data-element="navbar"]').offsetTop));
    await page.waitForFunction(() => {
      const bar = document.querySelector('[data-element="navbar"]').getBoundingClientRect();
      return Math.abs(document.querySelector('[data-element="navbar"] [data-part="panel"]').getBoundingClientRect().top - bar.bottom) < 2;
    });
    b = await panelBox(page);
    assert.ok(Math.abs(b.top - b.barBottom) < 2, `under the bar: panel top ${b.top}, bar bottom ${b.barBottom}`);
    assert.ok(b.bottom <= b.height, `panel bottom ${b.bottom} inside ${b.height}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu: a panel keeps its id, and only a repeated id is renamed", { skip: noBrowser }, async () => {
  const item = byId("navbar");
  let html = await barePage({ item, form: "mega-menu", look: await presetLook("Swiss"), theme: "light", rel: "./", scripts: await itemScripts([item]) });
  const bar = html.match(/<header data-element="navbar"[\s\S]*?<\/header>/)[0];
  html = html.replace(bar, `${bar}
${bar}`);
  const file = join(dir, "navbar-twice.html");
  await writeFile(file, html);
  const { context, page, errors } = await open(pathToFileURL(file).href);
  try {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-element="navbar"]')].map((n) => ({
      panel: n.querySelector('[data-part="panel"]').id,
      target: n.querySelector('[data-part="trigger"]').getAttribute("popovertarget"),
      controls: n.querySelector('[data-part="trigger"]').getAttribute("aria-controls"),
    })));
    assert.equal(ids.length, 2);
    assert.equal(ids[0].panel, "repairs-panel", "the first keeps its id");
    assert.notEqual(ids[1].panel, ids[0].panel, "the repeat is renamed");
    assert.deepEqual([ids[1].target, ids[1].controls], [ids[1].panel, ids[1].panel]);
    await page.locator('[data-element="navbar"] [data-part="trigger"]').nth(1).click();
    assert.ok(await page.locator('[data-element="navbar"] [data-part="panel"]').nth(1).isVisible(), "the second button opens its own panel");
    assert.equal(await page.locator('[data-element="navbar"] [data-part="panel"]').nth(0).isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("navbar mega-menu under reduced motion: the panel opens by a fade alone, the chevron does not turn", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("navbar", "mega-menu"), { reduced: true });
  try {
    await page.locator('[data-element="navbar"] [data-part="trigger"]').click();
    const s = await page.evaluate(() => {
      const panel = document.querySelector('[data-element="navbar"] [data-part="panel"]');
      const svg = document.querySelector('[data-element="navbar"] [data-part="trigger"] > svg');
      const anims = [...panel.getAnimations({ subtree: true }), ...svg.getAnimations()];
      return { open: panel.matches(":popover-open"), props: anims.map((a) => a.transitionProperty ?? a.animationName), translate: getComputedStyle(panel).translate };
    });
    assert.equal(s.open, true);
    assert.ok(s.props.length > 0, "a fade runs");
    assert.deepEqual(s.props.filter((p) => !["opacity", "display", "overlay"].includes(p)), [], s.props.join(", "));
    assert.equal(s.translate, "none");
  } finally {
    await context.close();
  }
});

// The bar over a picture, built on one look and theme, its parent filled with the words' own color (the worst
// picture under it).
async function onMedia(look, theme, width = 1280) {
  const item = byId("navbar");
  const html = await barePage({ item, form: "transparent", look: await presetLook(look), theme, rel: "./", scripts: await itemScripts([item]) });
  const file = join(dir, `navbar-media-${look}-${theme}-${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  const opened = await open(pathToFileURL(file).href, { width });
  await opened.page.evaluate(async () => {
    const bar = document.querySelector('[data-element="navbar"]');
    bar.setAttribute("data-on", "media");
    bar.parentElement.style.backgroundColor = getComputedStyle(bar).color;
    await Promise.allSettled(document.getAnimations().map((x) => x.finished));
  });
  return opened;
}

const LOOK_THEMES = [["Swiss", "light"], ["Swiss", "dark"], ["Studio", "light"], ["Studio", "dark"], ["Circuit", "light"], ["Circuit", "dark"]];

test("navbar transparent on media: every text keeps 4.5:1 over the scrim, at rest, current, hover and pressed, even on a patch of its own color", { skip: noBrowser }, async () => {
  for (const [look, theme] of LOOK_THEMES) {
    const { context, page } = await onMedia(look, theme);
    try {
      // One reading: the text color and its own ground, laid on the scrim over the field as the page lays them.
      const read = (selector) => page.evaluate(async (sel) => {
        await Promise.allSettled(document.getAnimations().map((x) => x.finished));
        const bar = document.querySelector('[data-element="navbar"]');
        const el = bar.querySelector(sel);
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const scrim = getComputedStyle(bar, "::before").backgroundImage.match(/color-mix\([^)]*\)\)|oklab\([^)]*\)|rgba?\([^)]*\)|color\([^)]*\)/)[0];
        const layer = (...colors) => {
          ctx.clearRect(0, 0, 1, 1);
          for (const c of colors) {
            ctx.fillStyle = c;
            ctx.fillRect(0, 0, 1, 1);
          }
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const field = getComputedStyle(bar.parentElement).backgroundColor;
        const ground = layer(field, scrim, getComputedStyle(el).backgroundColor);
        const text = layer(field, scrim, getComputedStyle(el).color);
        const lum = (c) => {
          const [R, G, B] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * R + 0.7152 * G + 0.0722 * B;
        };
        const [l1, l2] = [lum(ground), lum(text)].sort((x, y) => y - x);
        const r = el.getBoundingClientRect();
        return { ratio: (l1 + 0.05) / (l2 + 0.05), inBand: r.bottom <= bar.getBoundingClientRect().bottom + 0.5 };
      }, selector);
      const LINK = '[data-part="links"] a:not([aria-current])';
      const CURRENT = '[data-part="links"] a[aria-current="page"]';
      const BRAND = '[data-part="brand"]';
      const check = async (name, selector) => {
        const r = await read(selector);
        assert.ok(r.inBand, `${look} ${theme} ${name}: the words sit in the even part of the scrim`);
        assert.ok(r.ratio >= 4.5, `${look} ${theme} ${name}: ${r.ratio.toFixed(2)}:1`);
      };
      await check("wordmark", BRAND);
      await check("link", LINK);
      await check("current link", CURRENT);
      for (const [name, selector] of [["link", LINK], ["current link", CURRENT], ["wordmark", BRAND]]) {
        const box = await page.locator(`[data-element="navbar"] ${selector}`).first().boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await check(`${name} hover`, selector);
        await page.mouse.down();
        await check(`${name} pressed`, selector);
        await page.mouse.up();
        await page.mouse.move(0, 799);
        // Back to rest before the next one (the click followed the link's hash and moved nothing else).
        await page.evaluate(() => Promise.allSettled(document.getAnimations().map((x) => x.finished)));
      }
    } finally {
      await context.close();
    }
  }
});

test("navbar transparent on media: the scrim is the same across the bar, at x 100 and x 900, under the bar and in its fade", { skip: noBrowser }, async () => {
  for (const [look, theme] of [["Swiss", "light"], ["Studio", "dark"]]) {
    const { context, page } = await onMedia(look, theme, 1440);
    try {
      // The words would stand between the samples: hide them, keep the scrim.
      const rows = await page.evaluate(() => {
        const bar = document.querySelector('[data-element="navbar"]');
        for (const el of bar.children) el.style.visibility = "hidden";
        const r = bar.getBoundingClientRect();
        const space = parseFloat(getComputedStyle(bar, "::before").blockSize) - r.height;
        return [r.top + 2, r.top + r.height / 2, r.bottom + space * 0.2, r.bottom + space * 0.5, r.bottom + space * 0.8].map(Math.round);
      });
      const png = (await page.screenshot()).toString("base64");
      const px = await page.evaluate(async ({ data, rows }) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height);
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return rows.map((y) => [100, 900].map((x) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3)));
      }, { data: png, rows });
      px.forEach(([a, b], i) => {
        assert.ok(a.every((v, k) => Math.abs(v - b[k]) <= 2), `${look} ${theme} row ${rows[i]}: x 100 ${a} and x 900 ${b}`);
      });
      // The scrim does change from the even part to the fade (so the samples read the scrim, not an empty field).
      assert.ok(px[0][0].some((v, k) => Math.abs(v - px[4][0][k]) > 10), `even part ${px[0][0]} and fade ${px[4][0]} differ`);
    } finally {
      await context.close();
    }
  }
});

for (const form of ["sheet", "fullscreen"]) {
  test(`mobile-menu ${form}: clears the safe-area insets of a phone`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor("mobile-menu", form), { width: 390 });
    try {
      const cdp = await context.newCDPSession(page);
      const read = () => page.locator('[data-element="mobile-menu"] [data-part="panel"]').evaluate((d) => {
        const s = getComputedStyle(d);
        return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat);
      });
      await page.locator('[data-element="mobile-menu"] [data-part="open"]').click();
      const plain = await read();
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, right: 12, bottom: 34, left: 12 } });
      const inset = await read();
      const grow = inset.map((v, i) => Math.round(v - plain[i]));
      assert.deepEqual(grow, form === "sheet" ? [0, 12, 34, 12] : [47, 12, 34, 12]);
    } finally {
      await context.close();
    }
  });
}

for (const form of ["sheet", "fullscreen"]) {
  test(`mobile-menu ${form}: opens as a modal, focus stays inside on Tab and Shift+Tab, Escape closes and focus returns`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("mobile-menu", form, { extra: '<p><a href="#after">A link after the menu</a></p>' }), { width: 390 });
    try {
      const button = page.locator('[data-element="mobile-menu"] [data-part="open"]');
      const panel = page.locator('[data-element="mobile-menu"] [data-part="panel"]');
      assert.equal(await page.locator('[data-element="mobile-menu"]').getAttribute("data-lz-ready"), "");
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      await button.focus();
      await page.keyboard.press("Enter");
      assert.ok(await panel.isVisible(), "open");
      assert.equal(await panel.evaluate((d) => d.matches(":modal")), true, "a modal dialog");
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      assert.equal(await page.locator('[data-element="mobile-menu"]').getAttribute("data-state"), "open");
      const inside = () => page.evaluate(() => document.activeElement?.closest('[data-part="panel"]') !== null);
      assert.ok(await inside(), "focus moves into the menu");
      const stops = await panel.locator("a, button").count();
      for (let i = 0; i < stops * 2 + 1; i += 1) {
        await page.keyboard.press("Tab");
        assert.ok(await inside(), `Tab ${i + 1} stays inside`);
      }
      for (let i = 0; i < stops + 1; i += 1) {
        await page.keyboard.press("Shift+Tab");
        assert.ok(await inside(), `Shift+Tab ${i + 1} stays inside`);
      }
      assert.equal(await panel.locator('[aria-current="page"]').count(), 1);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector('[data-element="mobile-menu"] [data-part="panel"]').open);
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.equal(await page.locator('[data-element="mobile-menu"]').getAttribute("data-state"), "closed");
      assert.equal(await focusedPart(page), "open", "focus returns to the menu button");
      // The close button closes too.
      await page.keyboard.press("Enter");
      await page.locator('[data-element="mobile-menu"] [data-part="close"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-element="mobile-menu"] [data-part="panel"]').open);
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("mobile-menu with JavaScript off: the button still opens the menu as a modal", { skip: noBrowser }, async (t) => {
  const { context, page } = await open(await pageFor("mobile-menu", "sheet"), { javaScriptEnabled: false, width: 390 });
  try {
    if (!(await page.evaluate(() => "command" in HTMLButtonElement.prototype))) {
      t.skip("this browser has no invoker commands");
      return;
    }
    await page.locator('[data-element="mobile-menu"] [data-part="open"]').click();
    assert.ok(await page.locator('[data-element="mobile-menu"] [data-part="panel"]').evaluate((d) => d.matches(":modal")));
  } finally {
    await context.close();
  }
});

for (const form of ["sheet", "fullscreen"]) {
  test(`mobile-menu ${form} under reduced motion: it opens, and only opacity changes (nothing slides, the rows come together)`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor("mobile-menu", form), { reduced: true, width: 390 });
    try {
      await watchMotion(page, '[data-element="mobile-menu"] [data-part="panel"]', { subtree: true });
      await page.locator('[data-element="mobile-menu"] [data-part="open"]').click();
      const props = await motionSeen(page);
      const moved = await page.evaluate(() => {
        const panel = document.querySelector('[data-element="mobile-menu"] [data-part="panel"]');
        const rows = [...panel.querySelectorAll("nav a")].map((a) => getComputedStyle(a).translate);
        return { open: panel.open, translate: getComputedStyle(panel).translate, rows };
      });
      assert.equal(moved.open, true);
      assert.ok(props.length > 0, "a fade runs");
      assert.deepEqual(props.filter((p) => !["opacity", "display", "overlay"].includes(p)), [], props.join(", "));
      assert.equal(moved.translate, "none");
      assert.deepEqual([...new Set(moved.rows)], ["none"]);
    } finally {
      await context.close();
    }
  });
}

const SKIP_TARGET = '<section id="main-content" tabindex="-1" aria-label="Repairs"><p><a href="#brakes">Brake service</a></p></section>';

test("skip-link: out of sight at rest, on screen when Tab reaches it, and Enter sends the next Tab past it to the target", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("skip-link", "on-focus", { extra: SKIP_TARGET }));
  try {
    const link = page.locator('[data-element="skip-link"]');
    const inView = () => link.evaluate((a) => {
      const r = a.getBoundingClientRect();
      return r.bottom > 0 && r.top >= 0 && r.width > 24 && r.height >= 24;
    });
    assert.equal(await inView(), false, "out of sight at rest");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-element")), "skip-link");
    await page.waitForTimeout(400);
    assert.equal(await inView(), true, "on screen when focused");
    assert.equal(await link.getAttribute("href"), "#main-content");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    assert.equal(await focusedPart(page), "Brake service");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("skip-link under reduced motion: focused it shows by a fade alone", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("skip-link", "on-focus", { extra: SKIP_TARGET }), { reduced: true });
  try {
    await page.keyboard.press("Tab");
    const s = await page.locator('[data-element="skip-link"]').evaluate((a) => ({ props: getComputedStyle(a).transitionProperty, translate: getComputedStyle(a).translate }));
    assert.equal(s.props, "opacity");
    assert.equal(s.translate, "none");
  } finally {
    await context.close();
  }
});

const TOP = '<header id="page-top" tabindex="-1"><p>Northgate Bike Works</p></header>';
const TALL = '<div style="block-size: 3000px"></div>';

test("back-to-top: scrolls back to its target and moves focus there", { skip: noBrowser }, async () => {
  const url = await pageFor("back-to-top", "link", { before: TOP });
  const { context, page, errors } = await open(url);
  try {
    // The page under test points the link at the header above.
    await page.evaluate((tall) => {
      const link = document.querySelector('[data-element="back-to-top"]');
      link.setAttribute("href", "#page-top");
      link.insertAdjacentHTML("beforebegin", tall);
    }, TALL);
    assert.equal(await page.locator('[data-element="back-to-top"]').getAttribute("data-lz-ready"), "");
    await page.locator('[data-element="back-to-top"]').scrollIntoViewIfNeeded();
    assert.ok((await page.evaluate(() => scrollY)) > 1000);
    await page.locator('[data-element="back-to-top"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => Math.abs(document.getElementById("page-top").getBoundingClientRect().top) < 1, null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => document.activeElement.id), "page-top");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("back-to-top under reduced motion: the jump is instant, and focus still moves", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("back-to-top", "link", { before: TOP }), { reduced: true });
  try {
    await page.evaluate((tall) => {
      const link = document.querySelector('[data-element="back-to-top"]');
      link.setAttribute("href", "#page-top");
      link.insertAdjacentHTML("beforebegin", tall);
    }, TALL);
    await page.locator('[data-element="back-to-top"]').scrollIntoViewIfNeeded();
    const after = await page.evaluate(() => {
      document.querySelector('[data-element="back-to-top"]').click();
      return { top: Math.round(document.getElementById("page-top").getBoundingClientRect().top), focus: document.activeElement.id };
    });
    assert.deepEqual(after, { top: 0, focus: "page-top" });
  } finally {
    await context.close();
  }
});

test("back-to-top to #top with no element of that id: the page goes to the top and focus to its first stop", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("back-to-top", "link", { before: '<header><a href="#home">Northgate Bike Works</a></header>' }), { reduced: true });
  try {
    await page.evaluate((tall) => {
      const link = document.querySelector('[data-element="back-to-top"]');
      link.setAttribute("href", "#top");
      link.insertAdjacentHTML("beforebegin", tall);
    }, TALL);
    assert.equal(await page.evaluate(() => document.getElementById("top")), null);
    await page.locator('[data-element="back-to-top"]').focus();
    assert.ok((await page.evaluate(() => scrollY)) > 1000);
    await page.keyboard.press("Enter");
    const first = await page.evaluate(() => [...document.querySelectorAll("a[href], button")].find((el) => el.checkVisibility()).textContent.trim());
    assert.deepEqual(await page.evaluate(() => ({ y: scrollY, focus: document.activeElement.textContent.trim(), hash: location.hash })), { y: 0, focus: first, hash: "#top" });
    assert.equal(first, "Northgate Bike Works");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
