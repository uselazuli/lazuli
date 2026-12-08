// The motion runtime (components/runtime): one ES module with no dependencies and its classic build, which
// sets window.lazuliMotion. Every function honors reduced motion and <html data-lz-motion="still">, and the
// first view is complete in its first frame.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { checkDesign } from "../src/commands/check-design.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MODULE = path.join(ROOT, "components", "runtime", "lazuli-motion.js");
const CLASSIC = path.join(ROOT, "components", "runtime", "lazuli-motion.classic.js");
const BUILD = path.join(ROOT, "scripts", "build-runtime.mjs");
const FIXTURE = path.join(ROOT, "tests", "fixtures", "runtime", "runtime.html");
const fixtureUrl = (query = "") => pathToFileURL(FIXTURE).href + query;
const NAMES = ["flip", "marquee", "pointer", "prefersStill", "reveal", "spring", "stagger", "ticker"];
// The size budget of each build (our claim): 16 KB raw, 5 KB gzip at level 9.
const RAW_MAX = 16384;
const GZIP_MAX = 5120;
const VIEW = { width: 1280, height: 800 };

async function open(url, opts = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: VIEW, ...opts });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (url) await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

// Waits for every finite animation of the page to end.
const settle = (page) =>
  page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished)));

// Scrolls the lower reveals into view and returns the animations they started, as plain data.
async function scrollToLower(page) {
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await page.waitForFunction(() => ["low-title", "low-text", "low-block"].every((id) => document.getElementById(id).getAnimations({ subtree: true }).length > 0));
  return page.evaluate(() =>
    ["low-title", "low-text", "low-block"].flatMap((id) =>
      document.getElementById(id).getAnimations({ subtree: true }).map((a) => ({
        id,
        props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p))))].sort(),
        duration: a.effect.getTiming().duration,
        delay: a.effect.getTiming().delay,
        target: a.effect.target.textContent,
      })),
    ),
  );
}

test("each build stays within the size budget, raw and gzip", async () => {
  for (const file of [MODULE, CLASSIC]) {
    const bytes = await fs.readFile(file);
    assert.ok(bytes.length <= RAW_MAX, `${path.basename(file)} is ${bytes.length} bytes, over ${RAW_MAX}`);
    const gz = gzipSync(bytes, { level: 9 }).length;
    assert.ok(gz <= GZIP_MAX, `${path.basename(file)} is ${gz} bytes gzip, over ${GZIP_MAX}`);
  }
});

