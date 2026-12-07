// The behavior of more kinetic text in a real browser: the sheen, typewriter, scroll reveal, parallax layer and
// spotlight surface each show their whole content in the first frame and with no script, move only as their own
// moment asks (a glint once in view, typing once on entry from below, steps entering from below, a picture drifting
// with the scroll, a lamp after a fine pointer), give assistive technology the content once, stop by themselves, and
// under reduced motion (and the still look for the parallax) do not move at all. Each page holds the element alone in
// the Swiss look on the synthetic Brand, with the classic runtime and the element script.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-kinetic-text-more-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; with `below` the element starts under the first view, and a tall space after
// it lets it scroll through the view; with `still` the page wears the still look; `look` and `theme` pick another
// look and scheme.
async function pageFor(id, form, { below = false, still = false, look: lookName = "Swiss", theme = "light" } = {}) {
  const item = byId(id);
  const look = await presetLook(lookName);
  let html = await barePage({ item, form, look, theme, rel: "./", scripts: await itemScripts([item]) });
  if (below) html = html.replace('<main class="fixture-family">', '<main class="fixture-family">\n<div style="block-size: 150vh"></div>').replace("\n</main>", '\n<div style="block-size: 150vh"></div>\n</main>');
  if (still) html = html.replace("<html ", '<html data-lz-motion="still" ');
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, scripts = true, touch = false, width = 1280 } = {}) {
  const options = { viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: scripts };
  if (touch) Object.assign(options, { hasTouch: true, isMobile: true });
  const context = await (await sharedBrowser()).newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const ROOT = (id) => `[data-element="${id}"]`;
// The element's first form, its default.
const FORM = (id) => byId(id).forms[0].id;
// Reduced motion asked for while the page is open.
const reduce = (page) => page.emulateMedia({ reducedMotion: "reduce" });
// The animations running on an element and everything inside it, pseudo-elements included.
const running = (page, id) => page.locator(ROOT(id)).evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
const wait = (page, ms) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const scrollTo = (page, id) => page.locator(ROOT(id)).evaluate((el) => el.scrollIntoView({ block: "center" }));
const state = (page, id) => page.locator(ROOT(id)).getAttribute("data-state");

// The text assistive technology gets from an element: its text with aria-hidden and hidden parts left out, spaces
// collapsed.
const spokenText = (page, id) =>
  page.evaluate((sel) => {
    const walk = (n) => {
      if (n.nodeType === Node.TEXT_NODE) return n.data;
      if (n.nodeType !== Node.ELEMENT_NODE || n.hidden || n.getAttribute("aria-hidden") === "true") return "";
      return [...n.childNodes].map(walk).join(" ");
    };
    return walk(document.querySelector(sel)).replace(/\s+/g, " ").trim();
  }, ROOT(id));
// The text a sighted reader sees (text painted clear is left out).
const seenText = (page, id) =>
  page.locator(ROOT(id)).evaluate((root) => {
    const walk = (n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const style = getComputedStyle(n.parentElement);
        const alpha = Number((style.color.match(/[\d.]+(?=\))/) ?? ["1"])[0]);
        return style.color === "rgba(0, 0, 0, 0)" || (style.color.startsWith("rgba") && alpha === 0) ? "" : n.data;
      }
      if (n.nodeType !== Node.ELEMENT_NODE || !n.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return "";
      return [...n.childNodes].map(walk).join(" ");
    };
    return walk(root).replace(/\s+/g, " ").trim();
  });
const opacities = (page, sel) => page.locator(sel).evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));

const SHEEN = "every wheel still comes back within the week";
const TYPE = "Tell us what the bike does, and we will tell you what it needs.";
const STEPS = [
  "Drop it off",
  "Leave the bike at the bench any weekday from 8. A first check needs no booking.",
  "Hear the quote",
  "We call within two hours with the price and the time it takes, before any work starts.",
  "Ride it home",
  "Collect it the same week, cleaned and tested, with a note of everything we changed.",
].join(" ");
const CAPTION = "The back bench, where every wheel is trued by hand.";
const LAMP = "Bench nights Every Thursday from 6 to 9 the back bench is yours. Bring your bike, use our stands and tools, and ask a mechanic when you get stuck.";
const CASES = [["sheen", FORM("sheen"), SHEEN], ["typewriter", "line", TYPE], ["scroll-reveal", "rise", STEPS], ["parallax-layer", "frame", CAPTION], ["spotlight-surface", "lamp", LAMP]];

