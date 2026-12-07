// The behavior of the media elements, in a real browser: the image frame's reveal (never covers a frame in the first
// view, covers one below the view only while its script watches it, uncovers it on view; a fade under reduced motion,
// nothing under the still axis; whole with JavaScript off); the video frame's play plate (never plays by itself or
// loads the film before a press, Enter and Space hand over to the native controls and play, the native controls with
// JavaScript off, reduced motion); the device frame flat in every form. Each page holds the element alone in the
// Swiss look on the synthetic Brand, with the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-media-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; with below, a spacer taller than the view comes first, so the element starts
// below the view; still sets the still motion axis on the page.
async function pageFor(id, form, { below = false, still = false, preset = "Swiss", theme = "light" } = {}) {
  const item = byId(id);
  const look = await presetLook(preset);
  let html = await barePage({ item, form, look, theme, rel: "./", scripts: await itemScripts([item]) });
  if (below) html = html.replace('<main class="fixture-family">', '<main class="fixture-family">\n<div id="spacer" style="block-size: 1800px"></div>');
  if (still) html = html.replace("<html ", '<html data-lz-motion="still" ');
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, script = true, init, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: script });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  if (init) await page.addInitScript(init);
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors, requests };
}

await copyFonts(dir);

// The image frame's parts as the reader sees them.
const frameLook = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-element="image-frame"]');
    const img = getComputedStyle(el.querySelector('[data-part="picture"] > img'));
    const caption = el.querySelector('[data-part="caption"]');
    return { state: el.getAttribute("data-state"), clip: img.clipPath, scale: img.scale, opacity: img.opacity, caption: caption ? getComputedStyle(caption).opacity : null };
  });

// Records each transition that starts on the frame's picture or caption, by property.
const watchTransitions = (page) =>
  page.evaluate(() => {
    window.__runs = [];
    document.querySelector('[data-element="image-frame"]').addEventListener("transitionrun", (e) => window.__runs.push(`${e.target.getAttribute("data-part") ?? e.target.tagName.toLowerCase()}:${e.propertyName}`));
  });