test("the classic build is in sync with the module, and --check exits 1 when it is stale", async () => {
  const fresh = spawnSync(process.execPath, [BUILD, "--check"], { encoding: "utf8" });
  assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-runtime-"));
  try {
    const stale = path.join(dir, "stale.js");
    await fs.writeFile(stale, (await fs.readFile(CLASSIC, "utf8")).replace("reveal", "revea1"));
    const r = spawnSync(process.execPath, [BUILD, "--check", "--out", stale], { encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /is out of date: run node scripts\/build-runtime\.mjs/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("the module carries no import and no literal duration", async () => {
  const text = await fs.readFile(MODULE, "utf8");
  assert.doesNotMatch(text, /^\s*import\b/m);
  assert.doesNotMatch(text, /\b\d+(?:\.\d+)?m?s\b(?!\w)/, "a duration written as a literal");
});

test("the classic build runs on a file:// page and gives the same names as the module", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(fixtureUrl());
  try {
    const names = await page.evaluate(() => Object.keys(window.lazuliMotion).sort());
    assert.deepEqual(names, NAMES);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
  // The module build, served from a local route (no network): same names, same reveal.
  const routed = await open(null);
  try {
    await routed.context.route("http://lazuli.test/**", async (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname).slice(1);
      const body = await fs.readFile(path.join(ROOT, rel));
      await route.fulfill({ body, contentType: rel.endsWith(".js") ? "text/javascript" : "text/html" });
    });
    await routed.page.goto("http://lazuli.test/tests/fixtures/runtime/module.html", { waitUntil: "load" });
    await routed.page.waitForFunction(() => window.moduleMotion);
    const names = await routed.page.evaluate(() => Object.keys(window.moduleMotion).sort());
    assert.deepEqual(names, NAMES);
    const state = await routed.page.evaluate(() => ({
      top: getComputedStyle(document.getElementById("top-title")).opacity,
      low: document.getElementById("low-text").style.opacity,
    }));
    assert.deepEqual(state, { top: "1", low: "0" });
    assert.deepEqual(routed.errors, []);
  } finally {
    await routed.context.close();
  }
});

test("reveal leaves the first view visible from the first frame and hides lower elements only after their observer", { skip: noBrowser }, async () => {
  const { context, page } = await open(null);
  try {
    await context.addInitScript(() => {
      window.__frames = [];
      window.__observed = [];
      const observe = IntersectionObserver.prototype.observe;
      IntersectionObserver.prototype.observe = function (target) {
        window.__observed.push({ id: target.id, opacity: target.style.opacity });
        return observe.call(this, target);
      };
      const tick = () => {
        for (const id of ["top-title", "top-text"]) {
          const el = document.getElementById(id);
          if (el) window.__frames.push(`${getComputedStyle(el).opacity}|${el.getAnimations({ subtree: true }).length}`);
        }
        if (window.__frames.length < 40) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(fixtureUrl(), { waitUntil: "load" });
    await page.waitForFunction(() => window.__frames.length >= 40);
    const { frames, observed, low, top } = await page.evaluate(() => ({
      frames: window.__frames,
      observed: window.__observed,
      low: ["low-title", "low-text", "low-block"].map((id) => document.getElementById(id).style.opacity),
      top: document.getElementById("top-title").querySelectorAll("span").length,
    }));
    assert.ok(frames.length >= 40);
    assert.ok(frames.every((f) => f === "1|0"), frames.join(" "));
    assert.deepEqual(observed, [
      { id: "low-title", opacity: "" },
      { id: "low-text", opacity: "" },
      { id: "low-block", opacity: "" },
    ]);
    assert.deepEqual(low, ["0", "0", "0"]);
    assert.equal(top, 0, "the first view is not split");

    const anims = await scrollToLower(page);
    const block = anims.filter((a) => a.id === "low-block");
    assert.equal(block.length, 1);
    assert.deepEqual(block[0].props, ["opacity", "transform"]);
    assert.equal(block[0].duration, 400);
    await settle(page);
    const after = await page.evaluate(() =>
      ["low-title", "low-text", "low-block"].map((id) => [document.getElementById(id).style.opacity, getComputedStyle(document.getElementById(id)).opacity]),
    );
    assert.deepEqual(after, [["", "1"], ["", "1"], ["", "1"]]);
    // At rest the word spans are gone and the text is as written.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const rest = await page.evaluate(() => ["low-title", "low-text"].map((id) => [document.getElementById(id).querySelectorAll("span").length, document.getElementById(id).childNodes.length]));
    assert.deepEqual(rest, [[0, 1], [0, 1]]);
  } finally {
    await context.close();
  }
});

test("reveal never leaves an element hidden when animation throws or is missing", { skip: noBrowser }, async () => {
  for (const [label, init] of [
    ["throws", () => { Element.prototype.animate = () => { throw new Error("no animation here"); }; }],
    ["missing", () => { delete Element.prototype.animate; }],
  ]) {
    const { context, page } = await open(null);
    try {
      await context.addInitScript(init);
      await page.goto(fixtureUrl(), { waitUntil: "load" });
      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
      await page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(r), 100)));
      const state = await page.evaluate(() =>
        ["low-title", "low-text", "low-block"].map((id) => [document.getElementById(id).style.opacity, getComputedStyle(document.getElementById(id)).opacity]),
      );
      assert.deepEqual(state, [["", "1"], ["", "1"], ["", "1"]], label);
    } finally {
      await context.close();
    }
  }
});

test("reveal splits by word or line, never by letter, and a line's words start together", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const source = await page.evaluate(() => ["low-title", "low-text"].map((id) => document.getElementById(id).textContent));
    const anims = await scrollToLower(page);
    for (const [i, id] of ["low-title", "low-text"].entries()) {
      const words = source[i].trim().split(/\s+/);
      const pieces = anims.filter((a) => a.id === id).map((a) => a.target);
      assert.deepEqual(pieces, words, `${id} is split into whole words`);
    }
    // By line: words on one line share a delay, and later lines start later.
    const lines = await page.evaluate(() => {
      const byTop = new Map();
      for (const s of document.getElementById("low-title").querySelectorAll("span")) {
        const top = Math.round(s.getBoundingClientRect().top);
        const delay = s.getAnimations()[0]?.effect.getTiming().delay;
        byTop.set(top, [...(byTop.get(top) ?? []), delay]);
      }
      return [...byTop.values()];
    });
    assert.ok(lines.length >= 2, "the title wraps to more than one line at this width");
    for (const delays of lines) assert.equal(new Set(delays).size, 1, `one line, one delay: ${delays}`);
    const starts = lines.map((d) => d[0]);
    assert.deepEqual([...starts].sort((a, b) => a - b), starts);
    assert.ok(starts[1] > starts[0]);
    // The words of the paragraph: a stagger over each word.
    const delays = anims.filter((a) => a.id === "low-text").map((a) => a.delay);
    assert.deepEqual(delays, delays.map((_, i) => i * 40));
  } finally {
    await context.close();
  }
});

for (const [label, opts, query] of [
  ["reduced motion", { reducedMotion: "reduce" }, ""],
  ['data-lz-motion="still"', {}, "?still"],
]) {
  test(`${label}: no transform, only an opacity change of --lz-dur-1, marquee paused`, { skip: noBrowser }, async () => {
    const { context, page } = await open(fixtureUrl(query), opts);
    try {
      assert.equal(await page.evaluate(() => lazuliMotion.prefersStill()), true);
      const anims = await scrollToLower(page);
      assert.ok(anims.length > 0);
      for (const a of anims) {
        assert.deepEqual(a.props, ["opacity"], JSON.stringify(a));
        assert.equal(a.duration, 120);
        assert.equal(a.delay, 0);
      }
      const transforms = await page.evaluate(() => [...document.querySelectorAll("main *")].map((e) => getComputedStyle(e).transform).filter((t) => t !== "none"));
      assert.deepEqual(transforms, []);
      // Marquee: paused, with its control there to play it.
      const marquee = await page.evaluate(() => document.getElementById("marquee").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
      assert.equal(marquee, 0);
      assert.equal(await page.getByRole("button", { name: "Play" }).count(), 1);
      // At rest it is not clipped: every item is inside the view, wrapping, with no copy.
      const atRest = await page.evaluate(() => {
        const view = document.querySelector("#marquee .lz-marquee-view");
        const box = view.getBoundingClientRect();
        const items = [...view.querySelectorAll("span")];
        return { overflow: getComputedStyle(view).overflow, inside: items.every((s) => s.getBoundingClientRect().right <= box.right + 1), items: items.length };
      });
      assert.deepEqual(atRest, { overflow: "visible", inside: true, items: 4 });
      // spring, ticker, flip and pointer: no movement.
      const rest = await page.evaluate(async () => {
        const card = document.getElementById("card");
        const s = lazuliMotion.spring(card, { opacity: "0.5" });
        const springProps = s ? Object.keys(s.effect.getKeyframes()[0]).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p)) : [];
        const springDuration = s?.effect.getTiming().duration;
        const count = document.getElementById("count");
        const ticking = lazuliMotion.ticker(count, 4567);
        const tickerNow = { text: count.textContent, anims: count.getAnimations({ subtree: true }).length };
        await ticking;
        const list = document.getElementById("list");
        const flipping = lazuliMotion.flip(list, () => list.append(list.firstElementChild));
        await new Promise(requestAnimationFrame);
        const flipProps = list.getAnimations({ subtree: true }).flatMap((a) => Object.keys(a.effect.getKeyframes()[0])).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p));
        await flipping;
        const off = lazuliMotion.pointer(card);
        card.dispatchEvent(new PointerEvent("pointermove", { clientX: 10, clientY: 10, pointerType: "mouse", bubbles: true }));
        await new Promise(requestAnimationFrame);
        off();
        return { springProps, springDuration, tickerNow, order: list.textContent, flipProps: [...new Set(flipProps)], px: card.style.getPropertyValue("--lz-px") };
      });
      assert.deepEqual(rest, {
        springProps: ["opacity"],
        springDuration: 120,
        tickerNow: { text: "4567", anims: 0 },
        order: "2341",
        flipProps: ["opacity"],
        px: "",
      });
    } finally {
      await context.close();
    }
  });
}