test("kinetic text, more: with no script each element shows its whole content, in view and below", { skip: noBrowser }, async () => {
  for (const [id, form, text] of CASES) {
    for (const below of [false, true]) {
      const { context, page } = await open(await pageFor(id, form, { below }), { scripts: false });
      try {
        await page.locator(ROOT(id)).evaluate((el) => el.scrollIntoView({ block: "center" }));
        assert.equal(await seenText(page, id), text, `${id} below=${below}`);
        assert.equal(await spokenText(page, id), text, `${id} below=${below}`);
        assert.deepEqual(await opacities(page, `${ROOT(id)}, ${ROOT(id)} *`).then((o) => o.filter((v) => v !== 1)), [], id);
      } finally {
        await context.close();
      }
    }
  }
});

test("sheen: the default is never a heading; in the first view the glint runs once and is gone", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("sheen", FORM("sheen")));
  try {
    const root = page.locator(ROOT("sheen"));
    assert.equal(await root.evaluate((el) => /^H[1-6]$/.test(el.tagName) || el.querySelector("h1, h2, h3, h4, h5, h6") !== null || el.closest("h1, h2, h3, h4, h5, h6") !== null), false);
    assert.equal(await root.getAttribute("data-lz-ready"), "", "the script ran");
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "played", ROOT("sheen"), { timeout: 3000 });
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "the glint is gone after its run");
    assert.equal(await seenText(page, "sheen"), SHEEN);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("sheen: below the view it waits; on view the glint runs once along the rule, adding nothing to the page", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("sheen", FORM("sheen"), { below: true }));
  try {
    const root = page.locator(ROOT("sheen"));
    assert.equal(await state(page, "sheen"), null, "nothing played while below");
    await watchMotion(page, ROOT("sheen"), { subtree: true });
    await scrollTo(page, "sheen");
    const seen = await motionSeen(page);
    assert.ok(seen.includes("backgroundPosition"), `the glint travels: ${seen}`);
    assert.equal(await state(page, "sheen"), "playing");
    assert.equal(await root.evaluate((el) => el.children.length), 0, "no part is added for the glint");
    assert.equal(await spokenText(page, "sheen"), SHEEN);
    assert.deepEqual(await opacities(page, ROOT("sheen")), [1], "the words stay solid while it passes");
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "played", ROOT("sheen"), { timeout: 3000 });
    // Once: scrolled away and back, it does not pass again.
    await page.evaluate(() => scrollTo(0, 0));
    await frames(page);
    await watchMotion(page, ROOT("sheen"), { subtree: true });
    await scrollTo(page, "sheen");
    assert.deepEqual(await motionSeen(page, { none: true }), []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("sheen: under reduced motion no glint ever passes", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("sheen", FORM("sheen"), { below: true }), { reduced: true });
  try {
    assert.equal(await page.locator(ROOT("sheen")).getAttribute("data-lz-ready"), "", "the script ran");
    await watchMotion(page, ROOT("sheen"), { subtree: true });
    await scrollTo(page, "sheen");
    assert.deepEqual(await motionSeen(page, { none: true }), []);
    await wait(page, 200);
    assert.equal(await state(page, "sheen"), null);
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    assert.equal(await seenText(page, "sheen"), SHEEN);
  } finally {
    await context.close();
  }
});

const typed = (page) => page.locator(`${ROOT("typewriter")} [data-part="typed"] [data-part="done"]`).evaluate((el) => el.textContent.length).catch(() => -1);
const typing = (page) => page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "typing", ROOT("typewriter"), { timeout: 3000 });
const height = (page) => page.locator(ROOT("typewriter")).evaluate((el) => el.getBoundingClientRect().height);