test("image-frame reveal: a frame in the first view is never covered", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("image-frame", "reveal"));
  try {
    const seen = await frameLook(page);
    assert.equal(seen.state, null);
    assert.match(seen.clip, /^(none|inset\(0px\))$/);
    assert.equal(seen.opacity, "1");
    assert.equal(seen.caption, "1");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("image-frame reveal: a frame below the view waits covered, then is uncovered when it comes into view", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("image-frame", "reveal", { below: true }));
  try {
    const waiting = await frameLook(page);
    assert.equal(waiting.state, "waiting");
    assert.equal(waiting.clip, "inset(100% 0px 0px)");
    assert.equal(waiting.scale, "1.06");
    assert.equal(waiting.caption, "0");
    await watchTransitions(page);
    await page.evaluate(() => document.querySelector('[data-element="image-frame"]').scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector('[data-element="image-frame"]').getAttribute("data-state") === "shown");
    await page.waitForFunction(() => window.__runs.includes("img:clip-path") && window.__runs.includes("caption:opacity"));
    const runs = await page.evaluate(() => window.__runs);
    assert.ok(runs.includes("img:scale"), runs.join(", "));
    await page.waitForFunction(() => document.querySelector('[data-element="image-frame"]').getAnimations({ subtree: true }).length === 0);
    const shown = await frameLook(page);
    assert.deepEqual(shown, { state: "shown", clip: "inset(0px)", scale: "none", opacity: "1", caption: "1" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("image-frame reveal under reduced motion: the waiting frame is only faded out and fades in, nothing is covered or scaled", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("image-frame", "reveal", { below: true }), { reduced: true });
  try {
    const waiting = await frameLook(page);
    assert.equal(waiting.state, "waiting");
    assert.equal(waiting.clip, "inset(0px)");
    assert.equal(waiting.scale, "none");
    assert.equal(waiting.opacity, "0");
    await watchTransitions(page);
    await page.evaluate(() => document.querySelector('[data-element="image-frame"]').scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction(() => window.__runs.includes("img:opacity"));
    await page.waitForFunction(() => document.querySelector('[data-element="image-frame"]').getAnimations({ subtree: true }).length === 0);
    const runs = await page.evaluate(() => window.__runs);
    assert.deepEqual(runs.filter((r) => /clip-path|scale|transform/.test(r)), []);
    const shown = await frameLook(page);
    assert.equal(shown.state, "shown");
    assert.equal(shown.opacity, "1");
  } finally {
    await context.close();
  }
});

test("image-frame reveal under the still axis and with JavaScript off: a frame below the view is whole", { skip: noBrowser }, async () => {
  for (const [url, opts] of [[await pageFor("image-frame", "reveal", { below: true, still: true }), {}], [await pageFor("image-frame", "reveal", { below: true }), { script: false }]]) {
    const { context, page } = await open(url, opts);
    try {
      const seen = await frameLook(page);
      assert.equal(seen.state, null);
      assert.match(seen.clip, /^(none|inset\(0px\))$/);
      assert.equal(seen.opacity, "1");
      assert.equal(seen.caption, "1");
    } finally {
      await context.close();
    }
  }
});

// play() is replaced by one that counts and plays nothing, so no film file is needed.
const STUB_PLAY = () => {
  window.__plays = 0;
  HTMLMediaElement.prototype.play = function () {
    window.__plays += 1;
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  };
};
const videoLook = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-element="video-frame"]');
    const video = el.querySelector("video");
    const play = el.querySelector('[data-part="play"]');
    return {
      state: el.getAttribute("data-state"),
      controls: video.controls,
      plate: play.checkVisibility(),
      focus: document.activeElement === video ? "video" : document.activeElement === play ? "play" : document.activeElement?.tagName.toLowerCase(),
      plays: window.__plays ?? null,
    };
  });

test("video-frame at rest: nothing plays or loads, the plate shows in place of the native controls with a name that says what it starts", { skip: noBrowser }, async () => {
  const { context, page, errors, requests } = await open(await pageFor("video-frame", "poster"));
  try {
    assert.deepEqual(await videoLook(page), { state: "poster", controls: false, plate: true, focus: "body", plays: null });
    const facts = await page.evaluate(() => {
      const video = document.querySelector('[data-element="video-frame"] video');
      const track = video.querySelector("track");
      return { autoplay: video.autoplay, paused: video.paused, preload: video.preload, track: track?.kind, label: track?.label };
    });
    assert.deepEqual(facts, { autoplay: false, paused: true, preload: "none", track: "captions", label: "English" });
    const name = await page.locator('[data-element="video-frame"] [data-part="play"]').evaluate((b) => b.textContent.replace(/\s+/g, " ").trim());
    assert.equal(name, "Play the tour 1:42");
    assert.equal(await page.getByRole("button", { name: "Play the tour 1:42" }).count(), 1);
    await page.waitForTimeout(300);
    assert.deepEqual(requests.filter((u) => /\.(webm|vtt)$/.test(u)), []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const key of ["Enter", "Space"]) {
  test(`video-frame: Tab reaches the plate and ${key} plays the film, hands over to the native controls and moves focus to the film`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("video-frame", "poster"), { init: STUB_PLAY });
    try {
      await page.keyboard.press("Tab");
      assert.equal((await videoLook(page)).focus, "play");
      await page.keyboard.press(key);
      assert.deepEqual(await videoLook(page), { state: "playing", controls: true, plate: false, focus: "video", plays: 1 });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("video-frame: a click anywhere on the poster plays it", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("video-frame", "poster"), { init: STUB_PLAY });
  try {
    const box = await page.locator('[data-element="video-frame"] [data-part="stage"]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.3);
    assert.deepEqual(await videoLook(page), { state: "playing", controls: true, plate: false, focus: "video", plays: 1 });
  } finally {
    await context.close();
  }
});

test("video-frame with JavaScript off: the native controls show and the plate stays hidden", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("video-frame", "poster"), { script: false });
  try {
    const seen = await page.evaluate(() => {
      const el = document.querySelector('[data-element="video-frame"]');
      return { state: el.getAttribute("data-state"), controls: el.querySelector("video").controls, plate: el.querySelector('[data-part="play"]').checkVisibility(), stage: el.querySelector('[data-part="stage"]').getBoundingClientRect().height > 0 };
    });
    assert.deepEqual(seen, { state: null, controls: true, plate: false, stage: true });
  } finally {
    await context.close();
  }
});

// The plate as laid out: whether its words show, the lines the length and the label take, and the button's name.
const plateLayout = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-element="video-frame"]');
    const lines = (n) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    };
    const label = el.querySelector('[data-part="label"]');
    const length = el.querySelector('[data-part="length"]');
    const s = getComputedStyle(length);
    return {
      words: !(s.clipPath === "inset(50%)" && length.getBoundingClientRect().width <= 1),
      labelHidden: getComputedStyle(label).visibility === "hidden",
      lengthLines: lines(length),
      labelLines: lines(label),
      plateWidth: Math.round(el.querySelector('[data-part="plate"]').getBoundingClientRect().width),
      stageWidth: Math.round(el.querySelector('[data-part="stage"]').getBoundingClientRect().width),
    };
  });