test("a spring interrupted mid-flight keeps going the way it was moving before it turns", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const r = await page.evaluate(() => {
      const card = document.getElementById("card");
      const x = () => new DOMMatrixReadOnly(getComputedStyle(card).transform).m41;
      const out = lazuliMotion.spring(card, { transform: "translateX(200px)" });
      out.pause();
      out.currentTime = 60;
      const at = x();
      const back = lazuliMotion.spring(card, { transform: "translateX(0px)" });
      back.pause();
      back.currentTime = 0;
      const first = x();
      back.currentTime = 16;
      const next = x();
      back.finish();
      return { moving: at > 0, start: Math.round(first) === Math.round(at), onward: next > first, rest: x(), springs: card.getAnimations().length };
    });
    assert.deepEqual(r, { moving: true, start: true, onward: true, rest: 0, springs: 0 });
  } finally {
    await context.close();
  }
});

test("under reduced motion a flip whose fade is cut short still settles, never rejects", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(fixtureUrl(), { reducedMotion: "reduce" });
  try {
    const end = await page.evaluate(async () => {
      const list = document.getElementById("list");
      const flipping = lazuliMotion.flip(list, () => list.append(list.firstElementChild));
      // The fade starts after the change; another script ends it at once.
      await new Promise((r) => requestAnimationFrame(r));
      for (const a of list.getAnimations()) a.cancel();
      return flipping.then(() => "settled", (e) => e.name);
    });
    assert.equal(end, "settled");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("stagger keeps the last start plus --lz-dur-3 within 1000 ms (40 items, cinematic)", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const r = await page.evaluate(() => {
      const root = document.documentElement.style;
      root.setProperty("--lz-dur-3", "800ms");
      root.setProperty("--lz-stagger", "80ms");
      const all = Array.from({ length: 40 }, (_, i) => lazuliMotion.stagger(i, 40));
      return { all, two: lazuliMotion.stagger(1, 2), one: lazuliMotion.stagger(0, 1) };
    });
    assert.ok(r.all.at(-1) + 800 <= 1000, `last start ${r.all.at(-1)}`);
    assert.equal(r.all[0], 0);
    assert.deepEqual([...r.all].sort((a, b) => a - b), r.all);
    assert.ok(r.all.at(-1) > 150, "the cap spreads the starts over the room left");
    assert.equal(r.two, 80, "an uncapped step is the token");
    assert.equal(r.one, 0);
  } finally {
    await context.close();
  }
});