test("typewriter: in the first view it stands whole and never types", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("typewriter", "line"));
  try {
    assert.equal(await page.locator(ROOT("typewriter")).getAttribute("data-lz-ready"), "", "the script ran");
    await wait(page, 500);
    assert.equal(await state(page, "typewriter"), null);
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).count(), 0);
    assert.equal(await seenText(page, "typewriter"), TYPE);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("typewriter: from below it types the sentence in once, read whole throughout, with no jump, and ends plain within 5 s", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("typewriter", "line", { below: true }));
  try {
    const before = await height(page);
    assert.equal(await seenText(page, "typewriter"), TYPE, "whole while below");
    const start = Date.now();
    await scrollTo(page, "typewriter");
    await typing(page);
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).getAttribute("aria-hidden"), "true");
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="caret"]`).count(), 1, "a caret rides the typed letters");
    const counts = [];
    for (let i = 0; i < 4; i++) {
      counts.push(await typed(page));
      assert.equal(await spokenText(page, "typewriter"), TYPE, "assistive technology reads the whole sentence once");
      assert.equal(await height(page), before, "the line never jumps");
      await wait(page, 120);
    }
    assert.ok(counts.every((c, i) => c >= 0 && (i === 0 || c >= counts[i - 1])) && counts.at(-1) > counts[0], `typed letters grow: ${counts}`);
    assert.ok(counts[0] < TYPE.length, "it starts short of the whole sentence");
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("typewriter"), { timeout: 5000 });
    assert.ok(Date.now() - start < 5500, "it stops by itself within 5 s");
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).count(), 0, "the typed copy is gone");
    assert.equal(await seenText(page, "typewriter"), TYPE);
    assert.equal(await spokenText(page, "typewriter"), TYPE);
    // Once: scrolled away and back, it does not type again.
    await page.evaluate(() => scrollTo(0, 0));
    await frames(page);
    await scrollTo(page, "typewriter");
    await wait(page, 300);
    assert.equal(await state(page, "typewriter"), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("typewriter: printed while it types, the whole sentence prints", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("typewriter", "line", { below: true }));
  try {
    await scrollTo(page, "typewriter");
    await typing(page);
    await page.emulateMedia({ media: "print" });
    assert.equal(await seenText(page, "typewriter"), TYPE);
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).evaluate((el) => getComputedStyle(el).display), "none");
  } finally {
    await context.close();
  }
});

test("typewriter: under reduced motion it never types", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("typewriter", "line", { below: true }), { reduced: true });
  try {
    assert.equal(await page.locator(ROOT("typewriter")).getAttribute("data-lz-ready"), "", "the script ran");
    await scrollTo(page, "typewriter");
    await wait(page, 400);
    assert.equal(await state(page, "typewriter"), null);
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).count(), 0);
    assert.equal(await seenText(page, "typewriter"), TYPE);
  } finally {
    await context.close();
  }
});

const ITEMS = `${ROOT("scroll-reveal")} [data-part="item"]`;

test("scroll-reveal: in the first view nothing is hidden or moves", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("scroll-reveal", "rise"));
  try {
    assert.equal(await page.locator(ROOT("scroll-reveal")).getAttribute("data-lz-ready"), "", "the script ran");
    await wait(page, 300);
    assert.equal(await state(page, "scroll-reveal"), null);
    assert.deepEqual(await opacities(page, ITEMS), [1, 1, 1]);
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("scroll-reveal: below the view the steps wait, then enter one after another on view and end visible", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
  try {
    assert.equal(await state(page, "scroll-reveal"), "waiting");
    await watchMotion(page, ITEMS);
    await scrollTo(page, "scroll-reveal");
    const seen = await motionSeen(page);
    assert.ok(seen.includes("opacity") && seen.includes("transform"), `the steps rise in: ${seen}`);
    const delays = await page.locator(ITEMS).evaluateAll((els) => els.map((el) => el.getAnimations()[0]?.effect.getTiming().delay ?? -1));
    assert.ok(delays.every((d, i) => d >= 0 && (i === 0 || d > delays[i - 1])), `one after another: ${delays}`);
    await settle(page);
    assert.equal(await state(page, "scroll-reveal"), "shown");
    assert.deepEqual(await opacities(page, ITEMS), [1, 1, 1]);
    assert.equal(await spokenText(page, "scroll-reveal"), STEPS);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("scroll-reveal: printed before it was seen, every step prints", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
  try {
    assert.equal(await state(page, "scroll-reveal"), "waiting");
    await page.emulateMedia({ media: "print" });
    assert.deepEqual(await opacities(page, ITEMS), [1, 1, 1]);
  } finally {
    await context.close();
  }
});

test("scroll-reveal: under reduced motion nothing waits and nothing moves", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("scroll-reveal", "rise", { below: true }), { reduced: true });
  try {
    assert.equal(await page.locator(ROOT("scroll-reveal")).getAttribute("data-lz-ready"), "", "the script ran");
    assert.equal(await state(page, "scroll-reveal"), null);
    assert.deepEqual(await opacities(page, ITEMS), [1, 1, 1]);
    await watchMotion(page, ITEMS);
    await scrollTo(page, "scroll-reveal");
    assert.deepEqual(await motionSeen(page, { none: true }), []);
  } finally {
    await context.close();
  }
});

// The picture's drift (translateY in px) and whether it covers its frame, with the frame's top at `at` of the view height.
async function drift(page, at) {
  await page.locator(`${ROOT("parallax-layer")} [data-part="frame"]`).evaluate((frame, k) => {
    const top = frame.getBoundingClientRect().top + scrollY;
    scrollTo(0, top - innerHeight * k);
  }, at);
  await frames(page);
  return page.locator(`${ROOT("parallax-layer")} [data-part="frame"]`).evaluate((frame) => {
    const layer = frame.querySelector('[data-part="layer"]');
    const f = frame.getBoundingClientRect();
    const l = layer.getBoundingClientRect();
    const t = getComputedStyle(layer).transform;
    return { y: t === "none" ? 0 : new DOMMatrixReadOnly(t).m42, transform: t, covers: l.top <= f.top + 0.5 && l.bottom >= f.bottom - 0.5 && l.left <= f.left + 0.5 && l.right >= f.right - 0.5 };
  });
}

test("parallax-layer: the picture drifts with the scroll and always covers its frame", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("parallax-layer", "frame", { below: true }));
  try {
    const low = await drift(page, 0.75);
    const mid = await drift(page, 0.35);
    const high = await drift(page, 0);
    assert.ok(low.covers && mid.covers && high.covers, JSON.stringify({ low, mid, high }));
    assert.ok(Math.abs(low.y - high.y) > 4, `it drifts: ${low.y} then ${high.y}`);
    assert.ok(low.y < mid.y && mid.y < high.y, `slower than the page, one way: ${low.y}, ${mid.y}, ${high.y}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("parallax-layer: under reduced motion and on the still look the picture rests", { skip: noBrowser }, async () => {
  for (const [label, url, opts] of [["reduced", await pageFor("parallax-layer", "frame", { below: true }), { reduced: true }], ["still", await pageFor("parallax-layer", "frame", { below: true, still: true }), {}]]) {
    const { context, page } = await open(url, opts);
    try {
      for (const at of [0.75, 0.35, 0]) {
        const d = await drift(page, at);
        assert.equal(d.transform, "none", `${label} at ${at}`);
        assert.ok(d.covers, `${label} at ${at}`);
      }
    } finally {
      await context.close();
    }
  }
});

