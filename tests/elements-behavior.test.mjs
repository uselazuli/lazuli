// The behavior of the scripted elements, in a real browser: the keyboard path of each WAI-ARIA pattern (exact keys
// and the aria-* they leave), and what each does under reduced motion. Each page holds the element alone in the
// Swiss look on the synthetic Brand, with the classic runtime and the element script, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { BRAND_DIR, barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { resolveTheme, tokensCss } from "../src/commands/add.mjs";
import { kitLook } from "../src/look/load.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { ELEMENT_FIXTURE_DIR } from "../scripts/build-element-fixtures.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-"));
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

async function open(url, { reduced = false } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const focused = (page) => page.evaluate(() => document.activeElement?.textContent.trim() ?? null);

test("toggle-button: Space and Enter flip aria-pressed, a disabled one stays, the label never changes", { skip: noBrowser }, async () => {
  const url = await pageFor("toggle-button", "check", {
    extra: '<button type="button" id="off" data-element="toggle-button" data-form="check" data-size="m" aria-pressed="false" disabled><span data-part="label">Off for now</span></button>',
  });
  const { context, page, errors } = await open(url);
  try {
    const el = page.locator('[data-element="toggle-button"]').first();
    await el.focus();
    assert.equal(await el.getAttribute("aria-pressed"), "false");
    await page.keyboard.press("Space");
    assert.equal(await el.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Enter");
    assert.equal(await el.getAttribute("aria-pressed"), "false");
    await el.click();
    assert.equal(await el.getAttribute("aria-pressed"), "true");
    assert.equal(await el.textContent(), "Text me when ready");
    await page.evaluate(() => document.getElementById("off").click());
    assert.equal(await page.locator("#off").getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toggle-button under reduced motion: the check is drawn at once, nothing transitions", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("toggle-button", "check"), { reduced: true });
  try {
    const el = page.locator('[data-element="toggle-button"]');
    await el.focus();
    await page.keyboard.press("Space");
    const seen = await page.evaluate(() => {
      const el = document.querySelector('[data-element="toggle-button"]');
      const svg = el.querySelector("svg");
      return { pressed: el.getAttribute("aria-pressed"), offset: getComputedStyle(svg).strokeDashoffset, running: el.getAnimations({ subtree: true }).length };
    });
    assert.deepEqual(seen, { pressed: "true", offset: "0px", running: 0 });
  } finally {
    await context.close();
  }
});

test("button-group split: the menu button keys (Enter, Arrow Down, Arrow Up) and the menu keys (arrows wrap, Home, End, Escape, Tab)", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("button-group", "split"));
  try {
    const toggle = page.locator('[data-part="toggle"]');
    const expanded = () => toggle.getAttribute("aria-expanded");
    const isOpen = () => page.evaluate(() => document.querySelector('[data-part="menu"]').matches(":popover-open"));
    assert.equal(await toggle.getAttribute("aria-haspopup"), "menu");
    assert.equal(await expanded(), "false");

    await toggle.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await expanded(), "true");
    assert.equal(await isOpen(), true);
    assert.equal(await focused(page), "Book a tune-up");
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Book a wheel true");
    await page.keyboard.press("End");
    assert.equal(await focused(page), "Ask for a quote first");
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Book a tune-up", "Arrow Down wraps to the first item");
    await page.keyboard.press("ArrowUp");
    assert.equal(await focused(page), "Ask for a quote first", "Arrow Up wraps to the last item");
    await page.keyboard.press("Home");
    assert.equal(await focused(page), "Book a tune-up");
    await page.keyboard.press("Escape");
    assert.equal(await expanded(), "false");
    assert.equal(await isOpen(), false);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "toggle");

    await page.keyboard.press("Enter");
    assert.equal(await expanded(), "true");
    assert.equal(await focused(page), "Book a tune-up");
    await page.keyboard.press("Escape");

    await page.keyboard.press("ArrowUp");
    assert.equal(await focused(page), "Ask for a quote first");
    await page.keyboard.press("Tab");
    assert.equal(await expanded(), "false", "leaving the menu with Tab closes it");

    await toggle.focus();
    await page.keyboard.press("Space");
    assert.equal(await expanded(), "true");
    await page.keyboard.press("Enter");
    assert.equal(await expanded(), "false", "choosing an item closes the menu");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "toggle");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("button-group split: the menu items sit out of the Tab order, and Tab from the first item leaves the menu", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("button-group", "split"));
  try {
    const toggle = page.locator('[data-part="toggle"]');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.tabIndex)), [-1, -1, -1]);
    await toggle.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await focused(page), "Book a tune-up");
    await page.keyboard.press("Tab");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false", "Tab from the first item closes the menu");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role") === "menuitem"), false, "focus left the items");
    await toggle.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false", "Shift+Tab closes it too");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-part")), "main", "Shift+Tab goes on from the menu button to the stop before it");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("button-group split: two on one page get their own menus", { skip: noBrowser }, async () => {
  const item = byId("button-group");
  const look = await presetLook("Swiss");
  let html = await barePage({ item, form: "split", look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  const second = html.match(/<div role="group"[\s\S]*?<\/div><\/div>/)[0];
  html = html.replace("\n</main>", `\n${second}\n</main>`);
  const file = join(dir, "two-splits.html");
  await writeFile(file, html);
  const { context, page } = await open(pathToFileURL(file).href);
  try {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-part="toggle"]')].map((t) => [t.getAttribute("popovertarget"), t.getAttribute("aria-controls")]));
    assert.equal(ids.length, 2);
    assert.notEqual(ids[0][0], ids[1][0]);
    for (const [target, controls] of ids) assert.equal(target, controls);
    await page.locator('[data-part="toggle"]').nth(1).click();
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-part="toggle"]')].map((t) => t.getAttribute("aria-expanded"))), ["false", "true"]);
  } finally {
    await context.close();
  }
});

test("button-group split under reduced motion: the menu opens with no transition", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("button-group", "split"), { reduced: true });
  try {
    await page.locator('[data-part="toggle"]').focus();
    await page.keyboard.press("ArrowDown");
    const seen = await page.evaluate(() => {
      const menu = document.querySelector('[data-part="menu"]');
      return { open: menu.matches(":popover-open"), opacity: getComputedStyle(menu).opacity, running: document.getAnimations().length };
    });
    assert.deepEqual(seen, { open: true, opacity: "1", running: 0 });
  } finally {
    await context.close();
  }
});

test("button glow-edge: the pointer lights the edge where it is, and under reduced motion the light stays put", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("button", "glow-edge"), { reduced });
    try {
      const el = page.locator('[data-element="button"]');
      const box = await el.boundingBox();
      await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5, { steps: 4 });
      await page.waitForTimeout(100);
      const px = await el.evaluate((b) => b.style.getPropertyValue("--lz-px"));
      if (reduced) assert.equal(px, "");
      else assert.ok(Math.abs(parseFloat(px) - 0.75) < 0.05, `--lz-px is ${px}`);
    } finally {
      await context.close();
    }
  }
});

test("button loading: aria-busy with aria-disabled keeps the width and the name, cannot be pressed, and its mark is three still dots under reduced motion and the still look", { skip: noBrowser }, async () => {
  for (const mode of ["full", "reduced", "still"]) {
    const { context, page } = await open(await pageFor("button", "solid"), { reduced: mode === "reduced" });
    try {
      const seen = await page.evaluate((still) => {
        if (still) document.documentElement.setAttribute("data-lz-motion", "still");
        const b = document.querySelector('[data-element="button"]');
        const before = b.getBoundingClientRect().width;
        let pressed = 0;
        b.addEventListener("click", () => pressed++);
        b.setAttribute("aria-busy", "true");
        b.setAttribute("aria-disabled", "true");
        b.click();
        const busy = b.querySelector('[data-part="busy"]');
        const style = getComputedStyle(busy);
        return {
          same: Math.abs(b.getBoundingClientRect().width - before) < 0.5,
          label: getComputedStyle(b.querySelector('[data-part="label"]')).opacity,
          busy: busy.checkVisibility(),
          pressed,
          turning: busy.getAnimations().length > 0,
          dots: style.borderTopWidth === "0px" && style.backgroundImage.startsWith("radial-gradient"),
        };
      }, mode === "still");
      const still = mode !== "full";
      assert.deepEqual(seen, { same: true, label: "0", busy: true, pressed: 0, turning: !still, dots: still }, mode);
      assert.equal(await page.getByRole("button", { name: "Book a service", exact: true }).count(), 1, `${mode}: the busy button keeps its accessible name`);
    } finally {
      await context.close();
    }
  }
});

test("icon-button: the tip shows on keyboard focus and on hover, stays while the pointer is on it, and Escape hides it without moving focus or pointer", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("icon-button", "soft"));
  try {
    const el = page.locator('[data-element="icon-button"]');
    const tip = () => el.evaluate((b) => getComputedStyle(b, "::after").opacity);
    const settled = async (want) => {
      for (let i = 0; i < 20 && (await tip()) !== want; i++) await page.waitForTimeout(50);
      return tip();
    };
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-element")), "icon-button");
    assert.equal(await settled("1"), "1");
    await page.keyboard.press("Escape");
    assert.equal(await settled("0"), "0");
    assert.equal(await el.getAttribute("data-tip"), "hidden");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-element")), "icon-button", "focus stays");
    await el.blur();
    assert.equal(await el.getAttribute("data-tip"), null, "moving focus away resets the tip");

    const box = await el.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await settled("1"), "1");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 2, { steps: 3 });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 14, { steps: 3 });
    assert.equal(await settled("1"), "1", "the tip is hoverable across the gap");
    await page.keyboard.press("Escape");
    assert.equal(await settled("0"), "0");
    await page.mouse.move(0, 0);
    assert.equal(await el.getAttribute("data-tip"), null, "leaving resets the tip");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await settled("1"), "1", "the next hover shows it again");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("icon-button: while the hover waits to show the tip, the unseen tip takes no pointer", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("icon-button", "soft"));
  try {
    const el = page.locator('[data-element="icon-button"]');
    const box = await el.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const seen = await el.evaluate((b) => {
      const s = getComputedStyle(b, "::after");
      return { opacity: s.opacity, takes: s.visibility === "visible" && s.pointerEvents !== "none" };
    });
    assert.equal(seen.opacity, "0", "read inside the wait");
    assert.equal(seen.takes, false, "the unseen tip does not catch the pointer");
  } finally {
    await context.close();
  }
});

test("icon-button under reduced motion: the tip shows at once on focus, with no transition", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("icon-button", "soft"), { reduced: true });
  try {
    await page.keyboard.press("Tab");
    const seen = await page.evaluate(() => {
      const b = document.querySelector('[data-element="icon-button"]');
      return { opacity: getComputedStyle(b, "::after").opacity, running: document.getAnimations().length };
    });
    assert.deepEqual(seen, { opacity: "1", running: 0 });
  } finally {
    await context.close();
  }
});

// The plate of a segmented control sits under the option at index i (0-based): its center within a pixel of it.
async function plateUnder(page, i) {
  return page.evaluate((i) => {
    const root = document.querySelector('[data-element="segmented"]');
    const plate = root.querySelector('[data-part="thumb"]').getBoundingClientRect();
    const option = root.querySelectorAll("label")[i].getBoundingClientRect();
    return Math.abs(plate.left + plate.width / 2 - (option.left + option.width / 2)) < 1;
  }, i);
}
// A view transition starts a frame or more after the change (later on a slow machine), so wait until some animation
// shows up, for up to ten frames, before collecting the animations.
const settle = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise(requestAnimationFrame);
      if (i >= 2 && document.getAnimations().length > 0) break;
    }
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
  });
const checkedOption = (page) => page.evaluate(() => [...document.querySelectorAll('[data-element="segmented"] input')].findIndex((r) => r.checked));

test("segmented: Tab reaches the chosen option, the arrows choose (and wrap), the plate slides under the choice", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("segmented", "track"));
  try {
    assert.equal(await page.getByRole("group", { name: "Service", exact: true }).count(), 1, "the fieldset is named by its legend");
    assert.equal(await checkedOption(page), 0);
    assert.equal(await plateUnder(page, 0), true);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.type), "radio");
    await page.keyboard.press("ArrowRight");
    assert.equal(await checkedOption(page), 1);
    await settle(page);
    assert.equal(await plateUnder(page, 1), true, "the plate follows Arrow Right");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    assert.equal(await checkedOption(page), 0, "Arrow Right wraps to the first option");
    await settle(page);
    assert.equal(await plateUnder(page, 0), true);
    await page.keyboard.press("ArrowLeft");
    assert.equal(await checkedOption(page), 2, "Arrow Left wraps to the last option");
    await page.locator('[data-element="segmented"] label').nth(1).click();
    assert.equal(await checkedOption(page), 1);
    await settle(page);
    assert.equal(await plateUnder(page, 1), true, "the plate follows a click");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("segmented under reduced motion: the plate is under the choice at once, and only opacity changes", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("segmented", "track"), { reduced: true });
  try {
    await watchMotion(page, '[data-element="segmented"]', { subtree: true });
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    assert.deepEqual(await motionSeen(page), ["opacity"], "the move ran as a fade, nothing travels");
    assert.equal(await plateUnder(page, 1), true);
  } finally {
    await context.close();
  }
});