test("marquee loops with a named pause control that pauses it", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const state = () => page.evaluate(() => document.getElementById("marquee").getAnimations({ subtree: true }).map((a) => [a.playState, a.effect.getTiming().iterations]));
    assert.deepEqual(await state(), [["running", Infinity]]);
    const pause = page.getByRole("button", { name: "Pause" });
    assert.equal(await pause.count(), 1);
    await pause.click();
    await page.mouse.move(VIEW.width - 1, VIEW.height - 1);
    assert.deepEqual(await state(), [["paused", Infinity]]);
    await page.getByRole("button", { name: "Play" }).click();
    await page.mouse.move(VIEW.width - 1, VIEW.height - 1);
    assert.deepEqual(await state(), [["running", Infinity]]);
    // The copies that close the loop are hidden from assistive technology and from focus, and cover the view plus one
    // group, so no blank band slides in; the loop travels exactly one group.
    const loop = await page.evaluate(() => {
      const m = document.getElementById("marquee");
      const view = m.querySelector(".lz-marquee-view");
      const track = view.firstElementChild;
      const group = track.firstElementChild;
      const end = view.getAnimations({ subtree: true })[0].effect.getKeyframes().at(-1).transform;
      return {
        copies: [...track.children].slice(1).map((e) => e.inert && e.getAttribute("aria-hidden")),
        covers: track.scrollWidth >= view.clientWidth + group.offsetWidth,
        end: end === `translateX(${-group.offsetWidth}px)`,
        controls: m.querySelector("button").getAttribute("aria-controls") === view.id,
      };
    });
    assert.ok(loop.copies.length >= 1 && loop.copies.every((c) => c === "true"), JSON.stringify(loop));
    assert.deepEqual({ ...loop, copies: true }, { copies: true, covers: true, end: true, controls: true });
  } finally {
    await context.close();
  }
});