test("scroll-reveal: reduced motion asked for with a looping animation in a step still settles every step, throwing nothing", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
  try {
    assert.equal(await state(page, "scroll-reveal"), "waiting");
    const looping = await page.locator(`${ROOT("scroll-reveal")} > [data-part="item"]`).first().evaluate((item) => {
      const a = item.animate({ opacity: [1, 0.6] }, { duration: 400, iterations: Infinity });
      return a.effect.getComputedTiming().endTime === Infinity;
    });
    assert.ok(looping, "the step holds an animation with no end");
    await reduce(page);
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "shown", ROOT("scroll-reveal"), { timeout: 3000 });
    assert.equal(await page.locator(`${ROOT("scroll-reveal")} [data-waiting]`).count(), 0, "no step waits");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

const SPOT = ROOT("spotlight-surface");
const LAMP_TEXT = "Every Thursday from 6 to 9 the back bench is yours.";
const lamp = (page) => page.locator(SPOT).evaluate((el) => [getComputedStyle(el).getPropertyValue("--spotlight-x").trim(), getComputedStyle(el).getPropertyValue("--spotlight-y").trim()]);
const pointAt = async (page, fx, fy) => {
  const box = await page.locator(SPOT).boundingBox();
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 });
};

test("spotlight-surface: at rest the lamp is parked; a fine pointer leads it, and leaving parks it again", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("spotlight-surface", "lamp"));
  try {
    const root = page.locator(SPOT);
    assert.equal(await root.getAttribute("data-lz-ready"), "", "the script ran");
    assert.equal(await state(page, "spotlight-surface"), "still");
    const rest = await lamp(page);
    await pointAt(page, 0.8, 0.6);
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "lit", SPOT, { timeout: 2000 });
    await page.waitForFunction((sel) => Math.abs(parseFloat(getComputedStyle(document.querySelector(sel)).getPropertyValue("--spotlight-x")) - 80) < 3, SPOT, { timeout: 3000 });
    const right = await lamp(page);
    await pointAt(page, 0.2, 0.6);
    await page.waitForFunction((sel) => Math.abs(parseFloat(getComputedStyle(document.querySelector(sel)).getPropertyValue("--spotlight-x")) - 20) < 3, SPOT, { timeout: 3000 });
    assert.notDeepEqual(right, rest);
    await page.mouse.move(2, 2);
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "still", SPOT, { timeout: 2000 });
    await settle(page);
    assert.deepEqual(await lamp(page), rest);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("spotlight-surface: the lamp glides after the pointer with the motion tokens", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("spotlight-surface", "lamp"));
  try {
    await watchMotion(page, SPOT);
    await pointAt(page, 0.8, 0.6);
    const seen = await motionSeen(page);
    assert.ok(seen.includes("--spotlight-x"), `the lamp moves: ${seen}`);
  } finally {
    await context.close();
  }
});