test("segmented with no script: the plate sits under the checked option by CSS alone", { skip: noBrowser }, async () => {
  const item = byId("segmented");
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form: "track", look, theme: "light", rel: "./", scripts: [] });
  let n = 0;
  const third = html.replace(/<input type="radio"([^>]*?)( checked)?>/g, (m, attrs) => `<input type="radio"${attrs}${++n === 3 ? " checked" : ""}>`);
  const file = join(dir, "segmented-no-script.html");
  await writeFile(file, third);
  const { context, page } = await open(pathToFileURL(file).href);
  try {
    assert.equal(await checkedOption(page), 2);
    assert.equal(await plateUnder(page, 2), true);
  } finally {
    await context.close();
  }
});

// The paper copy of a segmented control: which cells show, whether it is mid-slide, and its clip.
const paperState = (page) =>
  page.evaluate(() => {
    const paper = document.querySelector('[data-element="segmented"] [data-part="paper"]');
    return {
      on: [...paper.children].map((c) => c.hasAttribute("data-on")),
      moving: paper.hasAttribute("data-moving"),
      aria: paper.getAttribute("aria-hidden"),
      inert: paper.inert,
      text: [...paper.children].map((c) => c.textContent),
    };
  });

test("segmented: the text on the plate is a paper copy that follows the plate on the plate's own clock", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("segmented", "track"));
  try {
    assert.deepEqual(await paperState(page), { on: [true, false, false], moving: false, aria: "true", inert: true, text: ["Tune-up", "Full service", "Rebuild"] });
    // The labels keep their ink: the chosen one reads the same color as the others.
    const inks = await page.evaluate(() => [...document.querySelectorAll('[data-element="segmented"] label')].map((l) => getComputedStyle(l).color));
    assert.equal(new Set(inks).size, 1, inks.join(" "));
    await page.locator('[data-element="segmented"] label').nth(2).click();
    // Mid-slide: every copy cell shows, clipped by an animation timed like the plate's.
    const mid = await page.evaluate(async () => {
      const paper = document.querySelector('[data-element="segmented"] [data-part="paper"]');
      for (let i = 0; i < 30 && !paper.getAnimations().length; i++) await new Promise(requestAnimationFrame);
      const wipe = paper.getAnimations()[0];
      const thumb = document.querySelector('[data-element="segmented"] [data-part="thumb"]');
      const name = thumb.style.viewTransitionName;
      const plate = name ? document.getAnimations().find((a) => a.effect.pseudoElement === `::view-transition-group(${name})`) : thumb.getAnimations()[0];
      return {
        moving: paper.hasAttribute("data-moving"),
        clips: wipe ? Object.keys(wipe.effect.getKeyframes()[0]).includes("clipPath") : false,
        same: wipe && plate ? wipe.effect.getTiming().duration === plate.effect.getTiming().duration && wipe.effect.getTiming().easing === plate.effect.getTiming().easing : false,
      };
    });
    assert.deepEqual(mid, { moving: true, clips: true, same: true });
    await settle(page);
    await page.waitForTimeout(50);
    const after = await paperState(page);
    assert.deepEqual([after.on, after.moving], [[false, false, true], false], "at rest only the chosen cell shows");
    assert.equal(await plateUnder(page, 2), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("the actions family page with no motion runtime: segmented still moves its plate, a hold still confirms", { skip: noBrowser }, async () => {
  const family = await readFile(join(ELEMENT_FIXTURE_DIR, "actions.html"), "utf8");
  const bare = family.replace(/<script>\n(?:(?!<\/script>)[^])*?window\.lazuliMotion = Object\.freeze(?:(?!<\/script>)[^])*<\/script>\n?/, "");
  assert.notEqual(bare, family, "the runtime script was taken out");
  assert.ok(!bare.includes("window.lazuliMotion = Object.freeze"));
  const file = join(dir, "actions-no-runtime.html");
  await writeFile(file, bare);
  const { context, page, errors } = await open(pathToFileURL(file).href);
  try {
    assert.equal(await page.evaluate(() => typeof window.lazuliMotion), "undefined");
    await page.locator('[data-element="segmented"] label').nth(1).click();
    assert.equal(await checkedOption(page), 1);
    assert.equal(await plateUnder(page, 1), true, "the plate moved under the choice at once");
    assert.deepEqual((await paperState(page)).on, [false, true, false], "the chosen text shows in paper on the plate");
    await page.evaluate(() => {
      window.confirmed = 0;
      document.querySelector('[data-element="hold-button"]').addEventListener("hold-confirm", () => window.confirmed++);
    });
    await page.locator('[data-element="hold-button"] button').focus();
    await page.keyboard.down("Enter");
    await page.waitForTimeout(1300);
    await page.keyboard.up("Enter");
    assert.equal(await page.evaluate(() => document.querySelector('[data-element="hold-button"]').getAttribute("data-state")), "done");
    assert.equal(await page.evaluate(() => window.confirmed), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// The hold button: the root fires hold-confirm once a hold is complete. The test counts it.
const holdPage = async (opts) => {
  const r = await open(await pageFor("hold-button", "ring"), opts);
  await r.page.evaluate(() => {
    window.confirmed = 0;
    document.querySelector('[data-element="hold-button"]').addEventListener("hold-confirm", () => window.confirmed++);
  });
  return r;
};
const holdState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="hold-button"]');
    const button = root.querySelector("button");
    return { state: root.getAttribute("data-state"), disabled: button.getAttribute("aria-disabled"), confirmed: window.confirmed, hint: document.getElementById(button.getAttribute("aria-describedby"))?.textContent };
  });
const idleHold = { state: "idle", disabled: null, confirmed: 0, hint: "Hold for a second to confirm" };

test("hold-button: the button points at the hint, Space or Enter held confirms, an early release cancels", { skip: noBrowser }, async () => {
  const { context, page, errors } = await holdPage();
  try {
    const button = page.locator('[data-element="hold-button"] button');
    assert.equal(await button.getAttribute("aria-describedby"), "cancel-booking-hint");
    assert.deepEqual(await holdState(page), idleHold);
    await button.focus();
    await page.keyboard.down("Space");
    await page.waitForTimeout(250);
    assert.equal((await holdState(page)).state, "holding");
    await page.keyboard.up("Space");
    assert.deepEqual(await holdState(page), idleHold, "an early release of Space cancels");

    await page.keyboard.down("Enter");
    await page.waitForTimeout(250);
    await page.keyboard.up("Enter");
    assert.deepEqual(await holdState(page), idleHold, "an early release of Enter cancels");

    const box = await button.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(250);
    assert.equal((await holdState(page)).state, "holding");
    await page.mouse.up();
    assert.deepEqual(await holdState(page), idleHold, "an early release of the pointer cancels");
    await page.evaluate(() => document.querySelector('[data-element="hold-button"] button').click());
    assert.equal((await holdState(page)).confirmed, 0, "a plain click never confirms");

    await button.focus();
    await page.keyboard.down("Enter");
    await page.waitForTimeout(1300);
    assert.deepEqual(await holdState(page), { state: "done", disabled: "true", confirmed: 1, hint: "Booking cancelled" });
    await page.keyboard.up("Enter");
    await page.keyboard.down("Space");
    await page.waitForTimeout(1300);
    await page.keyboard.up("Space");
    assert.equal((await holdState(page)).confirmed, 1, "a done button does not confirm again");
    assert.equal(await page.getByRole("button", { name: "Cancel my booking", exact: true }).count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("hold-button under reduced motion and the still look: the ring fills in quarter steps, never a sweep", { skip: noBrowser }, async () => {
  for (const mode of ["reduced", "still"]) {
    const { context, page } = await holdPage({ reduced: mode === "reduced" });
    try {
      if (mode === "still") await page.evaluate(() => document.documentElement.setAttribute("data-lz-motion", "still"));
      await page.locator('[data-element="hold-button"] button').focus();
      await page.keyboard.down("Space");
      const seen = new Set();
      for (let i = 0; i < 16; i++) {
        seen.add(await page.evaluate(() => document.querySelector('[data-element="hold-button"]').style.getPropertyValue("--hold-p")));
        await page.waitForTimeout(50);
      }
      await page.keyboard.up("Space");
      const values = [...seen].map(Number);
      assert.ok(values.every((v) => [0, 0.25, 0.5, 0.75, 1].includes(v)), `${mode}: ${[...seen]}`);
      assert.ok(values.some((v) => v > 0), `${mode}: the ring shows progress`);
    } finally {
      await context.close();
    }
  }
});

test("copy-button: a click or Enter copies the value, the live region says so, the button keeps its name", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("copy-button", "value"));
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const root = page.locator('[data-element="copy-button"]');
    const status = root.locator('[role="status"]');
    assert.equal(await status.textContent(), "");
    const button = page.getByRole("button", { name: "Copy code", exact: true });
    await button.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "BK-4821-QT");
    assert.equal(await status.textContent(), "Booking code copied");
    assert.equal(await root.getAttribute("data-state"), "copied");
    assert.equal(await page.getByRole("button", { name: "Copy code", exact: true }).count(), 1, "the copied button keeps its name");
    await page.evaluate(() => navigator.clipboard.writeText("something else"));
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "BK-4821-QT");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("copy-button: when the clipboard refuses, the value is selected and the live region says how to copy it", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("copy-button", "value"));
  try {
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("refused")) } });
      document.execCommand = () => false;
    });
    await page.getByRole("button", { name: "Copy code", exact: true }).click();
    await page.waitForTimeout(50);
    const root = page.locator('[data-element="copy-button"]');
    assert.equal(await root.locator('[role="status"]').textContent(), "Could not copy. The code is selected, so press Ctrl+C or Cmd+C.");
    assert.equal(await page.evaluate(() => String(getSelection())), "BK-4821-QT");
    assert.equal(await root.getAttribute("data-state"), "failed");
  } finally {
    await context.close();
  }
});

test("copy-button under reduced motion: the labels swap with no transition", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("copy-button", "value"), { reduced: true });
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy code", exact: true }).click();
    // The state changes when the clipboard write settles, which takes longer than 20 ms on a busy runner.
    await page.waitForFunction(() => document.querySelector('[data-element="copy-button"]').getAttribute("data-state") !== "idle");
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="copy-button"]');
      return { state: root.getAttribute("data-state"), running: document.getAnimations().length, done: getComputedStyle(root.querySelector('[data-part="done"]')).opacity };
    });
    assert.deepEqual(seen, { state: "copied", running: 0, done: "1" });
  } finally {
    await context.close();
  }
});

test("copy-button at 390 in every size: the button's label keeps one line (the button moves under the value first)", { skip: noBrowser }, async () => {
  for (const size of ["s", "m", "l"]) {
    const url = await pageFor("copy-button", "value");
    const context = await (await sharedBrowser()).newContext({ viewport: { width: 390, height: 844 } });
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "load" });
      const lines = await page.evaluate((size) => {
        const root = document.querySelector('[data-element="copy-button"]');
        root.setAttribute("data-size", size);
        const label = root.querySelector('[data-part="label"]');
        return Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight));
      }, size);
      assert.equal(lines, 1, `size ${size}`);
    } finally {
      await context.close();
    }
  }
});

