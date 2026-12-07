// The behavior of the compare slider, the carousel and the marquee, in a real browser: the keyboard path of each
// (exact keys and the aria-* or data-state they leave), the pause control of what moves by itself, and what each does
// under reduced motion and with no script. Each page holds the element alone in the Swiss look on the synthetic Brand,
// with the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-media-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; with script false the page carries no script at all.
async function pageFor(id, form, { script = true } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: script ? await itemScripts([item]) : [] });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, width = 1280, js = true, touch = false } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js, hasTouch: touch });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// --- compare-slider ---

const seam = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="compare-slider"]');
    const input = root.querySelector('[data-part="input"]');
    return { value: input.value, compare: root.style.getPropertyValue("--compare"), text: input.getAttribute("aria-valuetext"), clip: getComputedStyle(root.querySelector('[data-side="after"]')).clipPath };
  });

test("compare-slider: a named slider; arrow keys, Page Down, Home and End move the seam and its value text", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("compare-slider", "before-after"));
  try {
    const slider = page.getByRole("slider", { name: "The frame before and after the respray" });
    assert.equal(await slider.count(), 1);
    assert.equal(await page.locator('[data-element="compare-slider"]').getAttribute("data-lz-ready"), "");
    let s = await seam(page);
    assert.equal(s.text, "50% before, 50% after");
    const half = s.clip;
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "input");
    await page.keyboard.press("ArrowRight");
    s = await seam(page);
    assert.deepEqual([s.value, s.compare, s.text], ["51", "51", "51% before, 49% after"]);
    assert.notEqual(s.clip, half);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    assert.equal((await seam(page)).text, "49% before, 51% after");
    await page.keyboard.press("Home");
    s = await seam(page);
    assert.deepEqual([s.value, s.text], ["0", "0% before, 100% after"]);
    await page.keyboard.press("End");
    assert.equal((await seam(page)).text, "100% before, 0% after");
    await page.keyboard.press("PageDown");
    assert.equal((await seam(page)).value, "90");
    // A press on the stage puts the seam under the pointer.
    const box = await page.locator('[data-part="stage"]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2);
    const v = Number((await seam(page)).value);
    assert.ok(v > 18 && v < 32, `value ${v}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("compare-slider: the grip lifts on hover with a transition, and at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("compare-slider", "before-after"), { reduced });
    try {
      const grip = page.locator('[data-part="grip"]');
      const before = await grip.evaluate((el) => getComputedStyle(el).scale);
      await watchMotion(page, '[data-part="grip"]');
      const box = await page.locator('[data-part="stage"]').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const seen = await motionSeen(page, { none: reduced });
      await page.waitForTimeout(400);
      const lifted = await grip.evaluate((el) => getComputedStyle(el).scale);
      assert.equal(before, "none");
      assert.notEqual(lifted, "none", "the grip lifts");
      assert.deepEqual(seen, reduced ? [] : ["scale"]);
    } finally {
      await context.close();
    }
  }
});

test("compare-slider: a vertical touch swipe on the stage scrolls the page and leaves the seam where it is", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("compare-slider", "before-after"), { touch: true, width: 390 });
  try {
    await page.evaluate(() => (document.body.style.minBlockSize = "400vh"));
    const box = await page.locator('[data-part="stage"]').boundingBox();
    // A finger drawn upward from the middle of the stage.
    const cdp = await context.newCDPSession(page);
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let k = 1; k <= 10; k++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - k * 20 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => ({ scrolled: window.scrollY > 50, value: document.querySelector('[data-part="input"]').value }));
    assert.deepEqual(seen, { scrolled: true, value: "50" });
  } finally {
    await context.close();
  }
});

test("compare-slider with no script at 390: every tag word stays on one line", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("compare-slider", "before-after", { script: false }), { js: false, width: 390 });
  try {
    const split = await page.evaluate(() => {
      const out = [];
      for (const tag of document.querySelectorAll('[data-part="tag"]')) {
        const text = tag.firstChild;
        for (const m of text.data.matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(text, m.index);
          r.setEnd(text, m.index + m[0].length);
          const lines = new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size;
          if (lines !== 1) out.push(`${m[0]}: ${lines} lines`);
        }
      }
      return out;
    });
    assert.deepEqual(split, []);
  } finally {
    await context.close();
  }
});

test("compare-slider with no script: both pictures side by side, whole, and no slider shown", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("compare-slider", "before-after", { script: false }), { js: false });
  try {
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="compare-slider"]');
      const [a, b] = [...root.querySelectorAll('[data-part="pane"]')].map((p) => p.getBoundingClientRect());
      return {
        ready: root.hasAttribute("data-lz-ready"),
        side: b.left >= a.right - 1 && Math.abs(a.top - b.top) < 1,
        clip: getComputedStyle(root.querySelector('[data-side="after"]')).clipPath,
        input: getComputedStyle(root.querySelector('[data-part="input"]')).display,
        tags: [...root.querySelectorAll('[data-part="tag"]')].map((t) => t.checkVisibility()),
      };
    });
    assert.deepEqual(seen, { ready: false, side: true, clip: "none", input: "none", tags: [true, true] });
  } finally {
    await context.close();
  }
});

// --- carousel ---

const state = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="carousel"]');
    const part = (p) => root.querySelector(`[data-part="${p}"]`);
    const slides = [...root.querySelectorAll('[data-part="slide"]')];
    return {
      counter: part("counter").textContent,
      current: slides.findIndex((s) => s.hasAttribute("data-current")) + 1,
      previous: part("previous").getAttribute("aria-disabled"),
      next: part("next").getAttribute("aria-disabled"),
    };
  });

// What the counter held when it became a live region (null if it never did).
const liveFrom = (context) =>
  context.addInitScript(() => {
    window.__liveAt = null;
    new MutationObserver((list) => {
      for (const m of list) if (m.target.matches?.('[data-part="counter"]') && m.target.hasAttribute("aria-live") && window.__liveAt === null) window.__liveAt = m.target.textContent;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["aria-live"] });
  });

test("carousel: the APG roles and names, Enter and Space on next and previous, aria-disabled at the ends, no rotation", { skip: noBrowser }, async () => {
  const context0 = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
  await liveFrom(context0);
  const page0 = await context0.newPage();
  await page0.goto(await pageFor("carousel", "slides"), { waitUntil: "load" });
  // The counter becomes a live region only once it holds the place, so the start is not announced.
  assert.equal(await page0.evaluate(() => window.__liveAt), "1 of 4");
  await context0.close();
  const { context, page, errors } = await open(await pageFor("carousel", "slides"));
  try {
    const roles = await page.evaluate(() => {
      const root = document.querySelector('[data-element="carousel"]');
      return {
        root: [root.getAttribute("aria-roledescription"), root.getAttribute("aria-label")],
        slides: [...root.querySelectorAll('[data-part="slide"]')].map((s) => `${s.getAttribute("role")} ${s.getAttribute("aria-roledescription")} ${s.getAttribute("aria-label")}`),
        controls: !root.querySelector('[data-part="controls"]').hidden,
        live: root.querySelector('[data-part="counter"]').getAttribute("aria-live"),
        rotate: root.querySelector('[data-part="rotate"]') !== null,
        state: root.getAttribute("data-state"),
      };
    });
    assert.deepEqual(roles, {
      root: ["carousel", "Bikes we built this season"],
      slides: ["group slide 1 of 4", "group slide 2 of 4", "group slide 3 of 4", "group slide 4 of 4"],
      controls: true,
      live: "polite",
      rotate: false,
      state: null,
    });
    assert.deepEqual(await state(page), { counter: "1 of 4", current: 1, previous: "true", next: "false" });
    await page.getByRole("button", { name: "Next bike" }).focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await state(page), { counter: "2 of 4", current: 2, previous: "false", next: "false" });
    await page.keyboard.press("Space");
    await page.keyboard.press("Enter");
    assert.deepEqual(await state(page), { counter: "4 of 4", current: 4, previous: "false", next: "true" });
    await page.keyboard.press("Enter");
    assert.equal((await state(page)).counter, "4 of 4");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Previous bike");
    await page.keyboard.press("Enter");
    assert.deepEqual(await state(page), { counter: "3 of 4", current: 3, previous: "false", next: "false" });
    // The track lands with slide 3 at its start edge.
    await page.waitForFunction(() => !document.querySelector('[data-part="track"]').hasAttribute("data-state"), null, { timeout: 5000 });
    const off = await page.evaluate(() => {
      const t = document.querySelector('[data-part="track"]').getBoundingClientRect();
      return Math.abs(document.querySelectorAll('[data-part="slide"]')[2].getBoundingClientRect().left - t.left);
    });
    assert.ok(off < 2, `slide 3 is ${off}px from the start edge`);
    // Nothing moves by itself.
    await page.waitForTimeout(1500);
    assert.equal((await state(page)).counter, "3 of 4");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// Every scrollLeft the track passes through while it moves to the next slide.
async function glideSteps(page) {
  await page.evaluate(() => {
    const track = document.querySelector('[data-part="track"]');
    window.__steps = [];
    track.addEventListener("scroll", () => window.__steps.push(track.scrollLeft));
  });
  await page.getByRole("button", { name: "Next bike" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-part="track"]').hasAttribute("data-state"), null, { timeout: 5000 });
  await page.waitForTimeout(150);
  return page.evaluate(() => ({ steps: [...new Set(window.__steps)], end: document.querySelector('[data-part="track"]').scrollLeft, counter: document.querySelector('[data-part="counter"]').textContent }));
}

test("carousel: a slide glides into place, and under reduced motion it changes in one step", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("carousel", "slides"), { reduced });
    try {
      const { steps, end, counter } = await glideSteps(page);
      assert.equal(counter, "2 of 4");
      assert.ok(end > 100, `the track moved (${end})`);
      if (reduced) assert.deepEqual(steps, [end], "one step");
      else assert.ok(steps.filter((s) => s > 0 && s < end).length >= 2, `steps between: ${steps.join(", ")}`);
    } finally {
      await context.close();
    }
  }
});

const rotation = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="carousel"]');
    const rotate = root.querySelector('[data-part="rotate"]');
    const fill = root.querySelector('[data-part="tick"][data-state="current"] [data-part="fill"]');
    return {
      state: root.getAttribute("data-state"),
      label: rotate.getAttribute("aria-label"),
      live: root.querySelector('[data-part="counter"]').getAttribute("aria-live"),
      counter: root.querySelector('[data-part="counter"]').textContent,
      clock: fill.getAnimations()[0]?.playState ?? null,
      first: root.querySelector('[data-part="controls"]').firstElementChild === rotate,
    };
  });

test("carousel rotating: a pause control first in the row; it rotates, pauses on hover, on a press and on keyboard focus", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("carousel", "rotating"));
  try {
    await page.mouse.move(1, 1);
    assert.deepEqual(await rotation(page), { state: "playing", label: "Pause the slides", live: "off", counter: "1 of 4", clock: "running", first: true });
    // The time to the next slide runs out: the next one comes.
    await page.evaluate(() => {
      const a = document.querySelector('[data-part="tick"][data-state="current"] [data-part="fill"]').getAnimations()[0];
      a.currentTime = a.effect.getTiming().duration - 1;
    });
    await page.waitForFunction(() => document.querySelector('[data-part="counter"]').textContent === "2 of 4", null, { timeout: 5000 });
    // Hover holds it, leaving lets it run.
    await page.locator('[data-part="track"]').hover();
    assert.equal((await rotation(page)).clock, "paused");
    await page.mouse.move(1, 1);
    assert.equal((await rotation(page)).clock, "running");
    // A press of the control pauses it, and its name says what the next press does.
    await page.getByRole("button", { name: "Pause the slides" }).click();
    await page.mouse.move(1, 1);
    assert.deepEqual(await rotation(page), { state: "paused", label: "Play the slides", live: "polite", counter: "2 of 4", clock: "paused", first: true });
    await page.getByRole("button", { name: "Play the slides" }).click();
    await page.mouse.move(1, 1);
    assert.equal((await rotation(page)).state, "playing");
    // Keyboard focus coming in from outside lands on the pause control first (it stands before the track) and stops
    // the rotation; Enter on the control starts it again.
    await page.mouse.click(1, 1);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-part")), "rotate");
    assert.equal((await rotation(page)).state, "paused");
    await page.getByRole("button", { name: "Play the slides" }).focus();
    await page.keyboard.press("Enter");
    assert.equal((await rotation(page)).state, "playing");
    await page.keyboard.press("Space");
    assert.equal((await rotation(page)).state, "paused");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("carousel rotating: a slide the rotation brings is written while the place is silent; once paused, a slide the person picks is written while it speaks", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("carousel", "rotating"));
  try {
    await page.mouse.move(1, 1);
    // Each time the place is written, what the live region was at that moment.
    await page.evaluate(() => {
      const counter = document.querySelector('[data-part="counter"]');
      window.__said = [];
      new MutationObserver(() => window.__said.push([counter.textContent, counter.getAttribute("aria-live")])).observe(counter, { childList: true, characterData: true, subtree: true });
    });
    await page.evaluate(() => {
      const a = document.querySelector('[data-part="tick"][data-state="current"] [data-part="fill"]').getAnimations()[0];
      a.currentTime = a.effect.getTiming().duration - 1;
    });
    await page.waitForFunction(() => document.querySelector('[data-part="counter"]').textContent === "2 of 4", null, { timeout: 5000 });
    await page.getByRole("button", { name: "Pause the slides" }).click();
    await page.mouse.move(1, 1);
    await page.getByRole("button", { name: "Next bike" }).click();
    await page.waitForFunction(() => document.querySelector('[data-part="counter"]').textContent === "3 of 4");
    const said = await page.evaluate(() => window.__said);
    assert.deepEqual(said.filter(([t]) => t === "2 of 4").map(([, l]) => l), ["off"], `rotated in silence: ${JSON.stringify(said)}`);
    assert.deepEqual(said.filter(([t]) => t === "3 of 4").map(([, l]) => l), ["polite"], `picked and spoken: ${JSON.stringify(said)}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("carousel rotating under reduced motion: it starts paused, no timer is drawn, and play is one press away", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("carousel", "rotating"), { reduced: true });
  try {
    await page.mouse.move(1, 1);
    assert.deepEqual(await rotation(page), { state: "paused", label: "Play the slides", live: "polite", counter: "1 of 4", clock: null, first: true });
    await page.waitForTimeout(1000);
    assert.equal((await rotation(page)).counter, "1 of 4");
    // Play, pressed by the person: the slides change on time, with nothing moving between them.
    await page.evaluate(() => {
      const track = document.querySelector('[data-part="track"]');
      window.__steps = [];
      track.addEventListener("scroll", () => window.__steps.push(track.scrollLeft));
    });
    await watchMotion(page, '[data-element="carousel"]', { subtree: true });
    await page.getByRole("button", { name: "Play the slides" }).click();
    await page.mouse.move(1, 1);
    assert.equal((await rotation(page)).state, "playing");
    await page.waitForFunction(() => document.querySelector('[data-part="counter"]').textContent === "2 of 4", null, { timeout: 12000 });
    await page.waitForTimeout(150);
    const steps = await page.evaluate(() => [...new Set(window.__steps)]);
    const end = await page.evaluate(() => document.querySelector('[data-part="track"]').scrollLeft);
    assert.ok(end > 100, `the track moved (${end})`);
    assert.deepEqual(steps, [end], "one step");
    assert.deepEqual(await motionSeen(page, { none: true }), []);
  } finally {
    await context.close();
  }
});