test("spotlight-surface: on touch and under reduced motion the lamp stays parked", { skip: noBrowser }, async () => {
  for (const [label, opts] of [["touch", { touch: true }], ["reduced", { reduced: true }]]) {
    const { context, page } = await open(await pageFor("spotlight-surface", "lamp"), opts);
    try {
      assert.equal(await page.locator(SPOT).getAttribute("data-lz-ready"), "", `${label}: the script ran`);
      const rest = await lamp(page);
      await pointAt(page, 0.8, 0.6);
      await wait(page, 300);
      assert.equal(await state(page, "spotlight-surface"), "still", label);
      assert.equal(await page.locator(SPOT).evaluate((el) => el.style.getPropertyValue("--lz-px")), "", label);
      assert.deepEqual(await lamp(page), rest, label);
    } finally {
      await context.close();
    }
  }
});

test("spotlight-surface: the light never blocks selecting the text", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("spotlight-surface", "lamp"));
  try {
    const text = page.locator(`${SPOT} [data-part="text"]`);
    const box = await text.boundingBox();
    const hit = await page.evaluate(([x, y, sel]) => document.elementFromPoint(x, y)?.closest(sel) !== null, [box.x + box.width / 2, box.y + 4, `${ROOT("spotlight-surface")} [data-part="text"]`]);
    assert.ok(hit, "the text is what the pointer meets");
    await page.mouse.move(box.x + 2, box.y + 6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + 6, { steps: 6 });
    await page.mouse.up();
    const picked = await page.evaluate(() => getSelection().toString());
    assert.ok(picked.length > 10 && LAMP_TEXT.startsWith(picked.trim().slice(0, 5)), `selected: ${picked}`);
  } finally {
    await context.close();
  }
});