for (const preset of ["Swiss", "Studio", "Circuit"]) {
  test(`video-frame on ${preset}: the length is one line at 1280, and under a narrow frame at 390 the plate shows the disc alone while the name stays`, { skip: noBrowser }, async () => {
    for (const width of [1280, 390]) {
      const { context, page, errors } = await open(await pageFor("video-frame", "poster", { preset }), { width });
      try {
        const seen = await plateLayout(page);
        assert.equal(seen.labelHidden, false);
        if (width === 1280) {
          assert.equal(seen.words, true, "the words show on a wide frame");
          assert.equal(seen.lengthLines, 1, "the length is one line");
          assert.equal(seen.labelLines, 1, "the label is one line");
        } else {
          assert.equal(seen.words, false, "a narrow frame shows the disc alone");
          assert.ok(seen.plateWidth < seen.stageWidth / 3, `plate ${seen.plateWidth} on stage ${seen.stageWidth}`);
          // The words out of sight hang on the plate, not on the poster around it.
          const held = await page.evaluate(() => [...document.querySelectorAll('[data-element="video-frame"] [data-part="plate"] > :is([data-part="label"], [data-part="length"])')].map((w) => w.offsetParent?.getAttribute("data-part")));
          assert.deepEqual(held, ["plate", "plate"]);
        }
        assert.equal(await page.getByRole("button", { name: "Play the tour 1:42" }).count(), 1);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });
}

test("video-frame: a film that cannot load shows its download link under the frame", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("video-frame", "poster"));
  try {
    assert.equal(await page.locator('[data-element="video-frame"] [data-part="fallback"]').count(), 0);
    await page.locator('[data-element="video-frame"] [data-part="play"]').click();
    const link = page.locator('[data-element="video-frame"] > [data-part="fallback"] a');
    await link.waitFor({ state: "visible" });
    assert.match(await link.getAttribute("href"), /workshop-tour\.webm$/);
    assert.match(await link.textContent(), /^Download the workshop tour/);
    assert.equal((await videoLook(page)).state, "playing");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("video-frame under reduced motion: hover and press still show on the plate, at once", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("video-frame", "poster"), { reduced: true });
  try {
    const plate = page.locator('[data-element="video-frame"] [data-part="plate"]');
    const look = () => plate.evaluate((p) => ({ ground: getComputedStyle(p).backgroundColor, lift: getComputedStyle(p).translate, disc: getComputedStyle(p.querySelector('[data-part="disc"]')).scale, running: p.getAnimations({ subtree: true }).length }));
    const rest = await look();
    await plate.hover();
    const hover = await look();
    assert.notEqual(hover.ground, rest.ground, "hover changes the plate");
    assert.equal(hover.disc, "1.08");
    assert.equal(hover.running, 0, "nothing transitions under reduced motion");
  } finally {
    await context.close();
  }
});

for (const preset of ["Swiss", "Studio", "Circuit"]) {
  test(`device-frame on ${preset} at 390: the browser address is one line and never cut, the marks leave; the phone body is rounded and its screen keeps a keyline`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("device-frame", "browser", { preset }), { width: 390 });
    try {
      const seen = await page.evaluate(() => {
        const a = document.querySelector('[data-element="device-frame"] [data-part="address"]');
        const s = getComputedStyle(a);
        const lh = parseFloat(s.lineHeight);
        const pad = parseFloat(s.paddingBlockStart) + parseFloat(s.paddingBlockEnd);
        return { lines: Math.round((a.getBoundingClientRect().height - pad) / lh), whole: a.scrollWidth <= a.clientWidth && s.textOverflow === "clip", marks: document.querySelector('[data-element="device-frame"] [data-part="marks"]').checkVisibility(), text: a.textContent };
      });
      assert.deepEqual(seen, { lines: 1, whole: true, marks: false, text: "northgate-bikes.example/book" });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
    for (const theme of ["light", "dark"]) {
      const { context: phoneContext, page: phonePage } = await open(await pageFor("device-frame", "phone", { preset, theme }));
      try {
        const phone = await phonePage.evaluate(() => {
          const el = document.querySelector('[data-element="device-frame"]');
          const screen = el.querySelector('[data-part="screen"]');
          const px = (v) => parseFloat(v);
          return { body: px(getComputedStyle(el).borderStartStartRadius), screen: px(getComputedStyle(screen).borderStartStartRadius), keyline: getComputedStyle(screen, "::after").boxShadow };
        });
        assert.ok(phone.body >= 24, `${preset} ${theme}: body radius ${phone.body}`);
        assert.ok(phone.screen > 0 && phone.screen < phone.body, `${preset} ${theme}: screen radius ${phone.screen}`);
        // The screen's keyline: inset, the border weight of the look, in the paper color.
        const want = await phonePage.evaluate(() => {
          const el = document.querySelector('[data-element="device-frame"]');
          const probe = document.createElement("span");
          probe.style.color = "var(--lz-paper)";
          el.append(probe);
          const paper = getComputedStyle(probe).color;
          probe.remove();
          return { paper, width: getComputedStyle(el).getPropertyValue("--lz-border-w").trim() };
        });
        assert.match(phone.keyline, /inset/);
        assert.ok(phone.keyline.startsWith(want.paper), `${preset} ${theme}: the keyline is the paper (${phone.keyline} against ${want.paper})`);
        assert.ok(phone.keyline.includes(`0px 0px 0px ${want.width}`) || want.width === "0px", `${preset} ${theme}: the keyline is the look's border weight (${phone.keyline}, ${want.width})`);
      } finally {
        await phoneContext.close();
      }
    }
  });
}

test("device-frame: every form faces the reader, with no transform or perspective on the device or anything in it", { skip: noBrowser }, async () => {
  for (const form of ["browser", "phone", "minimal"]) {
    const { context, page, errors } = await open(await pageFor("device-frame", form));
    try {
      const seen = await page.evaluate(() => {
        const el = document.querySelector('[data-element="device-frame"]');
        const bad = [];
        for (const n of [el, ...el.querySelectorAll("*")]) {
          const s = getComputedStyle(n);
          if (s.transform !== "none" || s.rotate !== "none" || s.perspective !== "none" || s.transformStyle === "preserve-3d") bad.push(`${n.getAttribute("data-part") ?? n.tagName}`);
        }
        const img = el.querySelector("img");
        return { bad, alt: img.alt.length > 0, height: el.getBoundingClientRect().height > 0 };
      });
      assert.deepEqual(seen, { bad: [], alt: true, height: true }, form);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