test("a marquee built while hidden starts once it is shown", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(fixtureUrl());
  try {
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.id = "hidden-box";
      box.style.display = "none";
      box.innerHTML = '<div id="late"><span>One</span> <span>Two</span> <span>Three</span></div>';
      document.body.append(box);
      lazuliMotion.marquee(document.getElementById("late"));
    });
    const running = () => page.evaluate(() => document.getElementById("late").getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
    assert.equal(await running(), 0);
    await page.evaluate(() => (document.getElementById("hidden-box").style.display = "block"));
    await page.waitForFunction(() => document.getElementById("late").getAnimations({ subtree: true }).length > 0, null, { timeout: 3000 });
    assert.equal(await running(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("pointer writes --lz-px and --lz-py, and is off under a coarse pointer", { skip: noBrowser }, async () => {
  const fine = await open(fixtureUrl());
  try {
    await fine.page.evaluate(() => {
      window.offPointer = lazuliMotion.pointer(document.getElementById("card"));
    });
    const box = await fine.page.locator("#card").boundingBox();
    await fine.page.mouse.move(box.x + box.width / 4, box.y + box.height * 0.75);
    await fine.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const v = await fine.page.evaluate(() => {
      const s = document.getElementById("card").style;
      return [s.getPropertyValue("--lz-px"), s.getPropertyValue("--lz-py")].map(Number);
    });
    assert.ok(Math.abs(v[0] - 0.25) < 0.02 && Math.abs(v[1] - 0.75) < 0.02, String(v));
    // Reduced motion asked for while it runs: the position is removed and no longer written.
    await fine.page.emulateMedia({ reducedMotion: "reduce" });
    await fine.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await fine.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await fine.page.evaluate(() => document.getElementById("card").style.getPropertyValue("--lz-px")), "");
  } finally {
    await fine.context.close();
  }
  const coarse = await open(fixtureUrl(), { hasTouch: true, isMobile: true });
  try {
    const r = await coarse.page.evaluate(async () => {
      const card = document.getElementById("card");
      lazuliMotion.pointer(card);
      card.dispatchEvent(new PointerEvent("pointermove", { clientX: 20, clientY: 20, pointerType: "mouse", bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { coarse: matchMedia("(pointer: coarse)").matches, px: card.style.getPropertyValue("--lz-px") };
    });
    assert.deepEqual(r, { coarse: true, px: "" });
  } finally {
    await coarse.context.close();
  }
});

test("flip animates a reorder without View Transitions, and with them where they exist", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const plain = await page.evaluate(async () => {
      document.startViewTransition = undefined;
      const list = document.getElementById("list");
      const done = lazuliMotion.flip(list, () => list.append(list.firstElementChild));
      await new Promise(requestAnimationFrame);
      const moving = [...list.children].map((li) => li.getAnimations().map((a) => [a.effect.getTiming().duration, Object.keys(a.effect.getKeyframes()[0]).filter((p) => ["translate", "scale"].includes(p)).sort().join()]));
      await done;
      return { moving, order: list.textContent, left: list.getAnimations({ subtree: true }).length };
    });
    assert.deepEqual(plain.moving, [[[240, "scale,translate"]], [[240, "scale,translate"]], [[240, "scale,translate"]], [[240, "scale,translate"]]]);
    assert.deepEqual([plain.order, plain.left], ["2341", 0]);
  } finally {
    await context.close();
  }
  const vt = await open(fixtureUrl());
  try {
    assert.equal(await vt.page.evaluate(() => typeof document.startViewTransition), "function", "this browser has View Transitions");
    const r = await vt.page.evaluate(async () => {
      const list = document.getElementById("list");
      const seen = new Set();
      let watching = true;
      const watch = () => {
        for (const a of document.getAnimations()) if (a.effect?.pseudoElement?.startsWith("::view-transition-group")) seen.add(a.effect.getTiming().duration);
        if (watching) requestAnimationFrame(watch);
      };
      watch();
      const first = lazuliMotion.flip(list, () => list.append(list.firstElementChild));
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      // A second flip while the first transition runs keeps its names until it ends.
      const second = lazuliMotion.flip(list, () => list.append(list.firstElementChild));
      await first;
      const namedDuringSecond = [list, ...list.children].every((e) => e.style.viewTransitionName.startsWith("lz-flip-"));
      await second;
      watching = false;
      return { durations: [...seen], order: list.textContent, namedDuringSecond, names: [list, ...list.children].map((e) => e.style.viewTransitionName).join("") };
    });
    assert.deepEqual(r, { durations: [240], order: "3412", namedDuringSecond: true, names: "" });
  } finally {
    await vt.context.close();
  }
  // Without View Transitions: a flip that interrupts a running one starts where the boxes are seen (no jump), and a
  // container that resizes moves alone (its children are not drifted inside its scale).
  const again = await open(fixtureUrl());
  try {
    const r = await again.page.evaluate(async () => {
      document.startViewTransition = undefined;
      const list = document.getElementById("list");
      lazuliMotion.flip(list, () => list.append(list.firstElementChild));
      await new Promise((res) => setTimeout(res, 80));
      const before = [...list.children].map((li) => [li.textContent, li.getBoundingClientRect().left]);
      const second = lazuliMotion.flip(list, () => list.prepend(list.lastElementChild));
      await Promise.resolve();
      await Promise.resolve();
      const after = [...list.children].map((li) => [li.textContent, li.getBoundingClientRect().left]);
      const jump = Math.max(...before.map(([text, left]) => Math.abs(left - after.find((a) => a[0] === text)[1])));
      await second;
      const resize = lazuliMotion.flip(list, () => {
        list.style.width = "50%";
        list.append(list.firstElementChild);
      });
      await Promise.resolve();
      await Promise.resolve();
      const moving = [list.getAnimations().length, [...list.children].reduce((n, li) => n + li.getAnimations().length, 0)];
      await resize;
      return { jump, order: list.textContent, moving };
    });
    assert.ok(r.jump < 2, `jump of ${r.jump} px`);
    assert.deepEqual([r.order, r.moving], ["2341", [1, 0]]);
  } finally {
    await again.context.close();
  }
});

test("ticker counts with digit columns and rests as plain text", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl());
  try {
    const r = await page.evaluate(async () => {
      const count = document.getElementById("count");
      const done = lazuliMotion.ticker(count, 1234);
      const columns = count.querySelectorAll("[aria-hidden=true] > span").length;
      const spoken = count.querySelector(":scope > span:not([aria-hidden])")?.textContent;
      const durations = [...new Set(count.getAnimations({ subtree: true }).map((a) => a.effect.getTiming().duration))];
      await done;
      return { columns, spoken, durations, rest: count.innerHTML };
    });
    assert.deepEqual(r, { columns: 4, spoken: "1234", durations: [400], rest: "1234" });
    // Interrupted halfway: each column starts where it is seen, with tabular figures while it rolls.
    const i = await page.evaluate(async () => {
      const count = document.getElementById("count");
      lazuliMotion.ticker(count, 9999);
      await new Promise((res) => setTimeout(res, 150));
      const strip = count.querySelector(".lz-strip");
      const seen = (new DOMMatrixReadOnly(getComputedStyle(strip).transform).m42 / strip.offsetHeight) * 100;
      const next = lazuliMotion.ticker(count, 1000);
      const start = parseFloat(/translateY\((-?[\d.e-]+)%\)/.exec(count.querySelector(".lz-strip").getAnimations()[0].effect.getKeyframes()[0].transform)[1]);
      const figures = getComputedStyle(count.querySelector("[aria-hidden=true]")).fontVariantNumeric;
      await next;
      return { gap: Math.abs(seen - start), moved: seen < -10, figures, rest: count.textContent };
    });
    assert.ok(i.gap < 0.5, JSON.stringify(i));
    assert.deepEqual({ ...i, gap: 0 }, { gap: 0, moved: true, figures: "tabular-nums", rest: "1000" });
  } finally {
    await context.close();
  }
});

test("with script blocked, the fixture page shows every element", { skip: noBrowser }, async () => {
  const { context, page } = await open(fixtureUrl(), { javaScriptEnabled: false });
  try {
    const hidden = await page.evaluate(() =>
      [...document.querySelectorAll("main *")].filter((e) => getComputedStyle(e).opacity !== "1" || getComputedStyle(e).visibility !== "visible").map((e) => e.id || e.tagName),
    );
    assert.deepEqual(hidden, []);
  } finally {
    await context.close();
  }
});

test("the motion measurer on the fixture: no MR12 fail and the screen settles (MR8)", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-runtime-motion-"));
  try {
    const result = await checkDesign({ target: FIXTURE, widths: [1440], areas: ["motion"], cwd, browser: await sharedBrowser() });
    const of = (id) => result.findings.find((f) => f.ruleId === id);
    assert.notEqual(of("MR12")?.level, "fail", JSON.stringify(of("MR12")));
    assert.equal(of("MR8")?.level, "pass", JSON.stringify(of("MR8")));
    assert.deepEqual(result.findings.filter((f) => f.level === "fail").map((f) => f.ruleId), []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});