// Reduced motion asked for after the page opened: motion already under way stops at once and leaves the content whole,
// and motion not yet started never plays.
test("sheen: reduced motion asked for while the glint runs stops it at once; asked for before the words scroll in, nothing runs", { skip: noBrowser }, async () => {
  {
    const { context, page, errors } = await open(await pageFor("sheen", FORM("sheen"), { below: true }));
    try {
      await watchMotion(page, ROOT("sheen"), { subtree: true });
      await scrollTo(page, "sheen");
      await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "playing", ROOT("sheen"), { timeout: 3000 });
      assert.notDeepEqual(await motionSeen(page), [], "the glint was moving");
      await reduce(page);
      await frames(page);
      assert.equal(await running(page, "sheen"), 0, "nothing runs after");
      await watchMotion(page, ROOT("sheen"), { subtree: true });
      await wait(page, 300);
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.equal(await seenText(page, "sheen"), SHEEN);
      assert.equal(await spokenText(page, "sheen"), SHEEN);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("sheen", FORM("sheen"), { below: true }));
    try {
      await reduce(page);
      await watchMotion(page, ROOT("sheen"), { subtree: true });
      await scrollTo(page, "sheen");
      await wait(page, 300);
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.equal(await state(page, "sheen"), null);
      assert.equal(await seenText(page, "sheen"), SHEEN);
    } finally {
      await context.close();
    }
  }
});

test("typewriter: reduced motion asked for while it types ends the typing at once; asked for before it scrolls in, it never types", { skip: noBrowser }, async () => {
  {
    const { context, page, errors } = await open(await pageFor("typewriter", "line", { below: true }));
    try {
      await scrollTo(page, "typewriter");
      await typing(page);
      await reduce(page);
      await frames(page);
      assert.equal(await state(page, "typewriter"), null);
      assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).count(), 0);
      await watchMotion(page, ROOT("typewriter"), { subtree: true });
      await wait(page, 300);
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.equal(await seenText(page, "typewriter"), TYPE);
      assert.equal(await spokenText(page, "typewriter"), TYPE);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("typewriter", "line", { below: true }));
    try {
      await reduce(page);
      await scrollTo(page, "typewriter");
      await wait(page, 400);
      assert.equal(await state(page, "typewriter"), null);
      assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).count(), 0);
      assert.equal(await seenText(page, "typewriter"), TYPE);
    } finally {
      await context.close();
    }
  }
});

test("typewriter: in forced colors the sentence paints once while it types", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("typewriter", "line", { below: true }));
  try {
    await scrollTo(page, "typewriter");
    await typing(page);
    await page.emulateMedia({ forcedColors: "active" });
    assert.equal(await page.locator(`${ROOT("typewriter")} [data-part="typed"]`).evaluate((el) => getComputedStyle(el).display), "none");
  } finally {
    await context.close();
  }
});

const itemsAtRest = (page) => page.locator(ITEMS).evaluateAll((els) => els.map((el) => [Number(getComputedStyle(el).opacity), getComputedStyle(el).transform, getComputedStyle(el, "::before").transform]));
const REST = [[1, "none", "none"], [1, "none", "none"], [1, "none", "none"]];