test("carousel at 390: previous and next stay side by side, and the rail takes its own row with readable rules", { skip: noBrowser }, async () => {
  for (const form of ["slides", "rotating"]) {
    const { context, page } = await open(await pageFor("carousel", form), { width: 390 });
    try {
      const row = await page.evaluate(() => {
        const box = (p) => document.querySelector(`[data-part="${p}"]`).getBoundingClientRect();
        const [prev, next, rail, counter] = ["previous", "next", "rail", "counter"].map(box);
        const ticks = [...document.querySelectorAll('[data-part="tick"]')].map((t) => t.getBoundingClientRect().width);
        return { together: Math.abs(prev.top - next.top) < 1 && next.left > prev.right, railOwnRow: rail.top >= Math.max(prev.bottom, counter.bottom) - 1, shortest: Math.min(...ticks) };
      });
      assert.equal(row.together, true, form);
      assert.equal(row.railOwnRow, true, form);
      assert.ok(row.shortest >= 24, `${form}: shortest rule ${row.shortest}px`);
    } finally {
      await context.close();
    }
  }
});

test("carousel with no script: every slide on a track that scrolls, and no controls shown", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("carousel", "slides", { script: false }), { js: false });
  try {
    const seen = await page.evaluate(() => {
      const root = document.querySelector('[data-element="carousel"]');
      const track = root.querySelector('[data-part="track"]');
      return { slides: track.children.length, scrolls: track.scrollWidth > track.clientWidth, focusable: track.tabIndex, controls: root.querySelector('[data-part="controls"]').checkVisibility(), live: root.querySelector('[data-part="counter"]').getAttribute("aria-live") };
    });
    assert.deepEqual(seen, { slides: 4, scrolls: true, focusable: 0, controls: false, live: null });
  } finally {
    await context.close();
  }
});