// The cut shape where corner-shape is missing: the page takes the fallback branch, on Swiss with the cut shape.
async function cutFallbackPage(id, form) {
  const item = byId(id);
  const data = kitLook();
  const md = await readLazuliMd(BRAND_DIR);
  const problems = [];
  const theme = resolveTheme(md.brand, undefined, problems);
  const axes = { ...data.presets.Swiss, shape: "cut" };
  const look = { name: "Swiss", axes, css: tokensCss(resolveLook({ axes, preset: "Swiss" }, { brand: md.brand, theme, problems })) };
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  html = html.replaceAll("@supports not (corner-shape: bevel)", "@supports (display: block)").replace(/corner-shape:[^;]*;/g, "");
  const file = join(dir, `${id}--${form}--cut-fallback.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

test("marker highlight on the cut look with no corner-shape (none at all in the page): the ends are squared, never clipped through the letters", { skip: noBrowser }, async () => {
  const { context, page } = await open(await cutFallbackPage("marker", "highlight"));
  try {
    const s = await page.evaluate(() => {
      const c = getComputedStyle(document.querySelector('[data-element="marker"]'));
      return { radius: c.borderTopLeftRadius, clip: c.clipPath, corner: CSS.supports("corner-shape", "bevel") && document.styleSheets.length > 0 && [...document.querySelectorAll("style")].some((st) => st.textContent.includes("corner-shape:")) };
    });
    assert.equal(s.corner, false, "the page carries no corner-shape at all");
    assert.equal(s.radius, "0px");
    assert.equal(s.clip, "none");
  } finally {
    await context.close();
  }
});

test("fab on the cut look with no corner-shape: the corners are clipped and the edge line is drawn inside the clip", { skip: noBrowser }, async () => {
  const { context, page } = await open(await cutFallbackPage("fab", "extended"));
  try {
    const s = await page.evaluate(() => {
      const c = getComputedStyle(document.querySelector('[data-element="fab"]'));
      return { clip: c.clipPath, style: c.outlineStyle, width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset) };
    });
    assert.match(s.clip, /^polygon/);
    assert.equal(s.style, "solid");
    assert.ok(s.offset + s.width <= 0, `the line (${s.width} px at offset ${s.offset} px) lies inside the box`);
  } finally {
    await context.close();
  }
});

// The inputs family (C3). Each field wears a field-message; the message script sets the invalid state.
const fieldState = (page, id) =>
  page.evaluate((id) => {
    const root = document.querySelector(`[data-element="${id}"]`);
    const input = root.querySelector('[data-part="input"]');
    const msg = root.querySelector('[data-element="field-message"]');
    return { invalid: input.getAttribute("aria-invalid"), state: msg.getAttribute("data-state"), text: msg.querySelector('[data-part="text"]').textContent.trim() };
  }, id);

test("text-field with field-message: a wrong email marks the field invalid on blur, says the fix, and clears as it is fixed", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("text-field", "above"));
  try {
    const input = page.getByLabel("Email");
    const help = (await fieldState(page, "text-field")).text;
    assert.deepEqual(await fieldState(page, "text-field"), { invalid: null, state: "help", text: help });
    await input.fill("anna");
    assert.equal((await fieldState(page, "text-field")).state, "help", "no error while the person is still typing");
    await page.keyboard.press("Tab");
    assert.deepEqual(await fieldState(page, "text-field"), { invalid: "true", state: "invalid", text: "Enter an email address like name@example.com, so we can send the booking confirmation." });
    const tied = await page.evaluate(() => {
      const input = document.querySelector('[data-element="text-field"] input');
      return input.getAttribute("aria-describedby").split(" ").includes(document.querySelector('[data-element="field-message"]').id);
    });
    assert.equal(tied, true, "the message is tied to the input");
    await input.fill("anna@example.com");
    assert.deepEqual(await fieldState(page, "text-field"), { invalid: null, state: "help", text: help });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("text-field with field-message: valid again shows data-help when the message carries one, else its own first help", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("text-field", "above"));
  try {
    const input = page.getByLabel("Email");
    const help = (await fieldState(page, "text-field")).text;
    await input.fill("anna");
    await page.keyboard.press("Tab");
    await input.fill("anna@example.com");
    assert.equal((await fieldState(page, "text-field")).text, help, "no data-help: the help it was written with");
    await page.locator('[data-element="field-message"]').evaluate((m) => (m.dataset.help = "We only use it for the booking."));
    await input.fill("anna");
    await page.keyboard.press("Tab");
    await input.fill("anna@example.com");
    assert.equal((await fieldState(page, "text-field")).text, "We only use it for the booking.", "data-help: the help a script set");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("text-field floating: the label rests in the box when empty and sits above, still readable, once there is a value", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("text-field", "floating"), { reduced: true });
  try {
    const label = page.locator('[data-element="text-field"] [data-part="label"]');
    const box = () => label.evaluate((el) => { const r = el.getBoundingClientRect(); return { h: r.height, y: r.top }; });
    const rest = await box();
    await page.getByLabel("Email").fill("anna@example.com");
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    const up = await box();
    assert.ok(up.y < rest.y, "the label moved up");
    assert.ok(up.h < rest.h && up.h > rest.h * 0.6, "the label got smaller but stays readable");
    assert.equal(await label.evaluate((el) => getComputedStyle(el).opacity), "1");
  } finally {
    await context.close();
  }
});

test("textarea counter: the count follows the text, turns near and full by the limit, and the status speaks only at the steps", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("textarea", "counter"));
  try {
    const counter = page.locator('[data-element="textarea"] [data-part="counter"]');
    const status = page.locator('[data-element="textarea"] [data-part="count-status"]');
    assert.equal((await counter.textContent()).trim(), "0 of 280");
    const area = page.getByLabel("Notes for the mechanic");
    await area.fill("x".repeat(100));
    assert.equal((await counter.textContent()).trim(), "100 of 280");
    assert.equal(await counter.getAttribute("data-state"), "idle");
    assert.equal(await status.textContent(), "");
    await area.fill("x".repeat(262));
    assert.equal(await counter.getAttribute("data-state"), "near");
    assert.equal(await status.textContent(), "18 characters left");
    await area.fill("x".repeat(263));
    assert.equal(await status.textContent(), "18 characters left", "no new word between the steps");
    await area.fill("x".repeat(280));
    assert.equal(await counter.getAttribute("data-state"), "full");
    assert.equal(await status.textContent(), "0 characters left");
    assert.equal(await area.evaluate((el) => el.maxLength), 280);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("textarea grows: the box grows with the text", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("textarea", "grows"));
  try {
    const area = page.getByLabel("Notes for the mechanic");
    const before = await area.evaluate((el) => el.getBoundingClientRect().height);
    await area.fill("The back brake squeaks.\nIt started last week.\nWorse when wet.\nAlso the chain slips.\nOn the big gear.");
    const after = await area.evaluate((el) => el.getBoundingClientRect().height);
    assert.ok(after > before, `grew from ${before} to ${after}`);
  } finally {
    await context.close();
  }
});

test("search-field: the slash key moves focus to the search and selects its text, but not while typing in another field", { skip: noBrowser }, async () => {
  const extra = '<p><label>Other <input id="other-input"></label></p>';
  const { context, page, errors } = await open(await pageFor("search-field", "shortcut", { extra }));
  try {
    const search = page.getByLabel("Search parts and repairs");
    await search.fill("brake pads");
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("/");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-part")), "input");
    assert.equal(await page.evaluate(() => { const a = document.activeElement; return a.value.slice(a.selectionStart, a.selectionEnd); }), "brake pads");
    assert.equal(await search.inputValue(), "brake pads", "the slash was not typed");
    await page.locator("#other-input").focus();
    await page.keyboard.press("/");
    assert.equal(await page.locator("#other-input").inputValue(), "/");
    assert.equal(await page.evaluate(() => document.activeElement.id), "other-input");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("password-field: the reveal key shows and hides the password with aria-pressed, keeps its name and focus", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("password-field", "reveal"));
  try {
    const input = page.getByLabel("Password", { exact: true });
    const reveal = page.getByRole("button", { name: "Show password" });
    assert.equal(await input.getAttribute("type"), "password");
    assert.equal(await reveal.getAttribute("aria-pressed"), "false");
    await reveal.focus();
    await page.keyboard.press("Enter");
    assert.equal(await input.getAttribute("type"), "text");
    assert.equal(await reveal.getAttribute("aria-pressed"), "true");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "reveal");
    await page.keyboard.press("Space");
    assert.equal(await input.getAttribute("type"), "password");
    assert.equal(await reveal.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("password-field strength: the level and its word follow the password, in text and not color only", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("password-field", "strength"));
  try {
    const input = page.getByLabel("Password", { exact: true });
    const meter = page.locator('[data-element="password-field"] [data-part="strength"]');
    const words = meter.locator('[data-part="strength-text"]');
    assert.equal(await meter.getAttribute("data-level"), "0");
    assert.equal(await words.textContent(), "Strength: shows as you type");
    for (const [text, level, word] of [
      ["abc", "1", "Strength: weak"],
      ["bluebike", "1", "Strength: weak"],
      ["bluebikes", "1", "Strength: weak"],
      ["blue bike ride", "2", "Strength: fair"],
      ["blue bike ride 42", "4", "Strength: strong"],
      ["Bluebike4ever", "3", "Strength: good"],
      ["", "0", "Strength: shows as you type"],
    ]) {
      await input.fill(text);
      assert.equal(await meter.getAttribute("data-level"), level, text);
      assert.equal(await words.textContent(), word, text);
    }
    assert.equal(await words.getAttribute("aria-live"), "polite");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("number-field: the keys step within the bounds, Home and End jump, a key at its bound is disabled", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("number-field", "steppers"));
  try {
    const input = page.getByRole("spinbutton", { name: "Riders" });
    const less = page.getByRole("button", { name: "Fewer riders" });
    const more = page.getByRole("button", { name: "More riders" });
    assert.equal(await input.inputValue(), "2");
    await page.evaluate(() => {
      window.changes = 0;
      document.querySelector('[data-element="number-field"] input').addEventListener("change", () => window.changes++);
    });
    await more.click();
    assert.equal(await input.inputValue(), "3");
    await less.click();
    await less.click();
    assert.equal(await input.inputValue(), "1");
    assert.equal(await less.isDisabled(), true, "the less key is off at the minimum");
    await input.focus();
    await page.keyboard.press("ArrowUp");
    assert.equal(await input.inputValue(), "2");
    assert.equal(await less.isDisabled(), false);
    await page.keyboard.press("End");
    assert.equal(await input.inputValue(), "8");
    assert.equal(await more.isDisabled(), true, "the more key is off at the maximum");
    await page.keyboard.press("Home");
    assert.equal(await input.inputValue(), "1");
    assert.equal(await page.evaluate(() => window.changes), 6, "each step fires change, the native arrow too");
    assert.equal(await more.getAttribute("tabindex"), "-1", "the keys stay out of the tab order; the arrows do the same work");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("number-field out of range: the field message says the bounds on blur", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("number-field", "steppers"));
  try {
    await page.getByRole("spinbutton", { name: "Riders" }).fill("12");
    await page.keyboard.press("Tab");
    assert.deepEqual(await fieldState(page, "number-field"), { invalid: "true", state: "invalid", text: "Riders must be a whole number from 1 to 8." });
  } finally {
    await context.close();
  }
});

test("number-field nudge: a step moves the figure, and under reduced motion nothing animates", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("number-field", "steppers"), { reduced });
    try {
      await watchMotion(page, '[data-element="number-field"] input');
      await page.getByRole("button", { name: "More riders" }).click();
      const running = await page.evaluate(() => document.querySelector('[data-element="number-field"] input').getAnimations().length);
      assert.equal(await page.getByRole("spinbutton", { name: "Riders" }).inputValue(), "3");
      if (reduced) assert.equal(running, 0, "still under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the nudge ran");
    } finally {
      await context.close();
    }
  }
});

test("field-message under reduced motion: the invalid icon shows at once, with no transition", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("text-field", "above"), { reduced: true });
  try {
    await page.getByLabel("Email").fill("anna");
    await page.keyboard.press("Tab");
    const seen = await page.evaluate(() => {
      const msg = document.querySelector('[data-element="field-message"]');
      const icon = msg.querySelector("svg");
      const s = getComputedStyle(icon);
      return { state: msg.getAttribute("data-state"), running: document.getAnimations().length, shown: s.display !== "none" && s.opacity === "1" };
    });
    assert.deepEqual(seen, { state: "invalid", running: 0, shown: true });
  } finally {
    await context.close();
  }
});

test("the inputs family page with no motion runtime: a wrong email still turns invalid, the reveal still reveals, the keys still step", { skip: noBrowser }, async () => {
  const family = await readFile(join(ELEMENT_FIXTURE_DIR, "inputs.html"), "utf8");
  const bare = family.replace(/<script>\n(?:(?!<\/script>)[^])*?window\.lazuliMotion = Object\.freeze(?:(?!<\/script>)[^])*<\/script>\n?/, "");
  assert.notEqual(bare, family, "the runtime script was taken out");
  const file = join(dir, "inputs-no-runtime.html");
  await writeFile(file, bare);
  const { context, page, errors } = await open(pathToFileURL(file).href);
  try {
    assert.equal(await page.evaluate(() => typeof window.lazuliMotion), "undefined");
    const email = page.locator('[data-element="text-field"] input').first();
    await email.fill("anna");
    await email.blur();
    assert.equal(await email.getAttribute("aria-invalid"), "true");
    await page.locator('[data-element="password-field"] [data-part="reveal"]').click();
    assert.equal(await page.locator('[data-element="password-field"] input').getAttribute("type"), "text");
    await page.locator('[data-element="number-field"] [data-step="up"]').first().click();
    assert.equal(await page.locator('[data-element="number-field"] input').first().inputValue(), "3");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("password-field: the reveal key keeps the caret and the selection where they were, both ways", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("password-field", "reveal"));
  try {
    const input = page.getByLabel("Password", { exact: true });
    const reveal = page.getByRole("button", { name: "Show password" });
    await input.fill("blue bike ride");
    // Read after two frames: the script sets the range again on the next frame, after a pointer press ends.
    const sel = async () => {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      return input.evaluate((el) => [el.selectionStart, el.selectionEnd, el.selectionDirection]);
    };
    await input.evaluate((el) => el.setSelectionRange(5, 5));
    await reveal.click();
    assert.equal(await input.getAttribute("type"), "text");
    assert.deepEqual((await sel()).slice(0, 2), [5, 5], "the caret after showing");
    assert.equal(await reveal.evaluate((b) => b === document.activeElement), true, "focus stays on the reveal key");
    await reveal.click();
    assert.equal(await input.getAttribute("type"), "password");
    assert.deepEqual((await sel()).slice(0, 2), [5, 5], "the caret after hiding");
    await input.evaluate((el) => el.setSelectionRange(2, 9, "backward"));
    await reveal.click();
    assert.deepEqual(await sel(), [2, 9, "backward"], "a selection and its direction");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("password-field: the reveal key is disabled with the input, and enabled again with it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("password-field", "reveal"));
  try {
    const input = page.getByLabel("Password", { exact: true });
    const reveal = page.locator('[data-element="password-field"] [data-part="reveal"]');
    assert.equal(await reveal.isDisabled(), false);
    await input.evaluate((el) => { el.disabled = true; });
    await page.waitForFunction(() => document.querySelector('[data-element="password-field"] [data-part="reveal"]').disabled);
    await reveal.dispatchEvent("click");
    assert.equal(await input.getAttribute("type"), "password", "a disabled key reveals nothing");
    await input.evaluate((el) => { el.disabled = false; });
    await page.waitForFunction(() => !document.querySelector('[data-element="password-field"] [data-part="reveal"]').disabled);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("search-field: the shortcut turns off with aria-keyshortcuts, and holds still for a modifier, a disabled search, a combobox and composing", { skip: noBrowser }, async () => {
  const extra = '<div id="combo" role="combobox" tabindex="0" aria-expanded="false" aria-label="Bike model">Road</div>';
  const { context, page, errors } = await open(await pageFor("search-field", "shortcut", { extra }));
  try {
    const search = page.getByLabel("Search parts and repairs");
    const active = () => page.evaluate(() => document.activeElement?.getAttribute("data-part") || document.activeElement?.id || document.activeElement?.tagName);
    const rest = () => page.locator("body").click({ position: { x: 5, y: 5 } });
    await rest();
    await search.evaluate((el) => el.removeAttribute("aria-keyshortcuts"));
    await page.keyboard.press("/");
    assert.equal(await active(), "BODY", "with the attribute removed the key does nothing");
    await search.evaluate((el) => el.setAttribute("aria-keyshortcuts", "/"));
    await page.keyboard.press("/");
    assert.equal(await active(), "input", "set again, it works again");
    await rest();
    await page.keyboard.press("Control+/");
    assert.equal(await active(), "BODY", "a modifier key");
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", isComposing: true, bubbles: true, cancelable: true })));
    assert.equal(await active(), "BODY", "composing text");
    await page.locator("#combo").focus();
    await page.keyboard.press("/");
    assert.equal(await active(), "combo", "type-ahead in a combobox");
    await rest();
    await search.evaluate((el) => { el.disabled = true; });
    await page.keyboard.press("/");
    assert.equal(await active(), "BODY", "a disabled search");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("textarea counter: one character left is said in the singular", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("textarea", "counter"));
  try {
    const status = page.locator('[data-element="textarea"] [data-part="count-status"]');
    await page.getByLabel("Notes for the mechanic").fill("x".repeat(279));
    assert.equal(await status.textContent(), "1 character left");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("textarea grows where field-sizing is missing: the script sets the height to the text", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await context.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (...args) => (String(args[0]).startsWith("field-sizing") ? false : supports(...args));
      // The page's CSS still has field-sizing; take it away so the height comes from the script alone.
      document.addEventListener("DOMContentLoaded", () => {
        const s = document.createElement("style");
        s.textContent = "textarea { field-sizing: fixed !important; }";
        document.head.append(s);
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(await pageFor("textarea", "grows"), { waitUntil: "load" });
    const area = page.getByLabel("Notes for the mechanic");
    assert.equal(await page.evaluate(() => CSS.supports("field-sizing", "content")), false);
    const before = await area.evaluate((el) => ({ inline: el.style.height, box: el.getBoundingClientRect().height }));
    assert.match(before.inline, /^\d+(\.\d+)?px$/, "the script set a height at start");
    await area.fill("The back brake squeaks.\nIt started last week.\nWorse when wet.\nAlso the chain slips.\nOn the big gear.\nAnd the bell is gone.");
    const after = await area.evaluate((el) => ({ inline: el.style.height, box: el.getBoundingClientRect().height, scroll: el.scrollHeight, client: el.clientHeight }));
    assert.ok(after.box > before.box, `grew from ${before.box} to ${after.box}`);
    assert.ok(after.scroll <= after.client + 1, "the text fits without scrolling");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// C4: code-input, combobox, tag-input (select has no script: its two forms are native and checked in visual-check).
const codeState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="code-input"]');
    const cells = [...root.querySelectorAll('[data-part="cell"]')].filter((c) => getComputedStyle(c).display !== "none");
    return {
      value: root.querySelector('[data-part="input"]').value,
      digits: cells.map((c) => c.textContent),
      at: cells.findIndex((c) => c.getAttribute("data-state") === "active"),
      state: root.getAttribute("data-state"),
    };
  });

test("code-input: one input behind six cells, typing keeps digits only, paste fills every cell, the last digit completes the code", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("code-input", "one-time"));
  try {
    const input = page.getByLabel("Confirmation code");
    assert.equal(await input.getAttribute("autocomplete"), "one-time-code");
    assert.equal(await input.getAttribute("inputmode"), "numeric");
    assert.equal(await page.locator('[data-element="code-input"] [data-part="cells"]').getAttribute("aria-hidden"), "true");
    await input.focus();
    assert.deepEqual(await codeState(page), { value: "", digits: ["", "", "", "", "", ""], at: 0, state: "empty" });
    await page.keyboard.type("4a8 1");
    assert.deepEqual(await codeState(page), { value: "481", digits: ["4", "8", "1", "", "", ""], at: 3, state: "filling" });
    await page.keyboard.press("Backspace");
    assert.deepEqual(await codeState(page), { value: "48", digits: ["4", "8", "", "", "", ""], at: 2, state: "filling" });
    await input.evaluate((el) => {
      el.select();
      const data = new DataTransfer();
      data.setData("text/plain", " 481-205 ");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    assert.deepEqual(await codeState(page), { value: "481205", digits: ["4", "8", "1", "2", "0", "5"], at: 5, state: "complete" });
    await page.keyboard.type("9");
    assert.equal((await codeState(page)).value, "481205", "a full code takes no more digits");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("code-input: a short code turns invalid on blur through field-message, and a digit pop runs only with motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("code-input", "one-time"), { reduced });
    try {
      const input = page.getByLabel("Confirmation code");
      await input.focus();
      await watchMotion(page, '[data-element="code-input"]', { subtree: true });
      await page.keyboard.type("4");
      const running = await page.evaluate(() => document.querySelector('[data-element="code-input"]').getAnimations({ subtree: true }).length);
      if (reduced) assert.equal(running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the digit popped in");
      await page.keyboard.type("81");
      await page.keyboard.press("Tab");
      assert.deepEqual(await fieldState(page, "code-input"), { invalid: "true", state: "invalid", text: "Enter all 6 digits of the code we texted you." });
    } finally {
      await context.close();
    }
  }
});

test("code-input: Select All marks every written cell as selected, and a digit typed over it starts the code again", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("code-input", "one-time"));
  try {
    const input = page.getByLabel("Confirmation code");
    await input.focus();
    await page.keyboard.type("481");
    await page.keyboard.press("ControlOrMeta+a");
    const states = () => page.evaluate(() => [...document.querySelectorAll('[data-element="code-input"] [data-part="cell"]')].slice(0, 6).map((c) => c.getAttribute("data-state")));
    assert.deepEqual(await states(), ["selected", "selected", "selected", null, null, null]);
    await page.keyboard.type("7");
    assert.deepEqual(await states(), ["filled", "active", null, null, null, null]);
    assert.equal(await input.inputValue(), "7");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("select styled: the picker shows each name with its second line and hangs from the well's outer edge; the plain option text is the name alone", { skip: noBrowser }, async (t) => {
  const { context, page, errors } = await open(await pageFor("select", "styled"));
  try {
    const select = page.getByLabel("Service");
    // What a browser without base-select shows in its native list: the option's text.
    assert.deepEqual(await select.evaluate((el) => [...el.options].map((o) => o.text)), ["Tune-up", "Brake service", "Wheel true", "Puncture repair", "Chain and gears"]);
    if (!(await page.evaluate(() => CSS.supports("appearance", "base-select")))) {
      t.skip("this browser has no base-select picker");
      return;
    }
    await select.focus();
    // Space opens the picker on every system; Enter does not on macOS (there the arrows open it instead).
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector('[data-element="select"] [data-part="input"]').matches(":open"));
    const seen = await page.evaluate(() => {
      const o = document.querySelector('[data-element="select"] option');
      const detail = o.querySelector('[data-part="option-detail"]');
      return { detail: getComputedStyle(detail, "::before").content, shown: detail.getBoundingClientRect().width > 0, name: o.querySelector('[data-part="option-name"]').getBoundingClientRect().width > 0 };
    });
    assert.deepEqual(seen, { detail: '"About an hour"', shown: true, name: true });
    assert.match(await select.ariaSnapshot(), /option "Tune-up About an hour"/, "the detail is in the option's name");
    // The picker is exactly as wide as the well and starts at its outer edge.
    const fit = await page.evaluate(() => {
      const box = document.querySelector('[data-element="select"] [data-part="box"]').getBoundingClientRect();
      const option = document.querySelector('[data-element="select"] option').getBoundingClientRect();
      return { box, option };
    });
    assert.ok(fit.option.left > fit.box.left && fit.option.right < fit.box.right, "the options sit inside the well's width");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const combo = (page) =>
  page.evaluate(() => {
    const input = document.querySelector('[data-element="combobox"] [data-part="input"]');
    const list = document.getElementById(input.getAttribute("aria-controls"));
    const active = input.getAttribute("aria-activedescendant");
    return {
      expanded: input.getAttribute("aria-expanded"),
      options: [...list.querySelectorAll('[role="option"]')].filter((o) => !o.hidden).map((o) => o.textContent),
      active: active ? document.getElementById(active)?.textContent ?? "missing" : null,
      selected: [...list.querySelectorAll('[aria-selected="true"]')].map((o) => o.textContent),
      value: input.value,
      focus: document.activeElement === input,
    };
  });

test("combobox: the WAI-ARIA list autocomplete keys (typing filters, Arrow Down and Up move and wrap, Enter takes, Escape closes then clears)", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("combobox", "list"));
  try {
    const input = page.getByRole("combobox", { name: "Part" });
    assert.equal(await input.getAttribute("aria-autocomplete"), "list");
    assert.equal(await input.getAttribute("list"), null, "the native datalist is set aside once the script runs");
    assert.equal(await page.locator('[data-element="combobox"] [role="listbox"]').count(), 1);
    await input.focus();
    await page.keyboard.type("bra");
    let s = await combo(page);
    assert.deepEqual([s.expanded, s.options, s.active], ["true", ["Brake pads, disc", "Brake pads, rim", "Brake cable"], null]);
    await page.keyboard.press("ArrowDown");
    s = await combo(page);
    assert.deepEqual([s.active, s.selected, s.focus], ["Brake pads, disc", ["Brake pads, disc"], true]);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    assert.equal((await combo(page)).active, "Brake pads, disc", "Arrow Down wraps to the first option");
    await page.keyboard.press("ArrowUp");
    assert.equal((await combo(page)).active, "Brake cable", "Arrow Up wraps to the last option");
    await page.keyboard.press("Enter");
    s = await combo(page);
    assert.deepEqual([s.expanded, s.active, s.value, s.focus], ["false", null, "Brake cable", true]);
    await page.keyboard.press("Alt+ArrowDown");
    s = await combo(page);
    assert.deepEqual([s.expanded, s.active, s.options.length], ["true", null, 8], "Alt+Arrow Down opens on every option, none active");
    await page.keyboard.press("Escape");
    s = await combo(page);
    assert.deepEqual([s.expanded, s.value], ["false", "Brake cable"], "the first Escape closes the list");
    await page.keyboard.press("Escape");
    assert.equal((await combo(page)).value, "", "a second Escape clears the field");
    await page.keyboard.type("zz");
    assert.equal(await page.locator('[data-element="combobox"] [data-part="status"]').textContent(), "No part by that name. Describe it and we will order it in.");
    assert.deepEqual((await combo(page)).options, []);
    await input.fill("");
    await page.keyboard.type("tube");
    await page.getByRole("option", { name: "Inner tube, 29 inch" }).click();
    s = await combo(page);
    assert.deepEqual([s.expanded, s.value, s.focus], ["false", "Inner tube, 29 inch", true], "a click takes the option and keeps focus");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("combobox: the list drops in with motion and opens with no transition under reduced motion; with no script the native datalist stays", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("combobox", "list"), { reduced });
    try {
      await page.getByRole("combobox", { name: "Part" }).focus();
      await watchMotion(page, '[data-element="combobox"]', { subtree: true });
      await page.keyboard.press("ArrowDown");
      const seen = await page.evaluate(() => ({ open: document.querySelector('[data-element="combobox"] [data-part="popup"]').matches(":popover-open"), running: document.getAnimations().length }));
      assert.equal(seen.open, true);
      if (reduced) assert.equal(seen.running, 0, "nothing moves under reduced motion");
      else {
        assert.ok((await motionSeen(page)).length > 0, "the list drops in");
        await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
        await watchMotion(page, '[data-element="combobox"] [data-part="popup"]');
        await page.keyboard.press("Escape");
        assert.equal(await page.locator('[data-element="combobox"] [data-part="popup"]').evaluate((p) => p.matches(":popover-open")), false);
        assert.ok((await motionSeen(page)).includes("opacity"), "the list fades out as it closes");
      }
    } finally {
      await context.close();
    }
  }
  const bare = await (await sharedBrowser()).newContext({ javaScriptEnabled: false });
  try {
    const page = await bare.newPage();
    await page.goto(await pageFor("combobox", "list"));
    const input = page.locator('[data-element="combobox"] [data-part="input"]');
    assert.equal(await input.getAttribute("list"), await page.locator('[data-element="combobox"] datalist').getAttribute("id"));
    assert.ok(await input.isVisible());
  } finally {
    await bare.close();
  }
});

test("combobox: Alt+Arrow Up closes, the caret keys leave no option active, and the status says how many match once the typing settles", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("combobox", "list"));
  try {
    const input = page.getByRole("combobox", { name: "Part" });
    const status = page.locator('[data-element="combobox"] [data-part="status"]');
    await input.focus();
    await page.keyboard.type("bra");
    await page.waitForFunction(() => document.querySelector('[data-element="combobox"] [data-part="status"]').textContent === "Parts that match: 3");
    // One more letter: the count waits for the typing to settle, it is not said at once.
    const said = await input.evaluate((el) => {
      el.value = "brake c";
      el.dispatchEvent(new InputEvent("input", { bubbles: true }));
      return el.closest('[data-element="combobox"]').querySelector('[data-part="status"]').textContent;
    });
    assert.equal(said, "Parts that match: 3", "the new count is not said on the same key");
    await page.waitForFunction(() => document.querySelector('[data-element="combobox"] [data-part="status"]').textContent === "Parts that match: 1");
    await input.fill("");
    await page.keyboard.type("bra");
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
      await page.keyboard.press("ArrowDown");
      assert.notEqual((await combo(page)).active, null);
      await page.keyboard.press(key);
      const s = await combo(page);
      assert.deepEqual([s.active, s.selected, s.expanded], [null, [], "true"], `${key} leaves no option active`);
      assert.equal(await input.getAttribute("aria-activedescendant"), null);
    }
    await page.keyboard.press("Enter");
    let s = await combo(page);
    assert.deepEqual([s.expanded, s.value], ["false", "bra"], "Enter after a caret key takes no option");
    await page.keyboard.press("Alt+ArrowDown");
    assert.equal((await combo(page)).expanded, "true");
    await page.keyboard.press("Alt+ArrowUp");
    s = await combo(page);
    assert.deepEqual([s.expanded, s.value, s.focus], ["false", "bra", true], "Alt+Arrow Up closes the list");
    assert.equal(await status.count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("combobox without the popover API and anchor positioning: the closed list is hidden, the open list sits a token gap under the well and follows it on scroll", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  // Reduced motion: the drop-in translate would move the list while it is measured.
  try {
    await context.addInitScript(() => {
      delete HTMLElement.prototype.showPopover;
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (...args) => (String(args[0]).startsWith("anchor-name") ? false : supports(...args));
      document.addEventListener("DOMContentLoaded", () => {
        const s = document.createElement("style");
        // The page's CSS still anchors the list; take the anchoring away so the place comes from the script alone.
        s.textContent = "body { min-block-size: 300vh; } [data-element=combobox] > [data-part=popup] { position-area: none !important; }";
        document.head.append(s);
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(await pageFor("combobox", "list"), { waitUntil: "load" });
    const where = () =>
      page.evaluate(() => {
        const root = document.querySelector('[data-element="combobox"]');
        const popup = root.querySelector('[data-part="popup"]');
        const box = root.querySelector('[data-part="box"]').getBoundingClientRect();
        const r = popup.getBoundingClientRect();
        const cs = getComputedStyle(popup);
        return { hidden: popup.hidden, display: cs.display, gap: Math.round(r.top - box.bottom), margin: Math.round(parseFloat(cs.marginBlockStart)), left: Math.round(r.left - box.left), width: Math.round(r.width - box.width) };
      });
    let w = await where();
    assert.deepEqual([w.hidden, w.display], [true, "none"], "the closed list takes no room");
    await page.getByRole("combobox", { name: "Part" }).focus();
    await page.keyboard.press("ArrowDown");
    w = await where();
    assert.equal(w.hidden, false);
    assert.ok(w.margin > 0, "the gap comes from the CSS margin");
    assert.deepEqual([w.gap, w.left, w.width], [w.margin, 0, 0], "under the well, as wide, one gap apart");
    assert.ok(await page.getByRole("option", { name: "Brake cable" }).isVisible());
    const before = w.gap;
    await page.evaluate(() => window.scrollBy(0, 40));
    // The scroll event comes on the next frame; wait for the list to be back under the well.
    await page.waitForFunction((gap) => {
      const root = document.querySelector('[data-element="combobox"]');
      return window.scrollY === 40 && Math.round(root.querySelector('[data-part="popup"]').getBoundingClientRect().top - root.querySelector('[data-part="box"]').getBoundingClientRect().bottom) === gap;
    }, before);
    w = await where();
    assert.deepEqual([w.gap, w.left], [w.margin, 0], "the list follows the well on scroll");
    await page.keyboard.press("Escape");
    assert.equal((await where()).hidden, true);
    // It leaves the layout (with motion on it fades out first).
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-element="combobox"] [data-part="popup"]')).display === "none");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const tags = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="tag-input"]');
    return {
      tags: [...root.querySelectorAll('[data-part="tag-text"]')].map((t) => t.textContent),
      posted: [...root.querySelectorAll('input[type="hidden"]')].map((i) => `${i.name}=${i.value}`),
      status: root.querySelector('[data-part="status"]').textContent,
      focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.getAttribute("data-part"),
    };
  });

test("tag-input: Enter and comma add, a repeat is not added, Backspace and the arrows walk the remove keys, Delete removes", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tag-input", "wrap"));
  try {
    const input = page.getByLabel("What needs fixing");
    assert.deepEqual((await tags(page)).posted, ["problems=Squeaky brakes", "problems=Slipping chain"]);
    await input.focus();
    await page.keyboard.type("Flat tyre");
    await page.keyboard.press("Enter");
    let s = await tags(page);
    assert.deepEqual([s.tags, s.status, s.focus], [["Squeaky brakes", "Slipping chain", "Flat tyre"], "Added Flat tyre", "input"]);
    assert.equal(await input.inputValue(), "");
    await page.keyboard.type("Wobbly wheel,");
    assert.deepEqual((await tags(page)).tags.at(-1), "Wobbly wheel");
    await page.keyboard.type("squeaky brakes");
    await page.keyboard.press("Enter");
    s = await tags(page);
    assert.equal(s.tags.length, 4, "a repeat is not added");
    assert.equal(s.status, "Already added: Squeaky brakes");
    await input.fill("");
    await page.keyboard.press("Backspace");
    assert.equal((await tags(page)).focus, "Remove Wobbly wheel");
    await page.keyboard.press("ArrowLeft");
    assert.equal((await tags(page)).focus, "Remove Flat tyre");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    assert.equal((await tags(page)).focus, "input", "Arrow Right past the last key returns to the input");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Delete");
    s = await tags(page);
    assert.deepEqual([s.tags, s.status, s.focus], [["Squeaky brakes", "Slipping chain", "Wobbly wheel"], "Removed Flat tyre", "input"]);
    assert.deepEqual(s.posted, ["problems=Squeaky brakes", "problems=Slipping chain", "problems=Wobbly wheel"]);
    await page.getByRole("button", { name: "Remove Squeaky brakes" }).click();
    s = await tags(page);
    assert.deepEqual([s.tags, s.focus], [["Slipping chain", "Wobbly wheel"], "input"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tag-input: Arrow Left at the start of typed text moves to the last key without adding the text; leaving the field adds it", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tag-input", "wrap"));
  try {
    const input = page.getByLabel("What needs fixing");
    await input.focus();
    await page.keyboard.type("Flat");
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowLeft");
    let s = await tags(page);
    assert.deepEqual([s.tags, s.status, s.focus], [["Squeaky brakes", "Slipping chain"], "", "Remove Slipping chain"]);
    assert.equal(await input.inputValue(), "Flat", "the typed text waits in the input");
    await page.keyboard.press("ArrowRight");
    s = await tags(page);
    assert.deepEqual([s.tags, s.focus], [["Squeaky brakes", "Slipping chain"], "input"]);
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowLeft");
    await page.mouse.click(5, 5);
    s = await tags(page);
    assert.deepEqual([s.tags, s.status], [["Squeaky brakes", "Slipping chain", "Flat"], "Added Flat"], "focus leaving from a key adds the text");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tag-input: with every tag removed the field turns invalid on blur, and a new tag clears it", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tag-input", "wrap"));
  try {
    await page.getByRole("button", { name: "Remove Squeaky brakes" }).click();
    await page.getByRole("button", { name: "Remove Slipping chain" }).click();
    await page.keyboard.press("Tab");
    assert.deepEqual(await fieldState(page, "tag-input"), { invalid: "true", state: "invalid", text: "Add at least one thing that needs fixing, like squeaky brakes." });
    await page.getByLabel("What needs fixing").focus();
    await page.keyboard.type("Bent derailleur");
    await page.keyboard.press("Enter");
    assert.equal((await fieldState(page, "tag-input")).invalid, null);
  } finally {
    await context.close();
  }
});

test("tag-input: a new tag springs in with motion and appears at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("tag-input", "wrap"), { reduced });
    try {
      await page.getByLabel("What needs fixing").focus();
      await page.keyboard.type("Flat tyre");
      await watchMotion(page, '[data-element="tag-input"]', { subtree: true });
      await page.keyboard.press("Enter");
      const running = await page.evaluate(() => document.querySelector('[data-element="tag-input"]').getAnimations({ subtree: true }).length);
      if (reduced) assert.equal(running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the tag sprang in");
    } finally {
      await context.close();
    }
  }
});

// C5: date-field, range, dropzone, color-field, prompt-field.
const PNG = { name: "chain.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") };
const TIFF = { name: "scan.tiff", mimeType: "image/tiff", buffer: Buffer.from("49492a00", "hex") };
const calendar = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="date-field"]');
    const sheet = root.querySelector('[role="dialog"]');
    const a = document.activeElement;
    return {
      open: root.getAttribute("data-state") === "open" && (sheet.matches(":popover-open") || !sheet.hidden),
      expanded: root.querySelector('[data-part="open"]').getAttribute("aria-expanded"),
      month: sheet.querySelector("h2").textContent,
      day: a?.dataset.date ?? a?.getAttribute("aria-label") ?? null,
      selected: a?.getAttribute("aria-selected") ?? null,
      off: a?.getAttribute("aria-disabled") ?? null,
      value: root.querySelector('[data-part="input"]').value,
    };
  });

test("date-field: the calendar key opens the WAI-ARIA date picker dialog, the grid keys move by day, week, month and year, Enter takes a day and focus returns to the key", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("date-field", "calendar"));
  try {
    await page.getByLabel("Drop-off day", { exact: true }).evaluate((el) => {
      el.value = "2026-12-18";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.evaluate(() => {
      window.__changes = 0;
      document.querySelector('[data-element="date-field"] [data-part="input"]').addEventListener("change", () => window.__changes++);
    });
    const key = page.getByRole("button", { name: "Choose a drop-off day" });
    assert.equal(await key.getAttribute("aria-haspopup"), "dialog");
    await key.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.getAttribute("aria-modal"), "true");
    assert.deepEqual(await calendar(page), { open: true, expanded: "true", month: "December 2026", day: "2026-12-18", selected: "true", off: null, value: "2026-12-18" });
    const walk = [
      ["ArrowRight", "2026-12-19"],
      ["ArrowDown", "2026-12-26"],
      ["Home", "2026-12-20"],
      ["End", "2026-12-26"],
      ["ArrowLeft", "2026-12-25"],
      ["ArrowUp", "2026-12-18"],
      ["PageDown", "2027-01-18"],
      ["PageUp", "2026-12-18"],
      ["Shift+PageDown", "2027-12-18"],
      ["Shift+PageUp", "2026-12-18"],
    ];
    for (const [k, day] of walk) {
      await page.keyboard.press(k);
      assert.equal((await calendar(page)).day, day, `${k} moves to ${day}`);
    }
    await page.keyboard.press("PageDown");
    assert.equal((await calendar(page)).month, "January 2027");
    await page.keyboard.press("PageUp");
    // Tab cycles the month keys and the grid, inside the dialog.
    await page.keyboard.press("Tab");
    assert.equal((await calendar(page)).day, "Previous month");
    await page.keyboard.press("Tab");
    assert.equal((await calendar(page)).day, "Next month");
    await page.keyboard.press("Tab");
    assert.equal((await calendar(page)).day, "2026-12-18");
    await page.keyboard.press("Shift+Tab");
    assert.equal((await calendar(page)).day, "Next month");
    await page.keyboard.press("Tab");
    // A Sunday (closed) and a day before min are focused, never taken.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    assert.deepEqual(await calendar(page), { open: true, expanded: "true", month: "December 2026", day: "2026-12-20", selected: null, off: "true", value: "2026-12-18" });
    await page.keyboard.press("Enter");
    assert.equal((await calendar(page)).open, true, "a closed day is not taken");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    assert.deepEqual(await calendar(page), { open: false, expanded: "false", month: "December 2026", day: "Choose a drop-off day", selected: null, off: null, value: "2026-12-21" });
    assert.equal(await page.evaluate(() => window.__changes), 1);
    // Space opens it again on the taken day; Escape closes with no change.
    await page.keyboard.press("Space");
    assert.equal((await calendar(page)).day, "2026-12-21");
    assert.equal((await calendar(page)).selected, "true");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    assert.deepEqual(await calendar(page), { open: false, expanded: "false", month: "December 2026", day: "Choose a drop-off day", selected: null, off: null, value: "2026-12-21" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("date-field: a typed Sunday turns invalid on blur with the field message's error, a click outside closes the calendar, and a disabled field's key is disabled", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("date-field", "calendar"));
  try {
    const input = page.getByLabel("Drop-off day", { exact: true });
    await input.fill("2026-12-20");
    await page.locator("h1").evaluate((h) => { h.tabIndex = -1; h.focus(); });
    assert.deepEqual(await fieldState(page, "date-field"), { invalid: "true", state: "invalid", text: "Pick a day from Monday to Saturday before the end of March. We are closed on Sundays." });
    await input.fill("2026-12-21");
    assert.equal((await fieldState(page, "date-field")).invalid, null);
    await page.getByRole("button", { name: "Choose a drop-off day" }).click();
    assert.equal((await calendar(page)).open, true);
    await page.mouse.click(1200, 700);
    assert.equal((await calendar(page)).open, false);
    await input.evaluate((el) => (el.disabled = true));
    await page.waitForFunction(() => document.querySelector('[data-element="date-field"] [data-part="open"]').disabled);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("date-field: the days slide on a month change with motion and change at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("date-field", "calendar"), { reduced });
    try {
      await page.getByLabel("Drop-off day", { exact: true }).fill("2026-12-18");
      await page.getByRole("button", { name: "Choose a drop-off day" }).click();
      await watchMotion(page, '[data-element="date-field"]', { subtree: true });
      await page.keyboard.press("PageDown");
      const seen = await page.evaluate(() => ({
        month: document.querySelector('[data-element="date-field"] h2').textContent,
        running: document.querySelector('[data-element="date-field"]').getAnimations({ subtree: true }).length,
      }));
      assert.equal(seen.month, "January 2027", "the month changed");
      if (reduced) assert.equal(seen.running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the days slid in");
    } finally {
      await context.close();
    }
  }
});

const rangeState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="range"]');
    return {
      values: [...root.querySelectorAll('input[data-part="input"]')].map((i) => `${i.value} ${i.getAttribute("aria-valuetext")}`),
      output: root.querySelector('[data-part="value"]').textContent,
      fill: `${root.style.getPropertyValue("--range-from")} ${root.style.getPropertyValue("--range-to")}`,
    };
  });

test("range: the native keys step the value, and the output, aria-valuetext and the drawn fill follow; a tick label moves it to the mark", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("range", "ticks"));
  try {
    assert.deepEqual(await rangeState(page), { values: ["150 $150"], output: "$150", fill: "0 150" });
    await page.getByLabel("Budget for parts").focus();
    await page.keyboard.press("ArrowRight");
    assert.deepEqual(await rangeState(page), { values: ["160 $160"], output: "$160", fill: "0 160" });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    assert.equal((await rangeState(page)).output, "$140");
    await page.keyboard.press("End");
    assert.deepEqual(await rangeState(page), { values: ["400 $400"], output: "$400", fill: "0 400" });
    await page.keyboard.press("Home");
    assert.equal((await rangeState(page)).output, "$0");
    await page.locator('[data-part="ticks"] > li', { hasText: "$300" }).click();
    assert.deepEqual(await rangeState(page), { values: ["300 $300"], output: "$300", fill: "0 300" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("range dual: two native inputs in a labelled group, the thumbs stop at each other, a press on the bare track moves the nearer one", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("range", "dual"));
  try {
    assert.equal(await page.getByRole("group", { name: "Budget for parts" }).count(), 1);
    assert.deepEqual(await rangeState(page), { values: ["100 $100", "250 $250"], output: "$100 to $250", fill: "100 250" });
    await page.getByLabel("Lowest spend").focus();
    await page.keyboard.press("End");
    assert.deepEqual(await rangeState(page), { values: ["250 $250", "250 $250"], output: "$250 to $250", fill: "250 250" });
    await page.keyboard.press("Home");
    await page.getByLabel("Highest spend").focus();
    await page.keyboard.press("Home");
    assert.deepEqual(await rangeState(page), { values: ["0 $0", "0 $0"], output: "$0 to $0", fill: "0 0" });
    await page.keyboard.press("End");
    // A press near the end of the bare track moves the high thumb (nearer) there.
    const box = await page.locator('[data-element="range"] [data-part="track"]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.9, box.y + 2);
    const s = await rangeState(page);
    assert.equal(s.values[0], "0 $0");
    assert.ok(Number(s.values[1].split(" ")[0]) < 400, "the high thumb moved back toward the press");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Highest spend");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("range under reduced motion: the value still steps, and the marker's transition is turned off", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("range", "single"), { reduced });
    try {
      await page.getByLabel("Budget for parts").focus();
      await page.keyboard.press("ArrowRight");
      assert.equal((await rangeState(page)).output, "$160", "the value stepped");
      // The marker's lift and press are transitions on the thumb pseudo-element, which neither getComputedStyle nor
      // getAnimations reach: the test reads which of the element's thumb rules apply, and the transition they set.
      const thumb = await page.evaluate(() => {
        const out = [];
        const walk = (rules, media) => {
          for (const r of rules) {
            if (r instanceof CSSMediaRule) walk(r.cssRules, r.conditionText);
            else if (r.selectorText?.includes('[data-element="range"]') && r.selectorText.includes("slider-thumb") && r.style.transition) {
              if (!media || matchMedia(media).matches) out.push(r.style.transition.replace(/ !important/, ""));
            }
          }
        };
        for (const sheet of document.styleSheets) walk(sheet.cssRules, "");
        return out.at(-1);
      });
      if (reduced) assert.equal(thumb, "none", "the marker changes at once under reduced motion");
      else assert.match(thumb, /^scale /, "the marker lifts with a transition");
    } finally {
      await context.close();
    }
  }
});

const dropState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="dropzone"]');
    const input = root.querySelector('input[data-part="input"]');
    return {
      rows: [...root.querySelectorAll('[data-part="files"] > li')].map((li) => li.querySelector('[data-part="file-name"]').textContent),
      posted: input.files.length,
      status: root.querySelector('[data-part="status"]').textContent,
    };
  });

test("dropzone: Tab reaches the real file input and rings the zone; files taken are listed and kept in the input; a refused type turns it invalid; a remove key removes", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("dropzone", "viewfinder"));
  try {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const a = document.activeElement;
      return { type: a.type, part: a.dataset.part, ring: getComputedStyle(a.closest('[data-part="zone"]')).outlineStyle };
    });
    assert.deepEqual(focus, { type: "file", part: "input", ring: "solid" });
    const input = page.locator('[data-element="dropzone"] input[type="file"]');
    await input.setInputFiles([PNG, { ...PNG, name: "wheel.png" }]);
    assert.deepEqual(await dropState(page), { rows: ["chain.png", "wheel.png"], posted: 2, status: "Added: chain.png, wheel.png" });
    await input.setInputFiles([TIFF]);
    assert.deepEqual(await fieldState(page, "dropzone"), { invalid: "true", state: "invalid", text: "That file was not added. Use JPG or PNG photos of 10 MB or less." });
    assert.equal((await dropState(page)).posted, 2, "the refused file is not kept, the others are");
    await page.getByRole("button", { name: "Remove chain.png" }).click();
    assert.deepEqual(await dropState(page), { rows: ["wheel.png"], posted: 1, status: "Removed: chain.png" });
    assert.equal((await fieldState(page, "dropzone")).invalid, null);
    // Files dragged over mark the zone; leaving clears it.
    await page.locator('[data-element="dropzone"] [data-part="zone"]').evaluate((zone) => {
      const data = new DataTransfer();
      data.items.add(new File(["x"], "a.png", { type: "image/png" }));
      zone.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    assert.equal(await page.locator('[data-element="dropzone"]').getAttribute("data-state"), "over");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("dropzone: an invalid zone still answers a press, its wash a surface step deeper", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("dropzone", "viewfinder"), { reduced: true });
  try {
    await page.locator('[data-element="dropzone"] input[type="file"]').setInputFiles([TIFF]);
    assert.equal((await fieldState(page, "dropzone")).invalid, "true");
    const zone = page.locator('[data-element="dropzone"] [data-part="zone"]');
    const ground = () => zone.evaluate((z) => getComputedStyle(z).backgroundColor);
    await page.mouse.move(5, 5);
    const rest = await ground();
    const box = await zone.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    const pressed = await ground();
    await page.mouse.up();
    assert.notEqual(pressed, rest, "pressed differs from rest");
  } finally {
    await context.close();
  }
});

test("dropzone: a new row springs in with motion and appears at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("dropzone", "viewfinder"), { reduced });
    try {
      await watchMotion(page, '[data-element="dropzone"]', { subtree: true });
      await page.locator('[data-element="dropzone"] input[type="file"]').setInputFiles([PNG]);
      const seen = await page.evaluate(() => {
        const root = document.querySelector('[data-element="dropzone"]');
        return { rows: root.querySelectorAll('[data-part="files"] > li').length, running: root.getAnimations({ subtree: true }).length };
      });
      assert.equal(seen.rows, 1, "the row was added");
      if (reduced) assert.equal(seen.running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the row sprang in");
    } finally {
      await context.close();
    }
  }
});

const colorState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="color-field"]');
    const chips = [...root.querySelectorAll('[role="radio"]')];
    return {
      swatch: root.querySelector('[data-part="swatch"]').value,
      code: root.querySelector('input[data-part="input"]').value,
      checked: chips.filter((c) => c.getAttribute("aria-checked") === "true").map((c) => c.getAttribute("aria-label")),
      stops: chips.filter((c) => c.tabIndex === 0).length,
      focus: document.activeElement?.getAttribute("aria-label") ?? null,
    };
  });

test("color-field: the chips are a radio group (one tab stop, the arrows move and check, wrapping), a typed code moves the swatch, a wrong code turns invalid on leaving", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("color-field", "chips"));
  try {
    assert.equal(await page.getByRole("radiogroup", { name: "Paints we stock" }).count(), 1);
    assert.deepEqual(await colorState(page), { swatch: "#1f4d3a", code: "#1F4D3A", checked: ["Racing green"], stops: 1, focus: null });
    await page.getByRole("radio", { name: "Racing green" }).focus();
    await page.keyboard.press("ArrowRight");
    assert.deepEqual(await colorState(page), { swatch: "#b33a2b", code: "#B33A2B", checked: ["Brick red"], stops: 1, focus: "Brick red" });
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    assert.deepEqual(await colorState(page), { swatch: "#232326", code: "#232326", checked: ["Graphite"], stops: 1, focus: "Graphite" });
    await page.keyboard.press("ArrowDown");
    assert.equal((await colorState(page)).focus, "Racing green", "the arrows wrap");
    const code = page.getByLabel("Colour code");
    await code.fill("");
    await code.pressSequentially("2f5d8a");
    assert.deepEqual((await colorState(page)).checked, ["Harbour blue"]);
    assert.equal((await colorState(page)).swatch, "#2f5d8a");
    await code.press("Tab");
    assert.equal((await colorState(page)).code, "#2F5D8A", "leaving writes the code out in full");
    await code.fill("");
    await code.pressSequentially("#12");
    await code.press("Tab");
    assert.deepEqual(await fieldState(page, "color-field"), { invalid: "true", state: "invalid", text: "Type the colour as # and six letters or digits, like #1F4D3A." });
    assert.equal((await colorState(page)).swatch, "#2f5d8a", "a wrong code leaves the swatch where it was");
    await page.getByLabel("Frame colour").evaluate((el) => (el.disabled = true));
    await page.waitForFunction(() => [...document.querySelectorAll('[data-element="color-field"] [role="radio"]')].every((c) => c.disabled));
    assert.equal(await code.isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("color-field: the check pops in with motion and shows at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("color-field", "chips"), { reduced });
    try {
      await page.getByRole("radio", { name: "Racing green" }).focus();
      await watchMotion(page, '[data-element="color-field"]', { subtree: true });
      await page.keyboard.press("ArrowRight");
      const seen = await page.evaluate(() => {
        const root = document.querySelector('[data-element="color-field"]');
        return { checked: root.querySelector('[aria-checked="true"]').getAttribute("aria-label"), running: root.getAnimations({ subtree: true }).length };
      });
      assert.equal(seen.checked, "Brick red", "the chip was checked");
      if (reduced) assert.equal(seen.running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the check popped in");
    } finally {
      await context.close();
    }
  }
});

const promptState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="prompt-field"]');
    return {
      send: root.querySelector('[data-part="send"]').disabled,
      text: root.querySelector("textarea").value,
      chips: [...root.querySelectorAll('[data-part="files"] > li [data-part="file-name"]')].map((n) => n.textContent),
      posted: root.querySelector('input[type="file"]').files.length,
      sent: window.__sent ?? 0,
    };
  });

test("prompt-field: send is disabled while empty, Enter sends, Shift+Enter adds a line, attachments are listed and kept, a refused one turns invalid", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("prompt-field", "composer"));
  try {
    await page.evaluate(() => {
      window.__sent = 0;
      document.querySelector('[data-element="prompt-field"]').addEventListener("submit", (e) => {
        e.preventDefault();
        window.__sent++;
      });
    });
    const text = page.getByLabel("Ask the workshop");
    assert.deepEqual(await promptState(page), { send: true, text: "", chips: [], posted: 0, sent: 0 });
    await text.focus();
    await page.keyboard.press("Enter");
    assert.equal((await promptState(page)).sent, 0, "Enter on an empty field sends nothing");
    await page.keyboard.type("Rear brake squeals.");
    assert.equal((await promptState(page)).send, false);
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Pads or rim?");
    assert.deepEqual(await promptState(page), { send: false, text: "Rear brake squeals.\nPads or rim?", chips: [], posted: 0, sent: 0 });
    await page.keyboard.press("Enter");
    assert.equal((await promptState(page)).sent, 1, "Enter sends");
    assert.equal((await promptState(page)).text, "Rear brake squeals.\nPads or rim?", "Enter adds no line");
    await text.fill("");
    assert.equal((await promptState(page)).send, true);
    const picker = page.locator('[data-element="prompt-field"] input[type="file"]');
    await picker.setInputFiles([PNG]);
    assert.deepEqual(await promptState(page), { send: false, text: "", chips: ["chain.png"], posted: 1, sent: 1 });
    assert.equal(await page.locator('[data-element="prompt-field"] [data-part="status"]').textContent(), "Attached: chain.png");
    await picker.setInputFiles([TIFF]);
    assert.deepEqual(await fieldState(page, "prompt-field"), { invalid: "true", state: "invalid", text: "That file was not attached. Attach JPG or PNG photos." });
    await page.getByRole("button", { name: "Remove chain.png" }).click();
    assert.deepEqual(await promptState(page), { send: true, text: "", chips: [], posted: 0, sent: 1 });
    assert.equal((await fieldState(page, "prompt-field")).invalid, null);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "TEXTAREA");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("prompt-field: a new attachment springs in with motion and appears at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("prompt-field", "composer"), { reduced });
    try {
      await watchMotion(page, '[data-element="prompt-field"]', { subtree: true });
      await page.locator('[data-element="prompt-field"] input[type="file"]').setInputFiles([PNG]);
      const seen = await page.evaluate(() => {
        const root = document.querySelector('[data-element="prompt-field"]');
        return { chips: root.querySelectorAll('[data-part="files"] > li').length, running: root.getAnimations({ subtree: true }).length };
      });
      assert.equal(seen.chips, 1, "the attachment was listed");
      if (reduced) assert.equal(seen.running, 0, "nothing moves under reduced motion");
      else assert.ok((await motionSeen(page)).length > 0, "the attachment sprang in");
    } finally {
      await context.close();
    }
  }
});

// C5: what each element says and does with no script, the composer's keys on a touch screen and while
// composing, the form the composer posts, and the ticks of a disabled range.
const bareContext = async (options = {}) => (await sharedBrowser()).newContext({ javaScriptEnabled: false, ...options });

test("color-field: with no script the help speaks of the swatch alone and the code stays out; with the script the chart help takes its place, also after an error, and the code has a visible label", { skip: noBrowser }, async () => {
  const bare = await bareContext();
  try {
    const page = await bare.newPage();
    await page.goto(await pageFor("color-field", "chips"));
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="color-field"]');
      return {
        help: root.querySelector('[data-element="field-message"] [data-part="text"]').textContent,
        code: root.querySelector('[data-part="input"]').checkVisibility(),
        caption: root.querySelector('[data-part="code-label"]').checkVisibility(),
        swatch: root.querySelector('[data-part="swatch"]').checkVisibility(),
      };
    });
    assert.deepEqual(seen, { help: "Click the swatch to pick a colour for the frame.", code: false, caption: false, swatch: true });
  } finally {
    await bare.close();
  }
  const { context, page, errors } = await open(await pageFor("color-field", "chips"));
  try {
    const chart = "Pick a paint from our chart, or type the code of any colour.";
    assert.deepEqual(await fieldState(page, "color-field"), { invalid: null, state: "help", text: chart });
    const caption = page.locator('[data-element="color-field"] [data-part="code-label"]');
    assert.equal(await caption.isVisible(), true);
    assert.equal(await caption.textContent(), "Colour code");
    const code = page.getByLabel("Colour code");
    assert.equal(await code.getAttribute("aria-label"), null, "the code is named by its visible label");
    await code.fill("#12");
    await code.press("Tab");
    assert.equal((await fieldState(page, "color-field")).state, "invalid");
    await code.fill("#B33A2B");
    await code.press("Tab");
    assert.deepEqual(await fieldState(page, "color-field"), { invalid: null, state: "help", text: chart });
    assert.equal(await page.evaluate(() => !!document.querySelector('[data-element="color-field"] [data-part="chip"] > [data-part="check"]')), true, "the check sits on the chip, outside the clipped paint");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("prompt-field: the form posts by POST as multipart to its action; Enter while composing (isComposing or keyCode 229) sends nothing", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("prompt-field", "composer"));
  try {
    const form = await page.evaluate(() => {
      const f = document.querySelector('[data-element="prompt-field"]');
      return { method: f.method, enctype: f.enctype, action: f.getAttribute("action") };
    });
    assert.deepEqual(form, { method: "post", enctype: "multipart/form-data", action: "/workshop/questions" });
    await page.evaluate(() => {
      window.__sent = 0;
      document.querySelector('[data-element="prompt-field"]').addEventListener("submit", (e) => {
        e.preventDefault();
        window.__sent++;
      });
    });
    const text = page.getByLabel("Ask the workshop");
    await text.fill("Rear brake squeals.");
    const kept = await text.evaluate((el) => {
      const a = new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true });
      const b = new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true });
      el.dispatchEvent(a);
      el.dispatchEvent(b);
      return { a: a.defaultPrevented, b: b.defaultPrevented };
    });
    assert.deepEqual(kept, { a: false, b: false }, "the key stays with the input method");
    assert.equal((await promptState(page)).sent, 0, "nothing was sent while composing");
    await page.keyboard.press("Enter");
    assert.equal((await promptState(page)).sent, 1, "a plain Enter still sends");
    assert.equal(await page.locator('[data-element="prompt-field"] [data-part="keys"]').textContent(), "Enter sends, Shift+Enter adds a line");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("prompt-field on a touch screen and with no script: Enter adds a line, the send key sends, and the key line says so", { skip: noBrowser }, async () => {
  const touch = await (await sharedBrowser()).newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  try {
    const page = await touch.newPage();
    await page.goto(await pageFor("prompt-field", "composer"));
    if (!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) return void assert.fail("the touch context did not report a coarse pointer");
    await page.evaluate(() => {
      window.__sent = 0;
      document.querySelector('[data-element="prompt-field"]').addEventListener("submit", (e) => {
        e.preventDefault();
        window.__sent++;
      });
    });
    const text = page.getByLabel("Ask the workshop");
    await text.focus();
    await page.keyboard.type("Rear brake squeals.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Pads or rim?");
    assert.deepEqual(await promptState(page), { send: false, text: "Rear brake squeals.\nPads or rim?", chips: [], posted: 0, sent: 0 });
    assert.equal(await page.locator('[data-element="prompt-field"] [data-part="keys"]').textContent(), "The send key sends, Enter adds a line");
    await page.locator('[data-element="prompt-field"] [data-part="send"]').click();
    assert.equal((await promptState(page)).sent, 1, "the send key sends");
  } finally {
    await touch.close();
  }
  const bare = await bareContext();
  try {
    const page = await bare.newPage();
    await page.goto(await pageFor("prompt-field", "composer"));
    assert.equal(await page.locator('[data-element="prompt-field"] [data-part="keys"]').textContent(), "The send key sends, Enter adds a line");
  } finally {
    await bare.close();
  }
});

test("dropzone with no script: the heading asks to choose (a drop only works on the native input), the drop words stay out", { skip: noBrowser }, async () => {
  const bare = await bareContext();
  try {
    const page = await bare.newPage();
    await page.goto(await pageFor("dropzone", "viewfinder"));
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="dropzone"]');
      const shown = (part) => root.querySelector(`[data-part="${part}"]`).checkVisibility();
      return { title: shown("title"), choose: shown("choose"), plain: shown("title-plain"), input: shown("input") };
    });
    assert.deepEqual(seen, { title: false, choose: false, plain: true, input: true });
    assert.equal(await page.getByLabel("Choose photos of the problem").getAttribute("type"), "file");
  } finally {
    await bare.close();
  }
  const { context, page } = await open(await pageFor("dropzone", "viewfinder"));
  try {
    assert.equal(await page.locator('[data-element="dropzone"] [data-part="title-plain"]').isVisible(), false);
    assert.equal(await page.getByLabel("Drop photos of the problem here").getAttribute("type"), "file");
    assert.equal(await page.getByRole("button", { name: "Choose photos of the problem" }).count(), 0, "the plain heading is out of the name");
    assert.equal(await page.getByRole("button", { name: "Drop photos of the problem here" }).count(), 1);
  } finally {
    await context.close();
  }
});

test("range ticks: a disabled range keeps its tick marks, in the disabled ink", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("range", "ticks"));
  try {
    await page.getByLabel("Budget for parts").evaluate((el) => (el.disabled = true));
    const mark = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="range"] [data-part="ticks"] > li'), "::before").backgroundColor);
    assert.notEqual(mark, "rgba(0, 0, 0, 0)");
    assert.notEqual(mark, "transparent");
  } finally {
    await context.close();
  }
});

// The selection family: native inputs under drawn marks.
const groupState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="checkbox"][data-form="group"]');
    const all = root.querySelector('[data-role="all"] > input');
    return {
      all: all.checked,
      mixed: all.indeterminate,
      state: all.parentElement.getAttribute("data-state"),
      kids: [...root.querySelectorAll('[data-part="children"] input')].map((k) => k.checked),
      share: root.style.getPropertyValue("--cb-share"),
    };
  });

test("checkbox group: the parent is mixed while some children are checked, Space on it checks them all and again clears them, a child brings it back to mixed", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("checkbox", "group"));
  try {
    assert.deepEqual(await groupState(page), { all: false, mixed: true, state: "mixed", kids: [false, true, false], share: String(1 / 3) });
    assert.equal(await page.getByRole("checkbox", { name: "All three extras" }).isVisible(), true);
    assert.match(await page.locator('[data-element="checkbox"]').ariaSnapshot(), /- checkbox "All three extras" \[checked=mixed\]/, "the accessibility tree reads mixed");
    const dashes = () => page.evaluate(() => [...document.querySelectorAll('[data-element="checkbox"] [data-part="dash"]')].map((d) => Number(getComputedStyle(d).opacity) > 0));
    assert.deepEqual(await dashes(), [true, false, false, false], "only the mixed box shows its dash; an empty box draws no dot");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.closest("label").textContent), "All three extras");
    await page.keyboard.press("Space");
    assert.deepEqual(await groupState(page), { all: true, mixed: false, state: "checked", kids: [true, true, true], share: "1" });
    await page.keyboard.press("Space");
    assert.deepEqual(await groupState(page), { all: false, mixed: false, state: "unchecked", kids: [false, false, false], share: "0" });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    assert.deepEqual(await groupState(page), { all: false, mixed: true, state: "mixed", kids: [true, false, false], share: String(1 / 3) });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    assert.deepEqual(await groupState(page), { all: true, mixed: false, state: "checked", kids: [true, true, true], share: "1" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("checkbox group with no script: the parent row is hidden and the children stand alone", { skip: noBrowser }, async () => {
  const item = byId("checkbox");
  const html = await barePage({ item, form: "group", look: await presetLook("Swiss"), theme: "light", rel: "./", scripts: [] });
  const file = join(dir, "checkbox-group-no-script.html");
  await writeFile(file, html);
  const { context, page } = await open(pathToFileURL(file).href);
  try {
    assert.equal(await page.locator('[data-role="all"]').isVisible(), false);
    assert.equal(await page.getByRole("checkbox").count(), 3);
    assert.equal(await page.getByRole("checkbox", { name: "Brake bleed" }).isChecked(), true);
    assert.equal(await page.locator('[data-element="checkbox"] > [data-part="children"]').evaluate((el) => getComputedStyle(el).borderInlineStartStyle), "none");
  } finally {
    await context.close();
  }
});

test("checkbox under reduced motion: the tick is drawn at once and the mixed dash is at its length, nothing transitions", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("checkbox", "group"), { reduced: true });
  try {
    await page.getByRole("checkbox", { name: "Chain clean and lube" }).press("Space");
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="checkbox"]');
      const opt = [...root.querySelectorAll('[data-part="option"]')];
      return {
        tick: getComputedStyle(opt[1].querySelector('[data-part="tick"]')).strokeDashoffset,
        dash: getComputedStyle(opt[0].querySelector('[data-part="dash"]')).strokeDasharray,
        running: root.getAnimations({ subtree: true }).length,
      };
    });
    assert.deepEqual({ ...seen, dash: seen.dash.match(/[\d.]+/g).map(Number) }, { tick: "0px", dash: [0.666667, 1], running: 0 });
  } finally {
    await context.close();
  }
  const moving = await open(await pageFor("checkbox", "group"));
  try {
    await watchMotion(moving.page, '[data-element="checkbox"]', { subtree: true });
    await moving.page.getByRole("checkbox", { name: "Chain clean and lube" }).press("Space");
    assert.ok((await motionSeen(moving.page)).length > 0, "with motion the tick draws in");
  } finally {
    await moving.context.close();
  }
});

test("radio-group with field-message: a required group sent empty turns invalid on the fieldset, says the fix, and clears once a choice is made", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("radio-group", "stack"));
  try {
    await page.evaluate(() => {
      const root = document.querySelector('[data-element="radio-group"]');
      for (const r of root.querySelectorAll("input")) {
        r.checked = false;
        r.required = true;
      }
      const form = document.createElement("form");
      root.before(form);
      form.append(root);
      form.requestSubmit();
    });
    const state = () =>
      page.evaluate(() => ({
        invalid: document.querySelector('[data-element="radio-group"]').getAttribute("aria-invalid"),
        radios: [...document.querySelectorAll('[data-element="radio-group"] input')].map((r) => r.getAttribute("aria-invalid")),
        message: document.querySelector('[data-element="field-message"]').dataset.state,
        text: document.querySelector('[data-element="field-message"] [data-part="text"]').textContent,
      }));
    assert.deepEqual(await state(), { invalid: "true", radios: ["true", "true", "true"], message: "invalid", text: "Choose how you want to get the bike back." });
    assert.equal(await page.getByRole("radio", { name: /Deliver it to my door/ }).getAttribute("aria-invalid"), "true", "a screen reader hears invalid on the radio itself");
    await page.getByRole("radio", { name: /Deliver it to my door/ }).focus();
    await page.keyboard.press("Space");
    assert.deepEqual(await state(), { invalid: null, radios: [null, null, null], message: "help", text: "We text you the moment the bike is ready." });
    // The arrow keys move and choose, and wrap.
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.getByRole("radio", { name: /Keep it until the weekend/ }).isChecked(), true);
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.getByRole("radio", { name: /Collect it from the shop/ }).isChecked(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("radio-group under reduced motion: the dot shows whole at once", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("radio-group", "stack"), { reduced: true });
  try {
    await page.getByRole("radio", { name: /Deliver it to my door/ }).check();
    const seen = await page.evaluate(() => {
      const ring = document.querySelectorAll('[data-element="radio-group"] [data-part="ring"]')[1];
      return { scale: getComputedStyle(ring, "::after").scale, running: document.getAnimations().length };
    });
    assert.deepEqual(seen, { scale: "1", running: 0 });
  } finally {
    await context.close();
  }
});

test("switch: a checkbox with role switch, Space flips it and the label stays; the thumb slides with motion and is at its end at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("switch", "inline"), { reduced });
    try {
      const sw = page.getByRole("switch", { name: "Send me service reminders" });
      await sw.focus();
      assert.equal(await sw.isChecked(), false);
      await watchMotion(page, '[data-part="thumb"]');
      await page.keyboard.press("Space");
      assert.equal(await sw.isChecked(), true);
      const running = await page.evaluate(() => document.querySelector('[data-part="thumb"]').getAnimations().length);
      if (reduced) {
        assert.equal(running, 0);
        const moved = await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="thumb"]')).translate);
        assert.notEqual(moved, "none");
      } else {
        assert.ok((await motionSeen(page)).length > 0, "with motion the thumb slides");
      }
      await page.keyboard.press("Space");
      assert.equal(await sw.isChecked(), false);
    } finally {
      await context.close();
    }
  }
});

test("rating: the arrow keys choose a star, the stars up to it fill and the caption names it; under the pointer the caption names the pointed star", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("rating", "stars"));
  const seen = async () => {
    await page.waitForFunction(() => document.querySelector('[data-element="rating"]').getAnimations({ subtree: true }).length === 0);
    return page.evaluate(() => {
      const root = document.querySelector('[data-element="rating"]');
      const filled = [...root.querySelectorAll('[data-part="shape"]')].map((s) => getComputedStyle(s).fill !== "rgba(0, 0, 0, 0)" && getComputedStyle(s).fill !== "transparent");
      const caption = [...root.querySelectorAll('[data-part="caption"] > span')].filter((s) => getComputedStyle(s).visibility === "visible").map((s) => s.textContent);
      return { filled, caption };
    });
  };
  try {
    assert.deepEqual(await seen(), { filled: [false, false, false, false, false], caption: ["Not rated yet"] });
    const clear = page.getByRole("radio", { name: "No rating" });
    assert.equal(await clear.getAttribute("value"), "");
    const clearShown = () => page.locator('[data-element="rating"] [data-part="clear"]').evaluate((el) => el.getBoundingClientRect().width > 4);
    assert.equal(await clearShown(), false, "no rating is out of sight while nothing is chosen");
    // A star's place in the group is its value ("3 of 6"): no rating is the last radio.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-element="rating"] input[type="radio"]')].map((r) => r.value)), ["1", "2", "3", "4", "5", ""]);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.value), "1", "Tab lands on the first star");
    assert.equal(await clearShown(), false, "no rating stays out of sight while nothing is chosen");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    assert.equal(await page.getByRole("radio", { name: "Great" }).isChecked(), true);
    assert.equal(await clearShown(), true, "no rating shows once a star is chosen");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
    assert.equal(await clear.isChecked(), true, "the arrow keys wrap from the first star to no rating");
    assert.equal(await clearShown(), true, "no rating shows while it has keyboard focus");
    await page.mouse.move(1, 1);
    assert.deepEqual(await seen(), { filled: [false, false, false, false, false], caption: ["Not rated yet"] });
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.getByRole("radio", { name: "Excellent" }).isChecked(), true, "and wrap from it to the last star");
    await page.keyboard.press("ArrowLeft");
    await page.mouse.move(1, 1);
    assert.deepEqual(await seen(), { filled: [true, true, true, true, false], caption: ["Great"] });
    await page.locator('[data-part="star"]').nth(1).hover();
    assert.deepEqual((await seen()).caption, ["Fair"]);
  } finally {
    await context.close();
  }
});

test("rating under reduced motion: the chosen star does not pop", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("rating", "stars"), { reduced });
    try {
      await page.keyboard.press("Tab");
      await watchMotion(page, '[data-element="rating"]', { subtree: true });
      await page.keyboard.press("ArrowRight");
      const running = await page.evaluate(() => document.querySelector('[data-element="rating"]').getAnimations({ subtree: true }).length);
      if (reduced) assert.equal(running, 0);
      else assert.ok((await motionSeen(page)).length > 0, "with motion the chosen star pops");
    } finally {
      await context.close();
    }
  }
});

test("choice-cards multiple: no card is chosen for the person at rest (each one adds to the price)", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("choice-cards", "multiple"));
  try {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[data-element="choice-cards"] input')].map((i) => i.checked)), [false, false, false]);
  } finally {
    await context.close();
  }
});

test("selection, hover over an invalid control keeps the alert edge: checkbox, radio-group, choice-cards and rating", { skip: noBrowser }, async () => {
  // Each case: the element, how to mark it invalid, the part the pointer rests on, and the parts whose edge must hold.
  const cases = [
    { id: "checkbox", form: "single", invalid: '[data-element="checkbox"] input', hover: '[data-part="option"]', edge: ['[data-part="box"]'], prop: "borderColor" },
    { id: "radio-group", form: "stack", invalid: '[data-element="radio-group"]', hover: '[data-part="option"]:nth-child(2)', edge: ['[data-part="option"]:nth-child(2) [data-part="ring"]'], prop: "borderColor" },
    { id: "choice-cards", form: "single", invalid: '[data-element="choice-cards"]', hover: '[data-part="card"]:nth-child(2)', edge: ['[data-part="card"]:nth-child(2)', '[data-part="card"]:nth-child(2) [data-part="ring"]'], prop: "borderColor" },
    { id: "rating", form: "stars", invalid: '[data-element="rating"]', hover: '[data-part="star"]:nth-child(2)', edge: ['[data-part="star"]:nth-child(2) [data-part="shape"]', '[data-part="star"]:nth-child(5) [data-part="shape"]'], prop: "stroke" },
  ];
  for (const c of cases) {
    const { context, page } = await open(await pageFor(c.id, c.form), { reduced: true });
    try {
      const edges = () => page.evaluate(({ edge, prop }) => edge.map((sel) => getComputedStyle(document.querySelector(sel))[prop]), c);
      const plain = await edges();
      await page.locator(c.invalid).first().evaluate((el) => el.setAttribute("aria-invalid", "true"));
      await page.mouse.move(1, 1);
      const alert = await edges();
      assert.notDeepEqual(alert, plain, `${c.id}: invalid changes the edge`);
      await page.locator(c.hover).first().hover();
      assert.deepEqual(await edges(), alert, `${c.id}: the pointer does not take the alert edge away`);
    } finally {
      await context.close();
    }
  }
});

// The feedback family (C7). The toast region and the top banner add their own dismiss buttons, so with no script they
// promise nothing they cannot do.
// A leaving toast is removed when its own fade ends, on the page's real animation clock (not the faked one), so the
// test waits for it in real time.
const settled = async (locator, count) => {
  for (let i = 0; i < 40 && (await locator.count()) !== count; i++) await new Promise((r) => setTimeout(r, 50));
  return locator.count();
};

test("toast: Tab reaches the action, then the dismiss button the script adds; Enter dismisses and focus goes on in order", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("toast", "stack", { extra: '<button type="button" id="after">Next</button>' }), { reduced: true });
  try {
    const toast = page.locator('[data-part="toast"]');
    assert.equal(await toast.count(), 1);
    await page.keyboard.press("Tab");
    assert.equal(await focused(page), "Undo");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Dismiss");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector('[data-part="toast"]'));
    assert.equal(await page.evaluate(() => document.activeElement.id), "after", "focus moves to the next control, not to the page");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("toast: Escape in a toast dismisses it; a toast with an action never leaves by itself", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await page.clock.install();
    await page.goto(await pageFor("toast", "stack", { extra: '<button type="button" id="after">Next</button>' }));
    await page.clock.runFor(120000);
    assert.equal(await page.locator('[data-part="toast"]').count(), 1, "the toast with Undo is still there");
    await page.locator('[data-part="action"]').focus();
    await page.keyboard.press("Escape");
    assert.equal(await settled(page.locator('[data-part="toast"]'), 0), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), "after");
  } finally {
    await context.close();
  }
});

test("toast: one with no action leaves after its time, and every timer stops while the pointer is over the region or focus is in it", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await page.clock.install();
    await page.goto(await pageFor("toast", "stack", { extra: '<button type="button" id="after">Next</button>' }));
    const add = () => page.evaluate(() => document.querySelector('[data-part="stack"]').insertAdjacentHTML("beforeend", '<li data-part="toast" data-tone="success"><p data-part="message">Photos saved</p></li>'));
    const saved = page.locator('[data-part="toast"]', { hasText: "Photos saved" });
    const state = () => page.locator('[data-element="toast"]').getAttribute("data-state");
    await add();
    await page.clock.runFor(1000);
    assert.equal(await saved.locator('[data-part="close"]').count(), 1, "the script gives an added toast its dismiss button");
    await page.clock.runFor(6000);
    assert.equal(await saved.count(), 1, "still there before its time");
    await saved.hover();
    assert.equal(await state(), "paused");
    await page.clock.runFor(30000);
    assert.equal(await saved.count(), 1, "paused under the pointer");
    await page.mouse.move(1, 1);
    assert.equal(await state(), "running");
    await page.locator('[data-part="action"]').focus();
    assert.equal(await state(), "paused");
    await page.clock.runFor(30000);
    assert.equal(await saved.count(), 1, "paused while focus is in the region");
    await page.locator("#after").focus();
    assert.equal(await state(), "running");
    await page.clock.runFor(3000);
    assert.equal(await settled(saved, 0), 0, "gone once its time has run out");
    assert.equal(await page.locator('[data-part="toast"]').count(), 1, "the toast with an action stays");
  } finally {
    await context.close();
  }
});

test("toast under reduced motion: a dismissed toast only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("toast", "stack"), { reduced });
    try {
      await watchMotion(page, '[data-part="toast"]');
      await page.locator('[data-part="close"]').click();
      const running = await motionSeen(page);
      if (reduced) assert.deepEqual(running, ["opacity"]);
      else assert.ok(running.includes("translate") && running.includes("opacity"), `with motion it sinks and fades: ${running}`);
      await page.waitForFunction(() => !document.querySelector('[data-part="toast"]'));
    } finally {
      await context.close();
    }
  }
});

test("top-banner: Tab reaches the link, then the dismiss button the script adds; Enter hides the banner and focus goes on in order", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("top-banner", "strip", { extra: '<button type="button" id="after">Next</button>' }), { reduced: true });
  try {
    await page.evaluate(() => document.querySelector('[data-element="top-banner"]').insertAdjacentHTML("beforebegin", '<button type="button" id="before">Back</button>'));
    await page.locator("#before").focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "A");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Dismiss notice");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector('[data-element="top-banner"]').hidden);
    assert.equal(await page.locator('[data-element="top-banner"]').getAttribute("data-state"), "closed");
    assert.equal(await page.evaluate(() => document.activeElement.id), "after", "focus moves to the next control after the banner");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "before", "and the order around it is kept");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("top-banner under reduced motion: dismissal only fades", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("top-banner", "strip"), { reduced });
    try {
      await watchMotion(page, '[data-element="top-banner"]');
      await page.locator('[data-part="close"]').click();
      const running = await motionSeen(page);
      if (reduced) assert.deepEqual(running, ["opacity"]);
      else assert.ok(running.includes("translate") && running.includes("opacity"), `with motion it rises and fades: ${running}`);
      await page.waitForFunction(() => document.querySelector('[data-element="top-banner"]').hidden);
    } finally {
      await context.close();
    }
  }
});