test("scroll-reveal: reduced motion asked for while the steps enter ends their entrance at once; asked for before they scroll in, nothing moves", { skip: noBrowser }, async () => {
  {
    const { context, page, errors } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
    try {
      await scrollTo(page, "scroll-reveal");
      await page.waitForFunction((sel) => document.querySelector(sel).getAnimations({ subtree: true }).length > 0, ROOT("scroll-reveal"), { timeout: 3000 });
      await reduce(page);
      await frames(page);
      assert.equal(await running(page, "scroll-reveal"), 0, "nothing runs after");
      assert.deepEqual(await itemsAtRest(page), REST);
      await watchMotion(page, ITEMS);
      await wait(page, 300);
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.equal(await spokenText(page, "scroll-reveal"), STEPS);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
    try {
      await reduce(page);
      await watchMotion(page, ITEMS);
      await scrollTo(page, "scroll-reveal");
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.deepEqual(await itemsAtRest(page), REST);
    } finally {
      await context.close();
    }
  }
});

test("scroll-reveal: steps jumped past (the page sent below them at once) are shown at once, with no entrance", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("scroll-reveal", "rise", { below: true }));
  try {
    assert.equal(await state(page, "scroll-reveal"), "waiting");
    await watchMotion(page, ITEMS);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await frames(page);
    await frames(page);
    assert.ok(await page.locator(ROOT("scroll-reveal")).evaluate((el) => el.getBoundingClientRect().bottom < 0), "the steps are above the view");
    assert.equal(await state(page, "scroll-reveal"), "shown");
    assert.deepEqual(await itemsAtRest(page), REST);
    await scrollTo(page, "scroll-reveal");
    await wait(page, 200);
    assert.deepEqual(await motionSeen(page, { none: true }), []);
  } finally {
    await context.close();
  }
});

test("spotlight-surface: reduced motion asked for while the lamp is led parks it at once; after that the pointer moves nothing", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("spotlight-surface", "lamp"));
  try {
    const rest = await lamp(page);
    await watchMotion(page, SPOT);
    await pointAt(page, 0.8, 0.6);
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "lit", SPOT, { timeout: 2000 });
    assert.ok((await motionSeen(page)).includes("--spotlight-x"), "the lamp was moving");
    await reduce(page);
    await frames(page);
    assert.equal(await state(page, "spotlight-surface"), "still");
    assert.equal(await running(page, "spotlight-surface"), 0, "nothing runs after");
    await watchMotion(page, SPOT);
    await pointAt(page, 0.3, 0.4);
    await wait(page, 300);
    assert.deepEqual(await motionSeen(page, { none: true }), []);
    assert.equal(await state(page, "spotlight-surface"), "still");
    assert.deepEqual(await lamp(page), rest);
    assert.equal(await seenText(page, "spotlight-surface"), LAMP);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// The ink against the brightest light an element lays under its words: the sheen's glint at its peak over the page,
// and the spotlight's lit core over the surface, each resolved by the browser in the look and scheme.
test("sheen and spotlight-surface: the ink keeps 4.5:1 over the glint's peak and the lamp's lit core, in every look and scheme", { skip: noBrowser }, async () => {
  for (const look of ["Swiss", "Studio", "Circuit"]) {
    for (const theme of ["light", "dark"]) {
      for (const [id, light] of [["sheen", "--sheen-glint"], ["spotlight-surface", "--spotlight-core"]]) {
        const { context, page } = await open(await pageFor(id, FORM(id), { look, theme }));
        try {
          const r = await page.locator(ROOT(id)).evaluate(async (root, name) => {
            if (root.dataset.element === "spotlight-surface") root.setAttribute("data-state", "lit");
            await new Promise((done) => setTimeout(done, 50));
            await Promise.allSettled(root.getAnimations().map((a) => a.finished));
            const canvas = document.createElement("canvas");
            canvas.width = 1;
            canvas.height = 1;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            const resolve = (value) => {
              const probe = document.createElement("i");
              probe.style.backgroundColor = value;
              root.append(probe);
              const c = getComputedStyle(probe).backgroundColor;
              probe.remove();
              return c;
            };
            const layer = (...colors) => {
              ctx.clearRect(0, 0, 1, 1);
              for (const c of colors) {
                ctx.fillStyle = c;
                ctx.fillRect(0, 0, 1, 1);
              }
              return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
            };
            // The page's ground under the element: the first ancestor (or the root) with a painted background.
            let ground = "rgb(255, 255, 255)";
            for (let n = root; n; n = n.parentElement) {
              const bg = getComputedStyle(n).backgroundColor;
              if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
                ground = bg;
                break;
              }
            }
            const glow = getComputedStyle(root).getPropertyValue(name).trim();
            const inks = root.dataset.element === "sheen" ? [getComputedStyle(root).color] : ["title", "text"].map((p) => getComputedStyle(root.querySelector(`[data-part="${p}"]`)).color);
            const lum = (c) => {
              const [R, G, B] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
              return 0.2126 * R + 0.7152 * G + 0.0722 * B;
            };
            const ratios = inks.map((ink) => {
              const [l1, l2] = [lum(layer(ground, resolve(glow))), lum(layer(ground, resolve(glow), ink))].sort((x, y) => y - x);
              return (l1 + 0.05) / (l2 + 0.05);
            });
            return { glow, ratio: Math.min(...ratios) };
          }, light);
          assert.ok(r.glow !== "", `${look} ${theme} ${id}: ${light} is set`);
          assert.ok(r.ratio >= 4.5, `${look} ${theme} ${id}: ${r.ratio.toFixed(2)}:1`);
        } finally {
          await context.close();
        }
      }
    }
  }
});