// --- marquee ---

const band = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="marquee"]');
    const belt = root.querySelector('[data-part="belt"]');
    const track = root.querySelector(".lz-marquee-track");
    const view = root.querySelector(".lz-marquee-view");
    return {
      state: root.getAttribute("data-state"),
      control: belt.firstElementChild.matches("button.lz-marquee-toggle") ? belt.firstElementChild.textContent : null,
      loop: track?.getAnimations()[0]?.playState ?? null,
      fade: [getComputedStyle(view).maskImage, getComputedStyle(view).webkitMaskImage],
      // The band scrolls by hand when stopped (the CSS overrides the runtime's inline overflow: hidden).
      overflow: getComputedStyle(view).overflowX,
    };
  });

for (const form of ["logos", "text"]) {
  test(`marquee ${form}: it runs with a pause control at the start, Enter and Space pause and play, hover and focus hold it`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("marquee", form));
    try {
      await page.mouse.move(1, 1);
      assert.deepEqual(await band(page), { state: "playing", control: "Pause", loop: "running", fade: ["none", "none"], overflow: "auto" });
      // The copies that fill the loop are hidden from assistive technology.
      const copies = await page.evaluate(() => [...document.querySelectorAll(".lz-marquee-track > *")].slice(1).every((c) => c.getAttribute("aria-hidden") === "true" && c.inert));
      assert.equal(copies, true);
      await page.getByRole("button", { name: "Pause" }).focus();
      await page.keyboard.press("Enter");
      assert.deepEqual(await band(page), { state: "paused", control: "Play", loop: "paused", fade: ["none", "none"], overflow: "auto" });
      await page.keyboard.press("Space");
      assert.equal((await band(page)).state, "playing");
      await page.evaluate(() => document.activeElement.blur());
      await page.locator(".lz-marquee-view").hover();
      assert.equal((await band(page)).loop, "paused");
      await page.mouse.move(1, 1);
      assert.equal((await band(page)).loop, "running");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("marquee under reduced motion: it starts paused with the items wrapping in rows; a press of play is the person's choice", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("marquee", "logos"), { reduced: true, width: 390 });
  try {
    await page.mouse.move(1, 1);
    assert.deepEqual(await band(page), { state: "paused", control: "Play", loop: null, fade: ["none", "none"], overflow: "auto" });
    const rows = await page.evaluate(() => new Set([...document.querySelectorAll('[data-part="items"] [data-element="logo-tile"]')].map((t) => Math.round(t.getBoundingClientRect().top))).size);
    assert.ok(rows > 1, `the tiles wrap in ${rows} rows`);
    await page.getByRole("button", { name: "Play" }).click();
    await page.mouse.move(1, 1);
    assert.equal((await band(page)).state, "playing");
  } finally {
    await context.close();
  }
});