test("sheen: the default is a rule under the words in running text, never a filled or edged badge", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("sheen", FORM("sheen")), { scripts: false });
  try {
    const s = await page.locator(ROOT("sheen")).evaluate((el) => {
      // Set inside a sentence, as it is used.
      const p = document.createElement("p");
      el.before(p);
      p.append("Spring is the busy season at the bench, and ", el, ".");
      const c = getComputedStyle(el);
      return { display: c.display, fill: c.backgroundColor, shadow: c.boxShadow, border: c.borderTopWidth, radius: c.borderTopLeftRadius, image: c.backgroundImage };
    });
    assert.equal(s.display, "inline", "it wraps with the sentence");
    assert.equal(s.fill, "rgba(0, 0, 0, 0)", "no plate");
    assert.equal(s.shadow, "none", "no edge");
    assert.equal(s.border, "0px", "no edge");
    assert.equal(s.radius, "0px", "no pill");
    assert.ok(s.image.includes("gradient"), "a rule under the words");
  } finally {
    await context.close();
  }
});

test("spotlight-surface: at rest the lamp's core is tighter and fainter than when lit", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("spotlight-surface", "lamp"));
  try {
    const read = () => page.locator(SPOT).evaluate((el) => [parseFloat(getComputedStyle(el).getPropertyValue("--spotlight-reach")), parseFloat(getComputedStyle(el).getPropertyValue("--spotlight-strength"))]);
    const [restReach, restStrength] = await read();
    await pointAt(page, 0.8, 0.6);
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "lit", SPOT, { timeout: 2000 });
    await settle(page);
    const [litReach, litStrength] = await read();
    assert.ok(restReach > 0 && restReach < litReach, `tighter at rest: ${restReach} then ${litReach}`);
    assert.ok(restStrength > 0 && restStrength < litStrength, `fainter at rest: ${restStrength} then ${litStrength}`);
  } finally {
    await context.close();
  }
});

test("spotlight-surface: in a narrow surface the passage keeps a readable line", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("spotlight-surface", "lamp"), { width: 390 });
  try {
    // A phone page: the fixture's wide page padding gives way to a phone's 16 px side margin. The 30-character floor
    // below assumes that margin: with the fixture's own padding a line holds about 24.
    await page.addStyleTag({ content: ".fixture-family { padding: 16px; }" });
    await page.evaluate(() => document.fonts.ready);
    const perLine = await page.locator(`${SPOT} [data-part="text"]`).evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return el.textContent.length / tops.size;
    });
    assert.equal(await page.locator(`${SPOT} [data-part="text"]`).evaluate((el) => getComputedStyle(el).fontSize), "16px", "the text steps down to the base size");
    const inset = await page.locator(SPOT).evaluate((el) => {
      const own = el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft) + parseFloat(getComputedStyle(el).borderLeftWidth);
      return [own - el.querySelector('[data-part="text"]').getBoundingClientRect().left, own - el.querySelector('[data-part="title"]').getBoundingClientRect().left];
    });
    assert.ok(inset.every((n) => n >= 7), `the title and text take back part of the surface's padding: ${inset}`);
    assert.ok(perLine >= 30, `about ${perLine.toFixed(1)} characters a line`);
  } finally {
    await context.close();
  }
});
